// The contract of the supported interface for outside evaluations (scripts/evaluate-project.mjs, decision 0224).
// Before: a script that wanted the statics of a file imported the app's modules as it found them, chose its own scope
// and copied the "problems only" filter; one such tool kept only a part's status and showed "ok" where the app said
// "unsure", and another computed every assembly where the window computes the ticked ones.
// This test is the contract's other side: it breaks when the interface changes a field or a fixed word, and when the app
// changes what the interface hands on. Known answers on an invented shelf unit "Musterregal": two sides on the floor, a
// bottom between them that nothing holds, a brace turned by 20° (not rated from its box: not checked, decision 0309), a
// board on an elastic bed on a block (computed as on rigid supports: unsure), and an unticked
// assembly with one board in the air:
//  - the result has exactly the fields of INTERFACE, a part exactly the part's fields, and only the fixed words;
//  - the scope is named: 'counting' leaves the unticked assembly out and says so; 'all' computes it too;
//  - the code version is the package version and the hash a build of these sources is stamped with;
//  - a part rated ok whose numbers are unsure has the verdict 'unknown', never 'ok', and is among the problems;
//  - the problems are the window's filter, in its order and its words; the findings are the one list, with what this
//    run did not work out named as pending;
//  - with an entries file of the design module beside the project, its entries not OK yet are in the findings (read
//    through the list's one reader) and "design" is not absent; a file that cannot be read is pending, never absent;
//  - the command line gives the same result as the module and exit code 1 while something needs a look; a file that
//    does not load is an error in the result, not a throw.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { app, packageVersion, translator } from '../../scripts/lib/app.mjs'
import { sourcesHash } from '../../scripts/build-stamp.mjs'
import { evaluateProject, INTERFACE, DEFAULT_PAYLOAD_KG } from '../../scripts/evaluate-project.mjs'

const { staticInputs } = await app('renderer/src/utils/activeParts.ts')
const { simulateStatics, clearStaticCache } = await app('renderer/src/services/static-sim.ts')
const { problemPlaces } = await app('renderer/src/utils/staticLevels.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { FINDING_KINDS, SEVERITIES } = await app('renderer/src/utils/findings.ts')

const board = (id, name, w, h, d, x, y, z, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ffffff', ...extra })
const musterregal = {
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'r', name: 'Regal', visible: true, joints: [{ id: 'bett', type: 'bed', boardA: 'brett', boardB: 'klotz', position: { x: 0, y: 0, z: 0 }, fasteners: [] }], boards: [
      board('links', 'Seite links', 18, 720, 300, 0, 0, 0, { grainDirection: 'height' }), board('rechts', 'Seite rechts', 18, 720, 300, 582, 0, 0, { grainDirection: 'height' }),
      board('boden', 'Boden', 564, 18, 300, 18, 340, 0, { grainDirection: 'width' }),
      board('strebe', 'Strebe', 300, 18, 60, 700, 0, 0, { grainDirection: 'width', rotation: { x: 0, y: 0, z: 20 } }),
      board('klotz', 'Klotz', 200, 40, 60, -660, 0, 0, { grainDirection: 'width' }), board('brett', 'Brett', 360, 18, 60, -740, 40, 0, { grainDirection: 'width' })
    ] },
    { id: 'z', name: 'Zusatz', visible: false, joints: [], boards: [board('extra', 'Brett', 400, 18, 300, 1200, 500, 0)] }
  ]
}

let dir, file
test.before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'abrichten-evaluate-'))
  file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, JSON.stringify(musterregal, null, 2))
})
test.after(async () => { await rm(dir, { recursive: true, force: true }) })

const keys = (o) => Object.keys(o).sort()
const sorted = (a) => [...a].sort()

test('the result has exactly the fields of the contract, and only its fixed words', async () => {
  const r = await evaluateProject(file)
  assert.equal(r.interface, INTERFACE.version)
  assert.equal(INTERFACE.version, 2, 'a change to the contract is a new version: change this line with it')
  assert.deepEqual(keys(r), sorted(INTERFACE.result))
  assert.deepEqual(keys(r.code), sorted(INTERFACE.code))
  assert.deepEqual(keys(r.scope), sorted(INTERFACE.scope))
  assert.deepEqual(keys(r.statics), sorted(INTERFACE.statics))
  assert.deepEqual(keys(r.findings), sorted(INTERFACE.findings))
  for (const p of r.statics.parts) {
    assert.deepEqual(keys(p), sorted(INTERFACE.part))
    assert.ok(INTERFACE.statuses.includes(p.status), p.status)
    assert.ok(INTERFACE.partVerdicts.includes(p.verdict), p.verdict)
    assert.equal(typeof p.unsure, 'boolean')
    assert.equal(typeof p.appliance, 'boolean')
  }
  for (const p of r.statics.problems) { assert.deepEqual(keys(p), sorted(INTERFACE.problem)); assert.ok(INTERFACE.problemKinds.includes(p.kind), p.kind) }
  for (const f of r.findings.list) { assert.deepEqual(keys(f), sorted(INTERFACE.finding)); assert.ok(INTERFACE.severities.includes(f.severity), f.severity) }
  assert.ok(INTERFACE.staticsVerdicts.includes(r.statics.verdict))
  assert.ok(INTERFACE.scopeKinds.includes(r.scope.kind))
  // what no verdict covers is a fixed word of the contract, with every result (decision 0471)
  assert.deepEqual(r.statics.notChecked, [...INTERFACE.staticsNotChecked])
  assert.deepEqual(r.statics.notChecked, ['joints', 'sideways'])
  // the app's own words for a severity are the contract's: a new one in the app must come into the contract
  assert.deepEqual(sorted(INTERFACE.severities), sorted(SEVERITIES))
  for (const f of r.findings.list) assert.ok(FINDING_KINDS.includes(f.kind), f.kind)
})

test('the scope is named: the ticked assemblies as the window, or all; the code version is the build\'s', async () => {
  const counting = await evaluateProject(file)
  assert.deepEqual(counting.scope, { kind: 'counting', assemblies: [{ id: 'r', name: 'Regal' }], leftOut: [{ id: 'z', name: 'Zusatz' }], parts: 6 })
  assert.deepEqual(counting.statics.parts.map((p) => p.id), ['boden', 'brett', 'klotz', 'links', 'rechts', 'strebe'])
  const all = await evaluateProject(file, { all: true })
  assert.deepEqual(all.scope, { kind: 'all', assemblies: [{ id: 'r', name: 'Regal' }, { id: 'z', name: 'Zusatz' }], leftOut: [], parts: 7 })
  assert.equal(all.statics.parts.find((p) => p.id === 'extra').status, 'unsupported')
  assert.deepEqual(counting.code, { version: packageVersion, sources: (await sourcesHash()).hash })
  assert.equal(counting.payloadKg, DEFAULT_PAYLOAD_KG)
  assert.equal((await evaluateProject(file, { payloadKg: 5 })).payloadKg, 5)
})

test('unsure is handed on: a part rated ok whose numbers are in doubt is never ok', async () => {
  const r = await evaluateProject(file)
  const of = (id) => r.statics.parts.find((p) => p.id === id)
  assert.deepEqual([of('brett').status, of('brett').unsure, of('brett').verdict], ['ok', true, 'unknown'])
  assert.equal(of('brett').why.length, 1)
  // a part turned at an angle is not checked: not known, never ok (decision 0309)
  assert.deepEqual([of('strebe').status, of('strebe').unsure, of('strebe').verdict], ['notChecked', false, 'unknown'])
  assert.deepEqual([of('boden').status, of('boden').verdict], ['unsupported', 'look'])
  assert.deepEqual([of('links').status, of('links').unsure, of('links').verdict, of('links').why], ['ok', false, 'ok', []])
  assert.ok(r.statics.problems.some((p) => p.id === 'brett' && p.kind === 'unsure'))
  assert.equal(r.statics.counts.unsure, 1)
  assert.equal(r.statics.verdict, 'fails')
  assert.equal(r.ok, false, 'something needs a look: not ok')
  // every part that is not ok by its verdict is among the problems or rated a warning: none slips through
  for (const p of r.statics.parts) if (p.verdict !== 'ok') assert.ok(p.status === 'warning' || r.statics.problems.some((x) => x.id === p.id), p.id)
})

test('the problems are the window\'s filter in its order and words; the findings name what was not worked out', async () => {
  const r = await evaluateProject(file)
  const project = validateProject(structuredClone(musterregal))
  const { boards, options } = staticInputs(project)
  clearStaticCache()
  const places = problemPlaces(simulateStatics(boards, { payloadKg: DEFAULT_PAYLOAD_KG, ...options }))
  assert.deepEqual(r.statics.problems.map((p) => [p.id, p.kind]), places.map((p) => [p.id, p.kind]))
  const de = await translator('de')
  assert.deepEqual(r.statics.problems.map((p) => p.text), ['Regal 3 Boden: ' + de('sim.level.place.unsupported'), 'Regal 4 Strebe: ' + de('sim.level.place.notChecked'), 'Regal 6 Brett: ' + de('sim.level.place.unsure')])
  assert.equal(r.statics.limits, de('sim.limits'))
  assert.equal((await evaluateProject(file, { lang: 'en' })).statics.problems[0].text, 'Regal 3 Boden: unsupported')
  // the statics' findings are in the list; the drilling list was not worked out here, nor — no steps are planned — was
  // the suggested order asked whether every part can be put in (decision 0206); and there are no design entries and no
  // cross-checks in this run: each said, never read as "none found"
  assert.ok(r.findings.list.some((f) => f.key === 'statics:boden' && f.severity === 'critical'))
  assert.deepEqual(r.findings.pending, ['drilling', 'insertion'])
  assert.deepEqual(sorted(r.findings.absent), ['crossCheck', 'design'])
})

test('the command line gives the module\'s result; a file that does not load is an error in the result', async () => {
  const run = (...args) => promisify(execFile)(process.execPath, ['scripts/evaluate-project.mjs', ...args], { cwd: new URL('../..', import.meta.url), windowsHide: true })
    .then((r) => ({ code: 0, ...r }), (err) => ({ code: err.code, stdout: err.stdout, stderr: err.stderr }))
  const out = await run(file)
  assert.equal(out.code, 1)
  assert.deepEqual(JSON.parse(out.stdout), await evaluateProject(file))
  const text = await run('--text', '--lang', 'en', file)
  assert.match(text.stdout.split('\n')[0], /^statics: fails \(not checked: joints, sideways\) · scope: counting · parts: 6 · code: /)
  assert.match(text.stdout.split('\n')[1], /^Does not hold: /)
  assert.equal(text.stdout.split('\n')[2], 'Regal 3 Boden: unsupported')
  assert.equal((await run()).code, 2)
  const broken = join(dir, 'kaputt.abrichten.json')
  await writeFile(broken, '{ "name": ')
  const bad = await evaluateProject(broken)
  assert.deepEqual([bad.ok, bad.error.code, 'statics' in bad], [false, 'invalid-file', false])
  // a file whose parts all hold and are sure: ok, exit code 0, and its answer says in one breath what was not looked at
  const fine = join(dir, 'Seiten.abrichten.json')
  await writeFile(fine, JSON.stringify({ ...musterregal, assemblies: [{ ...musterregal.assemblies[0], boards: musterregal.assemblies[0].boards.slice(0, 2) }] }))
  const good = await evaluateProject(fine)
  assert.deepEqual([good.statics.verdict, good.statics.parts.map((p) => p.verdict)], ['partsHold', ['ok', 'ok']])
  assert.match(good.statics.answer, /^Die Teile halten nach dieser Rechnung \([^)]*\); nicht geprüft: ob die Verbindungen \(Schrauben, Leim\) stark genug sind/)
  assert.equal((await run(fine)).code, good.ok ? 0 : 1)
})

// Spatial questions through the same interface (queryProject, utils/spatialQuery). Before: a script that wanted "the
// parts in this region" or "the parts at this height and not at that one" read the JSON and worked the boxes out itself,
// with the places written into it. Known answers on the same shelf unit (sides 0–720 high, the bottom at 340–358, a
// brace turned by 20° beside it, an unticked assembly with one board):
//  - at the height 350: both sides and the bottom; at 350 and not at 700: the bottom alone;
//  - in the region x 0–100: the left side and the bottom, which reaches into it; wholly inside it: the left side; a
//    region that begins where the side ends does not hold the side;
//  - the turned brace is found by the box around it and marked as turned;
//  - the scope is named, and only 'all' finds the board of the unticked assembly;
//  - a result has exactly the fields of QUERY_INTERFACE; a query that asks for nothing is refused, never "every part".
test('spatial questions: the parts in a region, at a plane, at one plane and not another', async () => {
  const { queryProject, QUERY_INTERFACE } = await import('../../scripts/evaluate-project.mjs')
  const ids = async (query, options) => (await queryProject(file, query, options)).parts.map((p) => p.id)
  assert.deepEqual(await ids({ at: { y: 350 } }), ['links', 'rechts', 'boden'])
  assert.deepEqual(await ids({ at: { y: 350 }, notAt: { y: 700 } }), ['boden'])
  assert.deepEqual(await ids({ region: { min: { x: 0 }, max: { x: 100 } } }), ['links', 'boden'])
  assert.deepEqual(await ids({ region: { min: { x: 0 }, max: { x: 100 } }, inside: true }), ['links'])
  assert.deepEqual(await ids({ region: { min: { x: 18 }, max: { x: 100 } } }), ['boden'])
  // a face on the plane is at it: the bottom's underside lies at 340
  assert.deepEqual(await ids({ at: { y: 340 }, region: { min: { x: 18 }, max: { x: 582 } } }), ['boden'])

  const brace = await queryProject(file, { region: { min: { x: 650 }, max: { x: 1100 } } })
  assert.deepEqual(brace.parts.map((p) => [p.id, p.turned]), [['strebe', true]])
  assert.deepEqual(await ids({ region: { min: { x: 1100 }, max: {} } }), [])
  assert.deepEqual(await ids({ region: { min: { x: 1100 }, max: {} } }, { all: true }), ['extra'])

  const r = await queryProject(file, { at: { y: 350 }, notAt: { y: 700 } })
  assert.deepEqual(keys(r), sorted(QUERY_INTERFACE.result))
  assert.deepEqual(keys(r.parts[0]), sorted(QUERY_INTERFACE.part))
  assert.ok(keys(r.query).every((k) => QUERY_INTERFACE.query.includes(k)))
  assert.deepEqual([r.ok, r.interface, r.scope, r.code.version], [true, QUERY_INTERFACE.version, { kind: 'counting', parts: 6 }, packageVersion])
  assert.deepEqual(r.parts[0], { id: 'boden', label: 'Regal 3', name: 'Boden', assemblyId: 'r', role: null, box: { min: { x: 18, y: 340, z: 0 }, max: { x: 582, y: 358, z: 300 } }, turned: false })
  const empty = await queryProject(file, {})
  assert.deepEqual([empty.ok, empty.error.code, 'parts' in empty], [false, 'empty-query', false])

  const run = (...args) => promisify(execFile)(process.execPath, ['scripts/evaluate-project.mjs', ...args], { cwd: new URL('../..', import.meta.url), windowsHide: true })
    .then((x) => ({ code: 0, ...x }), (err) => ({ code: err.code, stdout: err.stdout, stderr: err.stderr }))
  const text = await run('--parts', '--at', 'y=350', '--not-at', 'y=700', '--text', file)
  assert.equal(text.code, 0)
  assert.match(text.stdout.split('\n')[0], /^parts: 1 of 6 · scope: counting · code: /)
  assert.equal(text.stdout.split('\n')[1], 'Regal 3 Boden: x 18–582, y 340–358, z 0–300')
  const json = await run('--parts', '--region', '0,-,-,100,-,-', '--inside', file)
  assert.deepEqual(JSON.parse(json.stdout), await queryProject(file, { region: { min: { x: 0 }, max: { x: 100 } }, inside: true }))
  assert.equal((await run('--parts', file)).code, 2)
  assert.equal((await run('--parts', '--at', 'q=1', file)).code, 2)
  assert.equal((await run('--parts', '--region', '0,0,0', file)).code, 2)
})

test('an entries file beside the project is read: its entries not OK yet are findings, and one that does not read is pending', async (t) => {
  const { designFileContent } = await app('shared/designFile.ts')
  const model = await app('renderer/src/design/designModel.ts')
  const { designReport } = await app('renderer/src/design/designChecks.ts')
  const { modelIndex } = await app('renderer/src/design/designRefs.ts')
  const { designFindingsOf } = await app('renderer/src/components/findings/designFindingList.ts')
  const here = await mkdtemp(join(tmpdir(), 'abrichten-evaluate-entries-'))
  t.after(() => rm(here, { recursive: true, force: true }))
  const path = join(here, 'Musterregal.abrichten.json')
  await writeFile(path, JSON.stringify(musterregal, null, 2))
  // no entries file: the check is not there
  assert.ok((await evaluateProject(path)).findings.absent.includes('design'))
  // a decision about the bottom that a script entered in a person's name: not OK yet until she confirms it
  const project = validateProject(structuredClone(musterregal))
  const ctx = { project, at: '2026-03-02', agent: 'person', by: 'Planerin', via: 'script' }
  const design = model.applyDesignAction(model.emptyDesign(project.id), 'addEntry', [{ kind: 'decision', statement: 'Boden 18 mm', status: 'decided', links: [{ kind: 'part', id: 'boden' }] }], ctx).design
  await writeFile(join(here, 'Musterregal.abrichten.entwurf.json'), designFileContent(design))
  const r = await evaluateProject(path)
  assert.ok(!r.findings.absent.includes('design') && !r.findings.pending.includes('design'))
  const said = r.findings.list.filter((f) => f.kind === 'design')
  const de = await translator('de')
  const expected = designFindingsOf(designReport(design, project), { t: de, lang: 'de', unit: 'mm', index: modelIndex(project) })
  assert.ok(expected.length === 1 && expected[0].partIds.includes('boden'))
  assert.deepEqual(said.map((f) => [f.key, f.partIds, f.text]), expected.map((d) => [`design:${d.entryId}`, d.partIds, d.text]), 'the words and parts of the one reader')
  for (const f of said) assert.deepEqual(keys(f), sorted(INTERFACE.finding))
  assert.equal(r.ok, false, 'an entry not OK yet is open: never ok')
  // an entries file that does not read: the check was not worked out
  await writeFile(join(here, 'Musterregal.abrichten.entwurf.json'), '{ kein JSON')
  const broken = await evaluateProject(path)
  assert.ok(broken.findings.pending.includes('design') && !broken.findings.absent.includes('design'))
  assert.equal(broken.findings.list.some((f) => f.kind === 'design'), false)
})
