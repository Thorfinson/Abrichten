// A joint belongs to its two boards, not to the assembly it happens to be stored in. A joint can be
// stored in an assembly that holds neither of its boards; unticking or deleting that assembly used to
// take it out silently (statics: a front without support).
// Known answers:
//  - a joint counts when both its boards count, wherever it is stored;
//  - deleting an assembly keeps every joint whose two boards live on elsewhere (stored with board A);
//    a joint with a board in the deleted assembly goes with it; undo brings the whole state back;
//  - guard: only utils/activeParts.ts decides which joints count; a new reader of Assembly.joints fails here.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'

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
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { activeJoints, countingJoints } = await import('../../src/renderer/src/utils/activeParts.ts')

const store = () => useProjectStore.getState()
const board = (id) => ({ id, name: id, width: 600, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 } })
const joint = (id, boardA, boardB) => ({ id, type: 'screw', boardA, boardB, position: { x: 0, y: 0, z: 0 }, fasteners: [] })
const allJointIds = () => store().project.assemblies.flatMap((a) => a.joints.map((j) => j.id)).sort()
const storedIn = (jointId) => store().project.assemblies.find((a) => a.joints.some((j) => j.id === jointId))?.id

// S: Klappenfach (s1, s2), W: Wand (w1), E: Anbaufach (e1) storing two joints of other assemblies' boards
beforeEach(() => {
  store().loadProject({
    assemblies: [
      { id: 'S', name: 'Klappenfach', visible: true, boards: [board('s1'), board('s2')], joints: [joint('j-ss', 's1', 's2')] },
      { id: 'W', name: 'Wand', visible: true, boards: [board('w1')], joints: [] },
      { id: 'E', name: 'Anbaufach', visible: true, boards: [board('e1')], joints: [joint('j-sw', 's1', 'w1'), joint('j-ws', 'w1', 's2'), joint('j-es', 'e1', 's1')] }
    ]
  })
})

test('a joint counts when both its boards count, not when the assembly storing it counts', () => {
  store().toggleAssemblyVisibility('E')
  const p = store().project
  assert.deepEqual(countingJoints(p.assemblies).map((j) => j.id).sort(), ['j-ss', 'j-sw', 'j-ws'])
  // the one with a board of the unticked Anbaufach does not count
  assert.deepEqual(activeJoints(p).map((x) => x.joint.id).sort(), ['j-ss', 'j-sw', 'j-ws'])
  // the owner is where it is stored (editing and removing find it there)
  assert.equal(activeJoints(p).find((x) => x.joint.id === 'j-sw').ownerId, 'E')
})

test('a joint with a board in an unticked assembly does not count', () => {
  store().toggleAssemblyVisibility('W')
  assert.deepEqual(countingJoints(store().project.assemblies).map((j) => j.id).sort(), ['j-es', 'j-ss'])
})

test('deleting an assembly keeps the joints whose two boards live on, stored with board A', () => {
  const loaded = store().project.assemblies.find((a) => a.id === 'E').joints.find((j) => j.id === 'j-sw')
  store().removeAssembly('E')
  assert.deepEqual(allJointIds(), ['j-ss', 'j-sw', 'j-ws'])
  assert.equal(storedIn('j-sw'), 'S')
  assert.equal(storedIn('j-ws'), 'W')
  // nothing else changed in them
  assert.deepEqual(store().project.assemblies.find((a) => a.id === 'S').joints.find((j) => j.id === 'j-sw'), loaded)
})

test('deleting an assembly takes the joints of its own boards with it, and undo brings all back', () => {
  const before = JSON.stringify(store().project.assemblies)
  store().removeAssembly('E')
  assert.equal(storedIn('j-es'), undefined)
  useProjectStore.temporal.getState().undo()
  assert.equal(JSON.stringify(store().project.assemblies), before)
})

test('deleting a parent assembly keeps the joints that reach into a sibling', () => {
  store().loadProject({
    assemblies: [
      { id: 'K', name: 'Regal', visible: true, boards: [], joints: [] },
      { id: 'E', name: 'Anbaufach', parentId: 'K', visible: true, boards: [board('e1')], joints: [joint('j-ew', 'e1', 'w1')] },
      { id: 'X', name: 'Leer', parentId: 'K', visible: true, boards: [], joints: [joint('j-sw', 's1', 'w1')] },
      { id: 'S', name: 'Klappenfach', visible: true, boards: [board('s1')], joints: [] },
      { id: 'W', name: 'Wand', visible: true, boards: [board('w1')], joints: [] }
    ]
  })
  store().removeAssembly('K')
  assert.deepEqual(allJointIds(), ['j-sw'])
  assert.equal(storedIn('j-sw'), 'S')
})

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
async function sources(dir) {
  const out = []
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...await sources(p))
    else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name)) out.push(p)
  }
  return out
}

test('guard: which joints count is decided in utils/activeParts.ts only', async () => {
  // files that touch Assembly.joints for another reason: storing and changing them, reading a file,
  // editing one joint where it is stored; and files whose ".joints" is something else (steps, statics members)
  const allowed = new Set([
    'utils/activeParts.ts', 'store/useProjectStore.ts', 'utils/validateProject.ts', 'components/panels/JointDialog.tsx',
    'utils/assemblySteps.ts', 'utils/assemblyInstructions.ts', 'components/panels/AssemblyModePanel.tsx',
    'services/static-sim.ts', 'services/static-fe.ts',
    // a design entry may point at any joint by its id, wherever it is stored; it counts none (spec 06)
    'design/designRefs.ts',
    // the release's own map of joints by id (ProjectRelease.joints); which joints count it takes from countingJoints
    'utils/release.ts',
    // the statics' inputs (staticInputs) kept to the parts installed by a step, and a planned step's joints
    'utils/buildStates.ts',
    // the modelling tools (decision 0150, 0151) move, re-point or share a part's joints where they are stored, and skip a
    // pair that has a joint anywhere; which joints count they take from countingJoints
    'utils/bulkEdit.ts', 'utils/splitPart.ts', 'utils/jointsFromContacts.ts',
    // their dialogs name a joint the plan lists by its id, wherever it is stored
    'components/modelling/PlaneEditDialog.tsx', 'components/modelling/SplitPartDialog.tsx'
  ])
  const offenders = []
  for (const file of await sources(ROOT)) {
    const rel = relative(ROOT, file)
    if (allowed.has(rel)) continue
    const code = (await readFile(file, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    if (/\.joints\b/.test(code)) offenders.push(rel)
  }
  assert.deepEqual(offenders, [])
})
