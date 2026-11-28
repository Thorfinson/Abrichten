// Guard: the room (spec 07) is reference geometry. It is shown and checked against the parts, but it never
// counts: no list, total, nesting, boring list, drawing, statics, weight or assembly step reads it, and a room
// element is never a support in the structural check. Two sides: what the counting code is given (the parts
// of the ticked assemblies, utils/activeParts) is the same with and without a room; and only the files that
// show, check or store the room read it from the project (a source scan, with the reason for each).
// Invented data: a shelf unit "Musterregal" on a skirting board that is room, not part.
import { test } from 'node:test'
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
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { activeAssemblies, staticInputs } = await import('../../src/renderer/src/utils/activeParts.ts')
const { staticSimulation } = await import('../../src/renderer/src/store/useStaticStore.ts')
const { clearStaticCache } = await import('../../src/renderer/src/services/static-sim.ts')
const { suggestSteps } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { serializeProjectContext } = await import('../../src/renderer/src/services/chat.ts')

const m = (value) => ({ value, status: 'measured' })
const board = (id, name, [x, y, z], [w, h, d], extra = {}) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra
})
// a side panel standing on a skirting board 80 mm high: were the skirting a part, the panel would rest on it
const parts = () => [board('side', 'Seite', [0, 80, 20], [18, 700, 300], { role: 'carcass' })]
const room = { elements: [
  { id: 'skirting', kind: 'skirting', name: 'Sockelleiste', position: { x: m(-100), y: m(0), z: m(0) }, width: m(3000), height: m(80), depth: m(20), facing: '+z' },
  { id: 'floor', kind: 'floor', name: 'Boden', position: { x: m(-100), y: m(-100), z: m(-100) }, width: m(3000), height: m(100), depth: m(2000) }
] }
const project = (withRoom) => validateProject({ id: 'p', name: 'Musterregal', assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: parts() }], ...(withRoom ? { room } : {}) })

test('the statics reads the same boards and joints with and without a room; a room element is no support', () => {
  const withRoom = project(true), without = project(false)
  assert.deepEqual(staticInputs(withRoom), staticInputs(without))
  clearStaticCache()
  const a = staticSimulation(withRoom.assemblies, 20)
  clearStaticCache()
  const b = staticSimulation(without.assemblies, 20)
  assert.equal(a.results.get('side').status, b.results.get('side').status)
  assert.equal(a.results.get('side').status, 'unsupported', 'the skirting under the panel holds nothing up')
})

test('every list reads the parts of the ticked assemblies, and a room element is never one of them', () => {
  const withRoom = project(true), without = project(false)
  const ids = (p) => activeAssemblies(p).flatMap((x) => x.boards.map((b) => b.id))
  assert.deepEqual(ids(withRoom), ids(without))
  assert.ok(!ids(withRoom).includes('skirting'))
  const steps = (p) => suggestSteps(p, (kind) => kind, () => 'id').map((s) => s.boardIds)
  assert.deepEqual(steps(withRoom), steps(without))
  assert.equal(serializeProjectContext(withRoom, 'de', 20), serializeProjectContext(without, 'de', 20))
})

// ── the source scan ─────────────────────────────────────────────────────────────────

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
/** Who may read the project's room, and why. Nothing here counts. */
const ALLOWED = {
  'utils/roomModel.ts': 'the room itself: reading it from a file, where its elements lie',
  'utils/roomChecks.ts': 'checks the parts against it',
  'utils/roomText.ts': 'words for it',
  'utils/validateProject.ts': 'checks a loaded file',
  'utils/loadChanges.ts': 'reports what loading changed in it',
  'store/useProjectStore.ts': 'its store actions',
  'hooks/useRoomWords.ts': 'words for it in the window',
  'components/views3d/RoomGeometry3D.tsx': 'draws it',
  'components/views3d/RoomFindings3D.tsx': 'draws what the check finds',
  'components/views3d/RoomGap3D.tsx': 'draws the gap of the selected part to the walls',
  'components/overlays/RoomHudPill.tsx': 'its switch and its findings in the HUD',
  'components/overlays/RoomPartSection.tsx': 'the room for the selected part, in the properties card',
  'components/overlays/CutoutPurposeFields.tsx': 'the room element a cutout frees',
  'components/panels/RoomPanel.tsx': 'the room list',
  'components/panels/CuttingList.tsx': 'prints what a cutout is for (roomText cutoutPurposeText); counts nothing of the room',
  'components/panels/ShopDrawingsPanel.tsx': 'prints what a cutout is for (roomText cutoutPurposeText); counts nothing of the room'
}
/** The project's room read, or a room module imported */
const READS_ROOM = /\b(?:project|proj|p|s\.project|state\.project|raw|cleaned|get\(\)\.project)\??\.room\b|\broom\??\.elements\b|from '[^']*\/room(?:Model|Checks|Text)'|from '[^']*useRoomWords'/

async function sources(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await sources(path))
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path)
  }
  return out
}

test('only the files that show, check or store the room read it (nothing that counts)', async () => {
  const offenders = []
  const readers = []
  for (const file of await sources(ROOT)) {
    const rel = relative(ROOT, file)
    if (rel.startsWith('types/') || rel.startsWith('i18n/')) continue
    const text = (await readFile(file, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
    if (!READS_ROOM.test(text)) continue
    readers.push(rel)
    if (!ALLOWED[rel]) offenders.push(rel)
  }
  assert.ok(readers.length >= 10, `the scan sees the room's readers (${readers.length})`)
  assert.deepEqual(offenders, [], 'these read the room; the room never counts (spec 07): say why here, or leave it out')
  // the statics and the counting code in particular
  for (const rel of ['services/static-sim.ts', 'services/static-fe.ts', 'store/useStaticStore.ts', 'utils/activeParts.ts', 'utils/nesting.ts',
    'utils/costExport.ts', 'services/boring-calc.ts', 'utils/assemblySteps.ts', 'utils/usage.ts', 'utils/barCutting.ts', 'services/chat.ts']) {
    assert.ok(!readers.includes(rel), `${rel} reads the room`)
  }
})

test('the guard sees a read of the room', () => {
  for (const line of ['const r = project.room', 'p.room?.elements', "import { roomReport } from '../utils/roomChecks'", 's.project.room'])
    assert.ok(READS_ROOM.test(line), line)
  for (const line of ['u.room', "t('cutout.room.x')", 'axis.room === "z"'])
    assert.ok(!READS_ROOM.test(line), line)
})
