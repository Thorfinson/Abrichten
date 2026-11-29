import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'
import { entries, startWithEntries } from './design-fixture'

/**
 * The design module in the window (specs 06 and 09, decision 0070): entries beside the project file, shown with
 * the part they concern and in the entries panel. Without an entries file nothing of the module is shown. For a
 * selected part the card lists the entries that concern it, with statement and status — a proposed one before
 * the model changes — and the values they read, live from the model. The panel filters: open (decided, not in
 * the model), to check, pointing at a missing id, not OK, proposed; superseded entries last, never used.
 */
test('without an entries file the card, the HUD and the panel are as before', async ({ page }) => {
  await startWithEntries(page, null)
  await page.evaluate(() => window.__uiStore.getState().selectBoard('regal', 'sl'))
  await expect(page.getByTestId('card-part-label')).toHaveText('Regal 1')
  await expect(page.getByTestId('design-part-section')).toHaveCount(0)
  await expect(page.getByTestId('hud-design')).toHaveCount(0)
  expect(await page.evaluate(() => (window as any).__designStore.getState().status)).toBe('none')
})

test('without a project file (the sample, the browser) the module is off', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => {
    const p = window.__projectStore.getState().project
    window.__uiStore.getState().selectBoard(p.assemblies[0].id, p.assemblies[0].boards[0].id)
  })
  await expect(page.getByTestId('card-part-label')).toBeVisible()
  await expect(page.getByTestId('design-part-section')).toHaveCount(0)
  expect(await page.evaluate(() => (window as any).__designStore.getState().status)).toBe('off')
})

test('the card lists the entries of the selected part with statement, status and the value read live', async ({ page }) => {
  await startWithEntries(page, JSON.stringify(entries(), null, 2))
  await expect(page.getByTestId('hud-design')).toBeVisible()
  await page.evaluate(() => window.__uiStore.getState().selectBoard('regal', 'sl'))
  const section = page.getByTestId('design-part-section')
  const e1 = section.getByTestId('design-part-entry').and(page.locator('[data-id="E1"]'))
  await expect(e1).toContainText('Seiten aus 18 mm Multiplex')
  // proposed, and visible although the model has not changed
  await expect(e1.getByTestId('design-status')).toHaveText('vorgeschlagen')
  await expect(e1.getByTestId('design-part-value')).toHaveText('Dicke 18 mm')
  await expect(e1).toContainText('noch nie gegen das Modell geprüft')
  // the value comes from the model: it follows a change
  await page.evaluate(() => window.__projectStore.getState().updateBoard('regal', 'sl', { width: 19 }))
  await expect(e1.getByTestId('design-part-value')).toHaveText('Dicke 19 mm')

  // the shelf: a decided requirement the model does not meet, a proposal, one superseded entry apart
  await page.evaluate(() => window.__uiStore.getState().selectBoard('regal', 'fb'))
  await expect(section.getByTestId('design-part-entry')).toHaveCount(2)
  const e2 = section.getByTestId('design-part-entry').and(page.locator('[data-id="E2"]'))
  await expect(e2.getByTestId('design-part-result')).toHaveAttribute('data-result', 'notMet')
  await expect(e2.getByTestId('design-part-result')).toContainText('Dicke mindestens 18 mm · Regal 3 Fachboden: nicht erfüllt (16 mm)')
  await expect(section.getByTestId('design-part-superseded')).toHaveText('1 abgelöster Eintrag')
  // the model meets it now
  await page.evaluate(() => window.__projectStore.getState().updateBoard('regal', 'fb', { height: 19 }))
  await expect(e2.getByTestId('design-part-result')).toHaveAttribute('data-result', 'met')
})

test('the entries panel filters open, to check, missing ids, not OK and proposed; superseded last', async ({ page }) => {
  await startWithEntries(page, JSON.stringify(entries(), null, 2))
  await page.getByTestId('hud-design').click()
  const dialog = page.getByRole('dialog', { name: 'Entwurfseinträge' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByTestId('design-file')).toHaveText('Datei: Musterregal.abrichten.entwurf.json')
  await expect(dialog.getByTestId('design-limits')).toContainText('speichert keine')
  const ids = () => dialog.getByTestId('design-entry').evaluateAll((els) => els.map((e) => e.getAttribute('data-id')))
  expect(await ids()).toEqual(['E1', 'E2', 'E3', 'E5', 'E4'])
  const filter = (f: string) => dialog.getByTestId('design-filter').and(page.locator(`[data-filter="${f}"]`))
  await expect(filter('open')).toContainText('2')

  await filter('open').click()
  expect(await ids()).toEqual(['E2', 'E3'])
  await filter('missing').click()
  expect(await ids()).toEqual(['E3'])
  const e3 = dialog.getByTestId('design-entry').and(page.locator('[data-id="E3"]'))
  await expect(e3.getByTestId('design-link')).toHaveAttribute('data-exists', 'false')
  await expect(e3.getByTestId('design-reason').first()).toHaveText('veraltet: zeigt auf Teil weg – fehlt im Modell')
  await filter('toCheck').click()
  expect(await ids()).toEqual(['E3'])
  await filter('proposed').click()
  expect(await ids()).toEqual(['E1', 'E5'])
  await filter('notOk').click()
  expect(await ids()).toEqual(['E1', 'E2', 'E3', 'E5'])

  await filter('all').click()
  const e4 = dialog.getByTestId('design-entry').and(page.locator('[data-id="E4"]'))
  await expect(e4.getByTestId('design-superseded')).toHaveText('abgelöst – bleibt sichtbar, wird nicht verwendet · abgelöst durch E5')
  await expect(e4.getByTestId('design-confirm')).toHaveCount(0)
  // wording, date, variants and provenance of a decision
  const e1 = dialog.getByTestId('design-entry').and(page.locator('[data-id="E1"]'))
  await expect(e1.getByTestId('design-wording')).toHaveText('Wortlaut: Beide Seiten aus Multiplex.')
  await expect(e1.getByTestId('design-variant')).toHaveText('Spanplatte (verworfen; Grund: Kanten sichtbar)')
  await expect(e1.getByTestId('design-provenance')).toContainText('(KI)')
  await expect(e1).toContainText('Datum: 2026-03-01')

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('a click on an entry in the card opens it in the panel', async ({ page }) => {
  await startWithEntries(page, JSON.stringify(entries(), null, 2))
  await page.evaluate(() => window.__uiStore.getState().selectBoard('regal', 'fb'))
  await page.getByTestId('design-part-entry').and(page.locator('[data-id="E5"]')).click()
  const dialog = page.getByRole('dialog', { name: 'Entwurfseinträge' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByTestId('design-entry').and(page.locator('[data-id="E5"]'))).toHaveClass(/border-action/)
  await expect(dialog.getByTestId('design-relation').and(page.locator('[data-to="E4"]'))).toHaveText('löst ab E4')
})
