// An appliance's installation requirements (decision 0137), entered per project (no maker's data): the niche's
// smallest and largest size, free gaps, connection zones and fixing sides, checked against the furniture around it;
// what the model does not give is "not known", never met. Invented tall unit "Hochschrank" with an oven niche.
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
const { installationCheck, installationChecks, installationCounts, cleanInstallation } = await import('../../src/renderer/src/utils/installation.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await import('../../src/renderer/src/utils/loadChanges.ts')

const board = (id, x, y, z, width, height, depth, extra = {}) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', ...extra
})
const left = board('links', 0, 0, 0, 18, 2000, 580)
const right = board('rechts', 578, 0, 0, 18, 2000, 580)
const below = board('unten', 18, 400, 8, 560, 18, 572)
const above = board('oben', 18, 1018, 8, 560, 18, 572)
const back = board('rueck', 18, 0, 0, 560, 2000, 8)
const req = {
  source: 'Einbauanleitung S. 3',
  niche: { width: { min: 560, max: 568 }, height: { min: 590 }, depth: { min: 550 } },
  gaps: [{ side: '+y', mm: 5 }],
  connections: [{ name: 'Steckdose', x: 0, y: 0, z: -10, width: 100, height: 100, depth: 10 }],
  fixings: [{ side: '-x' }]
}
const oven = (extra = {}) => board('backofen', 19, 418, 10, 558, 595, 550, { role: 'appliance', installation: req, ...extra })
const rows = (c) => ({
  niche: c.niche.map((n) => [n.dim, n.value, n.state]), gaps: c.gaps.map((g) => [g.side, g.gap, g.state]),
  connections: c.connections.map((z) => [z.name, z.parts, z.state]), fixings: c.fixings.map((f) => [f.side, f.partId ?? null, f.state])
})

test('the niche between the parts around it, the gap above, a socket zone blocked by the back panel, fixed to the left side', () => {
  const c = installationCheck(oven(), [left, right, below, above, back])
  assert.deepEqual(rows(c), {
    niche: [['width', 560, 'ok'], ['height', 600, 'ok'], ['depth', 572, 'ok']],
    gaps: [['+y', 5, 'ok']],
    connections: [['Steckdose', ['rueck'], 'out']],
    fixings: [['-x', 'links', 'ok']]
  })
  assert.deepEqual(installationCounts(c), { out: 1, unknown: 0 })
  assert.equal(c.source, 'Einbauanleitung S. 3')
})

test('a niche too narrow, a gap too small: out; nothing above or beside: not known', () => {
  const narrow = board('rechts', 570, 0, 0, 18, 2000, 580)
  const low = board('oben', 18, 1015, 8, 552, 18, 572)
  const c = installationCheck(oven({ width: 550 }), [left, narrow, below, low, back])
  assert.deepEqual(rows(c).niche, [['width', 552, 'out'], ['height', 597, 'ok'], ['depth', 572, 'ok']])
  assert.deepEqual(rows(c).gaps, [['+y', 2, 'out']])
  const open = installationCheck(oven(), [left, below, back])
  assert.deepEqual(open.niche.map((n) => [n.dim, n.state, n.why ?? null]), [['width', 'unknown', 'nothingBeside'], ['height', 'unknown', 'nothingAbove'], ['depth', 'ok', null]])
  assert.deepEqual(open.gaps.map((g) => [g.gap, g.state]), [[null, 'ok']], 'free above: nothing there in the model')
  // standing on the floor with nothing under it: the height from the floor level
  const onFloor = installationCheck(oven({ position: { x: 19, y: 0, z: 10 } }), [left, right, back, board('platte', 18, 850, 8, 560, 30, 572)])
  assert.deepEqual(onFloor.niche.filter((n) => n.dim === 'height').map((n) => [n.value, n.fromFloor]), [[850, true]])
})

test('only parts that count, and only appliances with requirements, are checked; a turned one is not measured', () => {
  const project = { assemblies: [
    { id: 'a', name: 'Hochschrank', visible: true, joints: [], boards: [left, right, below, above, back, oven()] },
    { id: 'v', name: 'Variante', visible: false, joints: [], boards: [board('weg', 100, 1014, 100, 300, 3, 300)] }
  ] }
  assert.deepEqual(installationChecks(project).map((c) => [c.boardId, c.gaps[0].state]), [['backofen', 'ok']])
  assert.equal(installationCheck(oven({ rotation: { x: 0, y: 30, z: 0 } }), [left]).turned, true)
  assert.equal(installationCheck(board('regal', 0, 0, 0, 10, 10, 10), [left]), null)
})

test('loading keeps usable requirements and reports the rest', () => {
  assert.equal(cleanInstallation({}), undefined)
  const raw = { id: 'p', name: 'Musterregal', createdAt: 'x', updatedAt: 'x', assemblies: [{ id: 'a', name: 'Hochschrank', visible: true, joints: [], boards: [
    oven({ installation: { ...req, niche: { width: { min: -5, max: 568 } }, gaps: [{ side: 'up', mm: 5 }, { side: '-z', mm: 50 }], fixings: [{ side: 'nowhere' }] } })] }] }
  const p = validateProject(structuredClone(raw))
  const inst = p.assemblies[0].boards[0].installation
  assert.deepEqual([inst.niche, inst.gaps, inst.fixings], [{ width: { max: 568 } }, [{ side: '-z', mm: 50 }], undefined])
  assert.deepEqual(describeLoadChanges(raw, p).map((c) => c.field), ['installation.niche.width.min', 'installation.gaps[0]', 'installation.fixings'])
})

// The fixing joints of an appliance (decision 0229). Before: a fixing side was met as soon as a part lay there to fix
// into; that the appliance is in fact joined to it — so that the fixing is in the assembly steps and the lists — was
// asked nowhere, and the joints had to be drawn one by one. Known answers on the same cabinet, the oven fixed to both
// sides:
//  - without joints both fixing sides have their part and no joint; the two joints asked for are screwed joints from
//    the oven to each side, with no screws invented and the source of the requirements as their note;
//  - with the left joint in the model only the right one is asked for; with both, none;
//  - a fixing side with no part there asks for no joint (that is the finding "no part to fix it to");
//  - two fixing sides that meet the same part give one joint.
test('a fixing side says whether its joint is in the model, and the joints still missing are proposed', async () => {
  const { fixingJoints, unjoinedFixings } = await import('../../src/renderer/src/utils/installation.ts')
  const fixed = oven({ installation: { ...req, fixings: [{ side: '-x', note: '2 Schrauben 4 × 16 durch den Rahmen' }, { side: '+x' }] } })
  const project = (joints = [], boards = [left, right, below, above, back, fixed]) => ({ assemblies: [{ id: 'a', name: 'Hochschrank', visible: true, boards, joints }] })
  const check = (p) => installationChecks(p)[0]
  assert.deepEqual(check(project()).fixings, [{ side: '-x', partId: 'links', state: 'ok' }, { side: '+x', partId: 'rechts', state: 'ok' }])
  assert.equal(unjoinedFixings(check(project())).length, 2)
  const asked = fixingJoints(project(), 'backofen')
  assert.deepEqual(asked.map((j) => [j.type, j.boardA, j.boardB, j.fasteners, j.note]), [
    ['screw', 'backofen', 'links', [], '2 Schrauben 4 × 16 durch den Rahmen'],
    ['screw', 'backofen', 'rechts', [], 'Einbauanleitung S. 3']
  ])
  assert.ok(asked.every((j) => ['x', 'y', 'z'].every((k) => Number.isFinite(j.position[k])) && !('fastenFrom' in j)))

  // the left one drawn (in either direction): only the right one is asked for
  const drawn = { id: 'j1', type: 'screw', boardA: 'links', boardB: 'backofen', position: { x: 0, y: 0, z: 0 }, fasteners: [] }
  assert.deepEqual(check(project([drawn])).fixings.map((f) => f.jointId ?? null), ['j1', null])
  assert.deepEqual(fixingJoints(project([drawn]), 'backofen').map((j) => j.boardB), ['rechts'])
  const both = [drawn, { ...drawn, id: 'j2', boardA: 'backofen', boardB: 'rechts' }]
  assert.deepEqual(fixingJoints(project(both), 'backofen'), [])
  assert.equal(unjoinedFixings(check(project(both))).length, 0)

  // no part on a fixing side: no joint to propose; a part without requirements: none
  assert.deepEqual(fixingJoints(project([], [left, below, above, back, fixed]), 'backofen').map((j) => j.boardB), ['links'])
  assert.deepEqual(fixingJoints(project(), 'links'), [])
  // the same part met by two fixing sides: one joint
  const twice = oven({ installation: { ...req, fixings: [{ side: '-x' }, { side: '-x', note: 'oben' }] } })
  assert.equal(fixingJoints(project([], [left, right, below, above, back, twice]), 'backofen').length, 1)
})
