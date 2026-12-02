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
const { staticsInWords } = await import('../../src/renderer/src/services/chat.ts')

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
  assert.equal(staticsInWords(withRoom, 'de', 20), staticsInWords(without, 'de', 20))
})

test('the order list, the drillings, the machining, the reach check and the DXF are the same with and without a room', async () => {
  const { orderList, DEFAULT_ORDER_SETTINGS } = await import('../../src/renderer/src/utils/orderList.ts')
  const { collectDrillings } = await import('../../src/renderer/src/utils/drillings.ts')
  const { jointMachining } = await import('../../src/renderer/src/utils/machining.ts')
  const { reachProblems } = await import('../../src/renderer/src/utils/drillingReach.ts')
  const { exportDxf } = await import('../../src/renderer/src/utils/dxf.ts')
  // a side and a bottom screwed to it, a groove in the side, standing on the skirting and against the wall
  const withParts = (withRoom) => validateProject({
    id: 'p', name: 'Musterregal', ...(withRoom ? { room: { elements: [...room.elements,
      { id: 'wall', kind: 'wall', name: 'Wand', position: { x: m(-100), y: m(0), z: m(-100) }, width: m(3000), height: m(2500), depth: m(100), facing: '+z' }] } } : {}),
    assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: [
      ...parts().map((b) => ({ ...b, machining: [{ id: 'g', kind: 'groove', edge: 'e1', face: 'max', offset: 10, width: 8, depth: 6 }] })),
      board('bottom', 'Boden', [18, 80, 20], [564, 18, 300], { role: 'carcass', hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 4 }] })
    ], joints: [{ id: 'j', type: 'screw', boardA: 'bottom', boardB: 'side', position: { x: 0, y: 0, z: 0 },
      fasteners: [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] }] }],
    assemblySteps: [{ id: 's1', title: 'Seite', boardIds: ['side'] }, { id: 's2', title: 'Boden', boardIds: ['bottom'] }]
  })
  const a = withParts(true), b = withParts(false)
  assert.equal(a.room.elements.length, 3)
  const plain = (x) => JSON.parse(JSON.stringify(x, (_, v) => (v instanceof Map ? [...v] : v)))
  assert.deepEqual(plain(orderList(a, DEFAULT_ORDER_SETTINGS, 'de')), plain(orderList(b, DEFAULT_ORDER_SETTINGS, 'de')))
  const drilled = collectDrillings(a)
  assert.ok([...drilled.byBoard.values()].flat().length > 0, 'the joint drills')
  assert.deepEqual(plain(drilled), plain(collectDrillings(b)))
  assert.deepEqual(plain(jointMachining(a)), plain(jointMachining(b)))
  assert.deepEqual(reachProblems(a), reachProblems(b))
  const boards = (p) => p.assemblies.flatMap((x) => x.boards)
  assert.equal(exportDxf(boards(a), undefined, undefined, { workshop: { drillings: drilled.byBoard } }),
    exportDxf(boards(b), undefined, undefined, { workshop: { drillings: collectDrillings(b).byBoard } }))
})

// ── the source scan ─────────────────────────────────────────────────────────────────

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
/** Who may read the project's room, and why. Nothing here counts. */
const ALLOWED = {
  'utils/roomModel.ts': 'the room itself: reading it from a file, where its elements lie',
  'utils/roomChecks.ts': 'checks the parts against it',
  'utils/findings.ts': 'the findings of the room check in the one list of findings (decision 0180), in its words; counts nothing of the room',
  'utils/roomText.ts': 'words for it',
  'utils/validateProject.ts': 'checks a loaded file',
  'utils/loadChanges.ts': 'reports what loading changed in it',
  // every text in German and English (decision 0418): a room element holds texts and their translations
  'utils/texts.ts': 'lists the room elements among the objects that hold texts, for their translations; counts nothing of the room',
  'store/textActions.ts': 'finds and writes the texts of one room element and their translations (decision 0422); counts nothing of the room',
  'store/useProjectStore.ts': 'its store actions',
  'hooks/useRoomWords.ts': 'words for it in the window',
  'components/views3d/RoomGeometry3D.tsx': 'draws it',
  'components/views3d/realistic/RealisticScene.tsx': 'hands it to the realistic look\'s room (spec 12); counts nothing',
  'components/views3d/realistic/RealisticRoom.tsx': 'draws it as a room in the realistic look: closed walls and floor, simple bodies (decision 0372); counts nothing',
  'utils/roomDrawing.ts': 'what the views draw of it: a wall or floor whose extent is open past the model, an element whose size is open flat where known (decision 0255); counts nothing',
  'components/views3d/RoomFindings3D.tsx': 'draws what the check finds',
  'components/views3d/RoomGap3D.tsx': 'draws the gap of the selected part to the walls',
  'components/overlays/RoomHudPill.tsx': 'its switch and its findings in the HUD',
  'components/overlays/RoomPartSection.tsx': 'the room for the selected part, in the properties card',
  'components/overlays/CutoutPurposeFields.tsx': 'the room element a cutout frees',
  'components/panels/RoomPanel.tsx': 'the room list',
  'components/release/ReleasePanel.tsx': 'the release gate says that there is no room to check rather than count 0 room findings (decision 0273); counts nothing of the room',
  'utils/roomSummary.ts': 'the room list\'s first line: how many of the room check\'s findings are conflicts, within a tolerance, unknown (decision 0282); counts nothing of the room',
  'components/room/RoomElementEditor.tsx': 'edits one room element in the window',
  'components/room/RoomImport.tsx': 'reads a room from a JSON description in the window',
  'utils/roomImport.ts': 'reads a room description as a file is read, for the window and the headless path',
  'components/panels/WallFixingForm.tsx': 'offers the walls a wall fixing can name and takes the side from the wall it names (decision 0091); counts nothing of the room',
  // the cut list and the DXF as documents, for the panels and a script (they used to be built in CuttingList.tsx and ShopDrawingsPanel.tsx)
  'utils/cutListDocument.ts': 'the cut list prints what a cutout is for (roomText cutoutPurposeText); counts nothing of the room',
  'utils/dxfDocument.ts': 'the DXF writes what a cutout is for (roomText cutoutPurposeText); counts nothing of the room',
  'design/designRefs.ts': 'a design entry may point at a room element by its id: whether it is there, and a fingerprint of it (spec 06)',
  'utils/binderDrawings.ts': 'the part drawings of the shop drawings and the binder print what a cutout is for (roomText cutoutPurposeText); counts nothing of the room',
  'utils/binder.ts': 'the cut list of the binder prints what a cutout is for (roomText cutoutPurposeText); counts nothing of the room',
  // the plan set shows the room as reference behind and beside the parts (decision 0201)
  'utils/planSetRoom.ts': 'what of the room a plan sheet shows, and the dimensions from the room corner; reference geometry, counts nothing',
  'utils/planSet.ts': 'draws the room on the plan sheets and dimensions from it; the parts, their chains and the scale of a project without a room are unchanged',
  'utils/planSetLog.ts': 'a hash of the room the sheets showed, so the next set says "room changed"; not in the model fingerprint',
  // the door a script and the assistant change the design through (spec 11): the room's own actions among them
  'store/projectActions.ts': 'the ids a request names for new room elements (setRoom, setRoomElement), checked against those the room has; counts nothing',
  'assistant/readings.ts': 'the assistant\'s reading tools say the room\'s elements with how each value is known, and what the room check finds; counts nothing of the room',
  'assistant/context.ts': 'the outline the assistant is told says how many elements the room has, or that there is none; counts nothing of the room',
  'assistant/explain.ts': 'a finding of the room check explained: the check\'s own result and the element\'s values with how each is known; counts nothing of the room',
  'assistant/picture.ts': 'a picture of the model says in words whether the room is drawn in it; counts nothing of the room',
  // every text the assistant is told in the window's language (spec 13, decision 0440)
  'assistant/toldTexts.ts': 'the room\'s element names said in the window\'s language for the room\'s sentences the assistant is told; counts nothing of the room',
  // a measurement the person gives (spec 11 part 7, decision 0366)
  'assistant/build.ts': 'proposes a value of a room element as the person measured it, through the store\'s own action; counts nothing of the room'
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
    'utils/costExport.ts', 'services/boring-calc.ts', 'utils/assemblySteps.ts', 'utils/usage.ts', 'utils/barCutting.ts', 'services/chat.ts',
    // the outputs of specs 04, 05 and 08
    'utils/orderList.ts', 'utils/drawerBox.ts', 'utils/drawerTravel.ts', 'utils/drillings.ts', 'utils/drillingReach.ts', 'utils/machining.ts',
    'utils/machiningOutput.ts', 'utils/dxf.ts']) {
    assert.ok(!readers.includes(rel), `${rel} reads the room`)
  }
})

test('the guard sees a read of the room', () => {
  for (const line of ['const r = project.room', 'p.room?.elements', "import { roomReport } from '../utils/roomChecks'", 's.project.room'])
    assert.ok(READS_ROOM.test(line), line)
  for (const line of ['u.room', "t('cutout.room.x')", 'axis.room === "z"'])
    assert.ok(!READS_ROOM.test(line), line)
})
