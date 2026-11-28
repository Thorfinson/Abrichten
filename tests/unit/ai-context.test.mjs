// The AI context marks an unticked assembly as a variant that counts nowhere (E33): it described every
// assembly alike, while its statics notes counted only the ticked ones. It also gives a part's grain.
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
const { serializeProjectContext } = await import('../../src/renderer/src/services/chat.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')

const board = (id, name, extra = {}) => ({ id, name, width: 564, height: 18, depth: 300, position: { x: 0, y: 0, z: 0 }, materialId: 'fichte', ...extra })
const project = validateProject({
  id: 'p', name: 'Regal', assemblies: [
    { id: 'a1', name: 'Regal', visible: true, boards: [board('b1', 'Boden', { grainDirection: 'width' })], joints: [] },
    { id: 'a2', name: 'Variante breit', visible: false, boards: [board('b2', 'Boden breit')], joints: [] }
  ]
})

test('an unticked assembly is marked as a variant that counts nowhere; a ticked one is not', () => {
  const de = serializeProjectContext(project, 'de', 20)
  assert.match(de, /Baugruppe "Variante breit" \(1 Boards\) – nicht angehakt: eine Variante, zählt in keiner Liste, Summe und Statik:/)
  assert.match(de, /Baugruppe "Regal" \(1 Boards\):/)
  const en = serializeProjectContext(project, 'en', 20)
  assert.match(en, /Assembly "Variante breit" \(1 boards\) – unticked: a variant, counted in no list, total or statics:/)
})

test('a part with a grain direction says so', () => {
  assert.match(serializeProjectContext(project, 'de', 20), /Boden: 564x18x300mm, [^\n]*Faser entlang width/)
})
