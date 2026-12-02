// A niche size an appliance states is named in the language of whoever names it (decision 0421; spec 13, part P1b).
// Before, the derived key dimensions of an appliance's niche were the one word of the window named by the project's
// `language`: a German window showed "Niche width" for a project last saved in English. Now the key dimension's line
// and the assembly step's head name it in their own language, and a project whose `language` says "en" changes none
// of it. Invented data: a tall unit "Musterschrank" with an oven niche.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { keyDimensionChecks, keyDimensionLine, keyDimName } = await app('renderer/src/utils/keyDims.ts')
const { keyDimensionStepLines } = await app('renderer/src/utils/assemblyInstructions.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')

const de = await translator('de')
const en = await translator('en')

const board = (id, name, x, y, z, width, height, depth, extra = {}) => ({
  id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#d2b48c', ...extra
})

test('a niche size is named in the language of whoever names it, never in the project\'s', () => {
  // an invented tall unit, its oven in a niche 560 wide, 600 high, 572 deep; installed at the second step
  const p = (language) => validateProject({
    id: 'ms', name: 'Musterschrank', displayUnit: 'mm', language, createdAt: '', updatedAt: '',
    assemblies: [{ id: 'h', name: 'Musterschrank', visible: true, joints: [], boards: [
      board('links', 'Seite links', 0, 0, 0, 18, 2000, 580), board('rechts', 'Seite rechts', 578, 0, 0, 18, 2000, 580),
      board('unten', 'Boden unten', 18, 400, 8, 560, 18, 572), board('oben', 'Boden oben', 18, 1018, 8, 560, 18, 572),
      board('rueck', 'Rückwand', 18, 0, 0, 560, 2000, 8),
      board('ofen', 'Backofen', 19, 418, 10, 558, 595, 550, { role: 'appliance', materialId: 'stahl',
        installation: { source: 'Einbauanleitung S. 3', niche: { width: { min: 560, max: 568 }, height: { min: 590 }, depth: { min: 550 } } } })
    ] }],
    assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['links', 'rechts', 'unten', 'oben', 'rueck'] }, { id: 's2', title: 'Gerät', boardIds: ['ofen'] }]
  })
  const label = (id) => id
  for (const language of ['de', 'en']) {
    const checks = keyDimensionChecks(p(language))
    assert.deepEqual(checks.map((c) => [c.from?.dim, c.state]), [['width', 'ok'], ['height', 'ok'], ['depth', 'ok']], `project ${language}`)
    // the window's (or a print's) language names them, whatever the project says
    assert.deepEqual(checks.map((c) => keyDimName(c, 'de')), ['Nische Breite', 'Nische Höhe', 'Nische Tiefe'], `project ${language}, German`)
    assert.deepEqual(checks.map((c) => keyDimName(c, 'en')), ['Niche width', 'Niche height', 'Niche depth'], `project ${language}, English`)
    assert.match(keyDimensionLine(checks[0], de, 'de', label), /^K1 Nische Breite: 560–568 · links rechte Seite – rechts linke Seite · ✓ 560 im Modell/)
    assert.match(keyDimensionLine(checks[0], en, 'en', label), /^K1 Niche width: 560–568 · links right face – rechts left face · ✓ 560 in the model/)
    // the step that installs the appliance heads its lines with the name in its own language
    assert.deepEqual(keyDimensionStepLines(checks, 's2', en, 'en').map((l) => l.lead), ['K1 Niche width', 'K2 Niche height', 'K3 Niche depth'])
    assert.deepEqual(keyDimensionStepLines(checks, 's2', de, 'de').map((l) => l.lead), ['K1 Nische Breite', 'K2 Nische Höhe', 'K3 Nische Tiefe'])
  }
  // a stated key dimension keeps the name the project gives it, in either language
  const stated = { assemblies: p('en').assemblies, keyDimensions: [{ id: 'k', name: 'Lichte Breite', a: { boardId: 'links', face: '+x' }, b: { boardId: 'rechts', face: '-x' }, target: 560, minus: 0, plus: 1 }] }
  const [first] = keyDimensionChecks(stated)
  assert.deepEqual([keyDimName(first, 'de'), keyDimName(first, 'en')], ['Lichte Breite', 'Lichte Breite'])
})
