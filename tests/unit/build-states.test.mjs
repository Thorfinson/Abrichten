// Guards the checks per build state (utils/buildStates, decision 0093, review point R07): for every assembly step the
// statics of the parts installed up to that step, against the finished piece: a part without support that the finished
// piece carries needs a temporary support until the step that carries it; a partial piece that tips on its own needs a
// prop. And the check list of a step and when it needs two people. Invented data: a shelf unit "Regal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
globalThis.performance ??= { now: () => Date.now() }
const { buildState, buildStates, stepChecks, TWO_PERSON_KG, TWO_PERSON_LENGTH_MM } = await import('../../src/renderer/src/utils/buildStates.ts')
const { planAssembly } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { clearStaticCache } = await import('../../src/renderer/src/services/static-sim.ts')

const board = (id, w, h, d, pos, extra = {}) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#fff', ...extra
})
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, type = 'screw') => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: type === 'screw' ? SCREWS : [] })
const H = 1800
const parts = () => [
  board('links', 18, H, 300, [0, 0, 0], { grainDirection: 'height' }),
  board('rechts', 18, H, 300, [582, 0, 0], { grainDirection: 'height' }),
  board('boden', 564, 18, 300, [18, 100, 0], { grainDirection: 'width' }),
  board('deckel', 564, 18, 300, [18, H - 18, 0], { grainDirection: 'width' })
]
const JOINTS = [joint('boden', 'links'), joint('boden', 'rechts'), joint('deckel', 'links'), joint('deckel', 'rechts')]
const project = (steps, boards = parts(), joints = JOINTS) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints }],
  assemblySteps: steps.map((boardIds, i) => ({ id: `s${i}`, title: `Schritt ${i + 1}`, boardIds }))
})

test('a part installed before what carries it needs a temporary support until that step', () => {
  clearStaticCache()
  // the bottom first, on its own: nothing holds it yet, the finished unit carries it on its sides
  const states = buildStates(project([['boden'], ['links', 'rechts'], ['deckel']]))
  assert.deepEqual(states[0].needSupport.map((n) => [n.id, n.now, n.until]), [['boden', 'unsupported', 1]])
  assert.equal(states[0].temporarySupport, true)
  assert.equal(states[1].temporarySupport, false)
  assert.equal(states[2].temporarySupport, false)
})

test('a partial piece that tips on its own needs a prop: one side with the bottom screwed to it', () => {
  clearStaticCache()
  const p = project([['links'], ['boden'], ['rechts', 'deckel']])
  const one = buildState(p, 0)
  assert.equal(one.temporarySupport, false, 'a side panel on its own stands')
  const two = buildState(p, 1)
  // the bottom reaches 582 mm beyond the 18 mm the side stands on: the two tip to the right
  assert.deepEqual(two.tips, [{ ids: ['boden', 'links'], dirs: ['right'] }])
  assert.equal(two.temporarySupport, true)
  assert.equal(buildState(p, 2).temporarySupport, false)
  // in the check list of step 2
  const checks = stepChecks(p, planAssembly(p), 1, two)
  assert.deepEqual(checks.items.find((c) => c.kind === 'support'), { kind: 'support', ids: ['boden', 'links'], tips: true })
})

test('the check list says what must be right, how to check it, and which later step depends on it', () => {
  const p = project([['links', 'rechts', 'boden', 'deckel']])
  const plan = planAssembly(p)
  const items = stepChecks(p, plan, 0).items
  assert.deepEqual(items.find((c) => c.kind === 'joints'), { kind: 'joints', joints: 4, fasteners: 16 })
  assert.deepEqual(items.find((c) => c.kind === 'plumb').ids, ['links', 'rechts'])
  assert.deepEqual(items.find((c) => c.kind === 'level').ids, ['boden', 'deckel'])
  // the frame is closed here: its four parts by name and the opening between them, which is what is measured —
  // 564 × 1664, diagonal 1757 mm (decision 0472; it was the outline of everything installed)
  assert.deepEqual(items.find((c) => c.kind === 'square'), { kind: 'square', ids: ['boden', 'deckel', 'links', 'rechts'], widthMm: 564, heightMm: 1664, diagonalMm: 1757 })
  // a step whose parts later steps fasten to names them
  const split = project([['links', 'rechts'], ['boden'], ['deckel']])
  const later = stepChecks(split, planAssembly(split), 0).items.find((c) => c.kind === 'later')
  assert.deepEqual(later, { kind: 'later', steps: [1, 2] })
  // glue cannot be undone
  const glued = project([['links', 'rechts', 'boden']], parts().slice(0, 3), [joint('boden', 'links', 'glued'), joint('boden', 'rechts', 'glued')])
  assert.deepEqual(stepChecks(glued, planAssembly(glued), 0).items.find((c) => c.kind === 'glue'), { kind: 'glue', joints: 2 })
})

test('two people for a part from 25 kg or 2 m long; a part of unknown weight is named, not guessed', () => {
  assert.equal(TWO_PERSON_KG, 25)
  assert.equal(TWO_PERSON_LENGTH_MM, 2000)
  const light = project([['links']])
  assert.equal(stepChecks(light, planAssembly(light), 0).twoPeople, undefined)
  const heavy = project([['platte']], [board('platte', 1200, 40, 600, [0, 0, 0], { materialId: 'granit' })], [])
  const two = stepChecks(heavy, planAssembly(heavy), 0)
  assert.equal(two.twoPeople.reason, 'weight')
  assert.ok(two.twoPeople.kg > TWO_PERSON_KG)
  const long = project([['latte']], [board('latte', 2400, 40, 60, [0, 0, 0], { materialId: 'fichte' })], [])
  assert.deepEqual(stepChecks(long, planAssembly(long), 0).twoPeople, { reason: 'size', id: 'latte', mm: 2400 })
  const unknown = project([['x']], [board('x', 600, 18, 300, [0, 0, 0], { materialId: 'fehlt' })], [])
  assert.deepEqual(stepChecks(unknown, planAssembly(unknown), 0).weightUnknown, ['x'])
})

test('a worktop on its end posts before the middle post is in: carried, but not yet as finished, so not to be loaded yet (decision 0167)', async () => {
  clearStaticCache()
  const { checkLines, lineText, lineWarns } = await import('../../src/renderer/src/utils/assemblyInstructions.ts')
  const boards = [
    board('postL', 60, 860, 600, [0, 0, 0], { grainDirection: 'height', materialId: 'fichte' }),
    board('postR', 60, 860, 600, [1140, 0, 0], { grainDirection: 'height', materialId: 'fichte' }),
    board('postM', 60, 860, 600, [570, 0, 0], { grainDirection: 'height', materialId: 'fichte' }),
    board('top', 1200, 38, 600, [0, 860, 0], { grainDirection: 'width', role: 'worktop' })
  ]
  const p = project([['postL', 'postR', 'top'], ['postM']], boards, [])
  const states = buildStates(p)
  assert.deepEqual(states[0].needSupport, [], 'the top rests on its end posts: it needs no temporary support')
  assert.deepEqual(states[0].noLoadYet, [{ id: 'top', until: 1 }], 'but it is not yet carried as in the finished piece')
  assert.deepEqual(states[1].noLoadYet, [])
  const plan = planAssembly(p)
  const items = stepChecks(p, plan, 0, states[0]).items
  assert.deepEqual(items.find((i) => i.kind === 'noLoad'), { kind: 'noLoad', ids: ['top'], until: 1 })
  const t = (key, params = {}) => `${key}${Object.keys(params).length ? ` ${JSON.stringify(params)}` : ''}`
  // the line names the part by its id (decision 0322); its sentence comes from it
  const lines = checkLines(stepChecks(p, plan, 0, states[0]), t, 'en')
  const noLoad = lines.find((l) => l.kind === 'noLoad')
  assert.ok(noLoad && lineWarns(noLoad), JSON.stringify(lines))
  assert.deepEqual(noLoad.body.filter((s) => typeof s !== 'string'), [{ parts: ['top'] }])
  assert.match(lineText(noLoad, (id) => id), /^montage\.lead\.noLoad: montage\.check\.noLoad .*montage\.check\.noLoadUntil \{"step":2\}/)
  // a part nothing is put on (a post) is never named so
  assert.ok(!states[0].noLoadYet.some((n) => n.id.startsWith('post')))
})
