import { test, expect, type Page } from '@playwright/test'
import { designFile, entries, startWithEntries } from './design-fixture'

/**
 * Writing design entries in the window (decision 0142): a new entry with its kind, statement, wording, date, how it
 * is known, a rejected variant, the parts selected in the model, a relation and a criterion, written at once through
 * the actions the script uses; its fields edited, a field emptied removed; parts linked and unlinked, a relation added
 * and removed. Invented data: the shelf unit "Musterregal" of the design fixture.
 */
const panel = (page: Page) => page.getByRole('dialog', { name: 'Entwurfseinträge' })
const entry = (page: Page, id: string) => panel(page).getByTestId('design-entry').and(page.locator(`[data-id="${id}"]`))

/** An entry opened to its detail: the panel shows each entry as one line that opens on a click (decision 0274) */
async function openEntry(page: Page, id: string): Promise<void> {
  const e = entry(page, id)
  if ((await e.getAttribute('open')) === null) await e.getByTestId('design-entry-row').click()
}

test('a new entry is written from the window, with the selected parts, a variant, a relation and a criterion', async ({ page }) => {
  await startWithEntries(page, JSON.stringify(entries(), null, 2))
  await page.evaluate(() => { window.__uiStore.getState().selectBoard('regal', 'sl'); window.__uiStore.getState().toggleBoardSelection('regal', 'sr') })
  await page.getByTestId('hud-design').click()
  await panel(page).getByTestId('design-new').click()
  const form = panel(page).getByTestId('design-form')
  await form.getByTestId('design-form-kind').selectOption('requirement')
  await form.getByTestId('design-form-statement').fill('Seiten mindestens 18 mm')
  await form.getByTestId('design-form-wording').fill('So besprochen.')
  await form.getByTestId('design-form-date').fill('2026-03-04')
  await form.getByTestId('design-form-known').selectOption('decided')
  await form.getByTestId('design-form-variant-add').click()
  await form.getByTestId('design-form-variant-text').fill('Seiten 16 mm')
  await form.getByTestId('design-form-variant-reason').fill('zu weich')
  await expect(form.getByTestId('design-form-link-selection')).toBeChecked()
  await form.getByTestId('design-form-relation-kind').selectOption('dependsOn')
  await form.getByTestId('design-form-relation-to').selectOption('E1')
  await form.getByTestId('design-form-check').selectOption('dimension')
  await form.getByTestId('design-form-check-field').selectOption('thickness')
  await form.getByTestId('design-form-check-min').fill('18')
  await form.getByTestId('design-form-save').click()
  await expect(panel(page).getByTestId('design-form')).toHaveCount(0)

  // the next free id, never one given before (lastEntryNo 5); proposed, by a person, as the script writes it
  const e6 = (await designFile(page)).entries.find((e: { id: string }) => e.id === 'E6')
  expect(e6).toMatchObject({
    kind: 'requirement', statement: 'Seiten mindestens 18 mm', wording: 'So besprochen.', date: '2026-03-04', known: 'decided', status: 'proposed',
    variants: [{ text: 'Seiten 16 mm', rejected: true, reason: 'zu weich' }],
    relations: [{ kind: 'dependsOn', to: 'E1' }],
    check: { kind: 'dimension', field: 'thickness', min: 18 },
    provenance: { agent: 'person' }
  })
  expect(e6.links.map((l: { kind: string; id: string }) => [l.kind, l.id])).toEqual([['part', 'sl'], ['part', 'sr']])
  await expect(entry(page, 'E6').getByTestId('design-result')).toHaveCount(2)
  await expect(entry(page, 'E6').getByTestId('design-result').first()).toHaveAttribute('data-result', 'met')

  // a statement is needed; a minimum that is no number is said, nothing is written
  const writes = await page.evaluate(() => (window as any).__designFake.writes.length)
  await panel(page).getByTestId('design-new').click()
  await panel(page).getByTestId('design-form-save').click()
  await expect(panel(page).getByTestId('design-form-problem')).toHaveText('Die Aussage fehlt.')
  await panel(page).getByTestId('design-form-statement').fill('Fachboden höchstens')
  await panel(page).getByTestId('design-form-check').selectOption('dimension')
  await panel(page).getByTestId('design-form-check-max').fill('viel')
  await panel(page).getByTestId('design-form-save').click()
  await expect(panel(page).getByTestId('design-form-problem')).toHaveText('Das Maximum ist keine Zahl.')
  await panel(page).getByTestId('design-form-cancel').click()
  expect(await page.evaluate(() => (window as any).__designFake.writes.length)).toBe(writes)
})

test('an entry\'s fields are edited, a field emptied is removed; links and relations are added and removed', async ({ page }) => {
  await startWithEntries(page, JSON.stringify(entries(), null, 2))
  await page.evaluate(() => window.__uiStore.getState().selectBoard('regal', 'fb'))
  await page.getByTestId('hud-design').click()
  await openEntry(page, 'E1')
  await entry(page, 'E1').getByTestId('design-edit').click()
  const form = panel(page).getByTestId('design-form')
  await expect(form.getByTestId('design-form-statement')).toHaveValue('Seiten aus 18 mm Multiplex')
  await form.getByTestId('design-form-statement').fill('Seiten aus 19 mm Multiplex')
  await form.getByTestId('design-form-wording').fill('')
  await form.getByTestId('design-form-save').click()
  let e1 = (await designFile(page)).entries[0]
  expect(e1.statement).toBe('Seiten aus 19 mm Multiplex')
  expect(e1).not.toHaveProperty('wording')
  expect(e1.variants).toEqual([{ text: 'Spanplatte', rejected: true, reason: 'Kanten sichtbar' }])

  // the selected shelf linked, then the link to the right side removed
  await entry(page, 'E1').getByTestId('design-link-selection').click()
  await expect(entry(page, 'E1').getByTestId('design-link').and(page.locator('[data-id="fb"]'))).toHaveCount(1)
  await entry(page, 'E1').getByTestId('design-link').and(page.locator('[data-id="sr"]')).getByTestId('design-unlink').click()
  await expect(entry(page, 'E1').getByTestId('design-link').and(page.locator('[data-id="sr"]'))).toHaveCount(0)
  e1 = (await designFile(page)).entries[0]
  expect(e1.links.map((l: { id: string }) => l.id)).toEqual(['sl', 'fb'])

  // a relation added and removed again
  await entry(page, 'E1').getByTestId('design-relate-open').click()
  await entry(page, 'E1').getByTestId('design-relate-kind').selectOption('raises')
  await entry(page, 'E1').getByTestId('design-relate-to').selectOption('E2')
  await entry(page, 'E1').getByTestId('design-relate-add').click()
  await expect(entry(page, 'E1').getByTestId('design-relation')).toHaveAttribute('data-to', 'E2')
  await entry(page, 'E1').getByTestId('design-unrelate').click()
  await expect(entry(page, 'E1').getByTestId('design-relation')).toHaveCount(0)
  expect((await designFile(page)).entries[0]).not.toHaveProperty('relations')
})
