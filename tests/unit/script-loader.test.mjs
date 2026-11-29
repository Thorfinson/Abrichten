// One loader for the scripts (scripts/lib/app.mjs): the app's TypeScript sources load in Node with every import form
// the code uses, so a script needs no hooks of its own and no copy of app code. Known answers:
//  - a sibling without extension, a directory with an index file, and a JSON file without an import attribute load;
//  - the words are the app's, with the window's plurals;
//  - the three scripts take the loader and register no hooks of their own.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const { app, src, translator, WORDS, packageVersion } = await import('../../scripts/lib/app.mjs')
const ROOT = new URL('../../', import.meta.url)

test('a directory import, a JSON import without attribute and extensionless siblings load', async () => {
  // i18n/index.ts imports './de.json' and './en.json' without an attribute; '../i18n' is a directory
  const { default: i18n } = await app('renderer/src/i18n/index.ts')
  assert.equal(typeof i18n.t, 'function')
  assert.equal(i18n.t('release.draft', { lng: 'de' }), WORDS.de.release.draft)
  // services/partNumbers.ts imports '../i18n' (a directory)
  const numbers = await app('renderer/src/services/partNumbers.ts')
  assert.equal(typeof numbers.renumberPartsAsked, 'function')
  // a JSON file as its default export, as Vite reads it
  const { default: de } = await import(src('renderer/src/i18n/de.json'))
  assert.deepEqual(de, WORDS.de)
  assert.match(packageVersion, /^\d+\.\d+\.\d+/)
})

test('the words are the window\'s, plurals included', async () => {
  const t = await translator('de')
  assert.equal(t('release.draft'), WORDS.de.release.draft)
  const one = t('cutting.hiddenExcluded', { count: 1 })
  const two = t('cutting.hiddenExcluded', { count: 2 })
  assert.notEqual(one, two)
  assert.ok(!one.includes('{{'), one)
  assert.equal((await translator('en'))('release.draft'), WORDS.en.release.draft)
})

test('the scripts take the one loader and register no hooks of their own', async () => {
  for (const name of ['edit-project.mjs', 'edit-design.mjs', 'export-documents.mjs']) {
    const text = await readFile(new URL(`scripts/${name}`, ROOT), 'utf8')
    assert.match(text, /from '\.\/lib\/app\.mjs'/, `${name} imports the loader`)
    assert.doesNotMatch(text, /registerHooks/, `${name} has no hooks of its own`)
  }
})
