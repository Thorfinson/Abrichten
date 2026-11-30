// Guard: one name for the bar plan and what it is made of (decision 0385). In German the plan is the "Stangenplan",
// a bar a "Stange", its length the "Stangenlänge", the stock "Stangenware"; the window said "Stabplan", "Stab" and
// "Stablänge" in the panel and "Stangenplan" everywhere else. In English it is the "bar plan", a "bar", the "bar
// length", "bar stock". No text of the window, of a document or of the load report says another word.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath } from './src-paths.mjs'

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const de = JSON.parse(await readFile(join(ROOT, 'i18n/de.json'), 'utf8'))
const en = JSON.parse(await readFile(join(ROOT, 'i18n/en.json'), 'utf8'))

/** Every text of a words file with its key */
function texts(node, path = []) {
  if (typeof node === 'string') return [[path.join('.'), node]]
  return Object.entries(node ?? {}).flatMap(([k, v]) => texts(v, [...path, k]))
}
const lookup = (obj, key) => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj)

test('German: no text names a bar "Stab" or the plan "Stabplan"', () => {
  // "Stab" as a word of its own or at the start of a compound ("Stabplan", "Stablänge", "Stabware", "Stäbe");
  // "Stabilität" and "Maßstab" are other words
  const old = /(?<![A-Za-zÄÖÜäöüß])(?:Stab(?!il)[a-zäöüß]*|Stäbe[n]?)(?![A-Za-zÄÖÜäöüß])/
  assert.deepEqual(texts(de).filter(([, text]) => old.test(text)).map(([key]) => key), [])
})

test('the load report names the bar settings by the same words', async () => {
  const source = await readFile(join(ROOT, 'utils/loadChanges.ts'), 'utf8')
  assert.doesNotMatch(source, /Stablänge|Stäbe|Stabende|Stabplan/)
  assert.match(source, /barStockMm: 'Stangenlänge'/)
})

test('the plan, a bar, its length and the stock each have their one word in both languages', () => {
  assert.equal(lookup(de, 'cutting.barPlan'), 'Stangenplan')
  assert.equal(lookup(en, 'cutting.barPlan'), 'Bar plan')
  assert.equal(lookup(de, 'cutting.barStock'), 'Stangenlänge')
  assert.equal(lookup(en, 'cutting.barStock'), 'Bar length')
  assert.equal(lookup(de, 'cutting.barNr'), 'Stange')
  assert.equal(lookup(de, 'order.group.bar'), 'Stangenware')
  assert.equal(lookup(de, 'workshop.summary.bar'), 'Stange {{len}} mm')
  // wherever a text names the plan it is this name: the cross-checks, the impact report, the binder, the workshop settings
  for (const key of ['crossCheck.output.barPlan', 'impact.output.barPlan']) {
    assert.equal(lookup(de, key), 'Stangenplan', key)
    assert.equal(lookup(en, key), 'bar plan', key)
  }
  // English never had a second name: no "cut plan" or "cutting plan" beside "bar plan"
  assert.deepEqual(texts(en).filter(([, text]) => /\b(?:bar cut plan|cutting plan|bar cutting plan)\b/i.test(text)).map(([key]) => key), [])
})
