import { test, expect, type Page } from '@playwright/test'
import './helpers'

/**
 * An empty project says how to start (review 1.4): a hint in the middle of the canvas with three actions — a carcass
 * from the Korpus generator, a single board, the small sample — that goes with the first part and comes back with
 * the next empty project. Not in the assembly workspace, where those actions do not work.
 */
async function emptyProject(page: Page): Promise<void> {
  await page.addInitScript(() => { try { localStorage.removeItem('abrichten-welcomed') } catch { /* */ } })
  await page.goto('/')
  await page.getByRole('button', { name: /^(Leeres Projekt|Empty project)$/ }).click()
  await page.waitForFunction(() => !!window.__r3f)
}
const hint = (page: Page) => page.getByTestId('empty-project-hint')
const parts = (page: Page) => page.evaluate(() => window.__projectStore.getState().project.assemblies.reduce((n: number, a: any) => n + a.boards.length, 0))

test('the empty canvas offers a carcass, a board and the sample, and the hint goes with the first part', async ({ page }) => {
  await emptyProject(page)
  await expect(hint(page)).toBeVisible()
  await expect(hint(page).getByRole('button')).toHaveCount(3)
  // in the middle of the canvas
  const canvas = await page.evaluate(() => { const r = window.__r3f.gl.domElement.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })
  const box = (await hint(page).boundingBox())!
  expect(Math.abs(box.x + box.width / 2 - canvas.x)).toBeLessThan(20)
  expect(Math.abs(box.y + box.height / 2 - canvas.y)).toBeLessThan(20)

  // a single board: there is a part, the hint is gone
  await page.getByTestId('empty-board').click()
  expect(await parts(page)).toBe(1)
  await expect(hint(page)).toHaveCount(0)

  // the next empty project brings it back; the carcass opens the generator, whose parts take it away
  await page.evaluate(() => window.__projectStore.getState().resetProject())
  await expect(hint(page)).toBeVisible()
  await page.getByTestId('empty-korpus').click()
  const korpus = page.getByRole('dialog', { name: /Korpus-Generator|Cabinet Generator/ })
  await expect(korpus).toBeVisible()
  await korpus.getByRole('button', { name: /^(Korpus erstellen|Generate Cabinet)$/ }).click()
  expect(await parts(page)).toBeGreaterThan(0)
  await expect(hint(page)).toHaveCount(0)
})

test('the third action loads the small sample; in the assembly workspace there is no hint', async ({ page }) => {
  await emptyProject(page)
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('assembly'))
  await expect(hint(page)).toHaveCount(0)
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('design'))
  await expect(hint(page)).toBeVisible()
  page.on('dialog', (d) => { void d.accept() })   // were there unsaved changes, it would ask first
  await page.getByTestId('empty-example').click()
  await expect.poll(() => parts(page)).toBe(6)
  await expect(hint(page)).toHaveCount(0)
})
