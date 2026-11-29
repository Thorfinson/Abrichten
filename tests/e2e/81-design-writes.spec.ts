import { test, expect } from '@playwright/test'
import { designFile, entries, startWithEntries } from './design-fixture'

/**
 * What the window writes of the design entries (decision 0070, 0071): a person marks an entry as checked
 * against the model as it is, and sets its status; each is written at once over exactly the version read.
 * Afterwards a change to the part makes the entry "to check" with what changed. A file changed outside is read
 * again and said; a write over it is refused and nothing is overwritten. A file with problems is shown with
 * them and never written; the assembly workspace changes no entry.
 */
const panel = (page: import('@playwright/test').Page) => page.getByRole('dialog', { name: 'Entwurfseinträge' })
const entry = (page: import('@playwright/test').Page, id: string) => panel(page).getByTestId('design-entry').and(page.locator(`[data-id="${id}"]`))

/** An entry opened to its detail: the panel shows each entry as one line that opens on a click (decision 0274) */
async function openEntry(page: import('@playwright/test').Page, id: string): Promise<void> {
  const e = entry(page, id)
  if ((await e.getAttribute('open')) === null) await e.getByTestId('design-entry-row').click()
}

test('checked against the model, then a change to the part makes the entry "to check" with what changed', async ({ page }) => {
  const original = JSON.stringify(entries(), null, 2)
  await startWithEntries(page, original)
  await page.getByTestId('hud-design').click()
  await expect(entry(page, 'E1')).toHaveAttribute('data-not-ok', 'unchecked')
  await openEntry(page, 'E1')
  await entry(page, 'E1').getByTestId('design-confirm').click()
  await expect(entry(page, 'E1')).toHaveAttribute('data-not-ok', '')
  // written over the version read, with fingerprints and who checked it; no value of the model
  const writes = await page.evaluate(() => (window as any).__designFake.writes)
  expect(writes).toHaveLength(1)
  expect(writes[0].expected).toBe(original)
  const e1 = (await designFile(page)).entries[0]
  expect(e1.checked.agent).toBe('person')
  expect(Object.keys(e1.links[0].seen)).toEqual(['thickness'])
  expect(Object.keys(e1.links[1].seen)).toEqual(['size', 'position', 'material', 'role', 'joints', 'machining'])

  // the right side moves: the entry is to check, because its position changed
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.__projectStore.getState().updateBoard('regal', 'sr', { position: { x: 600, y: 0, z: 0 } }))
  await page.evaluate(() => window.__uiStore.getState().selectBoard('regal', 'sr'))
  const card = page.getByTestId('design-part-entry').and(page.locator('[data-id="E1"]'))
  await expect(card).toHaveAttribute('data-not-ok', 'outdated')
  await expect(card).toContainText('Regal 2 Seite rechts geändert seit dem Eintrag: Lage')
  await expect(page.getByTestId('design-part-summary').locator('[data-kind="outdated"]')).toHaveText('⟳1')
  // the right side is deleted: the entry says so and keeps the pointer
  await page.evaluate(() => window.__projectStore.getState().removeBoard('regal', 'sr'))
  await page.getByTestId('hud-design').click()
  await expect(entry(page, 'E1')).toHaveAttribute('data-missing', 'true')
  await expect(entry(page, 'E1').getByTestId('design-link').and(page.locator('[data-id="sr"]'))).toHaveAttribute('data-exists', 'false')
})

test('the status set in the window is written with its history; decided and not in the model is open', async ({ page }) => {
  await startWithEntries(page, JSON.stringify(entries(), null, 2))
  await page.getByTestId('hud-design').click()
  await openEntry(page, 'E1')
  await entry(page, 'E1').getByTestId('design-set-status').selectOption('decided')
  await expect(entry(page, 'E1')).toHaveAttribute('data-open', 'true')
  const e1 = (await designFile(page)).entries[0]
  expect(e1.status).toBe('decided')
  expect(e1.history.at(-1)).toMatchObject({ status: 'decided', agent: 'person' })
  await panel(page).getByTestId('design-filter').and(page.locator('[data-filter="open"]')).click()
  await expect(panel(page).getByTestId('design-entry')).toHaveCount(3)
})

test('a file changed outside is read again and said; a write over it is refused and nothing is overwritten', async ({ page }) => {
  await startWithEntries(page, JSON.stringify(entries(), null, 2))
  await page.evaluate(() => window.__uiStore.getState().selectBoard('regal', 'sl'))
  const card = page.getByTestId('design-part-entry').and(page.locator('[data-id="E1"]'))
  await expect(card).toContainText('Seiten aus 18 mm Multiplex')
  // a script writes the file; the window looks again (on focus, or on its timer)
  const changed = entries()
  changed.entries[0] = { ...changed.entries[0], statement: 'Seiten aus 19 mm Multiplex' }
  await page.evaluate((c) => { (window as any).__designFake.content = c; window.dispatchEvent(new Event('focus')) }, JSON.stringify(changed, null, 2))
  await expect(card).toContainText('Seiten aus 19 mm Multiplex')
  await expect(page.getByTestId('app-toast')).toContainText('Entwurfseinträge neu gelesen (Musterregal.abrichten.entwurf.json)')

  // changed again, and the window has not looked yet: its write is refused
  const again = entries()
  again.entries[0] = { ...again.entries[0], statement: 'Seiten aus Eiche' }
  const outside = JSON.stringify(again, null, 2)
  await page.getByTestId('hud-design').click()
  await page.evaluate((c) => { const f = (window as any).__designFake; f.content = c; f.lagging = true }, outside)
  await openEntry(page, 'E1')
  await entry(page, 'E1').getByTestId('design-confirm').click()
  await expect(page.getByTestId('app-toast')).toContainText('außerhalb der App geändert und neu gelesen; nichts wurde überschrieben')
  expect(await page.evaluate(() => (window as any).__designFake.content)).toBe(outside)
  await expect(entry(page, 'E1')).toContainText('Seiten aus Eiche')
})

test('a file with problems is shown with them and not written; the assembly workspace changes no entry', async ({ page }) => {
  const bad = entries()
  bad.entries[1] = { ...bad.entries[1], status: 'decidd' }
  await startWithEntries(page, JSON.stringify(bad, null, 2))
  await expect(page.getByTestId('hud-design')).toContainText('!')
  await page.getByTestId('hud-design').click()
  await expect(panel(page).getByTestId('design-problem')).toHaveText(['E2: „status“ hat einen ungültigen Wert (decidd)'])
  await expect(panel(page).getByTestId('design-entry')).toHaveCount(0)
  await page.keyboard.press('Escape')

  await page.evaluate((c) => { (window as any).__designFake.content = c; window.dispatchEvent(new Event('focus')) }, JSON.stringify(entries(), null, 2))
  await expect(page.getByTestId('hud-design')).not.toContainText('!')
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('assembly'))
  await page.getByTestId('hud-design').click()
  await expect(panel(page).getByTestId('design-read-only')).toHaveText('Nur lesen: in der Montage werden Einträge nicht geändert')
  await expect(panel(page).getByTestId('design-confirm')).toHaveCount(0)
})
