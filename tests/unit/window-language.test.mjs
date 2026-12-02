// The window's language is the app's (decision 0421; spec 13, part P1b). Before, switching it in the settings also wrote
// the project's `language`: the project became unsaved and its `updatedAt` moved, though nothing in it changed; the
// assistant answered in the language the project was last saved in, and named the materials and the entries in it; the
// derived key dimensions of an appliance's niche were the one word of the window named by the project's language.
// What holds now, without a window (tests/e2e/333-window-language.spec.ts holds it in the window):
//  - nothing in the app reads `Project.language` but the store's action that writes it for a script; the window never
//    calls that action;
//  - the assistant is told in the language it is asked in: its answer language and the names of the materials;
//  - a niche size is named in the language of whoever names it — the key dimension's line, the assembly step's head —
//    and a project whose `language` says "en" changes none of it.
// Invented data: a shelf unit "Musterregal" and a tall unit "Musterschrank" with an oven niche.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'
import { readersOf } from './ts-scan.mjs'
import { srcPath, relative } from './src-paths.mjs'

const { assistantContext } = await app('renderer/src/assistant/context.ts')
const { keyDimensionChecks, keyDimensionLine, keyDimName } = await app('renderer/src/utils/keyDims.ts')
const { keyDimensionStepLines } = await app('renderer/src/utils/assemblyInstructions.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')

const de = await translator('de')
const en = await translator('en')

const board = (id, name, x, y, z, width, height, depth, extra = {}) => ({
  id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#d2b48c', ...extra
})

test('guard: nothing in the app reads Project.language but the store\'s action that writes it; the window never calls it', async () => {
  const readers = [...new Set(readersOf('Project', 'language').map((r) => r.file))].sort()
  // the scan works: the store's action compares before it writes
  assert.ok(readers.includes('store/useProjectStore.ts'), readers.join(', '))
  const allowed = {
    // setLanguage, an action of the door for a script (store/projectActions.ts): it changes nothing when the language is
    // the same. Loading reads the file's field as data (utils/validateProject.ts), not as Project.language
    'store/useProjectStore.ts': 'writes it for a script, and changes nothing when it is the same'
  }
  assert.deepEqual(readers.filter((f) => !Object.hasOwn(allowed, f)), [],
    'a new reader of Project.language: the window\'s language is i18n\'s (i18n/index.ts), and a word follows it, not the project (decision 0421)')

  // the action is named by the door's list and the store only: no view, no dialog, no hook calls it
  const root = srcPath('../../src/renderer/src/', import.meta.url)
  const files = async (dir) => (await Promise.all((await readdir(dir, { withFileTypes: true })).map((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [join(dir, e.name)] : []))).flat()
  const naming = []
  for (const file of await files(root)) if ((await readFile(file, 'utf8')).includes('setLanguage')) naming.push(relative(root, file))
  assert.deepEqual(naming.sort(), ['store/projectActions.ts', 'store/useProjectStore.ts'], 'setLanguage named outside the store and the door')
})

test('the assistant is told in the language it is asked in, whatever the project\'s language says', () => {
  for (const [projectLanguage, asked, answer, material, other] of [['de', 'en', 'English', 'Birch Plywood', 'Multiplex Birke'], ['en', 'de', 'German', 'Multiplex Birke', 'Birch Plywood']]) {
    const project = validateProject({
      id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: projectLanguage, createdAt: '', updatedAt: '',
      assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [], boards: [board('sl', 'Seite links', 0, 0, 0, 18, 700, 300)] }]
    })
    assert.equal(project.language, projectLanguage, 'the file\'s field is read as it was')
    const { stable, changing } = assistantContext({ project, language: asked, selection: ['sl'], findings: '', entries: '' })
    assert.ok(stable.endsWith(`Answer in ${answer}, unless the person writes in another language.`), `${asked}: ${stable.slice(-80)}`)
    // the selected part's material, and the materials a board may name, in the language asked
    assert.match(changing, new RegExp(`\\[id sl\\] · assembly Regal · 18 × 700 × 300 mm · ${material}`))
    assert.ok(stable.includes(material) && !stable.includes(other), `the materials offered in ${asked}`)
  }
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
