// The fields that came with format 2 (decision 0170, utils/fileFormat FORMAT_FIELDS). Format 1 was frozen as the fields
// of waves 1 to 4; the same wave that named the format also added fields elsewhere: a part's deflection limit
// (decision 0163), its compensation (0153) and the reason for its other material (0152), the project's material grades
// (0154) and consumable rates (0155), and a step's picture view (0184). An app of format 1 knows none of them, so a
// copy for format 1 must leave each out and name it, and the frozen list must not have taken one in.
// Known answers, on an invented shelf unit "Musterregal" that sets every one of them:
//  - validated, the project keeps all six (the test is not about fields the loader drops);
//  - the copy for format 1 holds none of them and no format field, and names each with the part, the step or the
//    project it belongs to; nothing else is left out;
//  - the copy for format 2 leaves nothing out;
//  - the copy for format 1 opens here again with nothing to report;
//  - format 1's frozen list knows no field this app does not know, and none of the six.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../../scripts/lib/app.mjs'

const { validateProject, KNOWN_FIELDS } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await app('renderer/src/utils/loadChanges.ts')
const { FORMAT_FIELDS, projectForFormat } = await app('renderer/src/utils/fileFormat.ts')
const { FORMAT_VERSION } = await app('shared/projectFile.ts')

/** What came with format 2 besides the format field itself: kind of object and field */
const NEW_IN_FORMAT_2 = [
  ['board', 'deflectionLimit'], ['board', 'compensation'], ['board', 'materialReason'],
  ['project', 'materialGrades'], ['project', 'consumables'], ['step', 'view']
]

const board = (id, name, w, h, d, pos, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#d2b48c', ...extra })
const musterregal = () => validateProject({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  materialGrades: { fichte: { strengthClass: 'C24', source: 'visuell sortiert, Händler' } },
  consumables: { glueKgPerSqm: 0.2, piecesPerBox: 100 },
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
    board('fuss', 'Stellfuß', 40, 100, 40, [0, 0, 0], { compensation: { kind: 'foot', axis: 'y', minusMm: 10, plusMm: 15 } }),
    board('seite', 'Seite links', 19, 720, 400, [0, 100, 0], { role: 'carcass', materialReason: 'Sichtseite am Ende' }),
    board('boden', 'Fachboden', 562, 19, 400, [19, 400, 0], { deflectionLimit: 'shelf' })
  ], joints: [] }],
  assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['fuss', 'seite', 'boden'], view: { from: { x: -1, y: 0.8, z: 1.35 }, frame: 'step' } }]
})

test('the project keeps every field that came with format 2', () => {
  const p = musterregal()
  const [fuss, seite, boden] = p.assemblies[0].boards
  assert.deepEqual(fuss.compensation, { kind: 'foot', axis: 'y', minusMm: 10, plusMm: 15 })
  assert.equal(seite.materialReason, 'Sichtseite am Ende')
  assert.equal(boden.deflectionLimit, 'shelf')
  assert.deepEqual(p.materialGrades, { fichte: { strengthClass: 'C24', source: 'visuell sortiert, Händler' } })
  assert.deepEqual(p.consumables, { glueKgPerSqm: 0.2, piecesPerBox: 100 })
  assert.deepEqual(p.assemblySteps[0].view, { from: { x: -1, y: 0.8, z: 1.35 }, frame: 'step' })
  for (const [kind, field] of NEW_IN_FORMAT_2) assert.ok(KNOWN_FIELDS[kind].has(field), `${kind}.${field} is a field this app knows`)
})

test('a copy for format 1 leaves each of them out and names it, and nothing else', () => {
  const out = projectForFormat(musterregal(), 1)
  const file = JSON.parse(out.content)
  assert.equal('formatVersion' in file, false)
  assert.equal('materialGrades' in file, false)
  assert.equal('consumables' in file, false)
  const [fuss, seite, boden] = file.assemblies[0].boards
  assert.equal('compensation' in fuss, false)
  assert.equal('materialReason' in seite, false)
  assert.equal('deflectionLimit' in boden, false)
  assert.equal('view' in file.assemblySteps[0], false)
  // each named once, with where it belongs
  assert.deepEqual(out.leftOut.map((f) => [f.where, f.path]).sort((a, b) => a[1].localeCompare(b[1])), [
    ['Stellfuß', 'assemblies[0].boards[0].compensation'],
    ['Seite links', 'assemblies[0].boards[1].materialReason'],
    ['Fachboden', 'assemblies[0].boards[2].deflectionLimit'],
    ['Projekt', 'assemblySteps[0].view'],
    ['Projekt', 'consumables'],
    ['Projekt', 'materialGrades']
  ])
  assert.deepEqual(out.kept, [])
  // what format 1 knows stays: the parts, their role, the step with its parts
  assert.equal(seite.role, 'carcass')
  assert.deepEqual(file.assemblySteps[0].boardIds, ['fuss', 'seite', 'boden'])
  // the values left out are handed back, so the caller can say what is lost
  assert.equal(out.leftOut.find((f) => f.field === 'deflectionLimit').value, 'shelf')
})

test('a copy for this app\'s own format leaves nothing out; the copy for format 1 opens here with nothing to report', () => {
  const p = musterregal()
  const own = projectForFormat(p, FORMAT_VERSION)
  assert.deepEqual(own.leftOut, [])
  assert.equal(JSON.parse(own.content).assemblies[0].boards[2].deflectionLimit, 'shelf')
  const back = JSON.parse(projectForFormat(p, 1).content)
  const loaded = validateProject(structuredClone(back))
  assert.deepEqual(describeLoadChanges(back, loaded), [])
  assert.equal(loaded.assemblies[0].boards[2].deflectionLimit, undefined, 'the older app\'s file has the general limit again')
})

test('format 1\'s frozen list holds none of them, and no field this app does not know', () => {
  for (const [kind, field] of NEW_IN_FORMAT_2) {
    assert.ok(!(FORMAT_FIELDS[1][kind] ?? []).includes(field), `${kind}.${field} came with format 2: not in format 1's list`)
  }
  // the kinds of object that came with them are no kinds of format 1
  for (const kind of ['compensation', 'consumables', 'stepView']) {
    assert.ok(KNOWN_FIELDS[kind], `${kind} is a kind of object this app knows`)
    assert.equal(FORMAT_FIELDS[1][kind], undefined, `${kind} is no kind of format 1`)
  }
  // a frozen list is never ahead of the app: every field of format 1 is still known (none renamed away unseen)
  for (const [kind, fields] of Object.entries(FORMAT_FIELDS[1])) {
    assert.ok(KNOWN_FIELDS[kind], `kind ${kind}`)
    for (const f of fields) assert.ok(KNOWN_FIELDS[kind].has(f), `${kind}.${f}`)
  }
  // what the app knows beyond format 1 holds the format field and each of them (a field added later is format 2 by
  // itself, decision 0170: no list to keep up)
  const added = Object.entries(KNOWN_FIELDS).filter(([kind]) => FORMAT_FIELDS[1][kind])
    .flatMap(([kind, fields]) => [...fields].filter((f) => !FORMAT_FIELDS[1][kind].includes(f)).map((f) => `${kind}.${f}`))
  for (const name of ['project.formatVersion', ...NEW_IN_FORMAT_2.map(([k, f]) => `${k}.${f}`)]) assert.ok(added.includes(name), name)
})
