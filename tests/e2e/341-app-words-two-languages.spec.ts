import { test, expect, type Page } from '@playwright/test'
import { boot, projectOf } from './door-fixture'

/**
 * The app's own words in a stored text, in both languages at once (spec 13 part P6, decision 0427). An invented shelf
 * "Musterregal" whose texts are written in German, its assembly called "Shelf" in English; the window in English. What
 * the window makes in the app's words — a new step, a suggested order, the corner of a new room, the carcass tool's
 * parts — is written in German, the project's language, with English beside it, marked as the app's, and shows in
 * English. A project that states no language gets one text in the window's language, as before; a new project in an
 * English window is called "New project".
 */

const board = (id: string, name: string, w: number, h: number, d: number, x: number, y: number) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', role: 'carcass'
})
const musterregal = (stated: boolean) => ({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', ...(stated ? { textLanguage: 'de' } : {}),
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [], boards: [
    board('links', 'Seite links', 18, 720, 300, 0, 0), board('rechts', 'Seite rechts', 18, 720, 300, 582, 0), board('boden', 'Boden', 564, 18, 300, 18, 0)
  ] }]
})

/** The app in an English window with the shelf loaded; `stated`: the project says its texts are German */
async function start(page: Page, stated: boolean): Promise<void> {
  await page.addInitScript(() => { try { localStorage.setItem('abrichten-language', 'en') } catch { /* */ } })
  await boot(page)
  await page.evaluate((p) => {
    const s = window.__projectStore.getState()
    s.loadProject(p)
    if (p.textLanguage) (window.__projectStore.getState() as unknown as { setTexts: (t: unknown, l: string, x: Record<string, string>) => void }).setTexts({ assembly: 'r' }, 'en', { name: 'Shelf' })
    window.__projectStore.getState().markSaved()
  }, musterregal(stated))
}

test('a new step and a suggested order are written in German with English beside them, and show in English', async ({ page }) => {
  await start(page, true)
  await page.evaluate(() => window.__uiStore.getState().setAssemblyMode(true))
  const panel = page.getByTestId('assembly-panel')
  await panel.getByRole('button', { name: '+ Step' }).first().click()
  await expect.poll(async () => (await projectOf(page)).assemblySteps?.[0]?.title).toBe('Neuer Schritt')
  const made = (await projectOf(page)).assemblySteps[0]
  expect(made.translations.en.title).toMatchObject({ text: 'New step', app: true })
  expect(made.translations.en.title.unread).toBeUndefined()
  expect(made.translations.base).toBeUndefined()
  // shown in English: in the step list, and in the panel's field of the window's language (a step without parts opens
  // for editing, its title in an input)
  await expect(page.getByTestId('assembly-step-list')).toContainText('New step')
  await expect(panel.locator('[data-testid="assembly-step-title-field"] input[data-text-lang="en"]')).toHaveValue('New step')
  // the suggested order replaces it: each title in both, the assembly by its name in each language
  await page.evaluate(() => window.__uiStore.getState().setAssemblyLevel(1))
  await panel.getByTestId('assembly-suggest').click()
  await expect.poll(async () => (await projectOf(page)).assemblySteps?.[0]?.title, { timeout: 20_000 }).toMatch(/^Korpus: Regal/)
  const suggested = (await projectOf(page)).assemblySteps[0]
  expect(suggested.translations.en.title.text).toMatch(/^Carcass: Shelf/)
  expect(suggested.translations.en.title.app).toBe(true)
  // the overview names no step until one is asked for: the step list shows every title
  await expect(page.getByTestId('assembly-step-list')).toContainText('Carcass: Shelf')
})

test('the corner of a new room and the carcass tool\'s parts are written in both languages', async ({ page }) => {
  await start(page, true)
  await page.evaluate(() => window.__uiStore.getState().setShowRoomPanel(true))
  await page.getByTestId('room-corner-start').click()
  await expect.poll(async () => (await projectOf(page)).room?.elements?.length).toBe(3)
  const back = (await projectOf(page)).room.elements[0]
  expect(back.name).toBe('Wand hinten')
  expect(back.translations.en.name).toMatchObject({ text: 'Back wall', app: true })
  expect(back.translations.en['position.x.source']).toMatchObject({ text: 'room corner at the origin', app: true })
  await page.evaluate(() => window.__uiStore.getState().setShowRoomPanel(false))

  await page.evaluate(() => window.__uiStore.getState().setShowKorpusPanel(true))
  const korpus = page.getByRole('dialog', { name: 'Cabinet Generator' })
  await expect(korpus.getByRole('cell', { name: 'Left Side', exact: true })).toBeVisible()
  await korpus.getByRole('button', { name: 'Generate Cabinet' }).click()
  await expect.poll(async () => (await projectOf(page)).assemblies.length).toBe(2)
  const cabinet = (await projectOf(page)).assemblies[1]
  expect(cabinet.name).toBe('Korpus')
  expect(cabinet.translations.en.name).toMatchObject({ text: 'Cabinet', app: true })
  expect(cabinet.boards[0].name).toBe('Seite Links')
  expect(cabinet.boards[0].translations.en.name).toMatchObject({ text: 'Left Side', app: true })
})

test('a project that states no language gets one text in the window\'s; a new project is "New project"', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('abrichten-language', 'en') } catch { /* */ } })
  await boot(page)
  expect((await projectOf(page)).name).toBe('New project')
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), musterregal(false))
  await page.evaluate(() => window.__uiStore.getState().setAssemblyMode(true))
  await page.getByTestId('assembly-panel').getByRole('button', { name: '+ Step' }).first().click()
  await expect.poll(async () => (await projectOf(page)).assemblySteps?.[0]?.title).toBe('New step')
  expect((await projectOf(page)).assemblySteps[0].translations).toBeUndefined()
})
