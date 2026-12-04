// The last joins of spec 13 (decisions 0450–0452): what the parts built side by side say together. Known answers on an
// invented shelf unit "Musterregal" whose texts are German, with English beside them:
//  - who can confirm a translation is one rule (utils/texts confirmableText) for the text field, an entry's two columns
//    and the Texts panel; each offers "Read, says the same" for a translation a person's word accepted outside the
//    window, and says that word beside it (E83).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { app } from './tsx-loader.mjs'
import { translator } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

// the window the stores report their state to: nothing of it is used here
globalThis.document ??= { querySelector: () => null }
globalThis.window ??= { location: { search: '' }, document: globalThis.document, addEventListener() {}, removeEventListener() {} }

const { textHash, confirmableText, TEXT_STATES } = await app('renderer/src/utils/texts.ts')
const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { default: i18n } = await app('renderer/src/i18n/index.ts')
const { TextField, textFieldModel } = await app('renderer/src/components/ui/TextField.tsx')
const { DesignTranslations } = await app('renderer/src/design/DesignTranslations.tsx')
const { confirmable } = await app('renderer/src/components/panels/textsPanelModel.ts')
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')

const de = await translator('de')
const WORD = { by: 'the owner', at: '2026-12-02', wording: 'Ich akzeptiere jetzt alle.', via: 'script' }
const board = (id, name, extra = {}) => ({ id, name, width: 600, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', partNo: 1, ...extra })
const acceptedHashOf = async (r) => (await app('renderer/src/utils/byWord.ts')).acceptedHash(r)

/** Musterregal: one part whose English a script wrote and a person's word accepted, one in step and read */
async function musterregal() {
  const accepted = { text: 'Left side', of: textHash('Seite links') }
  return {
    formatVersion: 2, id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', textLanguage: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    assemblies: [{ id: 'a1', name: 'Regal', visible: true, joints: [], boards: [
      board('sl', 'Seite links', { translations: { en: { name: accepted } } }),
      board('fb', 'Fachboden', { partNo: 2, translations: { en: { name: { text: 'Shelf', of: textHash('Fachboden') } } } })
    ] }],
    acceptedByWord: [{ ...WORD, texts: { 'board:sl': { en: { name: await acceptedHashOf(accepted) } } } }]
  }
}
/** As the window draws it: a store's hook reads the store's first state on the server */
const asDrawn = () => Object.assign(useProjectStore.getInitialState(), useProjectStore.getState())

test('one rule says who can confirm a translation: not read, older, or accepted on a word (E83)', () => {
  const read = { text: 'Left side', of: 'x' }
  for (const state of TEXT_STATES) {
    assert.equal(confirmableText(read, state, true), true, `${state}: a word accepted it, and nobody read it here`)
    assert.equal(confirmableText({ ...read, unread: 'script' }, state, false), true, `${state}: a script wrote it`)
    assert.equal(confirmableText(undefined, state, true), false, 'no translation, nothing to confirm')
  }
  assert.equal(confirmableText(read, 'inStep', false), false)
  assert.equal(confirmableText(read, 'translationOlder', false), true)
  // the three places that offer it ask the one rule
  for (const file of ['components/ui/TextField.tsx', 'design/DesignTranslations.tsx', 'components/panels/textsPanelModel.ts']) {
    const src = readFileSync(srcPath(`../../src/renderer/src/${file}`, import.meta.url), 'utf8')
    assert.match(src, /confirmableText\(/, `${file} asks utils/texts confirmableText`)
    assert.doesNotMatch(src, /'translationOlder' \|\||=== 'translationOlder'/, `${file} has no rule of its own`)
  }
  assert.equal(confirmable({ record: read, state: 'inStep', pair: false }, WORD), true)
})

test('the text field offers to confirm a translation a word accepted, and says the word (E83)', async () => {
  const p = await musterregal()
  const [sl, fb] = p.assemblies[0].boards
  assert.equal(textFieldModel('board', sl, 'name', 'de', 'de', WORD).confirmable, true)
  assert.equal(textFieldModel('board', sl, 'name', 'de', 'de').confirmable, false, 'without the word: in step and read')
  useProjectStore.getState().loadProject(structuredClone(p))
  await i18n.changeLanguage('en')
  asDrawn()
  const field = (owner) => renderToStaticMarkup(createElement(TextField, { target: { board: owner.id }, owner, path: 'name', onPlain: () => {}, label: 'Name', actions: { setTexts() {}, setTextLanguage() {}, confirmTexts() {} } }))
  const accepted = field(sl)
  assert.match(accepted, /data-testid="text-field-marks-confirm"/)
  assert.match(accepted, /data-testid="text-field-marks-word"[^>]*>accepted on the word of the owner on 2026-12-02, not read in the window/)
  const inStep = field(fb)
  assert.doesNotMatch(inStep, /text-field-marks-confirm|text-field-marks-word/)
})

test('an entry\'s two columns offer to confirm a translation a word accepted, and say the word (E83)', async () => {
  const byWord = await app('renderer/src/utils/byWord.ts')
  const translation = { text: 'Shelf board 19 mm', of: textHash('Fachboden 19 mm') }
  const entry = { id: 'E1', kind: 'decision', status: 'decided', statement: 'Fachboden 19 mm', translations: { en: { statement: translation } },
    acceptedByWord: { ...WORD, seen: 'x', texts: { en: { statement: byWord.acceptedHash(translation) } } } }
  useProjectStore.getState().loadProject(structuredClone(await musterregal()))
  await i18n.changeLanguage('de')
  asDrawn()
  const html = renderToStaticMarkup(createElement(DesignTranslations, { holder: entry, target: 'E1', writable: true }))
  assert.match(html, /data-testid="design-translations-confirm"/)
  assert.match(html, /data-testid="design-translation-word"[^>]*>auf das Wort von the owner am 2026-12-02 angenommen, nicht im Fenster gelesen/)
  const plain = renderToStaticMarkup(createElement(DesignTranslations, { holder: { ...entry, acceptedByWord: undefined }, target: 'E1', writable: true }))
  assert.doesNotMatch(plain, /design-translations-confirm|design-translation-word/)
  assert.ok(de('texts.mark.confirm'))
})
