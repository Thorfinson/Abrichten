// The shared state chip (components/ui/StateChip.tsx, utils/stateChipItems): one state, a count, a word, and the items it
// stands for, each once. Before, the cut list's "Prüfliste" and the order list's "Stand" repeated the same entry ids in
// every row, once per kind of "not OK yet" ("Nicht OK – ungeprüft: E15, E39 / Nicht OK – unsicher: E15, E39"), with
// duplicates and raw ids. Known answers on invented entries E1–E3 of a shelf "Musterregal":
//  - an entry named under two kinds is one item with both notes, counted once;
//  - an id is shown with its title where it is known, and alone where it is not;
//  - the chip takes the worst state of its items (a contradiction before an unknown), else the one it is given;
//  - what every row has in common is found once (and nothing for a single row);
//  - a part's note gives its requirements not met or unknown and its entries not OK yet, each with its state;
//  - the chip takes its colours from the palette only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { app } from '../../scripts/lib/app.mjs'

const { chipLines, chipState, sharedKeys, chipLineText, partNoteChipItems, NOT_OK_STATE } = await app('renderer/src/utils/stateChipItems.ts')

const titles = new Map([['E1', 'Fachboden mindestens 18 mm'], ['E2', 'Rückwand eingenutet']])
const titleOf = (id) => titles.get(id)

test('each item once, notes merged, ids with their titles', () => {
  const lines = chipLines([
    { id: 'E1', note: 'ungeprüft', state: 'unknown' }, { id: 'E2', note: 'ungeprüft', state: 'unknown' },
    { id: 'E1', note: 'unsicher', state: 'unknown' }, { id: 'E1', note: 'ungeprüft' }, { id: 'E3', note: 'veraltet', state: 'warning' },
    { text: 'nach Aufmaß' }, { text: 'nach Aufmaß' }
  ], titleOf)
  assert.deepEqual(lines.map(chipLineText), [
    'E1 Fachboden mindestens 18 mm – ungeprüft, unsicher',
    'E2 Rückwand eingenutet – ungeprüft',
    'E3 – veraltet',
    'nach Aufmaß'
  ])
  assert.equal(lines.length, 4)
  // without a title the id stands alone, never a raw slug in front of nothing
  assert.equal(chipLines([{ id: 'frage.musterregal' }])[0].label, 'frage.musterregal')
})

test('the worst state of the items, else the one given', () => {
  assert.equal(chipState(chipLines([{ id: 'E1', state: 'unknown' }, { id: 'E2', state: 'critical' }]), 'unknown'), 'critical')
  assert.equal(chipState(chipLines([{ id: 'E1', state: 'warning' }, { id: 'E1', state: 'critical' }]), 'unknown'), 'critical', 'the same item, the worse kept')
  assert.equal(chipState(chipLines([{ text: 'nach Aufmaß' }]), 'warning'), 'warning')
})

test('what every row has in common, once', () => {
  const a = chipLines([{ id: 'E1' }, { id: 'E2' }]), b = chipLines([{ id: 'E2' }, { id: 'E1' }, { id: 'E3' }]), c = chipLines([{ id: 'E1' }])
  assert.deepEqual([...sharedKeys([a, b, c])], ['E1'])
  assert.deepEqual([...sharedKeys([a])], [], 'one row has nothing in common with others')
  assert.deepEqual([...sharedKeys([a, []])], [], 'a row without items shares nothing')
})

test('a part\'s note: requirements not met or unknown, and the entries not OK yet, each with its state', () => {
  const note = {
    checks: [
      { entry: 'E1', text: 'E1 Fachboden mindestens 18 mm', result: 'notMet', resultText: 'nicht erfüllt (16 mm)' },
      { entry: 'E4', text: 'E4 …', result: 'met', resultText: 'erfüllt' },
      { entry: 'E5', text: 'E5 …', result: 'unknown', resultText: 'unbekannt' }
    ],
    notOk: [{ kind: 'unchecked', text: 'ungeprüft: E1, E2', ids: ['E1', 'E2'] }, { kind: 'contradictory', text: 'widersprüchlich: E3', ids: ['E3'] }]
  }
  const words = { unchecked: 'ungeprüft', uncertain: 'unsicher', outdated: 'veraltet', contradictory: 'widersprüchlich' }
  const lines = chipLines(partNoteChipItems(note, (k) => words[k]), titleOf)
  assert.deepEqual(lines.map((l) => [l.key, l.note, l.state]), [
    ['E1', 'nicht erfüllt (16 mm), ungeprüft', 'critical'], ['E5', 'unbekannt', 'unknown'], ['E2', 'ungeprüft', 'unknown'], ['E3', 'widersprüchlich', 'critical']
  ])
  assert.deepEqual(partNoteChipItems(undefined, (k) => k), [])
  // never ok: a kind of "not OK yet" is never the ok state
  for (const s of Object.values(NOT_OK_STATE)) assert.notEqual(s, 'ok')
})

test('the chip takes its colours from the palette only', async () => {
  const text = await readFile(new URL('../../src/renderer/src/components/ui/StateChip.tsx', import.meta.url), 'utf8')
  assert.match(text, /STATE_CLASSES/)
  assert.doesNotMatch(text, /\b(?:text|bg|border)-(?:red|amber|violet|green|danger|accent|success)\b/)
})
