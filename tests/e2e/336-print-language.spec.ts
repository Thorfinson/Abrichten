import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/** The hash each English text was made to match (utils/texts textHash of the German original): in step with it */
const HASH: Record<string, string> = {
  Musterregal: '1ddfde7d', Regal: '062ba759', 'Seite links': '197c60d3', Boden: '017fe1a5', Leiste: '110462a6', 'Kühlgerät': '19c7683a'
}
const textHash = (original: string): string => HASH[original]

/**
 * A list is the same list in both languages (spec 13, decision 0425). The outputs' language is chosen in an output's
 * frame ("Sprache: Deutsch | English"); the switch changes the list's texts and nothing else: the same rows in the same
 * order, the same count, the same release state, the project untouched, the window's own words around the list as they
 * were. Its print is in that language too, and the next output opens in it. Invented data: a shelf "Musterregal",
 * written in German, most of its texts in English beside them — one name only in German, one English name a script
 * wrote and no person read — with a batten, an appliance and a screwed joint.
 */
const tr = (text: string, original: string, extra: Record<string, unknown> = {}) => ({ text, of: textHash(original), ...extra })
const en = (fields: Record<string, unknown>) => ({ translations: { en: fields } })
const b = (id: string, name: string, w: number, h: number, d: number, x: number, y: number, extra: Record<string, unknown> = {}) =>
  ({ id, name, width: w, height: h, depth: d, position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
const musterregal = {
  id: 'p-musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  textLanguage: 'de', ...en({ name: tr('Sample shelf', 'Musterregal') }),
  assemblies: [{ id: 'regal', name: 'Regal', shortName: 'Regal', visible: true, ...en({ name: tr('Shelf unit', 'Regal'), shortName: tr('Unit', 'Regal') }), boards: [
    b('sl', 'Seite links', 19, 720, 400, 0, 0, { partNo: 1, ...en({ name: tr('Side left', 'Seite links') }) }),
    b('sr', 'Seite rechts', 19, 720, 400, 581, 0, { partNo: 2 }),
    b('bo', 'Boden', 562, 19, 400, 19, 0, { partNo: 3, ...en({ name: tr('Bottom', 'Boden', { unread: 'script' }) }) }),
    b('le', 'Leiste', 1200, 40, 60, 0, 760, { partNo: 4, materialId: 'fichte', ...en({ name: tr('Batten', 'Leiste') }) }),
    b('ge', 'Kühlgerät', 560, 700, 380, 700, 0, { partNo: 5, role: 'appliance', materialId: 'stahl', ...en({ name: tr('Fridge', 'Kühlgerät') }) })
  ], joints: [{ id: 'j1', type: 'screw', boardA: 'bo', boardB: 'sl', position: { x: 9, y: 9, z: 200 },
    fasteners: [{ id: 'f1', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] }] }]
}

const ui = (page: Page, fn: string, on: unknown = true) => page.evaluate(([f, v]) => (window.__uiStore.getState() as any)[f](v), [fn, on] as const)
const projectNow = (page: Page) => page.evaluate(() => JSON.stringify(window.__projectStore.getState().project))

/** Keep every printed document as the app hands it to the print frame (its srcdoc, unchanged) */
async function catchPrints(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const w = window as any
    w.__printed = []
    const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      configurable: true,
      get() {
        const win = desc.get!.call(this)
        const frame = this as HTMLIFrameElement
        if (win) win.print = () => w.__printed.push(frame.getAttribute('srcdoc'))
        return win
      }
    })
  })
  return () => page.evaluate(() => (window as any).__printed as string[])
}

test('the outputs\' language changes the list\'s texts and nothing else', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), musterregal)
  const before = await projectNow(page)
  const printed = await catchPrints(page)
  await ui(page, 'setShowCuttingList')
  // the window is German; the frame's title stays the window's
  const list = page.getByRole('dialog', { name: 'Zuschnittliste' })
  const language = list.getByTestId('output-language')
  await expect(language).toHaveAttribute('data-lang', 'de')
  const rows = list.getByTestId('cut-row')
  await expect(rows).toHaveCount(4)
  const shape = () => rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-part-id')))
  const german = await shape()
  await expect(list.getByTestId('cut-name')).toHaveText(['Seite links', 'Seite rechts', 'Boden', 'Leiste'])
  await expect(list.getByTestId('cut-label')).toHaveText(['Regal 1', 'Regal 2', 'Regal 3', 'Regal 4'])
  await expect(list.getByTestId('cut-texts-line')).toHaveText('Texte auf Deutsch')
  const state = await list.getByTestId('release-mark').getAttribute('data-state')
  const pieces = await list.getByTestId('cut-total').getAttribute('data-pieces')

  // English: every text in English, the one only in German with its tag, the one no person read with "†"
  await language.getByTestId('output-language-en').click()
  await expect(language).toHaveAttribute('data-lang', 'en')
  await expect(list.getByTestId('cut-name')).toHaveText(['Side left', 'Seite rechts [DE]', 'Bottom†', 'Batten'])
  await expect(list.getByTestId('cut-label')).toHaveText(['Unit 1', 'Unit 2', 'Unit 3', 'Unit 4'])
  await expect(list.getByTestId('cut-texts-line')).toHaveText('Texts in English · 1 in the other language [DE] · 1 not read by a person (†)')
  await expect(list.getByTestId('cut-texts-foot')).toHaveText('† Entered by a script or the assistant and not read by a person.')
  await expect(list.getByTestId('cut-total')).toContainText('Total')
  // … and nothing else: the same rows in the same order, the same count and release state, the project untouched, the
  // window's own words around the list as they were
  expect(await shape()).toEqual(german)
  expect(await list.getByTestId('cut-total').getAttribute('data-pieces')).toBe(pieces)
  expect(await list.getByTestId('release-mark').getAttribute('data-state')).toBe(state)
  expect(await projectNow(page)).toBe(before)
  await expect(list.getByRole('textbox', { name: /filtern/ })).toHaveAttribute('placeholder', 'Name / Gruppe filtern…')

  // the filter finds a part in either language, and says when it found it only in the other
  await list.getByRole('textbox', { name: /filtern/ }).fill('boden')
  await expect(list.getByTestId('cut-name')).toHaveText(['Bottom†DE'])
  await expect(list.getByTestId('cut-found-in')).toHaveText('DE')
  await list.getByRole('textbox', { name: /filtern/ }).fill('')

  // the print is in English
  await list.getByRole('button', { name: 'PDF drucken' }).click()
  await expect.poll(async () => (await printed()).length).toBe(1)
  const [html] = await printed()
  expect(html).toContain('<h1>Sample shelf — Cutting List</h1>')
  expect(html).toContain('Seite rechts [DE]')
  expect(html).toContain('data-texts-line>Texts in English')

  // one language for every output: the order list opens in it, and names its item in English
  await ui(page, 'setShowCuttingList', false)
  await ui(page, 'setShowOrderListPanel')
  const order = page.getByRole('dialog', { name: 'Bestellliste' })
  await expect(order.getByTestId('output-language')).toHaveAttribute('data-lang', 'en')
  await expect(order.getByTestId('order-line-item')).toContainText('Fridge')
  await expect(order.getByTestId('order-texts-line')).toContainText('Texts in English')
  // and back to German there: the cut list follows
  await order.getByTestId('output-language-de').click()
  await expect(order.getByTestId('order-line-item')).toContainText('Kühlgerät')
  await ui(page, 'setShowOrderListPanel', false)
  await ui(page, 'setShowCuttingList')
  await expect(page.getByRole('dialog', { name: 'Zuschnittliste' }).getByTestId('cut-name')).toHaveText(['Seite links', 'Seite rechts', 'Boden', 'Leiste'])
  expect(await projectNow(page)).toBe(before)
})
