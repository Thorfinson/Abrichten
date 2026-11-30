// Guards that a size written into a part's name is one word wherever a name is shortened (utils/nameWords): in the
// title of a suggested step that says what the names of its parts share (utils/assemblySteps, SuggestedDraft.which)
// and in the short name of a row (utils/partRef shortPartName). Before, a title ended inside a size — "Sockel:
// Stellfuß 60 ×" — and so did a short name. Invented names; the frame "Musterregal" (tests/e2e/step-order-fixture.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

globalThis.performance ??= { now: () => Date.now() }
const { nameWords, sharedName, cutAtWord } = await app('renderer/src/utils/nameWords.ts')
const { shortPartName, SHORT_NAME_MAX } = await app('renderer/src/utils/partRef.ts')
const { suggestSteps, suggestOrder, stepTitleWith } = await app('renderer/src/utils/assemblySteps.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { musterregal } = await import('../e2e/step-order-fixture.ts')
const de = await translator('de')

/** A cut inside a size: a number and a multiplication sign with nothing after it */
const HALF_A_SIZE = /\d\s*[×xX]\s*(…|$)/

test('a size is one word: two or three numbers, with or without units, with × or x, with or without spaces', () => {
  assert.deepEqual(nameWords('Musterlatte 48 × 24 links'), ['Musterlatte', '48 × 24', 'links'])
  assert.deepEqual(nameWords('Musterlatte 48 × 24 × 1200 mm'), ['Musterlatte', '48 × 24 × 1200 mm'])
  assert.deepEqual(nameWords('Musterlatte 48x24x1200mm hinten'), ['Musterlatte', '48x24x1200mm', 'hinten'])
  assert.deepEqual(nameWords('Musterlatte 48 x 24 hinten'), ['Musterlatte', '48 x 24', 'hinten'])
  assert.deepEqual(nameWords('Musterleiste 4,8 × 2,4 cm'), ['Musterleiste', '4,8 × 2,4 cm'])
  assert.deepEqual(nameWords('Musterleiste 2 in × 4 in oben'), ['Musterleiste', '2 in × 4 in', 'oben'])
  assert.deepEqual(nameWords('Musterbrett 1.5 × 3.5"'), ['Musterbrett', '1.5 × 3.5"'])
  // what is written onto a size stays on it: brackets, a comma
  assert.deepEqual(nameWords('Musterleiste (48 × 24 mm), oben'), ['Musterleiste', '(48 × 24 mm),', 'oben'])
  // a unit is a word of its own, never the first letters of one
  assert.deepEqual(nameWords('Musterplatte 18 × 400 mittel'), ['Musterplatte', '18 × 400', 'mittel'])
  assert.deepEqual(nameWords('Musterplatte 18 × 400 innen'), ['Musterplatte', '18 × 400', 'innen'])
  // no size: a number alone, a count before a word, a sign without a number after it
  assert.deepEqual(nameWords('Musterboden 3 links'), ['Musterboden', '3', 'links'])
  assert.deepEqual(nameWords('2 x Musterlatte'), ['2', 'x', 'Musterlatte'])
  assert.deepEqual(nameWords('  Musterseite   links '), ['Musterseite', 'links'])
  assert.deepEqual(nameWords(''), [])
})

test('what names share is whole words: a size is shared whole or not at all', () => {
  // the sizes differ after their first number: before, the shared words ended in "48 ×"
  assert.equal(sharedName(['Musterlatte 48 × 24 links', 'Musterlatte 48 × 68 rechts']), 'Musterlatte')
  assert.equal(sharedName(['Musterlatte 48 × 24 × 900', 'Musterlatte 48 × 24 × 1200']), 'Musterlatte')
  // the same size: kept whole, with its unit
  assert.equal(sharedName(['Musterlatte 48 × 24 mm links', 'Musterlatte 48 × 24 mm rechts']), 'Musterlatte 48 × 24 mm')
  assert.equal(sharedName(['Musterlatte 48 × 24 mm', 'Musterlatte 48 × 24 mm']), 'Musterlatte 48 × 24 mm')
  // as before: the first words, without the comma or dash they end in; nothing shared: nothing
  assert.equal(sharedName(['Musterseite, links', 'Musterseite, rechts']), 'Musterseite')
  assert.equal(sharedName(['Stellfuß', 'Stellfuß']), 'Stellfuß')
  assert.equal(sharedName(['Musterboden', 'Musterseite']), '')
  assert.equal(sharedName([]), '')
})

test('a short name is never cut inside a size: the size stays whole or is left out whole', () => {
  // the size would cross the limit: left out whole. Before: "Musterquerlatte hinten 48 ×…"
  assert.equal(shortPartName('Musterquerlatte hinten 48 × 24 mm'), 'Musterquerlatte hinten…')
  assert.equal(shortPartName('Musterlatte oben 48 × 24 × 1200 mm'), 'Musterlatte oben…')
  // the size fits: kept whole
  assert.equal(shortPartName('Musterlatte 48 × 24 mm hinten links unten'), 'Musterlatte 48 × 24 mm…')
  assert.equal(shortPartName('Musterlatte 48 × 24 mm'), 'Musterlatte 48 × 24 mm')
  // a name that begins with its size keeps it; a long size after one short word is left out, not cut
  assert.equal(shortPartName('48 × 24 × 1200 mm Musterlatte hinten links'), '48 × 24 × 1200 mm…')
  assert.equal(shortPartName('Lang 1200,5 mm × 480,5 mm × 240,5 mm'), 'Lang…')
  // as before where there is no size: at a word, or at the limit where a word is longer than half the room
  assert.equal(shortPartName('Musterseitenwand links hinten unten am Sockel'), 'Musterseitenwand links…')
  assert.equal(shortPartName('Musterseitenwandverbindungsleiste hinten'), `${'Musterseitenwandverbindungsleiste hinten'.slice(0, SHORT_NAME_MAX)}…`)
  assert.equal(shortPartName('Musterboden (gekürzt auf 48 × 24)'), 'Musterboden')
  for (const name of ['Musterquerlatte hinten 48 × 24 mm', 'Musterlatte oben 48 × 24 × 1200 mm', 'Musterlatte vorn links 48x24x1200', 'Musterlatte unten rechts 4,8 × 2,4 cm lang']) {
    for (let max = 8; max <= 40; max++) assert.doesNotMatch(cutAtWord(name, max), HALF_A_SIZE, `${name} at ${max}`)
  }
})

test('the title of a suggested step that says what its parts share does not end inside a size', () => {
  // the pads of the frame carry their size in their names, and the one under the first sill another size: the plinth
  // comes in parts, and its first step says what the names of its pads share
  const raw = musterregal({ grade: 'unknown' })
  for (const a of raw.assemblies) for (const b of a.boards) if (b.id.startsWith('fuss')) b.name = b.id.endsWith('m') ? 'Stellfuß 60 × 40 mm' : 'Stellfuß 60 × 60 mm'
  const p = validateProject(raw)
  let n = 0
  const titles = suggestSteps(p, stepTitleWith(de), () => `s${++n}`).map((s) => s.title)
  assert.equal(titles[0], 'Sockel: Stellfuß')
  assert.ok(titles.every((t) => !HALF_A_SIZE.test(t)), titles.join(' | '))
  assert.equal(suggestOrder(p)[0].which, 'Stellfuß')
  // all of one size: the size is said, whole
  for (const a of raw.assemblies) for (const b of a.boards) if (b.id.startsWith('fuss')) b.name = 'Stellfuß 60 × 60 mm'
  assert.equal(suggestOrder(validateProject(raw))[0].which, 'Stellfuß 60 × 60 mm')
})
