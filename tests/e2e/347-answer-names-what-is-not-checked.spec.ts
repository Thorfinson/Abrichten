import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * No answer of the statics reads "holds" for what was not looked at (decision 0471), on the sample cabinet, whose parts all
 * hold: the window's sentence, the folded legend and the light say in the same breath that the joints and the sideways
 * stability were not checked; the binder's first page and the printed assembly instruction carry one and the same block,
 * for the payload set in the statics view.
 */

/** Stub print() on every iframe window the app creates, keeping what would be printed. */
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
const block = (html: string): string | undefined => /<div data-planned-load[^>]*>.*?<\/div>/s.exec(html)?.[0]

test('the good answer is about the parts, and names what was not checked, open and folded', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
  const answer = page.getByTestId('static-answer')
  await expect(answer).toHaveAttribute('data-verdict', 'partsHold')
  await expect(answer).toContainText('Die Teile halten nach dieser Rechnung (Biegung, Knicken, Auflagerdruck); nicht geprüft: ob die Verbindungen (Schrauben, Leim) stark genug sind')
  await page.evaluate(() => { window.__uiStore.getState().setShowStaticSummary(false); window.__uiStore.getState().toggleStaticOverlay() })
  await expect(page.getByTestId('static-legend')).toHaveAttribute('data-collapsed', 'true')
  await expect(page.getByTestId('static-legend-answer')).toHaveText('Teile halten')
  await expect(page.getByTestId('static-legend-not-checked')).toHaveText('Verbindungen, seitliche Steifigkeit: nicht geprüft')
})

test('the binder and the printed instruction carry the same lines, for the load set in the statics view', async ({ page }) => {
  await bootWithSample(page)
  const printed = await catchPrints(page)
  await page.evaluate(() => {
    const store = window.__projectStore.getState()
    store.setAssemblySteps([{ id: 's1', title: 'Alles', boardIds: store.project.assemblies.flatMap((a: any) => a.boards.map((b: any) => b.id)) }])
    window.__uiStore.getState().setShowBinderPanel(true)
  })
  const lines = page.frameLocator('iframe[title="Vorschau der Werkstattmappe"]').locator('[data-section="cover"] [data-planned-load]')
  await expect(lines).toContainText('Gerechnet mit 20 kg auf jedem Fachboden.')
  await expect(lines).toContainText('Nicht geprüft: ob die Verbindungen')
  // another payload in the statics view: the preview follows, and both prints say it
  await page.evaluate(() => window.__uiStore.getState().setStaticLoadKg(35))
  await expect(lines).toContainText('Gerechnet mit 35 kg auf jedem Fachboden.')
  await page.getByRole('dialog', { name: 'Werkstattmappe' }).getByRole('button', { name: 'Mappe drucken' }).click()
  await expect.poll(async () => (await printed()).length).toBe(1)
  await page.evaluate(() => { window.__uiStore.getState().setShowBinderPanel(false); window.__uiStore.getState().setWorkspace('assembly') })
  await page.getByRole('button', { name: 'Anleitung drucken' }).click()
  await expect.poll(async () => (await printed()).length).toBe(2)
  const [binder, instruction] = (await printed()).map(block)
  expect(binder).toContain('Gerechnet mit 35 kg')
  expect(instruction).toBe(binder)
})
