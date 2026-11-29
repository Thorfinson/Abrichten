// Hand check cases run against the app (scripts/check-cases.mjs, spec 10, decision 0196; the format: docs/dev/check-cases.md):
// each case is checked in itself (its formula recomputed) and against the app's structural check of the named parts.
// A value the app cannot give is "not comparable", never "ok"; a deviation or a case that contradicts itself fails the run.
// Invented: a shelf unit "Musterregal" of MDF and a handful of hand cases for its shelf.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SCHEMA, QUANTITIES, appValuesPerPart, checkCase, checkCases, checkSelf, evaluateFormula, toleranceOf } from '../../scripts/check-cases.mjs'

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'mdf', color: '#fff', ...extra })
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 50, quantity: 3, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
/** Two sides on the floor, a shelf and a top screwed between them, 19 mm MDF; a spare shelf in an assembly that is not ticked */
const musterregal = () => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'a', name: 'Regal', visible: true,
      boards: [board('links', 19, 720, 300, [0, 0, 0]), board('rechts', 19, 720, 300, [583, 0, 0]), board('fach', 564, 19, 300, [19, 340, 0]), board('deckel', 564, 19, 300, [19, 701, 0])],
      joints: [joint('fach', 'links'), joint('fach', 'rechts'), joint('deckel', 'links'), joint('deckel', 'rechts')] },
    { id: 'b', name: 'Variante', visible: false, boards: [board('ersatz', 564, 19, 300, [19, 340, 1000], { materialId: 'buche', grainDirection: 'width' })], joints: [] }
  ]
})

// a beam on two supports under a spread load: 20 kg and the shelf's own 2.41 kg (0.564 × 0.3 × 0.019 m³ of MDF at 750 kg/m³)
const BEAM = 'I=b*h^3/12; W=b*h^2/6; M=F*L/8; sigma=M/W; w=5*F*L^3/(384*E*I); R=F/2'
const INPUTS = { L: 564, b: 300, h: 19, E: 2200, F: 219.85 }
const LOADS = { payloadKg: 0, loads: [{ part: 'fach', payloadKg: 20 }] }
const CASES = {
  schema: SCHEMA,
  cases: [
    { id: 'R-01', source: 'beam formulas, a hand calculation for this test', parts: ['fach'], loadCase: '20 kg spread over the shelf and its own weight; the deflection without creep',
      formula: BEAM, inputs: INPUTS, expected: { w: 1.361, sigma: 0.859, R: 109.93, F: 219.85, L: 564 },
      tolerance: { w: { formula: 0.001, app: '5%' }, sigma: { formula: 0.001, app: '5%' }, R: { formula: 0.01, app: 1 }, F: 0.5, L: 1 },
      limit: 'span/300 = 1.88 mm for the final deflection',
      app: { ...LOADS, compare: { w: { quantity: 'deflectionInstant' }, sigma: { quantity: 'stress' }, R: { quantity: 'reaction', to: 'links' }, F: { quantity: 'load' }, L: { quantity: 'span' } } } },
    { id: 'R-02', source: 'the same hand calculation', parts: ['fach'], loadCase: 'as R-01, compared on purpose with the deflection after creep',
      formula: BEAM, inputs: INPUTS, expected: { w: 1.361 }, tolerance: { w: { formula: 0.001, app: '5%' } }, limit: 'span/300 = 1.88 mm',
      app: { ...LOADS, compare: { w: { quantity: 'deflection' } } } },
    { id: 'R-03', source: 'a hand calculation of the screws', parts: ['fach'], loadCase: 'the shelf\'s load on the three screws of one end, in shear',
      formula: 'V=F/2; perScrew=V/n', inputs: { F: 219.85, n: 3 }, expected: { perScrew: 36.64 }, tolerance: { perScrew: 0.01 }, limit: 'the screw\'s capacity in shear',
      app: { comparable: false, reason: 'the app gives a joint no capacity and no force per fastener' } },
    { id: 'R-04', source: 'a hand calculation with a slip of the pen', parts: ['fach'], loadCase: 'as R-01',
      formula: BEAM, inputs: INPUTS, expected: { w: 2.0, R: 109.93 }, tolerance: { w: { formula: 0.001, app: '5%' }, R: { formula: 0.01, app: 1 } },
      app: { ...LOADS, compare: { R: { quantity: 'reaction' } } } }
  ]
}
const byId = (r, id) => r.cases.find((c) => c.id === id)

async function files(t, cases = CASES, project = musterregal()) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-check-cases-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const c = join(dir, 'cases.json'), p = join(dir, 'Musterregal.abrichten.json')
  await writeFile(c, JSON.stringify(cases, null, 2))
  await writeFile(p, JSON.stringify(project, null, 2))
  return { dir, c, p }
}

test('a formula is a chain of arithmetic assignments, read by a small parser: no code is run', () => {
  const v = evaluateFormula('I=b*h^3/12; W=b*h^2/6; M=F*L/8+P*L/4; sigma=M/W; w=5*F*L^3/(384*E*I)+P*L^3/(48*E*I); R=(F+P)/2', { L: 1000, b: 100, h: 20, E: 10000, F: 200, P: 100 })
  assert.ok(Math.abs(v.get('I') - 66666.667) < 0.001 && Math.abs(v.get('W') - 6666.667) < 0.001)
  assert.equal(v.get('M'), 200 * 1000 / 8 + 100 * 1000 / 4)
  assert.equal(v.get('R'), 150)
  assert.ok(Math.abs(v.get('w') - (5 * 200 * 1e9 / (384 * 1e4 * 66666.667) + 100 * 1e9 / (48 * 1e4 * 66666.667))) < 1e-6)
  // a sign binds weaker than a power, a power to the right; a later line may use an earlier one; a line break separates too
  assert.equal(evaluateFormula('a=-2^2+2^3^2+.5e1\nb=a/(1+2)').get('b'), 171)
  // what is no arithmetic is refused with the place, never run: a call, a name that is not given, a second "=", a property
  for (const [bad, why] of [['x=process.exit(1)', /cannot read/], ['x=sum(a)', /functions are not part/], ['x=a*2', /"a" is not given/], ['x==1', /no assignment/], ['x=1/0', /division by zero/],
    ['x=(1+2', /bracket is not closed/], ['x=1+', /ends too early/], ['constructor', /no assignment/], ['x=2 3', /where the expression should end/]]) {
    assert.throws(() => evaluateFormula(bad, {}), why, bad)
  }
  // the script itself holds no eval and no Function constructor
  const src = readFileSync(new URL('../../scripts/check-cases.mjs', import.meta.url), 'utf8')
  assert.equal(/\beval\s*\(|new\s+Function|\bFunction\s*\(/.test(src), false)
})

test('a tolerance is absolute, a share of the expected value, or one each for the formula and the app; without one nothing is judged', () => {
  assert.deepEqual(toleranceOf({ w: 0.02 }, 'w', 2, 'app'), { abs: 0.02, text: '± 0.02' })
  assert.equal(toleranceOf({ w: '5%' }, 'w', 2, 'formula').abs, 0.1)
  assert.equal(toleranceOf({ w: { formula: 0.001, app: '10 %' } }, 'w', 2, 'app').abs, 0.2)
  assert.equal(toleranceOf({ w: { formula: 0.001 } }, 'w', 2, 'app'), null)
  assert.equal(toleranceOf({}, 'w', 2, 'formula'), null)
  const open = checkSelf({ formula: 'w=1+1', inputs: {}, expected: { w: 2 } })
  assert.deepEqual([open.status, open.values[0].status, open.values[0].reason], ['notChecked', 'notChecked', 'no tolerance is stated for it'])
})

test('one case agrees, one deviates on purpose, one is not comparable, one contradicts itself: each said as it is', async (t) => {
  const { c, p } = await files(t)
  const r = await checkCases(c, p)
  assert.equal(r.error, undefined)
  assert.match(r.projectSha256, /^[0-9a-f]{64}$/)

  const agrees = byId(r, 'R-01')
  assert.equal(agrees.self.status, 'consistent')
  assert.equal(agrees.app.status, 'agrees', JSON.stringify(agrees.app.rows.filter((x) => x.status !== 'agrees')))
  assert.equal(agrees.app.compared, 5)
  const row = (name) => agrees.app.rows.find((x) => x.name === name)
  // the app's plate against the beam of the hand calculation: a few per cent, inside the 5 % the case states
  assert.ok(Math.abs(row('w').appValue - 1.361) < 0.05 * 1.361 && row('w').appValue !== 1.361, `${row('w').appValue}`)
  assert.match(row('w').note, /÷ 3\.25 \(1 \+ k_def\)/)
  assert.ok(Math.abs(row('R').appValue - 109.93) < 0.1 && Math.abs(row('F').appValue - 219.85) < 0.1 && row('L').appValue === 564)

  const deviates = byId(r, 'R-02')
  assert.equal(deviates.self.status, 'consistent')
  assert.equal(deviates.app.status, 'deviates')
  assert.ok(deviates.app.rows[0].appValue > 4 && deviates.app.rows[0].deviation > 3, 'the final deflection, 3.25 times the one without creep')

  const none = byId(r, 'R-03')
  assert.equal(none.self.status, 'consistent')
  assert.deepEqual([none.app.status, none.app.compared], ['notComparable', 0])
  assert.match(none.app.reason, /the case says: the app gives a joint no capacity/)

  const wrong = byId(r, 'R-04')
  assert.equal(wrong.self.status, 'inconsistent')
  assert.match(wrong.self.reason, /^w: the formula gives another value/)
  assert.deepEqual(wrong.self.values.map((v) => [v.name, v.status]), [['w', 'deviates'], ['R', 'ok']])
  assert.equal(wrong.app.status, 'agrees', 'the reaction it compares is right; the two answers are reported apart')

  assert.deepEqual(r.counts, { cases: 4, consistent: 3, inconsistent: 1, selfNotChecked: 0, agree: 2, deviate: 1, notComparable: 1 })
  assert.equal(r.ok, false)
  // the table says the same, and never "ok" for what was not compared
  const text = r.lines.join('\n')
  assert.match(text, /R-02[^\n]*\n {2}in itself: consistent\n[^\n]*\n {2}against the app: DEVIATES/)
  assert.match(text, /against the app: not comparable – the case says/)
  assert.match(text, /in itself: INCONSISTENT/)
  assert.match(text, /4 cases\. In themselves: 3 consistent, 1 inconsistent, 0 not checked\. Against the app: 2 agree, 1 deviate, 1 not comparable\./)
})

test('not comparable, with the reason: a part that is not there or not ticked, loads that cannot be set, a quantity the app has not', () => {
  const project = musterregal()
  const base = { formula: 'w=1+1', inputs: {}, expected: { w: 2 }, tolerance: { w: '50%' } }
  const app = (c) => checkCase({ id: 'x', ...base, ...c }, project).app
  const reason = (a) => [a.status, a.reason ?? a.rows[0]?.reason]
  assert.deepEqual(reason(app({ parts: ['fach'] })), ['notComparable', 'the case names no quantity of the app to compare with (app.compare)'])
  assert.deepEqual(reason(app({ parts: [], app: { compare: { w: { quantity: 'deflection' } } } })), ['notComparable', 'the case names no part'])
  // the model's part ids no longer match the case: said per part, the others are still compared
  const gone = app({ parts: ['gibt-es-nicht', 'fach'], app: { ...LOADS, compare: { w: { quantity: 'load' } } } })
  assert.deepEqual(gone.rows.map((x) => [x.part, x.status, x.reason]), [['gibt-es-nicht', 'notComparable', 'the part is not in the project'], ['fach', 'deviates', undefined]])
  assert.match(reason(app({ parts: ['ersatz'], app: { compare: { w: { quantity: 'load' } } } }))[1], /in an assembly that is not ticked/)
  // a placed load on a standing part does not count in the app: the case's loads cannot be set
  assert.match(reason(app({ parts: ['links'], app: { loads: [{ part: 'links', placedKg: 10, x: 0, z: 0, w: 19, d: 100 }], compare: { w: { quantity: 'load' } } } }))[1], /^the case's loads cannot be set: links: the app took 0 kg of the 10 kg placed on it/)
  assert.match(reason(app({ parts: ['fach'], app: { loads: [{ part: 'nirgends', payloadKg: 5 }], compare: { w: { quantity: 'load' } } } }))[1], /loads cannot be set: nirgends: the part is not in the project/)
  assert.match(reason(app({ parts: ['fach'], app: { compare: { w: { quantity: 'screwShear' } } } }))[1], /^the app has no quantity "screwShear" \(it has: load, /)
  // a side panel has no free span: no deflection to compare; a value without a tolerance is not judged
  assert.match(reason(app({ parts: ['links'], app: { compare: { w: { quantity: 'deflection' } } } }))[1], /no free span/)
  assert.deepEqual(reason(app({ parts: ['fach'], tolerance: {}, app: { compare: { w: { quantity: 'load' } } } })), ['notComparable', 'no tolerance is stated for it'])
  // a material that differs along and across the grain has no single stress in the app: given for information, not judged
  const beech = structuredClone(project)
  beech.assemblies[0].boards.find((b) => b.id === 'fach').materialId = 'buche'
  beech.assemblies[0].boards.find((b) => b.id === 'fach').grainDirection = 'width'
  const stress = checkCase({ id: 'x', ...base, parts: ['fach'], app: { ...LOADS, compare: { w: { quantity: 'stress' } } } }, beech).app
  assert.equal(stress.status, 'notComparable')
  assert.ok(stress.rows[0].appValue > 0 && /interaction of its stresses/.test(stress.rows[0].reason))
})

test('the app is asked through one function, and the project it is given is never changed', () => {
  const project = musterregal()
  const before = JSON.stringify(project)
  const v = appValuesPerPart(project, { payloadKg: 0, loads: [{ part: 'fach', payloadKg: 20 }, { part: 'fach', placedKg: 5, x: 232, z: 100, w: 100, d: 100 }] })
  assert.equal(JSON.stringify(project), before)
  assert.deepEqual([v.parts.get('fach').payloadKg, v.parts.get('fach').placedKg, v.loadsNotSet], [20, 5, []])
  assert.equal(v.parts.get('deckel').payloadKg, 0, 'the payload per shelf of the run is what the case says, 0 here')
  assert.equal(appValuesPerPart(project, { payloadKg: 20 }).parts.get('deckel').payloadKg, 20)
  assert.match(v.missing.get('ersatz'), /not ticked/)
  // every quantity says its unit and what it is, for the format page
  for (const [name, q] of Object.entries(QUANTITIES)) assert.ok(q.unit && q.what && typeof q.of === 'function', name)
})

test('the command: a table or JSON; exit code 1 on a deviation, 0 without, 2 on wrong use', async (t) => {
  const script = fileURLToPath(new URL('../../scripts/check-cases.mjs', import.meta.url))
  const run = (...args) => spawnSync(process.execPath, ['--no-warnings', script, ...args], { encoding: 'utf8', windowsHide: true })
  const { c, p } = await files(t)
  const all = run(c, p)
  assert.equal(all.status, 1, all.stderr)
  assert.match(all.stdout, /R-01 {2}20 kg spread over the shelf/)
  const good = await files(t, { schema: SCHEMA, cases: CASES.cases.filter((x) => x.id === 'R-01' || x.id === 'R-03') })
  const ok = run('--json', good.c, good.p)
  assert.equal(ok.status, 0, ok.stderr)
  const json = JSON.parse(ok.stdout)
  assert.deepEqual([json.ok, json.counts.agree, json.counts.notComparable], [true, 1, 1])
  assert.equal(run(c).status, 2)
  const other = await files(t, { schema: 'something-else/1', cases: [] })
  assert.equal(run(other.c, other.p).status, 2)
})

// One door for outside evaluations (decision 0224): the check cases run the statics through the evaluation interface,
// not through a second reading of the app's inputs beside it.
test('the check cases run the statics through the evaluation interface, and both give the same parts', async (t) => {
  const { readFile } = await import('node:fs/promises')
  const { evaluateProject, runStatics } = await import('../../scripts/evaluate-project.mjs')
  const source = await readFile(new URL('../../scripts/check-cases.mjs', import.meta.url), 'utf8')
  assert.match(source, /import \{ runStatics \} from '\.\/evaluate-project\.mjs'/)
  assert.match(source, /= runStatics\(raw, \{ payloadKg \}\)/)
  assert.doesNotMatch(source, /simulateStatics|staticInputs\(|clearStaticCache/, 'no run of the statics of its own')
  // the same file through both: every part the interface rates has the check cases' status, and no part is missing
  const { p } = await files(t)
  const outside = await evaluateProject(p, { payloadKg: 20 })
  const inside = appValuesPerPart(JSON.parse(await readFile(p, 'utf8')), { payloadKg: 20 })
  assert.ok(outside.statics.parts.length > 0)
  assert.deepEqual(outside.statics.parts.map((p) => [p.id, p.status]), [...inside.parts].map(([id, v]) => [id, v.status]).sort((a, b) => (a[0] < b[0] ? -1 : 1)))
  // the door's own answer for a project in memory: the project is not changed, the scope is the ticked assemblies
  const raw = musterregal()
  const before = JSON.stringify(raw)
  const run = runStatics(raw, { payloadKg: 20 })
  assert.equal(JSON.stringify(raw), before)
  assert.deepEqual([...run.sim.results.keys()].sort(), [...inside.parts.keys()].sort())
  assert.ok(runStatics(raw, { all: true, payloadKg: 20 }).boards.length > run.boards.length, 'all: the unticked assembly too')
})
