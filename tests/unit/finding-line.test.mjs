// Guards a finding as one line (utils/findingLine.ts, decision 0334). A check writes its finding as a sentence with the
// full names of its parts; a row of the list showed that sentence whole, so a finding took five to eight lines in the
// manufacturing workspace's column. For a row, the parts the sentence names become references by their number (chips
// in the window), the part a row or its group names already is not said again, and the finding itself is not touched:
// its text stays the check's own words. Known answers on an invented shelf "Musterregal":
//  - a sentence that starts with its part and a colon is about that part: the part stands before the sentence, its
//    name and the colon go; under that part's own row the part is not named again;
//  - every part the sentence names is a reference where its name stood; the longest name first, never inside a word;
//  - at most three references: a further name is the part's label as text, and the parts the sentence does not name
//    come before it while there is room, the rest counted;
//  - a finding without parts, and a part that is no longer in the project, are left as they are.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../../scripts/lib/app.mjs'

const { findingLine, lineWords, LINE_CHIPS } = await app('renderer/src/utils/findingLine.ts')

/** Invented parts: id → the name the checks write (label and name) and the label */
const PARTS = {
  s1: { label: 'Regal 2', title: 'Regal 2 Musterseite links' },
  s2: { label: 'Regal 10', title: 'Regal 10 Musterseite rechts' },
  b: { label: 'Regal 1', title: 'Regal 1 Musterboden (Eiche, E12)' },
  f: { label: 'Regal 4', title: 'Regal 4 Musterfach' },
  r: { label: 'Regal 5', title: 'Regal 5 Musterrückwand' },
  l1: { label: 'Mustersockel –', title: 'Mustersockel – Musterleiste' },
  l2: { label: 'Mustersockel –', title: 'Mustersockel – Musterleiste vorn' }
}
const partOf = (id) => PARTS[id]
const finding = (text, partIds) => ({ text, partIds })
const P = (id) => ({ part: id })

test('a sentence about a part: the part before the sentence, name and colon gone; under the part\'s own row the part is not named again', () => {
  const f = finding('Regal 2 Musterseite links: nicht geprüft · das Material hat keine Biegefestigkeit', ['s1'])
  const line = findingLine(f, partOf)
  assert.deepEqual(line, { lead: ['s1'], segments: ['nicht geprüft · das Material hat keine Biegefestigkeit'], more: 0 })
  assert.equal(lineWords(line, partOf), 'Regal 2 nicht geprüft · das Material hat keine Biegefestigkeit')
  // under the row of the part (a part with several findings)
  assert.deepEqual(findingLine(f, partOf, { under: 's1' }), { lead: [], segments: ['nicht geprüft · das Material hat keine Biegefestigkeit'], more: 0 })
  // the finding is not touched
  assert.equal(f.text, 'Regal 2 Musterseite links: nicht geprüft · das Material hat keine Biegefestigkeit')
  // a part that only starts the sentence, without a colon, stays where it is — also under its own row
  const g = finding('Regal 2 Musterseite links sieht aus wie eine Blende, und Regal 1 Musterboden (Eiche, E12) liegt darauf', ['s1', 'b'])
  assert.deepEqual(findingLine(g, partOf, { under: 's1' }).segments, [P('s1'), ' sieht aus wie eine Blende, und ', P('b'), ' liegt darauf'])
})

test('every part the sentence names is a reference where its name stood', () => {
  const f = finding('Holzschraube durch Regal 2 Musterseite links: Regal 1 Musterboden (Eiche, E12) (Schritt 3) ist im Weg (1 Stück)', ['s1', 'b'])
  const line = findingLine(f, partOf)
  assert.deepEqual(line.segments, ['Holzschraube durch ', P('s1'), ': ', P('b'), ' (Schritt 3) ist im Weg (1 Stück)'])
  assert.deepEqual([line.lead, line.more], [[], 0])
  assert.equal(lineWords(line, partOf), 'Holzschraube durch Regal 2: Regal 1 (Schritt 3) ist im Weg (1 Stück)')
  // filed under the part the fastener goes through: the sentence does not start with it, so it stays in the sentence
  assert.deepEqual(findingLine(f, partOf, { under: 's1' }).segments, line.segments)
  // a part named twice is a reference twice, within the three a line has
  const twice = finding('Regal 4 Musterfach: liegt auf Regal 2 Musterseite links, Regal 4 Musterfach trägt nichts', ['f', 's1'])
  assert.deepEqual(findingLine(twice, partOf), { lead: ['f'], segments: ['liegt auf ', P('s1'), ', ', P('f'), ' trägt nichts'], more: 0 })
})

test('the longest name first, and a name only where it stands as a whole', () => {
  // two parts without a number yet, one's name the start of the other's
  const f = finding('Mustersockel – Musterleiste vorn: stößt an Mustersockel – Musterleiste', ['l1', 'l2'])
  assert.deepEqual(findingLine(f, partOf), { lead: ['l2'], segments: ['stößt an ', P('l1')], more: 0 })
  // "Regal 1 …" is not found inside "Regal 10 …", nor a name inside a longer word
  const g = finding('Regal 10 Musterseite rechts: trägt Regal 4 Musterfachboden', ['s2', 'f'])
  assert.deepEqual(findingLine(g, partOf), { lead: ['s2', 'f'], segments: ['trägt Regal 4 Musterfachboden'], more: 0 })
})

test('at most three references; the parts the sentence does not name come before it, the rest are counted', () => {
  assert.equal(LINE_CHIPS, 3)
  const all = ['s1', 's2', 'b', 'f', 'r']
  const names = all.map((id) => PARTS[id].title).join(', ')
  const listed = findingLine(finding(`In diesem Schritt nicht geprüft: ${names}`, all), partOf)
  assert.deepEqual(listed.segments, ['In diesem Schritt nicht geprüft: ', P('s1'), ', ', P('s2'), ', ', P('b'), ', Regal 4, Regal 5'])
  assert.deepEqual([listed.lead, listed.more], [[], 0])
  // an entry concerns five parts and names none
  const entry = findingLine(finding('E1: Fronten aus Birke, geölt – nie gegen das Modell geprüft', all), partOf)
  assert.deepEqual(entry, { lead: ['s1', 's2', 'b'], segments: ['E1: Fronten aus Birke, geölt – nie gegen das Modell geprüft'], more: 2 })
  assert.equal(lineWords(entry, partOf), 'Regal 2 Regal 10 Regal 1 +2 E1: Fronten aus Birke, geölt – nie gegen das Modell geprüft')
  // one named, the others not: the named one where it stands, two of the others before the sentence
  const mixed = findingLine(finding('K3 Nischenbreite: zwischen Regal 2 Musterseite links und der Wand', all), partOf)
  assert.deepEqual(mixed, { lead: ['s2', 'b'], segments: ['K3 Nischenbreite: zwischen ', P('s1'), ' und der Wand'], more: 2 })
  // a line with room for one reference only
  assert.deepEqual(findingLine(finding(`Kollision: ${PARTS.s1.title} und ${PARTS.b.title}`, ['s1', 'b']), partOf, { chips: 1 }).segments, ['Kollision: ', P('s1'), ' und Regal 1'])
})

test('a finding without parts, and a part that is no longer in the project, are left as they are', () => {
  assert.deepEqual(findingLine(finding('Entwurf – nicht freigegeben', []), partOf), { lead: [], segments: ['Entwurf – nicht freigegeben'], more: 0 })
  // the id of a part that is gone is shown as what it is (the chip says so), and its name is not looked for
  const gone = findingLine(finding('weg: ohne Auflager', ['weg']), partOf)
  assert.deepEqual(gone, { lead: ['weg'], segments: ['weg: ohne Auflager'], more: 0 })
  assert.equal(lineWords(gone, partOf), 'weg weg: ohne Auflager')
  // the same part twice among the finding's parts counts once
  assert.deepEqual(findingLine(finding('ohne Namen', ['s1', 's1']), partOf).lead, ['s1'])
})
