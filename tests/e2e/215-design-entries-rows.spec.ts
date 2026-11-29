import { test, expect, type Page } from '@playwright/test'
import { entries, startWithEntries } from './design-fixture'

/**
 * The entries panel as one-line rows (decision 0274): id, kind, statement, status and the marks of what is not OK yet,
 * opened to the rest on a click; contradictions first; each reason it is not OK yet said once; the kinds of "not OK" in
 * their state colours (never checked: not checked, unsure: not known, outdated: warning, contradictory: critical, on a
 * tint and in words); the status chip calm and at 11 px, its word apart from "Woher bekannt"; "not OK" filtered by
 * kind; the HUD light like the other lights. Before: nine-line cards, the script door and "never checked" said twice
 * each, everything amber, a contradiction a small red ✕. Invented data: the shelf unit "Musterregal".
 */
const panel = (page: Page) => page.getByRole('dialog', { name: 'Entwurfseinträge' })
const entry = (page: Page, id: string) => panel(page).getByTestId('design-entry').and(page.locator(`[data-id="${id}"]`))

// in the model, and the model does not meet it: a contradiction; its value assumed
const contradiction = { id: 'E6', kind: 'requirement', statement: 'Fachboden mindestens 18 mm, so gebaut', status: 'inModel', known: 'assumed',
  check: { kind: 'dimension', field: 'thickness', min: 18 }, links: [{ kind: 'part', id: 'fb' }], history: [{ status: 'inModel', agent: 'person' }] }

test('one-line rows that open; contradictions first and on a tint; each reason once; filter by kind', async ({ page }) => {
  await startWithEntries(page, JSON.stringify({ ...entries([contradiction]), lastEntryNo: 6 }, null, 2))
  // the light: like every other light, in the colour of the worst it counts
  const light = page.getByTestId('hud-design')
  await expect(light).toHaveAttribute('data-state', 'critical')
  await expect(light).toHaveClass(/text-state-critical/)
  await light.click()

  // contradictions first, then the file's order, the superseded last
  const ids = () => panel(page).getByTestId('design-entry').evaluateAll((els) => els.map((e) => e.getAttribute('data-id')))
  expect(await ids()).toEqual(['E6', 'E1', 'E2', 'E3', 'E5', 'E4'])
  const e6 = entry(page, 'E6')
  const mark = e6.getByTestId('design-entry-row').getByTestId('design-not-ok').locator('[data-kind="contradictory"]')
  await expect(mark).toHaveText('✕ widersprüchlich')
  await expect(mark).toHaveClass(/bg-state-critical\/15/)

  // one line, closed: the detail opens on a click
  const e2 = entry(page, 'E2')
  await expect(e2.getByTestId('design-entry-detail')).toBeHidden()
  await e2.getByTestId('design-entry-row').click()
  await expect(e2.getByTestId('design-entry-detail')).toBeVisible()
  // never checked: said once, in the list of reasons, in the colour of "not checked"
  expect(((await e2.textContent()) ?? '').split('noch nie gegen das Modell geprüft').length - 1).toBe(1)
  await expect(e2.getByTestId('design-reason').and(page.locator('[data-code="neverChecked"]'))).toHaveClass(/text-state-not-checked-soft/)
  // the door not known: said once, as not known
  await expect(e2.getByTestId('design-door')).toHaveCount(1)
  await expect(e2.getByTestId('design-door')).toHaveClass(/text-state-unknown-soft/)

  // the status is where it stands in deciding: calm, 11 px, never the warning amber
  const status = e2.getByTestId('design-status')
  await expect(status).toHaveText('entschieden')
  await expect(status).toHaveClass(/text-\[11px\]/)
  await expect(status).not.toHaveClass(/amber|state-warning/)
  // how a value is known has its own word, apart from the status
  await e6.getByTestId('design-entry-row').click()
  await expect(e6.getByTestId('design-known')).toHaveText('Woher bekannt: angenommen')
  await expect(e6.getByTestId('design-known')).toHaveClass(/text-state-warning-soft/)
  await expect(e6.getByTestId('design-reason').first()).toHaveAttribute('data-kind', 'contradictory')
  await expect(e6.getByTestId('design-reason').first()).toHaveClass(/text-state-critical-soft/)

  // "not OK" split by kind
  const kind = (k: string) => panel(page).getByTestId('design-filter').and(page.locator(`[data-filter="${k}"]`))
  await expect(kind('contradictory')).toContainText('widersprüchlich 1')
  await kind('contradictory').click()
  expect(await ids()).toEqual(['E6'])
  await kind('unchecked').click()
  expect(await ids()).toContain('E2')
  // what was opened stays open across a filter
  await expect(e2.getByTestId('design-entry-detail')).toBeVisible()
})
