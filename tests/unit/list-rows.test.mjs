// A row of a workshop list is one line (decision 0331): what its cells cannot hold is cut where it matters least, what
// every row shares is said once above the table, and the cutting list's filter for the parts with open design entries
// is a filter as the others — the print and the CSV say that the list is filtered, and without it they are what they
// were. Invented data: a shelf "Musterregal" with entries E1–E3.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { app, translator } from '../../scripts/lib/app.mjs'

const { lastPathSegment, nameEnds, entryCounts, worstOf, NAME_TAIL_MAX } = await app('renderer/src/utils/listRows.ts')
const { chipLines } = await app('renderer/src/utils/stateChipItems.ts')
const { cutList, cutListCsv, cutListPrintHtml, cutRowOpen, cutRowHasOpen, DEFAULT_CUT_LIST_VIEW } = await app('renderer/src/utils/cutListDocument.ts')
const { DEFAULT_BAR_SETTINGS } = await app('renderer/src/utils/barCutting.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const de = await translator('de')

test('an assembly is shown by the last name of its path', () => {
  assert.equal(lastPathSegment('Musterschrank › Gestell'), 'Gestell')
  assert.equal(lastPathSegment('Musterschrank › Gestell › Schublade oben'), 'Schublade oben')
  assert.equal(lastPathSegment('Musterregal'), 'Musterregal')
  assert.equal(lastPathSegment(''), '')
})

test('a long name keeps its end in view: head and tail are the name, the tail its last words', () => {
  for (const name of ['Musterseite, vorn, Fensterseite', 'Musterboden oben, hinten, B', 'Musterwand mit einem Wort Schubkastenführungsleiste', 'Musterseite links', '']) {
    const { head, tail } = nameEnds(name)
    assert.equal(head + tail, name, 'nothing lost, nothing added')
    assert.ok(tail.length <= NAME_TAIL_MAX)
  }
  // names that differ only at their end stay apart
  assert.equal(nameEnds('Musterseite, vorn, Fensterseite').tail, ' Fensterseite')
  assert.equal(nameEnds('Musterseite, vorn, Türseite').tail, ' Türseite')
  assert.equal(nameEnds('Musterboden oben, hinten, A').tail, ' hinten, A')
  assert.equal(nameEnds('Musterboden oben, hinten, B').tail, ' hinten, B')
  // a short name has no tail: it fits, or is cut at its end as any text
  assert.deepEqual(nameEnds('Musterseite links'), { head: 'Musterseite links', tail: '' })
  // a last word longer than the tail: its last characters
  assert.equal(nameEnds('Musterwand mit einem Wort Schubkastenführungsleiste').tail, 'führungsleiste')
})

test('the entries of the rows, each once, with the number of parts it stands on, the most first', () => {
  const titles = new Map([['E1', 'Alle Teile aus Multiplex'], ['E2', 'Boden mindestens 18 mm']])
  const row = (...items) => chipLines(items, (id) => titles.get(id))
  const counts = entryCounts([
    { lines: row({ id: 'E2', note: 'nicht erfüllt (16 mm)', state: 'critical' }, { id: 'E1', note: 'ungeprüft', state: 'unknown' }) },
    { lines: row({ id: 'E1', note: 'ungeprüft', state: 'unknown' }), parts: 3 },
    { lines: row({ id: 'E1', note: 'unsicher', state: 'unknown' }, { id: 'E3', note: 'veraltet', state: 'warning' }) },
    { lines: [] }
  ])
  assert.deepEqual(counts.map((c) => [c.line.key, c.parts, c.line.note, c.line.state]), [
    ['E1', 5, 'ungeprüft, unsicher', 'unknown'],
    ['E2', 1, 'nicht erfüllt (16 mm)', 'critical'],
    ['E3', 1, 'veraltet', 'warning']
  ])
  assert.equal(counts[0].line.label, 'E1 Alle Teile aus Multiplex')
  assert.deepEqual(entryCounts([]), [])
  assert.equal(worstOf(['unknown', undefined, 'critical', 'warning']), 'critical')
  assert.equal(worstOf([undefined]), undefined)
})

// a shelf of four parts; the design module names two of them: one with an entry not checked yet, one with a requirement met
const board = (id, name, y) => ({ id, name, width: 564, height: 18, depth: 280, position: { x: 18, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c' })
const project = {
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [board('b1', 'Musterboden 1', 0), board('b2', 'Musterboden 2', 100), board('b3', 'Musterboden 3', 200), board('b4', 'Musterboden 4', 300)] }]
}
const notes = { notes: new Map([
  ['b2', { checks: [], notOk: [{ kind: 'unchecked', text: 'ungeprüft: E1', ids: ['E1'] }] }],
  ['b3', { checks: [{ entry: 'E2', text: 'E2 Boden mindestens 18 mm', result: 'met', resultText: 'erfüllt (18 mm)' }], notOk: [] }]
]) }
const list = (view = {}) => cutList(project, { ...DEFAULT_CUT_LIST_VIEW, ...view }, DEFAULT_BAR_SETTINGS, de, 'de', notes)
const ctx = { t: de, lang: 'de', release: releaseMarkOf(project, de, 'de'), csvDelimiter: ';' }

test('the cutting list counts the parts with open design entries, and a requirement met is not open', () => {
  const all = list()
  assert.deepEqual(all.designOpen, { parts: 1, of: 4 })
  assert.deepEqual(all.sorted.map((r) => [r.name, cutRowHasOpen(r), cutRowOpen(r).map((i) => i.id)]), [
    ['Musterboden 1', false, []], ['Musterboden 2', true, ['E1']], ['Musterboden 3', false, []], ['Musterboden 4', false, []]
  ])
  // counted after the text filter, so the line above the table speaks of the rows the filter leaves
  assert.deepEqual(list({ filterText: 'Musterboden 3' }).designOpen, { parts: 0, of: 1 })
})

test('"only parts with open entries" is a filter as the others: fewer rows, the same count, and the paper says it', () => {
  const only = list({ filterOpen: true })
  assert.deepEqual(only.sorted.map((r) => r.name), ['Musterboden 2'])
  assert.deepEqual(only.designOpen, { parts: 1, of: 4 }, 'the line above the table says the same with the filter on')
  assert.equal(only.totalPieces, 1)
  assert.ok(only.scopeNotes.some((n) => n.includes('nur Teile mit offenen Einträgen') && n.includes('nicht alle Teile')), 'the scope note names the filter')
  assert.match(cutListCsv(project, only, ctx), /Gefiltert nach nur Teile mit offenen Einträgen/)
  assert.match(cutListPrintHtml(project, only, ctx), /Gefiltert nach nur Teile mit offenen Einträgen/)
})

test('without that filter the print and the CSV are what they were: every row, every column, no note of a filter', () => {
  const all = list()
  const csv = cutListCsv(project, all, ctx)
  assert.equal(csv, cutListCsv(project, list({ filterOpen: false }), ctx))
  assert.equal(cutListPrintHtml(project, all, ctx), cutListPrintHtml(project, list({ filterOpen: false }), ctx))
  assert.doesNotMatch(csv, /Gefiltert/)
  const [head, ...rows] = csv.split('\n')
  // the paper keeps the columns the screen folds into a line, a flag or a number: the assembly, the check list
  assert.equal(head, '"Nr.";"Baugruppe";"Name";"Material";"Länge (mm)";"Breite (mm)";"Dicke (mm)";"Faser";"Kantenband";"Prüfliste (Entwurf)"')
  assert.equal(rows.filter((r) => r.includes('"Musterboden ')).length, 4)
  assert.match(rows[1], /Nicht OK – ungeprüft: E1/)
  assert.match(rows[2], /☐ E2 Boden mindestens 18 mm – Modell: ✓ erfüllt \(18 mm\)/)
})
