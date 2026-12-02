// Guards the part reference (utils/partRef, components/ui/PartRef; decision 0322): a part named by the label the
// cutting list numbers it by, with its full name and cut size as the tooltip; a short name without the remarks in
// brackets, cut at a word; a list that shows up to five and folds the rest to "+N"; and that the chip depends on no
// workspace, so the findings and the workshop lists can use it. How it behaves in the window is held end to end
// (tests/e2e/262-step-panel-list.spec.ts).
// Invented data: a shelf "Musterregal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { app } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const { partRefs, partRefLabel, partRefTooltip, shortPartName, sortedPartIds, shownPartRefs, PART_REFS_SHOWN, SHORT_NAME_MAX } = await app('renderer/src/utils/partRef.ts')
const { partLabels } = await app('renderer/src/utils/partLabel.ts')
const { textsOf } = await app('renderer/src/utils/texts.ts')
/** The resolver of a project that states no language for its texts: every text as written (as before spec 13) */
const tx = textsOf({}, 'de')

const board = (id, name, partNo, [w, h, d] = [600, 18, 300]) => ({
  id, name, partNo, width: w, height: h, depth: d, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ccbb99'
})
const assemblies = () => [
  { id: 'a', name: 'Musterregal hoch', shortName: 'Regal', visible: true, joints: [], boards: [
    board('s1', 'Musterseite links', 2, [18, 720, 300]), board('s2', 'Musterseite rechts', 10, [18, 720, 300]), board('b', 'Musterboden (Eiche, E12)', 1)
  ] },
  { id: 'k', name: 'Mustersockel', visible: true, joints: [], boards: [board('l', 'Musterleiste', undefined, [564, 80, 18])] }
]

test('a part is referred to by the label the cutting list numbers it by', () => {
  const a = assemblies()
  assert.equal(partRefLabel(a, 's1', tx), 'Regal 2')
  assert.equal(partRefLabel(a, 's2', tx), 'Regal 10')
  // the same label every list has (utils/partLabel): the short word of the assembly, set or its first word
  for (const [id, label] of partLabels(a)) assert.equal(partRefLabel(a, id, tx), label)
  assert.equal(partRefLabel(a, 'l', tx), 'Mustersockel –', 'a part without a number yet says so')
  assert.equal(partRefLabel(a, 'weg', tx), undefined, 'an id that is no part has no label')
  const info = partRefs(a, tx).get('b')
  assert.deepEqual([info.label, info.name, info.title, info.assemblyId], ['Regal 1', 'Musterboden (Eiche, E12)', 'Regal 1 Musterboden (Eiche, E12)', 'a'])
  // worked out once per version of the parts
  assert.equal(partRefs(a, tx), partRefs(a, tx))
  assert.notEqual(partRefs(a, tx), partRefs(assemblies(), tx))
})

test('the tooltip is the full name with the cut size', () => {
  const a = assemblies()
  assert.equal(partRefTooltip(partRefs(a, tx).get('s1'), 'mm', 'de'), 'Regal 2 Musterseite links · 720 × 300 × 18 mm')
  assert.equal(partRefTooltip(partRefs(a, tx).get('b'), 'cm', 'en'), 'Regal 1 Musterboden (Eiche, E12) · 60 × 30 × 1.8 cm')
})

test('a short name drops the remarks in brackets and is cut at a word', () => {
  assert.equal(shortPartName('Musterboden (Eiche, E12)'), 'Musterboden')
  assert.equal(shortPartName('Musterprofil 50 × 50 × 3 mit Fuß (E32) hinten, Schenkel (gekürzt auf 54 (E76))'), 'Musterprofil 50 × 50 × 3 mit…')
  assert.equal(shortPartName('Musterleiste, vorn (F3)'), 'Musterleiste, vorn')
  assert.equal(shortPartName('(nur eine Bemerkung)'), '(nur eine Bemerkung)', 'a name that is only a remark stays')
  // never longer than the limit and its ellipsis, never cut inside a word where a word ends in reach
  const long = 'Musterseitenwand links außen oben hinten vorn unten'
  const short = shortPartName(long)
  assert.ok(short.length <= SHORT_NAME_MAX + 1 && short.endsWith('…'), short)
  assert.ok(long.startsWith(short.slice(0, -1)) && long[short.length - 1] === ' ', `cut at a word: ${short}`)
  assert.equal(shortPartName('Mustername', 4), 'Must…', 'one long word is cut where the room ends')
  assert.equal(shortPartName('Musterboden'), 'Musterboden')
})

test('a list shows its parts in the order of their labels, up to five, then "+N"', () => {
  const a = assemblies()
  assert.deepEqual(sortedPartIds(a, ['s2', 's1', 'b', 's1', 'weg']), ['b', 's1', 's2', 'weg'], 'by number ("Regal 2" before "Regal 10"), each once, what is no part last')
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
  assert.equal(PART_REFS_SHOWN, 5)
  assert.deepEqual(shownPartRefs(ids.slice(0, 5), false), { shown: ids.slice(0, 5), more: 0 })
  assert.deepEqual(shownPartRefs(ids, false), { shown: ids.slice(0, 5), more: 3 })
  assert.deepEqual(shownPartRefs(ids, true), { shown: ids, more: 0 }, 'unfolded: all of them')
  // "+1" would take the room of the one chip it hides
  assert.deepEqual(shownPartRefs(ids.slice(0, 6), false), { shown: ids.slice(0, 6), more: 0 })
  assert.deepEqual(shownPartRefs(ids.slice(0, 7), false), { shown: ids.slice(0, 5), more: 2 })
})

test('the chip depends on no workspace: nothing of the assembly workspace is imported', async () => {
  for (const file of ['components/ui/PartRef.tsx', 'utils/partRef.ts']) {
    const source = await readFile(srcPath(`../../src/renderer/src/${file}`, import.meta.url), 'utf8')
    const imports = [...source.matchAll(/from '([^']+)'/g)].map((m) => m[1])
    assert.ok(imports.length > 0, file)
    assert.deepEqual(imports.filter((i) => /assembly|montage|panels\//i.test(i)), [], `${file} imports from the assembly workspace`)
  }
  // a button whose accessible name is the part's full name, its tooltip the name with the cut size
  const chip = await readFile(srcPath('../../src/renderer/src/components/ui/PartRef.tsx', import.meta.url), 'utf8')
  assert.match(chip, /<button type="button"[^>]*\n?[^>]*aria-label=\{info\.title\}/)
  assert.match(chip, /title=\{partRefTooltip\(info, unit, i18n\.language\)\}/)
})
