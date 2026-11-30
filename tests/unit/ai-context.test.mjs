// The parts and their statics in words (services/chat.ts staticsInWords: what the assistant asks for by part since
// spec 11 part 2, and what went with every request before) mark an unticked assembly as a variant that counts nowhere
// (E33): it described every assembly alike, while its statics notes counted only the ticked ones. It also gives a
// part's grain. The materials a proposal may name stand in the assistant's rules.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { staticsInWords } = await import('../../src/renderer/src/services/chat.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')

const board = (id, name, extra = {}) => ({ id, name, width: 564, height: 18, depth: 300, position: { x: 0, y: 0, z: 0 }, materialId: 'fichte', ...extra })
const project = validateProject({
  id: 'p', name: 'Regal', assemblies: [
    { id: 'a1', name: 'Regal', visible: true, boards: [board('b1', 'Boden', { grainDirection: 'width' })], joints: [] },
    { id: 'a2', name: 'Variante breit', visible: false, boards: [board('b2', 'Boden breit')], joints: [] }
  ]
})

test('an unticked assembly is marked as a variant that counts nowhere; a ticked one is not', () => {
  const de = staticsInWords(project, 'de', 20)
  assert.match(de, /Baugruppe "Variante breit" \(1 Boards\) – nicht angehakt: eine Variante, zählt in keiner Liste, Summe und Statik:/)
  assert.match(de, /Baugruppe "Regal" \(1 Boards\):/)
  const en = staticsInWords(project, 'en', 20)
  assert.match(en, /Assembly "Variante breit" \(1 boards\) – unticked: a variant, counted in no list, total or statics:/)
})

test('a part with a grain direction says so', () => {
  // each part also gives its id (E33), between its label and its sizes
  assert.match(staticsInWords(project, 'de', 20), /Boden \[id b1\]: 564x18x300mm, [^\n]*Faser entlang width/)
})

// E33: the AI context named no part ids and offered a fixed list of ten materials; the import knew more, and the
// project's own materials not at all
test('every part names its id; the materials offered are the catalogue and the project\'s own, by their id', async () => {
  const { offeredMaterials, assistantRules, MATERIALS_BUDGET } = await import('../../src/renderer/src/services/chat.ts')
  const { materials } = await import('../../src/renderer/src/data/materials.ts')
  const own = validateProject({ id: 'p', name: 'Regal', assemblies: [{ id: 'a1', name: 'Regal', visible: true, boards: [board('b1', 'Boden', { materialId: 'm-kirsche' })], joints: [] }],
    customMaterials: [{ ...materials[0], id: 'm-kirsche', name: 'Kirsche massiv', nameEn: 'Solid cherry' }] })
  assert.match(staticsInWords(own, 'de', 20), /- Regal 1 Boden \[id b1\]: /)
  // the materials stand in the rules, which stay the same from request to request
  const rules = assistantRules(own, 'de')
  for (const m of materials) assert.ok(rules.includes(`${m.id} (${m.name})`), m.id)
  assert.match(rules, /The project's own materials: m-kirsche \(Kirsche massiv\)\./)
  assert.match(offeredMaterials(own, false), /The project's own materials: m-kirsche \(Solid cherry\)\./)
  assert.doesNotMatch(offeredMaterials({}, true), /The project's own materials/)
  // within a stated budget, the project's own first; what does not fit is counted, never cut silently
  const many = { customMaterials: Array.from({ length: 400 }, (_, i) => ({ ...materials[0], id: `eigen-${i}`, name: `Eigener Werkstoff Nummer ${i}`, nameEn: `Own material number ${i}` })) }
  const list = offeredMaterials(many, true)
  assert.ok(list.length < MATERIALS_BUDGET + 400, String(list.length))
  assert.match(list, /eigen-0 \(Eigener Werkstoff Nummer 0\)/)
  const left = /(\d+) more materials are not listed here \(3000 characters hold the list\)/.exec(list)
  assert.ok(left && Number(left[1]) > 300, list.slice(-200))
})
