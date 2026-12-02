// Bulk edits by a plane (decision 0150, utils/bulkEdit). Before: an overall height changed part by part, or by a
// script that wrote the file; joints stayed where they were, and a stretched part's cutouts went unchecked. Known answers
// on an invented shelf unit "Musterregal" (sides 720 high, a top on them, a bottom between them):
//  - raising the top by 15 mm with a plane at 700: the top moves up 15, both sides get 15 longer (their formula is
//    dropped), the bottom stays; the joints between top and sides move up with the top;
//  - a cutout measured from the top of a side moves with it, one measured from the bottom stays — and above the plane
//    that is said; a stopped groove along the side keeps its start and length, a through one grows;
//  - an appliance across the plane is not stretched and is named; a part turned at an angle neither;
//  - a part in an unticked assembly is left as it is and counted; a key dimension that changes is listed before/after;
//  - a plane on the seam between two parts moves one and not the other: their joint is said to lose its contact;
//  - the store does it in one undo step, returns how many parts changed, and refuses it in the assembly workspace.
import { test, beforeEach } from 'node:test'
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
const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const { planeEditPlan, applyPlaneEdit } = await import('../../src/renderer/src/utils/bulkEdit.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')
const { setDesignLockedNotice } = await import('../../src/renderer/src/store/designLock.ts')

const told = []
setDesignLockedNotice((k) => told.push(k))
const store = () => useProjectStore.getState()
const part = (id, w, h, d, x, y, z, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#ddd', ...extra })
const joint = (id, a, b) => ({ id, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: [{ id: `${id}f`, type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }] })

function musterregal(extra = {}) {
  return {
    id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: 'x', updatedAt: 'x', parameters: { H: 720 },
    assemblies: [
      { id: 'regal', name: 'Regal', visible: true, boards: [
        part('links', 18, 720, 300, 0, 0, 0, { heightFormula: 'H',
          cutouts: [{ id: 'oben', x: 100, z: 20, width: 40, depth: 40, vFrom: 'max' }, { id: 'unten', x: 100, z: 650, width: 40, depth: 30 }],
          machining: [{ id: 'nut', kind: 'groove', edge: 'e3', face: 'max', offset: 10, width: 8, depth: 6 }, { id: 'stopp', kind: 'groove', edge: 'e3', face: 'max', offset: 50, width: 8, depth: 6, start: 100, length: 200 }] }),
        part('rechts', 18, 720, 300, 582, 0, 0),
        part('boden', 564, 18, 300, 18, 0, 0),
        part('deckel', 600, 30, 300, 0, 720, 0)
      ], joints: [joint('j-l', 'deckel', 'links'), joint('j-r', 'deckel', 'rechts'), joint('j-b', 'boden', 'links')] },
      { id: 'variante', name: 'Variante', visible: false, boards: [part('alt', 18, 720, 300, 700, 0, 0)], joints: [] }
    ],
    ...extra
  }
}

beforeEach(() => {
  useUIStore.getState().setWorkspace('design')
  store().loadProject(musterregal({ keyDimensions: [{ id: 'k', name: 'Lichte Höhe', a: { boardId: 'boden', face: '+y' }, b: { boardId: 'deckel', face: '-y' }, target: 702, minus: 0, plus: 2 }] }))
  told.length = 0
})

const byId = (plan) => Object.fromEntries(plan.parts.map((p) => [p.boardId, p]))

test('raise the top by 15: parts above the plane move, the sides across it stretch, the bottom stays', () => {
  const plan = planeEditPlan(store().project, { axis: 'y', at: 700, by: 15 })
  const p = byId(plan)
  assert.deepEqual(Object.keys(p).sort(), ['deckel', 'links', 'rechts'])
  assert.equal(p.deckel.kind, 'move')
  assert.deepEqual(p.deckel.position, { x: 0, y: 735, z: 0 })
  assert.deepEqual([p.links.kind, p.links.size], ['stretch', { dim: 'height', from: 720, to: 735 }])
  assert.deepEqual(p.links.position, { x: 0, y: 0, z: 0 }, 'the bottom face of the side stays')
  assert.equal(p.links.formulaDropped, 'H', 'a size set by the edit replaces its formula')
  assert.equal(plan.leftOut, 1, 'the part of the unticked variant is counted, not changed')
  // the key dimension between bottom and top grows by 15
  // the plan carries the dimension itself, so the dialog names it in the window's language (spec 13)
  assert.deepEqual(plan.keyDims.map(({ dim, ...k }) => ({ ...k, id: dim.id, name: dim.name })), [{ n: 1, id: 'k', name: 'Lichte Höhe', before: 702, after: 717 }])
})

test('a stretched part: cutouts keep their reference edges, the plan says which move and warns where that contradicts', () => {
  const p = byId(planeEditPlan(store().project, { axis: 'y', at: 700, by: 15 })).links
  // the side panel's face: u = height (y), v = depth (z); "oben" is measured from the top (vFrom max — on this part v is the depth,
  // so it stays), "unten" from the bottom: both lie below the plane and stay
  assert.deepEqual(p.cutouts.map((c) => [c.id, c.follows, c.warn ?? null]), [['oben', 'stays', null], ['unten', 'stays', null]])
  // the grooves run along E3 (along v, the depth): across the stretched axis, at the bottom edge: they stay
  assert.deepEqual(p.machining.map((m) => [m.id, m.follows]), [['nut', 'stays'], ['stopp', 'stays']])
})

test('a cutout above the plane measured from the bottom stays and is said; one from the top moves with it', () => {
  const project = store().project
  const side = project.assemblies[0].boards[0]
  // u is the height on this side panel: put one cutout near the top, measured from the bottom, one measured from the top
  side.cutouts = [{ id: 'hoch', x: 705, z: 100, width: 10, depth: 30 }, { id: 'kopf', x: 5, z: 150, width: 10, depth: 30, uFrom: 'max' }]
  side.machining = [{ id: 'falz', kind: 'rebate', edge: 'e1', face: 'max', width: 10, depth: 8 }, { id: 'stopp', kind: 'groove', edge: 'e1', face: 'max', offset: 20, width: 8, depth: 6, start: 10, length: 100 }]
  const p = byId(planeEditPlan(project, { axis: 'y', at: 700, by: 15 })).links
  assert.deepEqual(p.cutouts.map((c) => [c.id, c.follows, c.warn ?? null]), [['hoch', 'stays', 'beyondStays'], ['kopf', 'moves', null]])
  // E1 runs along u, the stretched axis: a rebate grows with the part, a stopped groove keeps its start and length
  assert.deepEqual(p.machining.map((m) => [m.id, m.follows]), [['falz', 'grows'], ['stopp', 'keeps']])
})

test('joints follow their parts; a plane on the seam separates the parts and says so', () => {
  const plan = planeEditPlan(store().project, { axis: 'y', at: 700, by: 15 })
  const top = plan.joints.find((j) => j.jointId === 'j-l')
  assert.equal(top.to.y, 735, 'the joint between top and side lies where they touch, 15 higher')
  assert.equal(top.lost, undefined)
  // a plane at 720, the seam between side and top: the top moves away, the sides stay
  const seam = planeEditPlan(store().project, { axis: 'y', at: 720, by: 15 })
  assert.deepEqual(Object.keys(byId(seam)), ['deckel'])
  assert.ok(seam.joints.find((j) => j.jointId === 'j-l').lost, 'the joint is kept, and said to lose its contact')
})

test('an appliance across the plane is not stretched, a part turned at an angle neither, a part too short neither', () => {
  const project = store().project
  project.assemblies[0].boards.push(part('ofen', 560, 720, 550, 600, 0, 0, { role: 'appliance' }))
  project.assemblies[0].boards.push(part('schraeg', 18, 720, 300, 1200, 0, 0, { rotation: { x: 0, y: 0, z: 10 } }))
  const p = byId(planeEditPlan(project, { axis: 'y', at: 700, by: 15 }))
  assert.deepEqual([p.ofen.kind, p.ofen.reason], ['blocked', 'ready'])
  assert.deepEqual([p.schraeg.kind, p.schraeg.reason], ['blocked', 'turned'])
  const shorter = byId(planeEditPlan(store().project, { axis: 'y', at: 10, by: -720 }))
  assert.deepEqual([shorter.links.kind, shorter.links.reason], ['blocked', 'tooShort'])
})

test('a part turned in 90° steps stretches along its own dimension that runs along the axis', async () => {
  // a lying board 720 × 18 × 300 turned 90° about z around its middle (360, 9): it stands, x 351–369, y −351–369
  const turned = part('quer', 720, 18, 300, 0, 0, 0, { rotation: { x: 0, y: 0, z: 90 } })
  const project = { ...store().project, assemblies: [{ id: 'q', name: 'Q', visible: true, joints: [], boards: [turned] }] }
  const p = byId(planeEditPlan(project, { axis: 'x', at: 360, by: 30, side: '+' }))
  assert.equal(p.quer.kind, 'stretch')
  assert.equal(p.quer.size.dim, 'height', 'turned 90° about z, its height runs along x')
  const after = applyPlaneEdit(project, planeEditPlan(project, { axis: 'x', at: 360, by: 30 }))[0].boards[0]
  assert.equal(after.height, 48)
  const box = (await import('../../src/renderer/src/utils/snap.ts')).boardBox(after)
  assert.deepEqual([Math.round(box.min.x * 1000) / 1000, Math.round(box.max.x * 1000) / 1000], [351, 399], 'the face before the plane stays, the far one moves 30')
})

test('the store: one undo step, the count of parts changed, the formula gone; refused in the assembly workspace', () => {
  const before = store().project
  assert.equal(store().editByPlane({ axis: 'y', at: 700, by: 15 }), 3)
  const boards = Object.fromEntries(store().project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  assert.deepEqual([boards.links.height, boards.links.heightFormula, boards.deckel.position.y, boards.boden.position.y, boards.alt.height], [735, undefined, 735, 0, 720])
  assert.equal(store().project.assemblies[0].joints.find((j) => j.id === 'j-l').position.y, 735)
  useProjectStore.temporal.getState().undo()
  assert.equal(store().project, before, 'one undo step brings it all back')
  assert.equal(store().editByPlane({ axis: 'y', at: 5000, by: 15 }), 0, 'nothing beyond the plane: nothing changes')
  assert.equal(store().editByPlane({ axis: 'w', at: 0, by: 1 }), 0, 'an axis that is none is refused')
  useUIStore.getState().setWorkspace('assembly')
  assert.equal(store().editByPlane({ axis: 'y', at: 700, by: 15 }), 0)
  assert.deepEqual(told, ['change'])
})
