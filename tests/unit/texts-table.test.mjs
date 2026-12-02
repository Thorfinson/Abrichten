// A table of texts written elsewhere, taken through the app's own action (spec 13, design section 6; takeTextTable,
// store/textActions withTextTable): known answers on an invented kitchen unit "Musterküche", written in English, with a
// table of its German texts, as scripts/edit-project.mjs takes it:
//  - setTextLanguage then takeTextTable in one request; a row without an id is every text whose field holds `new`, a row
//    with kind/id/path that one text; `oldLang` overrides the table's language per row;
//  - a taken text is made against `new` (its hash), so one whose field moved on lands as older, and reads "not read by
//    a person" (the script's door); `old` equal to `new` is "the same in both languages";
//  - skipped: a text whose field is in the row's language already; not found: no text holds `new`; a material's name,
//    two fields of its own, is named and not written;
//  - the result lists every row with what it did; the same table again changes nothing and is refused with every row's
//    outcome; rows that do not read, and a project that states no language, are refused before anything is written;
//  - a person's table in the window is read.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { app, translator } from '../../scripts/lib/app.mjs'

const { editProject } = await import('../../scripts/edit-project.mjs')
const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { textHash, textState } = await app('renderer/src/utils/texts.ts')
const { materials } = await app('renderer/src/data/materials.ts')
const { projectFileContent } = await app('shared/projectFile.ts')

const t = await translator('de')
const sha = (b) => createHash('sha256').update(b).digest('hex')
const board = (id, name, extra = {}) => ({ id, name, width: 600, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', ...extra })
/** An invented kitchen unit, its texts in English; one part named in German, and saying so */
const musterkueche = (more = {}) => ({
  id: 'mk3', name: 'Sample kitchen', displayUnit: 'mm', language: 'en', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  customMaterials: [{ ...materials[0], id: 'eigen', name: 'Oak oiled', nameEn: 'Oak oiled' }],
  assemblies: [
    { id: 'unten', name: 'Base cabinet', shortName: 'Base', visible: true, boards: [
      board('sl', 'Side panel left', { partNo: 1 }),
      board('sr', 'Side panel right', { partNo: 2, position: { x: 582, y: 0, z: 0 } }),
      board('bo', 'Bottom', { partNo: 3, width: 564, height: 18, depth: 560, position: { x: 18, y: 0, z: 0 }, cutouts: [{ id: 'c1', x: 50, z: 50, width: 80, depth: 80, purpose: 'Socket' }] }),
      board('fr', 'Front', { partNo: 4, height: 700, position: { x: 0, y: 0, z: 560 } }),
      board('bl', 'Blende', { partNo: 5, height: 100, position: { x: 0, y: 700, z: 560 }, translations: { base: 'de' } })
    ], joints: [{ id: 'j1', type: 'screw', boardA: 'sl', boardB: 'bo', position: { x: 0, y: 0, z: 0 }, fasteners: [], note: 'pre-drill' }] },
    { id: 'oben', name: 'Wall cabinet', shortName: 'Wall', visible: true, boards: [board('sl2', 'Side panel left', { partNo: 1, position: { x: 0, y: 1500, z: 0 } })], joints: [] }
  ],
  ...more
})
/** The table of the old German texts (design section 6) */
const TABLE = [
  { old: 'Seitenwand links', new: 'Side panel left' },
  { kind: 'joint', id: 'j1', path: 'note', old: 'vorbohren', new: 'pre-drill' },
  { old: 'Front', new: 'Front' },
  { old: 'Front', new: 'Front', oldLang: 'en' },
  { old: 'Steckdose', new: 'Socket' },
  { old: 'Nirgends', new: 'Nowhere' },
  { old: 'Eiche geölt', new: 'Oak oiled' },
  { kind: 'board', id: 'bo', path: 'name', old: 'Boden', new: 'Floor' },
  { old: 'Blende', new: 'Blende' }
]

async function setup(t2, project = musterkueche()) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-table-'))
  t2.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterkueche.abrichten.json')
  await writeFile(file, projectFileContent(project))
  return { file, hash: sha(await readFile(file)) }
}
const boardOf = (p, id) => p.assemblies.flatMap((a) => a.boards).find((b) => b.id === id)

test('a table of old German texts comes in through the app\'s own commands, every row said', async (t2) => {
  const { file, hash } = await setup(t2)
  const r = await editProject(file, { expectedSha256: hash, actions: [
    { action: 'setTextLanguage', args: ['en'] },
    { action: 'takeTextTable', args: ['de', TABLE] }
  ] })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const rows = r.actions[1].returned
  // row 8 names a text whose field moved on since the table was made: taken, and said to be older (the one row rule of
  // both files, utils/texts takeTextRow, decision 0446)
  assert.deepEqual(rows.map((x) => [x.row, x.did]), [
    [1, 'taken'], [2, 'taken'], [3, 'same'], [4, 'skipped'], [5, 'taken'], [6, 'notFound'], [7, 'pair'], [8, 'older'], [9, 'skipped']
  ])
  // a row without an id is every text whose field holds `new`: both left sides
  assert.deepEqual(rows[0].texts, [{ kind: 'board', id: 'sl', path: 'name', did: 'taken' }, { kind: 'board', id: 'sl2', path: 'name', did: 'taken' }])
  assert.deepEqual(rows[4].texts, [{ kind: 'board', id: 'bo', path: 'cutouts[id:c1].purpose', did: 'taken' }])
  assert.deepEqual(rows[6].texts, [{ kind: 'material', id: 'eigen', path: 'name', did: 'pair' }])
  assert.deepEqual(r.translations, { unread: 6, text: t('texts.door.unread', { count: 6 }) })

  const p = JSON.parse(await readFile(file, 'utf8'))
  assert.equal(p.textLanguage, 'en')
  // made against `new`, written by the script and not read by a person
  assert.deepEqual(boardOf(p, 'sl').translations, { de: { name: { text: 'Seitenwand links', of: textHash('Side panel left'), unread: 'script' } } })
  assert.deepEqual(p.assemblies[0].joints[0].translations, { de: { note: { text: 'vorbohren', of: textHash('pre-drill'), unread: 'script' } } })
  assert.deepEqual(boardOf(p, 'fr').translations, { de: { name: { of: textHash('Front'), same: true, unread: 'script' } } })
  // the field moved on since the table was written ("Floor" became "Bottom"): the German lands as the older side
  assert.equal(boardOf(p, 'bo').translations.de.name.text, 'Boden')
  assert.equal(textState('board', boardOf(p, 'bo'), 'name', 'en'), 'translationOlder')
  // the German part keeps its field, and the material its two names
  assert.deepEqual(boardOf(p, 'bl').translations, { base: 'de' })
  assert.deepEqual([p.customMaterials[0].name, p.customMaterials[0].nameEn], ['Oak oiled', 'Oak oiled'])

  // the same table again changes nothing: refused, with what every row did
  const again = await editProject(file, { expectedSha256: sha(await readFile(file)), actions: [{ action: 'takeTextTable', args: ['de', TABLE] }] })
  assert.equal(again.ok, false)
  assert.equal(again.error.code, 'no-op')
  assert.equal(again.error.details.length, TABLE.length)
  assert.equal(again.error.details[0], t('texts.door.row', { row: 1, did: t('texts.door.did.unchanged') }))
})

test('a table is refused before anything is written: a project that states no language, rows that do not read', async (t2) => {
  const { file, hash } = await setup(t2)
  const before = await readFile(file)
  const unstated = await editProject(file, { expectedSha256: hash, actions: [{ action: 'takeTextTable', args: ['de', TABLE] }] })
  assert.equal(unstated.error.message, t('texts.door.unstated'))
  const rows = await editProject(file, { expectedSha256: hash, actions: [{ action: 'setTextLanguage', args: ['en'] }, { action: 'takeTextTable', args: ['de', [
    { old: 'a', new: 'b' }, { old: 'a' }, { old: 'a', new: 'b', kind: 'board', id: 'sl' }, { old: 'a', new: 'b', kind: 'project', id: 'x', path: 'name' }, { old: 'a', new: 'b', extra: 1 }, { old: 'a', new: 'b', oldLang: 'fr' }
  ]] }] })
  assert.equal(rows.error.code, 'invalid-request')
  assert.equal(rows.error.message, t('texts.door.rows', { where: t('texts.door.where', { n: 2, action: 'takeTextTable' }), rows: '2, 3, 4, 5, 6' }))
  assert.deepEqual(await readFile(file), before, 'the file is byte-identical')
})

test('a person\'s table in the window is read; a text a person translated already stays as the person left it', () => {
  const store = () => useProjectStore.getState()
  store().loadProject(musterkueche({ textLanguage: 'en' }))
  store().setTexts({ board: 'sr' }, 'de', { name: 'Rechte Seite' })
  const done = store().takeTextTable('de', [{ old: 'Seitenwand links', new: 'Side panel left' }, { old: 'Rechte Seite', new: 'Side panel right' }])
  assert.deepEqual(done.map((x) => x.did), ['taken', 'unchanged'])
  assert.deepEqual(boardOf(store().project, 'sl').translations, { de: { name: { text: 'Seitenwand links', of: textHash('Side panel left') } } })
  assert.deepEqual(boardOf(store().project, 'sr').translations, { de: { name: { text: 'Rechte Seite', of: textHash('Side panel right') } } })
})
