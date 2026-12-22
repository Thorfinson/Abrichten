import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * No answer of the statics reads "holds" for what was not looked at (decision 0471), on the sample cabinet, whose parts all
 * hold: the window's sentence, the folded legend and the light say in the same breath that the joints and the sideways
 * stability were not checked; the binder's first page and the printed assembly instruction carry one and the same block,
 * for the payload set in the statics view. A part that is not checked says so on the model in a few words that fit the
 * view, never in the red of a break; the weight field of thick metal shows no weight while none is known.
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

test('a part that is not checked: a short label that is not red, the whole sentence on hover, and a weight field that guesses nothing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await bootWithSample(page)
  await page.evaluate(() => {
    const board = (id: string, name: string, w: number, h: number, d: number, pos: number[], extra: Record<string, unknown> = {}) => ({ id, name, width: w, height: h, depth: d,
      position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#f5deb3', ...extra })
    window.__projectStore.getState().loadProject({
      id: 'w-holds', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterregal', visible: true, joints: [], boards: [
        board('pfosten', 'Musterpfosten', 60, 2400, 60, [0, 0, 0], { grainDirection: 'height', loadKg: 400 }),
        board('klotzA', 'Klotz A', 100, 200, 100, [600, 0, 0], { grainDirection: 'height' }), board('klotzB', 'Klotz B', 100, 200, 100, [1500, 0, 0], { grainDirection: 'height' }),
        board('stange', 'Musterstange', 1000, 40, 40, [600, 200, 30], { materialId: 'stahl', loadKg: 900 })
      ] }]
    })
    const ui = window.__uiStore.getState()
    if (!ui.showStaticOverlay) ui.toggleStaticOverlay()
  })
  const label = (id: string) => page.locator(`[data-testid="static-label"][data-board-id="${id}"]`)
  const select = (id: string) => page.evaluate((x) => window.__uiStore.getState().selectBoard('a', x), id)

  // the post buckles as a free post and is not checked for it (decision 0471): not in the red of a part that breaks
  await select('pfosten')
  await expect(label('pfosten')).toHaveText('nicht geprüft: oben hält es nichts')
  await expect(label('pfosten')).toHaveAttribute('title', /Verbinde es oben mit einem Teil, das auch ohne es steht, oder befestige es an der Wand$/)
  await expect(label('pfosten')).toHaveCSS('color', 'rgb(244, 244, 245)')
  expect(await page.evaluate(() => { const r = window.__staticSimulation?.()?.results.get('pfosten'); return r ? r.uMax > 1 : null })).toBe(true)

  // the bar: a label that fits, and a field that says that its weight is not known, with the number the reason asks for
  await select('stange')
  await expect(label('stange')).toHaveText('nicht geprüft: voll, hohl oder ein Gerät?')
  await expect(label('stange')).toHaveAttribute('title', /trage sein Gewicht ein \(12,6 kg\)/)
  expect((await label('stange').boundingBox())!.width).toBeLessThan(320)
  const weight = page.getByTestId('board-weight-field')
  await expect(weight).toHaveAttribute('placeholder', '?')
  await expect(page.locator('[title*="Voll wiegt es 12,6 kg"]')).toHaveCount(1)
  // entered, it is computed, and the label is its rating
  await weight.fill('12.6')
  await weight.press('Enter')
  await expect(label('stange')).toHaveText(/^max\. \d+ %/)
})
