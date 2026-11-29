import { test, expect, type Page } from '@playwright/test'
import { designFile, entries, startWithEntries } from './design-fixture'

/**
 * An entry's reason in the window (decision 0192): the form has a field for why it is so, beside the statement, the
 * person's own wording and the source (where it comes from or is recorded, in the provenance). A new entry is written
 * with them, the entry shows its reason, and editing changes or removes each without touching the rest of the
 * provenance. An entry written before the field shows none. Invented data: the shelf unit "Musterregal".
 */
const panel = (page: Page) => page.getByRole('dialog', { name: 'Entwurfseinträge' })
const entry = (page: Page, id: string) => panel(page).getByTestId('design-entry').and(page.locator(`[data-id="${id}"]`))

/** An entry opened to its detail: the panel shows each entry as one line that opens on a click (decision 0274) */
async function openEntry(page: Page, id: string): Promise<void> {
  const e = entry(page, id)
  if ((await e.getAttribute('open')) === null) await e.getByTestId('design-entry-row').click()
}

test('a new entry is written with its reason, the person\'s wording and where it is recorded; the entry shows the reason', async ({ page }) => {
  await startWithEntries(page, JSON.stringify(entries(), null, 2))
  await page.getByTestId('hud-design').click()
  // an entry written before the field shows no reason
  await expect(entry(page, 'E1').getByTestId('design-reason-why')).toHaveCount(0)

  await panel(page).getByTestId('design-new').click()
  const form = panel(page).getByTestId('design-form')
  await form.getByTestId('design-form-kind').selectOption('decision')
  await form.getByTestId('design-form-statement').fill('Fachboden 19 mm')
  await form.getByTestId('design-form-reason').fill('Bei 16 mm biegt er sich unter Büchern sichtbar durch.')
  await form.getByTestId('design-form-wording').fill('Lieber einen Millimeter mehr.')
  await form.getByTestId('design-form-source').fill('Notizblatt Werkstatt')
  await form.getByTestId('design-form-save').click()
  await expect(panel(page).getByTestId('design-form')).toHaveCount(0)

  const e6 = (await designFile(page)).entries.find((e: { id: string }) => e.id === 'E6')
  expect(e6).toMatchObject({
    kind: 'decision', statement: 'Fachboden 19 mm', reason: 'Bei 16 mm biegt er sich unter Büchern sichtbar durch.',
    wording: 'Lieber einen Millimeter mehr.', provenance: { source: 'Notizblatt Werkstatt', agent: 'person' }
  })
  expect((await designFile(page)).version).toBe(1)
  await expect(entry(page, 'E6').getByTestId('design-reason-why')).toHaveText('Grund: Bei 16 mm biegt er sich unter Büchern sichtbar durch.')
  await expect(entry(page, 'E6').getByTestId('design-wording')).toHaveText('Wortlaut: Lieber einen Millimeter mehr.')
  await expect(entry(page, 'E6').getByTestId('design-provenance')).toContainText('Quelle: Notizblatt Werkstatt')
})

test('editing changes the reason and the source, and a field emptied is removed; the rest of the provenance stays', async ({ page }) => {
  await startWithEntries(page, JSON.stringify(entries(), null, 2))
  await page.getByTestId('hud-design').click()
  // E1 was written by an AI on a day: that stays when a person adds where it is recorded
  await openEntry(page, 'E1')
  await entry(page, 'E1').getByTestId('design-edit').click()
  let form = panel(page).getByTestId('design-form')
  await expect(form.getByTestId('design-form-reason')).toHaveValue('')
  await form.getByTestId('design-form-reason').fill('Multiplex bleibt an der Kante schön.')
  await form.getByTestId('design-form-source').fill('Gespräch am Werktisch')
  await form.getByTestId('design-form-save').click()
  await expect(panel(page).getByTestId('design-form')).toHaveCount(0)
  let e1 = (await designFile(page)).entries[0]
  expect(e1.reason).toBe('Multiplex bleibt an der Kante schön.')
  expect(e1.provenance).toEqual({ agent: 'ai', at: '2026-03-01', source: 'Gespräch am Werktisch' })
  expect(e1.wording).toBe('Beide Seiten aus Multiplex.')
  await expect(entry(page, 'E1').getByTestId('design-reason-why')).toHaveText('Grund: Multiplex bleibt an der Kante schön.')

  // emptied again: both are removed, and nothing else changed
  await openEntry(page, 'E1')
  await entry(page, 'E1').getByTestId('design-edit').click()
  form = panel(page).getByTestId('design-form')
  await expect(form.getByTestId('design-form-reason')).toHaveValue('Multiplex bleibt an der Kante schön.')
  await expect(form.getByTestId('design-form-source')).toHaveValue('Gespräch am Werktisch')
  await form.getByTestId('design-form-reason').fill('')
  await form.getByTestId('design-form-source').fill('')
  await form.getByTestId('design-form-save').click()
  await expect(panel(page).getByTestId('design-form')).toHaveCount(0)
  e1 = (await designFile(page)).entries[0]
  expect(e1).not.toHaveProperty('reason')
  expect(e1.provenance).toEqual({ agent: 'ai', at: '2026-03-01' })
  expect(e1).toEqual(entries().entries[0])
  await expect(entry(page, 'E1').getByTestId('design-reason-why')).toHaveCount(0)
})
