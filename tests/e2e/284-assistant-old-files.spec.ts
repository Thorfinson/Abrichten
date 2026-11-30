import { test, expect, type Page } from '@playwright/test'
import { projectFileContent } from '../../src/shared/projectFile'
import { undoState } from './helpers'
import { designFile, entries, startWithEntries } from './design-fixture'
import { CHANGE, boot, musterregal, projectOf, sceneObject, tool } from './assistant-fixture'

/**
 * Old files (spec 11, acceptance criterion 15, for the assistant's door): a project file and an entries file written
 * before any of this load, save and behave as before. Nothing of a proposal is kept in either file, the door of an
 * entry written before reads as it did, and a person's own entry in the window is the window's. Invented data.
 */
const panel = (page: Page) => page.getByRole('dialog', { name: 'Entwurfseinträge' })
const entry = (page: Page, id: string) => panel(page).getByTestId('design-entry').and(page.locator(`[data-id="${id}"]`))

test('a project file loads and saves as before; a proposal that is not accepted leaves nothing in it', async ({ page }) => {
  await boot(page)
  // the file as the app saved it
  await page.evaluate((p) => { window.__projectStore.getState().loadProject(p) }, musterregal())
  const saved = projectFileContent(await projectOf(page))
  // opened again, it is read without a change and written as the same bytes
  expect(await page.evaluate((p) => window.__projectStore.getState().loadProject(p), JSON.parse(saved))).toEqual([])
  expect(projectFileContent(await projectOf(page))).toBe(saved)
  const unsaved = (): Promise<boolean> => page.evaluate(() => { const s = window.__projectStore.getState(); return s.project !== s.savedProject })
  expect(await unsaved()).toBe(false)
  // nothing of the assistant shows while nothing is proposed
  await expect(page.getByTestId('proposal-card')).toHaveCount(0)
  expect(await sceneObject(page, 'proposal-preview')).toBeNull()

  // a proposal is made, looked at and discarded: the file the app would save is the same bytes, and nothing is unsaved
  const told = await tool(page, 'propose_changes', { title: 'Regal breiter', actions: CHANGE })
  expect(told.ok, told.text).toBe(true)
  await expect(page.getByTestId('proposal-card')).toBeVisible()
  expect(await sceneObject(page, 'proposal-preview')).not.toBeNull()
  expect(projectFileContent(await projectOf(page))).toBe(saved)
  expect(await unsaved()).toBe(false)
  await page.getByTestId('proposal-discard').click()
  await expect(page.getByTestId('proposal-card')).toHaveCount(0)
  expect(projectFileContent(await projectOf(page))).toBe(saved)
  expect(await unsaved()).toBe(false)
  expect((await undoState(page)).past).toBe(0)
  // and no field of a proposal is in what is saved
  expect(saved).not.toMatch(/proposal|assistant/i)

  // a proposal that waits when another project is opened goes with the project it was made for
  await tool(page, 'propose_changes', { title: 'Regal breiter', actions: CHANGE })
  await expect(page.getByTestId('proposal-card')).toBeVisible()
  await page.evaluate((p) => { window.__projectStore.getState().loadProject({ ...p, id: 'anderes', name: 'Anderes Regal' }) }, musterregal())
  await expect(page.getByTestId('proposal-card')).toHaveCount(0)
  expect(await page.evaluate(() => (window as any).__assistant.proposals.getState().pending.length)).toBe(0)
  expect(await sceneObject(page, 'proposal-preview')).toBeNull()
})

test('an entries file written before reads as before, and a person\'s entry in the window is the window\'s', async ({ page }) => {
  const original = JSON.stringify(entries(), null, 2)
  await startWithEntries(page, original)
  await page.waitForFunction(() => (window as any).__assistant && (window as any).__designStore.getState().status === 'loaded')
  await page.getByTestId('hud-design').click()
  // written before the door was recorded: not known, also where the file says an AI wrote the entry — never the assistant's
  for (const id of ['E1', 'E2', 'E5']) {
    await entry(page, id).getByTestId('design-entry-row').click()
    const door = entry(page, id).getByTestId('design-door')
    await expect(door).toHaveAttribute('data-door', 'unknown')
    await expect(door).toContainText('Nicht bekannt, ob im Fenster oder per Skript eingetragen')
  }
  // nothing was written by reading, and the file is the same bytes
  expect(await page.evaluate(() => (window as any).__designFake.writes.length)).toBe(0)
  expect(JSON.stringify(await designFile(page), null, 2)).toBe(original)
  // the reading tool reads it, and writes nothing
  const read = await tool(page, 'entries')
  expect(read.ok).toBe(true)
  expect(read.text).toContain('E2 [Anforderung, entschieden] Fachboden mindestens 18 mm')
  expect(await page.evaluate(() => (window as any).__designFake.writes.length)).toBe(0)

  // a person confirms an old entry in the window: confirmed, as before — no word of the assistant
  await entry(page, 'E1').getByTestId('design-confirm-in-window').click()
  await expect(entry(page, 'E1').getByTestId('design-door')).toHaveAttribute('data-door', 'confirmed')
  await expect(entry(page, 'E1').getByTestId('design-door')).toContainText('Im Fenster bestätigt')
  await expect(entry(page, 'E1').getByTestId('design-door')).not.toContainText('Assistent')
  // and a new entry a person types in the window is the window's
  await panel(page).getByTestId('design-new').click()
  await panel(page).getByTestId('design-form-statement').fill('Sockel 100 mm')
  await panel(page).getByTestId('design-form-save').click()
  await expect(entry(page, 'E6')).toBeVisible()
  const e6 = (await designFile(page)).entries.find((e: any) => e.id === 'E6')
  expect(e6.entered).toMatchObject({ agent: 'person', via: 'window' })
  await entry(page, 'E6').getByTestId('design-entry-row').click()
  await expect(entry(page, 'E6').getByTestId('design-door')).toHaveAttribute('data-door', 'window')
  await expect(entry(page, 'E6').getByTestId('design-door')).toContainText('Im Fenster eingetragen')
})
