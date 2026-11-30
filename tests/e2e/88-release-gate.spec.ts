import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { bootWithSample } from './helpers'

/**
 * The release gate of the workshop outputs (decision 0080). Until released, every output and print says
 * "Entwurf – nicht freigegeben": the cut list (screen, print, CSV, DXF), the sheet layout and its SVG, the
 * drilling list, the shop drawings and their DXF, the order list. Releasing is deliberate, with a question;
 * after a change to a part the release no longer holds, and the outputs say so and name what changed. In the
 * assembly workspace releasing is locked, as every change of the design.
 */

const DRAFT = 'Entwurf – nicht freigegeben'
const markOf = (page: Page) => page.getByTestId('release-mark')
const show = (page: Page, setter: string) => page.evaluate((s) => (window.__uiStore.getState() as any)[s](true), setter)
const hide = (page: Page, setter: string) => page.evaluate((s) => (window.__uiStore.getState() as any)[s](false), setter)

/** Catch what the app prints (through a sandboxed iframe), as in 21-calc-panels */
async function catchPrints(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const w = window as any
    w.__printed = []
    const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      configurable: true,
      get() {
        const win = desc.get!.call(this)
        if (win) win.print = () => w.__printed.push(win.document.documentElement.outerHTML)
        return win
      }
    })
  })
  return () => page.evaluate(() => (window as any).__printed as string[])
}

test('until released, every workshop output and print says "Entwurf – nicht freigegeben"', async ({ page }) => {
  await bootWithSample(page)
  const printed = await catchPrints(page)
  for (const setter of ['setShowCuttingList', 'setShowBarPlanPanel', 'setShowNestingPanel', 'setShowBoringPanel', 'setShowShopDrawingsPanel', 'setShowOrderListPanel']) {
    await show(page, setter)
    await expect(markOf(page), setter).toHaveAttribute('data-state', 'draft')
    await expect(markOf(page), setter).toContainText(DRAFT)
    await hide(page, setter)
  }
  // cut list: print, CSV (the mark after the table, the header first), DXF
  await show(page, 'setShowCuttingList')
  const list = page.getByRole('dialog', { name: /Zuschnittliste/ })
  await list.getByRole('button', { name: 'PDF drucken' }).click()
  await expect.poll(async () => (await printed()).length).toBe(1)
  const html = (await printed())[0]
  expect(html).toContain(`<title>[${DRAFT}]`)
  expect(html).toMatch(/<div class="release-mark" data-release="draft"[^>]*>Entwurf – nicht freigegeben/)
  let download = page.waitForEvent('download')
  await list.getByRole('button', { name: /Als CSV exportieren/ }).click()
  const csvFile = await download
  expect(csvFile.suggestedFilename()).toMatch(/_Entwurf\.csv$/)
  const csv = (await readFile((await csvFile.path())!, 'utf8')).split('\n')
  expect(csv[0]).toMatch(/^"Nr\."/)
  expect(csv.at(-1)).toBe(`"${DRAFT}"`)
  download = page.waitForEvent('download')
  await list.getByRole('button', { name: /DXF/ }).click()
  const dxf = (await readFile((await (await download).path())!, 'utf8')).split('\n')
  expect(dxf.slice(0, 2)).toEqual(['999', DRAFT])
  await hide(page, 'setShowCuttingList')
  // shop drawings: the preview and the print carry it
  await show(page, 'setShowShopDrawingsPanel')
  await expect(page.frameLocator('iframe[title]').locator('.release-mark')).toHaveText(DRAFT)
  await hide(page, 'setShowShopDrawingsPanel')
  // the sheet layout: in the sheet it exports; on the screen once, in the dialog's bar, not again on the sheet shown
  // (decision 0268)
  await show(page, 'setShowNestingPanel')
  const nesting = page.getByRole('dialog', { name: 'Plattenbelegung' })
  await expect(nesting.getByTestId('release-mark')).toContainText(DRAFT)
  await expect(page.getByTestId('nesting-preview').locator('svg')).toBeVisible()
  await expect(page.getByTestId('nesting-preview').locator('text[data-release="draft"]')).toHaveCount(0)
  download = page.waitForEvent('download')
  await nesting.getByRole('button', { name: 'Diese Platte als SVG' }).click()
  expect(await readFile((await (await download).path())!, 'utf8')).toMatch(/data-release="draft"[^>]*>Entwurf – nicht freigegeben</)
})

test('releasing asks first; a change voids the release and is named; released again it holds', async ({ page }) => {
  await bootWithSample(page)
  await show(page, 'setShowCuttingList')
  await markOf(page).getByTestId('release-open').click()
  const gate = page.getByRole('dialog', { name: 'Freigabe zum Zuschnitt' })
  await expect(gate.getByTestId('release-state')).toHaveText(DRAFT)
  await expect(gate).toContainText('6 Teile')
  await gate.getByTestId('release-start').click()
  // nothing is released before the answer
  await expect(gate.getByTestId('release-asking')).toBeVisible()
  expect(await page.evaluate(() => window.__projectStore.getState().project.release)).toBeUndefined()
  await gate.getByTestId('release-confirm').click()
  await expect(gate.getByTestId('release-state')).toHaveAttribute('data-state', 'released')
  await page.keyboard.press('Escape')
  await expect(gate).toHaveCount(0)
  await expect(markOf(page)).toHaveAttribute('data-state', 'released')
  await expect(markOf(page)).toContainText(/^Freigegeben zum Zuschnitt am .+ · Stand [0-9a-f]{8}/)

  // a part is made narrower: the release no longer holds, and the change is named with the part's label
  const label = await page.evaluate(() => {
    const s = window.__projectStore.getState()
    s.updateBoard('asm-1', 'b-einlegeboden', { width: 560 })
    const a = s.project.assemblies[0]
    return `${a.name.split(' ')[0]} ${a.boards.find((b: any) => b.id === 'b-einlegeboden').partNo}`
  })
  await expect(markOf(page)).toHaveAttribute('data-state', 'void')
  await expect(markOf(page)).toContainText('Entwurf – nicht freigegeben · Freigabe vom')
  await expect(markOf(page).getByTestId('release-changes')).toHaveText(new RegExp(`Seit der Freigabe geändert: ${label} Einlegeboden \\(Maße\\)`))
  await markOf(page).getByTestId('release-open').click()
  await expect(gate.getByTestId('release-panel-changes')).toContainText(`${label} Einlegeboden (Maße)`)
  await gate.getByTestId('release-start').click()
  await gate.getByTestId('release-confirm').click()
  await expect(gate.getByTestId('release-state')).toHaveAttribute('data-state', 'released')
  // withdrawn, it is a draft again
  await gate.getByTestId('release-withdraw').click()
  await expect(gate.getByTestId('release-state')).toHaveAttribute('data-state', 'draft')
})

test('in the assembly workspace releasing is locked like every change of the design', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('assembly'))
  await show(page, 'setShowReleasePanel')
  const gate = page.getByRole('dialog', { name: 'Freigabe zum Zuschnitt' })
  await expect(gate.getByTestId('release-start')).toBeDisabled()
  await expect(gate.getByTestId('release-locked')).toContainText('Entwurf')
  await page.evaluate(() => window.__projectStore.getState().setReleased(true))
  expect(await page.evaluate(() => window.__projectStore.getState().project.release)).toBeUndefined()
  // reading the outputs stays open there, marked as a draft
  await hide(page, 'setShowReleasePanel')
  await show(page, 'setShowCuttingList')
  await expect(markOf(page)).toHaveAttribute('data-state', 'draft')
})
