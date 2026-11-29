// A01 of docs/specs/ready-for-use.md: an existing project file opens, can be edited, saves and reopens without
// unintended change. Through the store and the one serialisation of the window and the scripts
// (store loadProject, src/shared/projectFile.ts projectFileContent). Known answers, on the bundled sample and an invented
// shelf unit "Musterregal" with a room, a release, a key dimension, machining, cutouts, hardware, a wall fixing, a
// finish, an installation, a stock form and a field this version does not know:
//  - open, save, reopen: nothing reported, the same project, the same bytes on a second save;
//  - one edit: the reopened file differs in exactly that edit (and the time of the change);
//  - a file without part numbers or format (an older build's, a script's): it opens unchanged and saved-free; the first
//    save adds only the part numbers (with the assembly's last number given) and the format, both intended (decisions
//    0003, 0170), and reopened it is the same
//    project with the same labels.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { app } from '../../scripts/lib/app.mjs'

const { useProjectStore, isProjectDirty } = await app('renderer/src/store/useProjectStore.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { describeDifferences, describeLoadChanges } = await app('renderer/src/utils/loadChanges.ts')
const { partLabels } = await app('renderer/src/utils/partLabel.ts')
const { projectFileContent } = await app('shared/projectFile.ts')

const store = useProjectStore.getState
const board = (id, name, w, h, d, pos, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
const musterregal = () => ({
  formatVersion: 2, id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  parameters: { H: 720 }, materialPrices: { spanplatte: 12 }, materialStock: { granit: [{ kind: 'supplierCut', supplier: 'Steinmetz' }] },
  roleFinishes: { visible: { kind: 'lacquered' } },
  room: { elements: [{ id: 'w', kind: 'wall', name: 'Wand hinten', facing: '+z', position: { x: { value: -100, status: 'measured' }, y: { value: 0, status: 'measured' }, z: { value: -100, status: 'measured' } },
    width: { value: 3000, status: 'measured' }, height: { value: 2500, status: 'estimated' }, depth: { value: 100, status: 'assumed' } }] },
  keyDimensions: [{ id: 'k1', name: 'Lichte Höhe', a: { boardId: 'bo', face: '+y' }, b: { boardId: 'sl', face: '+y' }, target: 701, minus: 1, plus: 1 }],
  assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['sl', 'sr', 'bo'] }],
  assemblies: [{ id: 'regal', name: 'Regal', shortName: 'Regal', visible: true, front: '+z', boards: [
    board('sl', 'Seite links', 19, 720, 400, [0, 0, 0], { partNo: 1, heightFormula: 'H', grainDirection: 'height', wallFixings: [{ id: 'wf', kind: 'hanger', side: 'back', quantity: 2, capacityKg: 40 }] }),
    board('sr', 'Seite rechts', 19, 720, 400, [581, 0, 0], { partNo: 2, heightFormula: 'H', edgeBanding: { e2: true, thickness: 1 } }),
    board('bo', 'Boden', 562, 19, 400, [19, 0, 0], { partNo: 3, cutouts: [{ id: 'c1', shape: 'circle', x: 50, z: 50, width: 30, depth: 30, purpose: 'Kabel' }],
      machining: [{ id: 'g1', kind: 'groove', edge: 'e1', face: 'max', offset: 10, width: 8, depth: 6 }], kante: 'gefast' }),
    board('tu', 'Tür', 600, 720, 19, [0, 0, 400], { partNo: 4, role: 'visible', hardware: [{ hardwareId: 'blum-clip-top-110', quantity: 2, edge: 'e3' }], finish: { kind: 'oiled' } }),
    board('pl', 'Abdeckplatte', 600, 30, 420, [0, 720, 0], { partNo: 5, materialId: 'granit', origin: 'supplier' }),
    board('ge', 'Kühlgerät', 560, 700, 380, [700, 0, 0], { partNo: 6, role: 'appliance', materialId: 'stahl', weightKg: 40, installation: { source: 'Anleitung S. 3', niche: { width: { min: 560, max: 570 } } } })
  ], joints: [
    { id: 'j1', type: 'screw', boardA: 'bo', boardB: 'sl', position: { x: 9, y: 9, z: 200 }, fastenFrom: 'b', fasteners: [{ id: 'f1', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] }
  ] }]
})

/** Open as the window does, save as it does, open the file again */
function roundTrip(raw) {
  const changes = store().loadProject(structuredClone(raw))
  const opened = store().project
  const text = projectFileContent(opened)
  const again = JSON.parse(text)
  const reopened = validateProject(structuredClone(again))
  return { changes, opened, text, again, reopened }
}

test('open, save, reopen: nothing reported, the same project, the same bytes', async () => {
  const sample = JSON.parse(await readFile(new URL('../../src/renderer/src/assets/sample-project.json', import.meta.url), 'utf8'))
  for (const raw of [musterregal(), sample]) {
    const { changes, opened, text, again, reopened } = roundTrip(raw)
    assert.deepEqual(changes.filter((c) => c.kind !== 'unknown'), [], raw.name)
    assert.equal(isProjectDirty(store()), false)
    assert.deepEqual(describeLoadChanges(again, reopened).filter((c) => c.kind !== 'unknown'), [], raw.name)
    assert.deepEqual(reopened, opened, raw.name)
    assert.equal(projectFileContent(reopened), text, `${raw.name}: a second save writes the same bytes`)
  }
  // the field this version does not know survives
  assert.equal(roundTrip(musterregal()).reopened.assemblies[0].boards[2].kante, 'gefast')
})

test('one edit: the reopened file differs in exactly that edit', () => {
  store().loadProject(musterregal())
  const before = store().project
  store().updateBoard('regal', 'bo', { width: 560 })
  const reopened = validateProject(JSON.parse(projectFileContent(store().project)))
  const diff = describeDifferences(before, reopened).filter((c) => c.field !== 'updatedAt')
  assert.deepEqual(diff.map((c) => [c.where, c.field, c.before, c.after]), [['Boden', 'width', 562, 560]])
})

test('a file without part numbers or format: opens unchanged; the first save adds only those, and reopens the same', () => {
  const raw = musterregal()
  delete raw.formatVersion
  for (const b of raw.assemblies[0].boards) delete b.partNo
  const changes = store().loadProject(structuredClone(raw))
  assert.deepEqual(changes.filter((c) => c.kind !== 'unknown'), [])
  assert.equal(isProjectDirty(store()), false, 'the numbers the load gives out make nothing unsaved')
  const labels = partLabels(store().project.assemblies)
  const written = JSON.parse(projectFileContent(store().project))
  // what the first save adds to the file: the format, a number per part and the assembly's last number given, nothing else
  const added = describeDifferences(written, raw).filter((c) => c.kind === 'removed').map((c) => `${c.where}:${c.field}`)
  assert.deepEqual(added.sort(), ['Abdeckplatte:partNo', 'Boden:partNo', 'Kühlgerät:partNo', 'Projekt:formatVersion', 'Regal:lastPartNo',
    'Seite links:partNo', 'Seite rechts:partNo', 'Tür:partNo'])
  assert.deepEqual(describeDifferences(raw, written).filter((c) => c.kind !== 'removed'), [], 'nothing else changed')
  const reopened = validateProject(structuredClone(written))
  assert.deepEqual(partLabels(reopened.assemblies), labels, 'the same labels')
  assert.deepEqual(reopened, store().project)
})
