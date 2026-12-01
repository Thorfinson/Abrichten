// Guard: one German word for fasteners (decision 0389). Screws, dowels, brackets and what else joins two parts are
// "Verbindungsmittel": the order list, the cross-checks, the drilling list and some forty texts said so, while the
// joint dialog said "Befestigungsmittel" and "Befestiger" and the assembly step and the instruction "Befestigung" and
// "Alle Befestigungsmittel". "Befestigung" stays where it says how something is fixed, not what with: an appliance's
// fixing to the furniture, a wall fixing.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const de = JSON.parse(await readFile(join(ROOT, 'i18n/de.json'), 'utf8'))

/** Every text of a words file with its key */
function texts(node, path = []) {
  if (typeof node === 'string') return [[path.join('.'), node]]
  return Object.entries(node ?? {}).flatMap(([k, v]) => texts(v, [...path, k]))
}
const lookup = (obj, key) => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj)

async function sources(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await sources(path))
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path)
  }
  return out
}

const OTHER_WORDS = /Befestigungsmittel|Befestiger/

test('German: no text says "Befestigungsmittel" or "Befestiger"', () => {
  assert.deepEqual(texts(de).filter(([, text]) => OTHER_WORDS.test(text)).map(([key]) => key), [])
})

test('no word in the code says so either', async () => {
  const files = await sources(ROOT)
  assert.ok(files.length > 300, `sources found (${files.length})`)
  const named = []
  for (const file of files) if (OTHER_WORDS.test(await readFile(file, 'utf8'))) named.push(relative(ROOT, file))
  assert.deepEqual(named, [])
})

test('where the fasteners are meant the text says "Verbindungsmittel"', () => {
  // the joint dialog: its section, its button, its empty line, a row's remove button
  assert.equal(lookup(de, 'joints.fastener'), 'Verbindungsmittel')
  assert.equal(lookup(de, 'func.addFastener'), 'Verbindungsmittel')
  assert.equal(lookup(de, 'func.noFasteners'), 'Keine Verbindungsmittel – z. B. Schrauben oder Dübel hinzufügen.')
  assert.equal(lookup(de, 'func.removeFastener'), 'Verbindungsmittel entfernen')
  // the assembly step's heading over its fasteners, in the step panel, the instruction and the binder; the instruction's list of all
  assert.equal(lookup(de, 'montage.fasteners'), 'Verbindungsmittel')
  assert.equal(lookup(de, 'montage.fastenersAll'), 'Alle Verbindungsmittel')
  // as the order list and the cross-checks have said
  assert.equal(lookup(de, 'order.group.fastener'), 'Verbindungsmittel')
  assert.equal(lookup(de, 'crossCheck.check.fasteners'), 'Verbindungsmittel wie gekauft')
})

test('"Befestigung" stays where it says how something is fixed', () => {
  assert.equal(lookup(de, 'install.fixings'), 'Befestigung am Möbel')
  assert.equal(lookup(de, 'wallFixing.kind'), 'Befestigung')
  assert.equal(lookup(de, 'wallFixing.add'), 'Wandbefestigung')
})
