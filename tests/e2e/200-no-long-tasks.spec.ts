import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, projectToCanvas } from './helpers'
import { largeKitchen } from './large-fixture'

/**
 * The window does not freeze (decision 0260): on a project of the size the app is made for (the invented row of
 * cabinets "Musterzeile", about 160 parts, 220 joints and 69 assembly steps), a selection click, a 1 mm nudge and
 * stepping through the assembly workspace leave no task on the window's thread longer than LONG_TASK_MS, while the
 * statics and the checks of every step are worked out in their workers; the lights say they are computing until the
 * result is there, and then show it.
 *
 * LONG_TASK_MS: before this work the statics of a nudge ran on the window's thread (0.4 s on this model, 1.3 s on the
 * example) and the checks of every step after it (1.2 s here, 5.7 s on the example, once per place that showed the
 * findings). Now the longest tasks are the frames the software renderer of a headless browser draws (about 50 to
 * 150 ms on the machine this was written on, much less with a graphics card) and the list of findings made from a
 * result (under 100 ms). 400 ms holds with a wide margin and still fails for any check run on the window's thread.
 */
const LONG_TASK_MS = 400
/** A step change in the assembly workspace answers within this (key to the frame that shows the step), ms */
const STEP_CHANGE_MS = 250

declare global { interface Window { __longTasks?: { start: number; duration: number }[] } }

async function bootLarge(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.__longTasks = []
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__longTasks!.push({ start: e.startTime, duration: e.duration })
    }).observe({ type: 'longtask', buffered: true })
  })
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), largeKitchen() as unknown)
  await expect.poll(() => page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards.length)).toBeGreaterThan(150)
  await page.evaluate(() => window.__uiStore.getState().triggerFitView())
}

/** The statics of the model now are there (not computing) */
async function staticsFresh(page: Page): Promise<void> {
  await expect(page.getByTestId('hud-statics')).not.toHaveAttribute('data-computing', 'true', { timeout: 20_000 })
  await expect.poll(() => page.evaluate(() => window.__checkRuns!.getState().statics.done?.input.assemblies === window.__projectStore.getState().project.assemblies), { timeout: 20_000 }).toBe(true)
}

const now = (page: Page) => page.evaluate(() => performance.now())
/** The longest task on the window's thread since t0, ms, said in the report (test.info) */
async function longestSince(page: Page, t0: number, what: string): Promise<number> {
  const ms = await page.evaluate((t) => Math.round(Math.max(0, ...window.__longTasks!.filter((x) => x.start >= t).map((x) => x.duration))), t0)
  test.info().annotations.push({ type: 'longest task', description: `${what}: ${ms} ms` })
  console.log(`longest task ${what}: ${ms} ms`)
  return ms
}

test('a selection click and a 1 mm nudge leave the window free while the statics are worked out', async ({ page }) => {
  await bootLarge(page)
  await staticsFresh(page)
  // the checks run in workers, not on the window's thread
  expect(await page.evaluate(() => window.__checkLanes!().statics)).toBe(true)

  // a selection click on a side panel: selecting changes nothing the checks read, so nothing is worked out
  const side = await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards.find((b: { id: string }) => b.id === 'u5-l'))
  const at = await projectToCanvas(page, { x: side.position.x + side.width / 2, y: side.position.y + side.height / 2, z: side.position.z + side.depth / 2 })
  // the inputs asked for last, kept in the page: a check asked after this would be another object
  await page.evaluate(() => { (window as unknown as { __asked: unknown }).__asked = window.__checkRuns!.getState().statics.asked })
  let t0 = await now(page)
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => page.evaluate(() => window.__uiStore.getState().selectedBoardIds.length)).toBeGreaterThan(0)
  await page.waitForTimeout(1500)
  expect(await longestSince(page, t0, 'after a selection click'), 'the longest task after a selection click, ms').toBeLessThan(LONG_TASK_MS)
  expect(await page.evaluate(() => window.__checkRuns!.getState().statics.asked === (window as unknown as { __asked: unknown }).__asked), 'a selection asks for no check').toBe(true)

  // a 1 mm nudge of the selected part: the light computes, the window stays free, the result arrives
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  t0 = await now(page)
  await page.keyboard.press('ArrowRight')
  await expect(page.getByTestId('hud-statics')).toHaveAttribute('data-computing', 'true')
  await staticsFresh(page)
  await page.waitForTimeout(1500)
  expect(await longestSince(page, t0, 'after a 1 mm nudge'), 'the longest task after a 1 mm nudge, ms').toBeLessThan(LONG_TASK_MS)
})

test('the assembly workspace works the checks of every step out in the background and steps through at once', async ({ page }) => {
  await bootLarge(page)
  await staticsFresh(page)
  // in the design workspace with the list of findings closed the checks of the steps are not worked out
  expect(await page.evaluate(() => window.__checkRuns!.getState().steps.asked)).toBe(null)
  expect(await page.evaluate(() => window.__checkRuns!.getState().ways.asked)).toBe(null)

  let t0 = await now(page)
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('assembly'))
  await expect(page.getByTestId('assembly-panel')).toBeVisible()
  await page.evaluate(() => window.__uiStore.getState().setAssemblyLevel(2))
  // the step's state says it is being worked out, then shows it; the step list gets its marks
  await expect(page.getByTestId('assembly-step-state')).not.toHaveAttribute('data-computing', 'true', { timeout: 30_000 })
  await expect(page.getByTestId('assembly-marks-computing')).toHaveCount(0, { timeout: 30_000 })
  expect(await page.evaluate(() => window.__checkLanes!().steps)).toBe(true)
  expect(await page.evaluate(() => window.__checkLanes!().ways)).toBe(true)
  expect(await longestSince(page, t0, 'while the assembly workspace opens'), 'the longest task while the workspace opens and its checks are worked out, ms').toBeLessThan(LONG_TASK_MS)

  // stepping through: each step shows at once, nothing is worked out again
  await page.evaluate(() => { (window as unknown as { __asked: unknown }).__asked = window.__checkRuns!.getState().steps.asked })
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft']) {
    const before = await page.evaluate(() => window.__uiStore.getState().assemblyStep)
    t0 = await now(page)
    await page.keyboard.press(key)
    const ms = await page.evaluate(([b, t]) => new Promise<number>((done) => {
      const look = (): void => {
        const shown = window.__uiStore.getState().assemblyStep
        // the step's number stands in its heading (decision 0324), no longer in the breadcrumbs
        const label = document.querySelector('[data-testid="assembly-step-label"]')?.textContent ?? ''
        if (shown !== b && label.startsWith(`${shown + 1} /`)) requestAnimationFrame(() => done(performance.now() - t))
        else requestAnimationFrame(look)
      }
      look()
    }), [before, t0])
    test.info().annotations.push({ type: 'step change', description: `${key}: ${Math.round(ms)} ms` })
    console.log(`step change ${key}: ${Math.round(ms)} ms`)
    expect(ms, `${key}: key to the frame that shows the step, ms`).toBeLessThan(STEP_CHANGE_MS)
  }
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(60))
  await expect(page.getByTestId('assembly-step-state')).not.toHaveAttribute('data-computing', 'true')
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => window.__checkRuns!.getState().steps.asked === (window as unknown as { __asked: unknown }).__asked), 'a step change asks for no check').toBe(true)
  expect(await longestSince(page, t0, 'while stepping through'), 'the longest task while stepping through, ms').toBeLessThan(LONG_TASK_MS)
})
