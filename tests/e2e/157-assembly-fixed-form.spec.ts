import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * The fixed form of a step in the step panel and the printed instruction (decision 0215): before, do, check, after; a
 * hold point for a step that sets a slab of stone, as for one that glues; where there is play. Invented data: a shelf
 * unit "Regal" with a granite top on an elastic bed and a shelf laid in loose on a rail.
 */
async function loadShelf(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate(() => {
    const board = (id: string, name: string, size: number[], at: number[], extra = {}) => ({
      id, name, width: size[0], height: size[1], depth: size[2], position: { x: at[0], y: at[1], z: at[2] }, rotation: { x: 0, y: 0, z: 0 },
      materialId: 'multiplex-birke', color: '#ccbb99', ...extra
    })
    const screws = [{ id: 's', type: 'wood_screw', diameter: 4, length: 50, quantity: 2, headType: 'countersunk', material: 'steel' }]
    const joint = (a: string, b: string, type = 'screw', fasteners = screws) => ({ id: `${a}~${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
    window.__projectStore.getState().loadProject({
      id: 'regal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Regal', visible: true,
        boards: [
          board('links', 'Seite links', [18, 720, 300], [0, 0, 0]), board('rechts', 'Seite rechts', [18, 720, 300], [582, 0, 0]),
          board('boden', 'Boden', [564, 18, 300], [18, 0, 0]), board('leiste', 'Leiste', [564, 40, 18], [18, 300, 0]),
          board('fach', 'Fachboden', [564, 18, 280], [18, 340, 18]),
          board('platte', 'Deckplatte', [600, 30, 300], [0, 720, 0], { materialId: 'granit' })
        ],
        joints: [joint('boden', 'links'), joint('boden', 'rechts'), joint('leiste', 'links'), joint('leiste', 'rechts'),
          joint('fach', 'leiste', 'loose', []), joint('platte', 'links', 'bed', []), joint('platte', 'rechts', 'bed', [])] }],
      assemblySteps: [
        { id: 's1', title: 'Korpus', boardIds: ['links', 'rechts', 'boden'] },
        { id: 's2', title: 'Fach', boardIds: ['leiste', 'fach'] },
        { id: 's3', title: 'Deckplatte', boardIds: ['platte'] }
      ]
    })
    window.__uiStore.getState().setWorkspace('assembly')
  })
}

test('the step panel has the fixed form: before, do, check, after, each with its lines', async ({ page }) => {
  await loadShelf(page)
  const panel = page.getByTestId('assembly-panel')
  await page.evaluate(() => { window.__uiStore.getState().setAssemblyLevel(2); window.__uiStore.getState().setAssemblyStep(1) })
  await expect(panel.getByTestId('assembly-step-label')).toContainText('2')
  // the four phases, in this order
  expect(await panel.getByTestId('assembly-phase').evaluateAll((els) => els.map((e) => e.getAttribute('data-phase')))).toEqual(['before', 'do', 'check', 'after'])
  await expect(panel.getByTestId('assembly-step-before')).toContainText(/Vorher fertig und geprüft: Schritt 1|Done and checked before: step 1/)
  // where there is play: the shelf laid in loose
  const play = panel.getByTestId('assembly-step-checks').locator('[data-kind="play"]')
  await expect(play).toContainText(/Spiel: Regal \d+ –|Play: Regal \d+ –/)
  await expect(play.getByRole('button', { name: /^Regal \d+ Fachboden$/ })).toBeVisible()
  await expect(panel.getByTestId('assembly-step-state')).toContainText(/kippt nicht|does not tip/)
  // the parts and how they come in are under "do": after its heading, before the heading of "check"
  const order = await panel.evaluate((el) => {
    const top = (sel: string): number => el.querySelector(sel)!.getBoundingClientRect().top
    return [top('[data-phase="do"]'), top('[data-testid="assembly-step-parts"]'), top('[data-testid="assembly-step-insert"]'), top('[data-phase="check"]'), top('[data-testid="assembly-step-checks"]'), top('[data-phase="after"]'), top('[data-testid="assembly-step-state"]')]
  })
  expect([...order].sort((a, b) => a - b)).toEqual(order)
  // a step that only screws and lays in has no hold point
  await expect(panel.getByTestId('assembly-hold-point')).toHaveCount(0)
})

test('a step that sets a slab of stone has a hold point, in the window and in the printed instruction', async ({ page }) => {
  await loadShelf(page)
  const panel = page.getByTestId('assembly-panel')
  await page.evaluate(() => { window.__uiStore.getState().setAssemblyLevel(2); window.__uiStore.getState().setAssemblyStep(2) })
  const hold = panel.getByTestId('assembly-hold-point')
  await expect(hold).toHaveAttribute('data-reasons', 'brittle')
  await expect(hold).toContainText(/ein Teil aus Stein, Keramik oder Glas ab \(Regal \d+\)|a part of stone, ceramic or glass \(Regal \d+\)/)
  await expect(hold.getByRole('button', { name: /^Regal \d+ Deckplatte$/ })).toBeVisible()
  await expect(hold).toContainText(/Auflager ist eben|bearing is level/)
  await expect(hold).not.toContainText(/Leim|glue/)
  // it stands under "before", above what is done
  const order = await panel.evaluate((el) => ['[data-phase="before"]', '[data-testid="assembly-hold-point"]', '[data-phase="do"]'].map((s) => el.querySelector(s)!.getBoundingClientRect().top))
  expect([...order].sort((a, b) => a - b)).toEqual(order)
  await expect(panel.getByTestId('assembly-step-do')).toContainText(/Stein, Keramik oder Glas wird gesetzt|Stone, ceramic or glass is set down/)
  // the overview marks the step as one that cannot be undone
  // (among all steps; the overview starts on the steps that need attention, decision 0324)
  await page.evaluate(() => { window.__uiStore.getState().setAssemblyLevel(1); window.__uiStore.getState().setAssemblyOverview('all') })
  await expect(panel.getByTestId('assembly-overview-step').nth(2).locator('[data-mark="glue"]')).toHaveCount(1)
  await expect(panel.getByTestId('assembly-overview-step').nth(0).locator('[data-mark="glue"]')).toHaveCount(0)

  // the printed instruction carries the same form and the hold point
  await page.evaluate(() => window.__uiStore.getState().setAssemblyLevel(2))
  // (the document as the app hands it to the print frame, kept instead of printed)
  await page.evaluate(() => {
    const w = window as any
    w.__printed = []
    const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      configurable: true,
      get() {
        const win = desc.get!.call(this)
        const frame = this as HTMLIFrameElement
        if (win) win.print = () => w.__printed.push(frame.getAttribute('srcdoc'))
        return win
      }
    })
  })
  await panel.getByRole('button', { name: /^(Anleitung drucken|Print instructions?)$/ }).click()
  await expect.poll(() => page.evaluate(() => (window as any).__printed.length)).toBe(1)
  const html: string = await page.evaluate(() => (window as any).__printed[0])
  const third = html.slice(html.lastIndexOf('<section class="step">'))
  const at = ['data-phase="before"', 'data-hold-point', 'data-phase="do"', 'data-phase="check"', 'data-phase="after"'].map((x) => third.indexOf(x))
  expect(at.every((x) => x >= 0)).toBe(true)
  expect([...at].sort((a, b) => a - b)).toEqual(at)
})
