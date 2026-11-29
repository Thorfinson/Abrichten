// The modelling tools through scripts/edit-project.mjs (decisions 0150–0158): each is a store action on the fixed list,
// so a script makes the same change the window makes, through the same rules, and the result opens unchanged.
// Known answers on an invented shelf "Musterregal":
//  - a split, a notch and joints from contacts name the ids they create; the same request on the same file writes the
//    same bytes;
//  - a bulk edit by a plane, a grade, consumables, a compensation, a reason, a replacement and a cutout's place are
//    written, and opening the result changes nothing;
//  - a split the rules refuse (across the thickness) changes nothing and is refused as a no-op, the file byte-identical.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

const { editProject, ACTIONS } = await import('../../scripts/edit-project.mjs')
const { projectFileContent } = await import('../../src/shared/projectFile.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, isLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')

const sha = (b) => createHash('sha256').update(b).digest('hex')
const part = (id, w, h, d, x, y, z, partNo, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#D2B48C', partNo, ...extra })
const musterregal = () => ({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  customMaterials: [{ id: 'eigen', name: 'Eigen', nameEn: 'Own', category: 'panel', density: 600, eModul: 3000, bendingStrength: 12, defaultThickness: [18], color: '#aabbcc', grain: false }],
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
    part('links', 18, 720, 300, 0, 0, 0, 1),
    part('rechts', 18, 720, 300, 582, 0, 0, 2),
    part('fach', 564, 18, 300, 18, 300, 0, 3, { cutouts: [{ id: 'loch', x: 100, z: 100, width: 40, depth: 40 }] }),
    part('pfosten', 40, 720, 40, 300, 0, 120, 4, { materialId: 'eigen' })
  ], joints: [] }]
})

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-modelling-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, projectFileContent(musterregal()))
  return { file, hash: sha(await readFile(file)) }
}
const opensUnchanged = (text) => {
  const written = JSON.parse(text)
  return describeLoadChanges(written, validateProject(structuredClone(written))).filter(isLoadChange)
}

test('every modelling tool is on the fixed list', () => {
  for (const name of ['editByPlane', 'splitBoard', 'notchAround', 'addJoints', 'setMaterialReason', 'setMaterialGrade', 'setConsumables', 'setCompensation',
    'setCountingAssemblies', 'replaceMaterial', 'replaceHardware', 'updateCutout']) assert.ok(Object.hasOwn(ACTIONS, name), name)
})

test('split, notch and joints from contacts name their ids; the same request on the same file gives the same bytes', async (t) => {
  const request = (hash) => ({
    expectedSha256: hash, at: '2026-02-01T10:00:00.000Z', actions: [
      { action: 'splitBoard', id: 'fach-b', args: ['regal', 'fach', { axis: 'x', at: 300, gap: 0 }] },
      { action: 'notchAround', id: 'kerbe', args: ['regal', 'fach-b', 'pfosten', { clearance: 2, openTo: 'e2' }] },
      { action: 'addJoints', args: [[
        { id: 'j-links', type: 'screw', boardA: 'fach', boardB: 'links', position: { x: 9, y: 309, z: 150 }, fasteners: [] },
        { id: 'j-rechts', type: 'screw', boardA: 'fach-b', boardB: 'rechts', position: { x: 573, y: 309, z: 150 }, fasteners: [] }]] }
    ]
  })
  const one = await setup(t), two = await setup(t)
  const r1 = await editProject(one.file, request(one.hash))
  assert.equal(r1.ok, true, JSON.stringify(r1.error))
  assert.deepEqual(r1.actions.map((a) => a.returned), ['fach-b', 'kerbe', ['j-links', 'j-rechts']])
  const r2 = await editProject(two.file, request(two.hash))
  assert.equal(r2.ok, true)
  const [a, b] = await Promise.all([readFile(one.file, 'utf8'), readFile(two.file, 'utf8')])
  assert.equal(a, b, 'the same bytes')
  assert.deepEqual(opensUnchanged(a), [])
  const p = JSON.parse(a)
  const boards = Object.fromEntries(p.assemblies[0].boards.map((x) => [x.id, x]))
  assert.deepEqual([boards.fach.width, boards['fach-b'].width, boards['fach-b'].partNo], [282, 282, 5])
  assert.ok(boards['fach-b'].cutouts.some((c) => c.id === 'kerbe'))
})

test('the other tools are written, and the result opens unchanged', async (t) => {
  const { file, hash } = await setup(t)
  const actions = [
    { action: 'editByPlane', args: [{ axis: 'y', at: 700, by: 15 }] },
    { action: 'setMaterialGrade', args: ['fichte', { strengthClass: 'C16', source: 'Händler' }] },
    { action: 'setConsumables', args: [{ glueKgPerSqm: 0.2, piecesPerBox: 100 }] },
    { action: 'setCompensation', args: ['regal', 'links', { kind: 'shim', axis: 'y', plusMm: 5 }] },
    { action: 'setMaterialReason', args: ['regal', ['pfosten'], 'Stahlkern'] },
    { action: 'updateCutout', args: ['regal', 'fach', 'loch', { x: 120, uFrom: 'max' }] },
    { action: 'replaceMaterial', args: ['eigen', 'buche', true] }
  ]
  // a last action that changes nothing (the only assembly counts already): the request is refused as a whole
  const r = await editProject(file, { expectedSha256: hash, actions: [...actions, { action: 'setCountingAssemblies', args: [['regal']] }] })
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'no-op')
  const again = await editProject(file, { expectedSha256: hash, actions })
  assert.equal(again.ok, true, JSON.stringify(again.error))
  const text = await readFile(file, 'utf8')
  assert.deepEqual(opensUnchanged(text), [])
  const p = JSON.parse(text)
  const boards = Object.fromEntries(p.assemblies[0].boards.map((x) => [x.id, x]))
  assert.deepEqual([boards.links.height, boards.pfosten.materialId, p.customMaterials, p.materialGrades.fichte.strengthClass, p.consumables.piecesPerBox],
    [735, 'buche', [], 'C16', 100])
  assert.deepEqual(boards.fach.cutouts[0], { id: 'loch', x: 120, z: 100, width: 40, depth: 40, uFrom: 'max' })
})

test('a split the rules refuse changes nothing: refused, the file byte-identical', async (t) => {
  const { file, hash } = await setup(t)
  const before = await readFile(file)
  const r = await editProject(file, { expectedSha256: hash, actions: [{ action: 'splitBoard', args: ['regal', 'fach', { axis: 'y', at: 309 }] }] })
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'no-op')
  assert.deepEqual(await readFile(file), before)
})

// The change report of a run (result.changes). Before: it listed only what the file held before the run and holds
// differently after — a field set for the first time (a grade, a deflection limit, a compensation, the part a key
// dimension is taken up by) was no change, and a run that wrote exactly that reported 0 changes. Known answers: each of
// the four is one change of kind "added", named in the load report's words, and also in `added` as before; a run that
// is written never reports 0 changes.
test('a field set for the first time is a change in the report: a grade, a deflection limit, a compensation, compensatedBy', async (t) => {
  const { describeEdit } = await import('../../src/renderer/src/utils/loadChanges.ts')
  const cases = [
    [{ action: 'setMaterialGrade', args: ['fichte', { strengthClass: 'C24', source: 'Händler' }] }, /Sortierklasse des Werkstoffs.*ergänzt/],
    [{ action: 'updateBoard', args: ['regal', 'fach', { deflectionLimit: 'shelf' }] }, /^fach: .*ergänzt \(„shelf“\)$/],
    [{ action: 'setCompensation', args: ['regal', 'pfosten', { kind: 'foot', axis: 'y', plusMm: 15 }] }, /^pfosten: Ausgleich ergänzt/]
  ]
  for (const [action, words] of cases) {
    const { file, hash } = await setup(t)
    const r = await editProject(file, { expectedSha256: hash, actions: [action] })
    assert.equal(r.ok, true, JSON.stringify(r.error))
    assert.equal(r.changes.length, 1, `${action.action}: ${JSON.stringify(r.changes)}`)
    assert.equal(r.changes[0].kind, 'added')
    assert.match(r.changes[0].text, words)
    assert.equal(r.added.length, 1, 'and in the additions, as before')
  }
  // a key dimension that gets its compensating part: the dimension was there, the field is new
  const { file, hash } = await setup(t)
  const dim = { id: 'k1', name: 'Lichte Höhe', a: { boardId: 'fach', face: '+y' }, b: { boardId: 'links', face: '+y' }, target: 402, minus: 0, plus: 1 }
  const first = await editProject(file, { expectedSha256: hash, actions: [{ action: 'setKeyDimension', args: [dim] }] })
  assert.equal(first.ok, true, JSON.stringify(first.error))
  assert.deepEqual(first.changes.map((c) => c.kind), ['added'])
  const second = await editProject(file, { expectedSha256: first.sha256After, actions: [{ action: 'setKeyDimension', args: [{ ...dim, compensatedBy: 'pfosten' }] }] })
  assert.equal(second.ok, true, JSON.stringify(second.error))
  assert.deepEqual(second.changes.map((c) => c.text), ['Lichte Höhe: Ausgleich durch ergänzt („pfosten“)'])

  // the rule itself: whatever differs between two versions is at least one change, at any depth and in either direction
  const a = musterregal(), b = structuredClone(a)
  assert.deepEqual(describeEdit(a, b), [])
  b.assemblies[0].boards[2].cutouts[0].purpose = 'Kabel'
  b.materialGrades = { fichte: { strengthClass: 'C24' } }
  b.assemblies[0].boards.push(part('neu', 100, 18, 100, 0, 800, 0, 5))
  assert.deepEqual(describeEdit(a, b).map((c) => [c.kind, c.where, c.field]), [['added', 'fach', 'cutouts[0].purpose'], ['added', 'neu', 'boards[4]'], ['added', 'Projekt', 'materialGrades']])
  assert.deepEqual(describeEdit(b, a).map((c) => c.kind), ['removed', 'removed', 'removed'])
})
