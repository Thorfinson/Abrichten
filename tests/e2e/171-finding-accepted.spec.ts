import { test, expect, type Locator, type Page } from '@playwright/test'
import { designFile, startWithEntries } from './design-fixture'
import { checkRow, openFinding, unfoldAllChecks, unfoldCheck } from './findings-helpers'

/**
 * A finding of the checks is accepted by an entry of the design module (decision 0233). In the list of findings
 * "Accept …" asks for the reason and writes a decision into the entries file beside the project file, through the door
 * "window"; the first one of a project makes that file. The finding then names its entry and the reason and leaves
 * what needs attention. The project file holds nothing of it. An acceptance is for the finding as it was: when the
 * finding changes it is open again and the entry is to check; when the checks no longer give it, the entry says that it
 * is no longer needed. An entry a script wrote accepts too, and stands in the list until a person confirms it.
 * Invented data: the shelf unit "Musterregal" of the design fixture, its shelf pushed into the left side.
 */
const KEY = 'collision:fb:sl'
const REASON = 'Nut wird vor Ort gefräst'
const moveShelf = (page: Page, x: number) => page.evaluate((to) => window.__projectStore.getState().updateBoard('regal', 'fb', { position: { x: to, y: 350, z: 0 } }), x)

async function openList(page: Page) {
  const light = page.getByTestId('hud-findings')
  await expect(light).not.toHaveAttribute('data-state', 'pending', { timeout: 10_000 })
  await light.click()
  const panel = page.getByTestId('findings-panel')
  await expect(panel).toBeVisible()
  await panel.getByTestId('findings-severity-all').click()
  return { light, panel, row: panel.locator('[data-testid="finding"][data-kind="collision"]'), about: panel.locator('[data-testid="finding"][data-kind="design"]') }
}
/** The list opens as its checks (decision 0334): the collision, and what the design entries say, stand under theirs */
const unfold = (panel: Locator, kind: 'collision' | 'design') => unfoldCheck(panel, kind)

/** Closes the entries panel (its × in the head) */
async function closeEntries(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Entwurfseinträge' })
  await dialog.getByRole('button', { name: 'Schließen' }).first().click()
  await expect(dialog).toHaveCount(0)
}

async function accept(page: Page, row: ReturnType<Page['locator']>) {
  // what can be done with a finding shows on the row that is opened
  await openFinding(row)
  await row.getByTestId('finding-accept').click()
  await expect(row.getByTestId('finding-accept-ok')).toBeDisabled()
  await row.getByTestId('finding-reason-input').fill(REASON)
  await row.getByTestId('finding-reason-input').press('Enter')
  await expect(row).toHaveAttribute('data-state', 'accepted')
}

test('accepting the first finding makes the entries file and writes a decision that points at it; changed and resolved are said', async ({ page }) => {
  // a project file is held, and no entries file lies beside it: the design module is off
  await startWithEntries(page, null)
  await expect(page.getByTestId('hud-design')).toHaveCount(0)
  await moveShelf(page, 10)
  const { light, panel, row, about } = await openList(page)
  await unfold(panel, 'collision')
  await expect(row).toHaveCount(1)
  await expect(row).toHaveAttribute('data-state', 'open')
  await expect(row).toHaveAttribute('data-finding-key', KEY)
  await expect(light).toHaveAttribute('data-warn', 'true')

  await accept(page, row)
  // the entries file was written as a new file, by the window, and holds the decision with its reason and its pointer
  const writes = await page.evaluate(() => (window as any).__designFake.writes)
  expect(writes).toHaveLength(1)
  expect(writes[0].expected).toBeNull()
  const file = await designFile(page)
  expect(file.entries).toHaveLength(1)
  const [e1] = file.entries
  expect(e1).toMatchObject({ id: 'E1', kind: 'decision', status: 'inModel', reason: REASON, statement: 'Befund angenommen, bleibt wie er ist: Kollisionen' })
  expect(e1.links).toEqual([{ kind: 'finding', id: KEY, seen: { self: expect.stringMatching(/^[0-9a-f]{14}$/) } }])
  expect(e1.entered).toMatchObject({ via: 'window', agent: 'person' })
  expect(e1.checked).toMatchObject({ via: 'window', agent: 'person' })
  expect(JSON.stringify(file)).not.toMatch(/8 ?mm/)
  // the project holds nothing of it
  expect(await page.evaluate(() => window.__projectStore.getState().project.findingNotes)).toBeUndefined()

  // the list names the entry and the reason; the finding leaves what needs attention and the light says one is accepted
  await expect(row.getByTestId('finding-reason')).toContainText(`E1 · Begründung: ${REASON}`)
  await expect(light).toHaveAttribute('data-accepted', '1')
  await expect(checkRow(panel, 'design')).toHaveCount(0)
  await panel.getByTestId('findings-severity-attention').click()
  await expect(row).toHaveCount(0)
  await panel.getByTestId('findings-state-accepted').click()
  await expect(row).toHaveCount(1)
  // the design module is on now, with one entry that is OK
  await expect(page.getByTestId('hud-design')).toHaveAttribute('data-not-ok', '0')

  // the shelf moves further in: it is not the finding that was accepted any more
  await moveShelf(page, 6)
  await panel.getByTestId('findings-state-accepted').click()   // any state again
  await expect(row).toHaveAttribute('data-state', 'open')
  await expect(row.getByTestId('finding-changed')).toContainText('Mit E1 angenommen, seither geändert: wieder offen')
  await expect(light).not.toHaveAttribute('data-accepted', '1')
  await unfold(panel, 'design')
  await expect(about).toContainText('der Befund ist nicht mehr der, auf den der Eintrag geschrieben wurde')
  // at the entry, the person checks it against the finding as it is now: accepted again
  await openFinding(row)
  await row.getByTestId('finding-entry').click()
  const entry = page.getByRole('dialog', { name: 'Entwurfseinträge' }).getByTestId('design-entry').and(page.locator('[data-id="E1"]'))
  await expect(entry).toHaveAttribute('data-to-check', 'true')
  await expect(entry.getByTestId('design-link')).toHaveAttribute('data-kind', 'finding')
  await entry.getByTestId('design-confirm').click()
  await expect(entry).toHaveAttribute('data-to-check', 'false')
  await closeEntries(page)
  await expect(row).toHaveAttribute('data-state', 'accepted')

  // the shelf no longer reaches into the side: resolved. Nothing is kept for it; the entry says it is no longer needed
  await moveShelf(page, 18)
  await expect(row).toHaveCount(0)
  await expect(about).toContainText(`die Prüfungen melden den Befund ${KEY} nicht mehr: eine Annahme dafür ist nicht mehr nötig`)
  expect((await designFile(page)).entries).toHaveLength(1)
})

test('an acceptance a script entered accepts too, and stands in the list until a person confirms it in the window', async ({ page }) => {
  await startWithEntries(page, null)
  await moveShelf(page, 10)
  const { panel, row, about } = await openList(page)
  await unfold(panel, 'collision')
  await accept(page, row)
  // the same entry as a script would have written it: the door says "script" (scripts/edit-design.mjs writes it so)
  const scripted = await designFile(page)
  scripted.entries[0].entered.via = 'script'
  await page.evaluate((c) => { (window as any).__designFake.content = c; window.dispatchEvent(new Event('focus')) }, JSON.stringify(scripted, null, 2))
  await unfold(panel, 'design')
  await expect(about).toContainText('per Skript eingetragen, im Fenster nicht bestätigt')
  await expect(row).toHaveAttribute('data-state', 'accepted')
  // it asks for attention until the person confirms the entry
  await panel.getByTestId('findings-severity-attention').click()
  await expect(about).toHaveCount(1)
  await openFinding(about)
  await about.getByTestId('finding-open').click()
  const entry = page.getByRole('dialog', { name: 'Entwurfseinträge' }).getByTestId('design-entry').and(page.locator('[data-id="E1"]'))
  await entry.getByTestId('design-confirm-in-window').click()
  await expect(entry.getByTestId('design-door')).toHaveAttribute('data-door', 'confirmed')
  await closeEntries(page)
  await expect(checkRow(panel, 'design')).toHaveCount(0)
  await panel.getByTestId('findings-severity-all').click()
  await expect(row).toHaveAttribute('data-state', 'accepted')

  // in the assembly workspace the design is read only, and so are the entries: accepting is not offered there and
  // says why; seen, the window's own mark, still is
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('assembly'))
  if (!(await panel.isVisible())) await page.getByTestId('hud-findings').click()
  await panel.getByTestId('findings-severity-all').click()
  await unfoldAllChecks(panel)
  const other = panel.locator('[data-testid="finding"][data-state="open"]:not([data-kind="design"])').first()
  await expect(other).toBeVisible()
  await openFinding(other)
  await expect(other.getByTestId('finding-accept')).toBeDisabled()
  await expect(other.getByTestId('finding-accept')).toHaveAttribute('title', /in der Montage werden Einträge nicht geändert/)
  const key = await other.getAttribute('data-finding-key')
  await other.getByTestId('finding-seen').click()
  await expect(panel.locator(`[data-testid="finding"][data-finding-key="${key}"]`)).toHaveAttribute('data-state', 'seen')
})
