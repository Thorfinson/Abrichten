// Same function, same material (decision 0152, utils/sameMaterial). Before: the parts could be grouped by role and by
// material, but nothing compared the two. Known answers on an invented kitchen run "Musterzeile":
//  - four carcass sides of one size, one of them oak instead of chipboard: one finding, chipboard 19 mm the reference;
//  - the same side with a reason recorded (Board.materialReason): the finding is accepted with that reason;
//  - a side of the same material but another thickness: a finding on the thickness;
//  - two fronts in one plane, one MDF, one oak, of different sizes: "seen together", a tie, naming both;
//  - parts without a role are not compared and are counted; an appliance is not compared;
//  - the store records the reason in one undo step; '' removes it; a file keeps it and loading reports nothing.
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
const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const { sameMaterialFindings, openFindings } = await import('../../src/renderer/src/utils/sameMaterial.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await import('../../src/renderer/src/utils/loadChanges.ts')

const part = (id, w, h, d, x, z, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x, y: 0, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#ddd', role: 'carcass', ...extra })
const run = (boards) => ({ id: 'p', name: 'Musterzeile', displayUnit: 'mm', language: 'de', createdAt: 'x', updatedAt: 'x', assemblies: [{ id: 'a', name: 'Zeile', visible: true, joints: [], boards }] })
const sides = () => [part('s1', 19, 720, 560, 0, 0), part('s2', 19, 720, 560, 600, 0), part('s3', 19, 720, 560, 1200, 0), part('s4', 19, 720, 560, 1800, 0, { materialId: 'eiche' })]

test('one side of four in oak: a finding, chipboard 19 mm the reference', () => {
  const r = sameMaterialFindings(run(sides()))
  assert.equal(r.findings.length, 1)
  const f = r.findings[0]
  assert.deepEqual([f.kind, f.role, f.tie, f.reference, f.state], ['size', 'carcass', false, { materialId: 'spanplatte', thickness: 19 }, 'open'])
  assert.deepEqual(f.differ.map((d) => [d.id, d.what]), [['s4', 'material']])
  assert.deepEqual(f.group.sort(), ['s1', 's2', 's3', 's4'])
})

test('a reason recorded: the finding is accepted with it; another thickness is a finding on the thickness', () => {
  const list = sides()
  list[3].materialReason = 'Sichtseite am Ende der Zeile'
  list[1].width = 16
  const r = sameMaterialFindings(run(list))
  assert.equal(r.findings.length, 1)
  assert.deepEqual(r.findings[0].differ.map((d) => [d.id, d.what, d.reason ?? null]), [['s2', 'thickness', null], ['s4', 'material', 'Sichtseite am Ende der Zeile']])
  assert.equal(r.findings[0].state, 'open', 'one part without a reason keeps it open')
  list[1].width = 19
  const accepted = sameMaterialFindings(run(list))
  assert.deepEqual([accepted.findings[0].state, openFindings(accepted).length], ['accepted', 0])
})

test('parts of another size or lying another way are another group; fronts seen together are compared whatever their size', () => {
  const r = sameMaterialFindings(run([
    ...sides().slice(0, 3),
    part('boden', 562, 19, 560, 19, 0, { materialId: 'mdf' }),
    part('f1', 597, 715, 19, 0, 560, { role: 'visible', materialId: 'mdf-lackiert' }),
    part('f2', 397, 300, 19, 600, 560, { role: 'visible', materialId: 'eiche-furniert' }),
    part('frei', 600, 19, 300, 0, 0, { role: undefined }),
    part('ofen', 595, 595, 550, 1200, 0, { role: 'appliance', materialId: 'stahl' })
  ]))
  assert.equal(r.noRole, 1)
  assert.deepEqual(r.findings.map((f) => [f.kind, f.role, f.tie, f.differ.map((d) => d.id).sort()]), [['seen', 'visible', true, ['f1', 'f2']]])
})

test('the store records the reason in one undo step; a file keeps it and loading reports nothing', () => {
  const store = () => useProjectStore.getState()
  store().loadProject(run(sides()))
  const before = store().project
  store().setMaterialReason('a', ['s4'], '  Sichtseite\nam Ende ')
  assert.equal(store().project.assemblies[0].boards[3].materialReason, 'Sichtseite am Ende', 'one line, as a file keeps it')
  assert.equal(openFindings(sameMaterialFindings(store().project)).length, 0)
  const written = JSON.parse(JSON.stringify(store().project))
  assert.deepEqual(describeLoadChanges(written, validateProject(structuredClone(written))), [])
  useProjectStore.temporal.getState().undo()
  assert.equal(store().project, before)
  store().setMaterialReason('a', ['s4'], 'x')
  store().setMaterialReason('a', ['s4'], '')
  assert.equal(store().project.assemblies[0].boards[3].materialReason, undefined, "'' removes it")
})

// The layers of one build-up (decision 0227). Before: a carrier board, a separating layer and a covering of one role and
// size, lying flat on each other on purpose, were one "same size" group, and the rule raised a finding between them.
// Known answers on an invented worktop build-up 1200 × 600: a 19 mm carrier, a 3 mm cork layer on it, a 12 mm covering
// on that, all of the role "worktop":
//  - no finding, no group, and the three are named as left out;
//  - two parts of one size that only stand side by side are compared as before, and so is a part beside the build-up;
//  - a small block glued flat onto a panel is no layer (it covers little of the panel), neither are two parts of the
//    same size 5 mm apart, nor parts of different roles lying on each other.
test('the layers of one build-up are not compared, and the result says how many were left out', async () => {
  const top = (id, y, h, materialId, extra = {}) => ({ ...part(id, 1200, h, 600, 0, 0, { role: 'worktop', materialId, ...extra }), position: { x: 0, y, z: 0 } })
  const buildUp = [top('traeger', 860, 19, 'multiplex-birke'), top('kork', 879, 3, 'mdf'), top('belag', 882, 12, 'eiche')]
  const r = sameMaterialFindings(run(buildUp))
  assert.deepEqual(r.findings, [])
  assert.equal(r.groups, 0)
  assert.deepEqual(r.layered, ['traeger', 'kork', 'belag'])

  // beside the build-up, two more tops of the same size but not on each other: compared, one differs
  const beside = [...buildUp, { ...top('t2', 860, 19, 'multiplex-birke'), position: { x: 1300, y: 860, z: 0 } }, { ...top('t3', 860, 19, 'eiche'), position: { x: 2600, y: 860, z: 0 } }]
  const b = sameMaterialFindings(run(beside))
  assert.deepEqual(b.layered, ['traeger', 'kork', 'belag'])
  assert.equal(b.groups, 1)
  assert.deepEqual(b.findings.map((f) => [f.kind, f.group, f.tie]), [['size', ['t2', 't3'], true]])

  // not layers: 5 mm apart; a small block on a panel; another role lying on it
  const apart = [top('a', 860, 19, 'multiplex-birke'), top('b', 884, 19, 'eiche')]
  assert.deepEqual(sameMaterialFindings(run(apart)).layered, [])
  assert.equal(sameMaterialFindings(run(apart)).findings.length, 1)
  const block = [top('platte', 860, 19, 'multiplex-birke'), { ...part('klotz', 100, 19, 100, 0, 0, { role: 'worktop', materialId: 'eiche' }), position: { x: 0, y: 879, z: 0 } }]
  assert.deepEqual(sameMaterialFindings(run(block)).layered, [])
  const roles = [top('platte', 860, 19, 'multiplex-birke'), top('matte', 879, 3, 'mdf', { role: 'carcass' })]
  assert.deepEqual(sameMaterialFindings(run(roles)).layered, [])
})
