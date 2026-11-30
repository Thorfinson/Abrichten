import { test, expect, type Page } from '@playwright/test'
import { boot, start, tool } from './door-fixture'
import { chooseRealistic, openIn3d } from './realistic-helpers'
import { kitchenProject } from './realistic-fixture'

/**
 * Where the assistant's proposal card sits, and what the view does while a proposal waits (spec 11, gaps the parts
 * before left; decisions 0343, 0362).
 *  - The card sat at the model's top left. It sits in the top right corner now, the one corner no other card of the
 *    canvas is anchored in, clear of the tool strip, the bar along the bottom and the floating properties card; it
 *    fits a model area 360 px wide.
 *  - The realistic look of the 3D view draws no proposal. While a change to the design waits, the view goes back to
 *    the working look, where the preview is drawn, and says so.
 * The rule without a window: tests/unit/proposal-card-place.test.mjs. Invented data: "Musterregal", "Musterküche".
 */
const CHANGE = { title: 'Seite 10 mm weiter', actions: [{ action: 'updateBoard', args: ['r', 'rechts', { position: { x: 592, y: 0, z: 0 } }] }] }
type Box = { x: number; y: number; width: number; height: number }
const boxOf = async (page: Page, selector: string): Promise<Box | null> => page.locator(selector).first().boundingBox()
const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

test('the card sits in the canvas\' top right corner, clear of the other cards, and fits a narrow model area', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 800 })
  await start(page)
  expect((await tool(page, 'propose_changes', CHANGE)).ok).toBe(true)
  const card = page.getByTestId('proposal-card')
  await expect(card).toBeVisible()
  const area = (await boxOf(page, '[data-canvas-area]'))!
  let box = (await card.boundingBox())!
  // top right: 12 px off the canvas' edges, its own width; the top left of the model is free
  expect(Math.round(area.x + area.width - (box.x + box.width))).toBe(12)
  expect(Math.round(box.y - area.y)).toBe(12)
  expect(Math.round(box.width)).toBe(320)
  expect(box.x).toBeGreaterThan(area.x + area.width / 2)
  // clear of the tool strip, the HUD along the bottom, and the message line
  for (const other of ['[role="toolbar"][aria-orientation="vertical"]', '[data-testid="canvas-bottom-bar"] > *']) {
    const b = await boxOf(page, other)
    if (b) expect(overlap(box, b), `the card lies on ${other}`).toBe(false)
  }
  // a part selected: the properties card floats at the bottom right, and the proposal card keeps off it
  await page.evaluate(() => window.__uiStore.getState().selectBoard('r', 'links'))
  const properties = page.locator('[data-testid="properties-card"][data-docked="false"]')
  await expect(properties).toBeVisible()
  await expect.poll(async () => overlap((await card.boundingBox())!, (await properties.boundingBox())!)).toBe(false)
  // a low window: no room above the properties card — the proposal card goes beside it
  await page.setViewportSize({ width: 1400, height: 430 })
  await expect.poll(async () => overlap((await card.boundingBox())!, (await properties.boundingBox())!)).toBe(false)
  box = (await card.boundingBox())!
  expect(box.x).toBeGreaterThan(area.x + 56)

  // a model area 360 px wide (the least the model keeps beside a docked output): the card fits and leaves the tool strip free
  await page.evaluate(() => window.__uiStore.getState().deselectAll())
  await page.setViewportSize({ width: 1400, height: 800 })
  await page.evaluate(() => { (document.querySelector('[data-canvas-area]') as HTMLElement).parentElement!.style.maxWidth = '360px' })
  await expect.poll(async () => Math.round((await boxOf(page, '[data-canvas-area]'))!.width)).toBe(360)
  await expect.poll(async () => Math.round((await card.boundingBox())!.width)).toBe(280)
  const narrow = (await boxOf(page, '[data-canvas-area]'))!
  box = (await card.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(narrow.x + 56)
  expect(box.x + box.width).toBeLessThanOrEqual(narrow.x + narrow.width)
  const strip = await boxOf(page, '[role="toolbar"][aria-orientation="vertical"]')
  if (strip) expect(overlap(box, strip)).toBe(false)
  // the card's buttons are in it and can be used
  await expect(card.getByTestId('proposal-accept')).toBeVisible()
  await expect(card.getByTestId('proposal-discard')).toBeVisible()
})

test('while a change waits the 3D view goes back to the working look, and says so; it is the person\'s look again afterwards', async ({ page }) => {
  test.setTimeout(180_000)
  await boot(page)
  await openIn3d(page, kitchenProject({ name: 'Musterküche' }))
  const first = await page.evaluate(() => { const a = window.__projectStore.getState().project.assemblies[0]; return { assembly: a.id, board: a.boards[0].id, x: a.boards[0].position.x } })
  await chooseRealistic(page)
  expect(await page.evaluate(() => window.__uiStore.getState().viewLook)).toBe('realistic')

  // a proposal of entries changes no part: the look stays
  // (no project file is held here, so none can be made: the look is untouched by the refusal too)
  const move = { title: 'Ein Teil 10 mm weiter', actions: [{ action: 'updateBoard', args: [first.assembly, first.board, { position: { x: first.x + 10, y: 0, z: 0 } }] }] }
  const told = await tool(page, 'propose_changes', move)
  expect(told.ok, told.text).toBe(true)
  // back to the working look, where the preview is drawn — said on the card and in the message line
  await expect.poll(() => page.evaluate(() => window.__uiStore.getState().viewLook)).toBe('working')
  const card = page.getByTestId('proposal-card')
  const said = 'Die 3D-Ansicht zeigt wieder die Arbeitsansicht: Die realistische Darstellung zeichnet keinen Vorschlag. Nach dem Annehmen oder Verwerfen kannst du sie wieder wählen.'
  await expect(card.getByTestId('proposal-working-look')).toHaveText(said)
  await expect(page.getByTestId('app-toast')).toContainText(said)
  await expect(page.getByTestId('realistic-controls')).toHaveCount(0)
  await expect.poll(() => page.evaluate((id) => !!(window as any).__r3f.scene.getObjectByName(`proposal:now:${id}`), first.board)).toBe(true)
  // chosen again while the proposal waits: it goes back again
  await page.getByTestId('look-realistic').click()
  await expect.poll(() => page.evaluate(() => window.__uiStore.getState().viewLook)).toBe('working')
  // discarded: the look is the person's to choose again, and stays
  await card.getByTestId('proposal-discard').click()
  await expect(card).toHaveCount(0)
  await page.getByTestId('look-realistic').click()
  await expect(page.getByTestId('realistic-controls')).toHaveAttribute('data-ready', 'true', { timeout: 120_000 })
  expect(await page.evaluate(() => window.__uiStore.getState().viewLook)).toBe('realistic')
})
