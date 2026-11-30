import { test, expect, type Page } from '@playwright/test'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { bootWithSample } from './helpers'
import { musterregal } from './step-order-fixture'

/*
 * A plan says once whether its order is a suggestion or confirmed (decision 0338): one line in the overview of the
 * assembly workspace, with the button that confirms it, and two words in the band while it is only suggested. A plan
 * whose file says nothing shows nothing. Only a person confirms, in the window; a script that changes the order of a
 * confirmed plan makes it a suggestion again. Before, the state was set and saved and shown nowhere. Invented data:
 * the frame "Musterregal" (step-order-fixture.ts).
 */
const run = promisify(execFile)
type Step = { id: string; title: string; boardIds: string[] }

async function load(page: Page): Promise<string[]> {
  await bootWithSample(page)
  const project = musterregal({ grade: 'unknown' })
  await page.evaluate((p) => {
    window.__projectStore.getState().loadProject(p)
    window.__uiStore.getState().setWorkspace('assembly')
  }, project as never)
  return (project.assemblies as { boards: { id: string }[] }[]).flatMap((a) => a.boards.map((b) => b.id))
}
const state = (page: Page): Promise<string | undefined> => page.evaluate(() => window.__projectStore.getState().project.assemblyOrderState)
const stepCount = (page: Page): Promise<number> => page.evaluate(() => (window.__projectStore.getState().project.assemblySteps ?? []).length)
const overview = (page: Page) => page.evaluate(() => window.__uiStore.getState().setAssemblyLevel(1))

const SUGGESTED = /^○?\s*(Reihenfolge vorgeschlagen, nicht bestätigt|Order suggested, not confirmed)\s*(Reihenfolge bestätigen|Confirm the order)$/
const CONFIRMED = /^✓?\s*(Reihenfolge bestätigt|Order confirmed)$/

test('the overview says whether the order is a suggestion, the button confirms it, and undo takes the confirmation back', async ({ page }) => {
  const ids = await load(page)
  const line = page.getByTestId('assembly-order-state')
  const inBand = page.getByTestId('assembly-band').getByTestId('assembly-band-order')
  const confirm = page.getByTestId('assembly-order-confirm')

  // steps made by hand say nothing about their order: no line, nothing in the band
  await page.evaluate((steps) => window.__projectStore.getState().setAssemblySteps(steps), [{ id: 'hand', title: 'Alles von Hand', boardIds: ids }])
  await overview(page)
  await expect(page.getByTestId('assembly-overview')).toBeVisible()
  await expect(line).toHaveCount(0)
  await expect(inBand).toHaveCount(0)

  // a suggestion: said once in the overview, with the button, and in two words in the band
  await page.getByTestId('assembly-suggest').click()
  await expect.poll(() => stepCount(page), { timeout: 20_000 }).toBe(14)
  await overview(page)
  await expect(line).toHaveCount(1)
  await expect(line).toHaveText(SUGGESTED)
  await expect(line).toHaveAttribute('data-order-state', 'suggested')
  await expect(inBand).toHaveText(/^· (Reihenfolge vorgeschlagen|Order suggested)$/)
  // the words are one line, also in German in the column of a 1280 px window: the button goes below them, not they in two
  const words = (await page.getByTestId('assembly-order-words').boundingBox())!
  expect(words.height).toBeLessThan(22)
  const column = (await page.getByTestId('assembly-overview').boundingBox())!
  expect(words.x + words.width).toBeLessThanOrEqual(column.x + column.width + 0.5)
  // it is information, not a finding: no state colour's marker in the line
  await expect(line.locator('[data-state-dot], [data-state]')).toHaveCount(0)
  // the plan's own change: the assembly workspace may make it
  await expect(confirm).toBeEnabled()
  expect(await state(page)).toBe('suggested')

  // a person confirms: the line says so, the button is gone, the band says nothing more
  await confirm.click()
  await expect(line).toHaveText(CONFIRMED)
  await expect(line).toHaveAttribute('data-order-state', 'confirmed')
  await expect(confirm).toHaveCount(0)
  await expect(inBand).toHaveCount(0)
  expect(await state(page)).toBe('confirmed')
  // on a step the band still says nothing, and the line stays in the overview alone
  await page.evaluate(() => window.__uiStore.getState().setAssemblyLevel(2))
  await expect(line).toHaveCount(0)
  await overview(page)

  // one undo takes the confirmation back, and only that
  await page.evaluate(() => window.__projectStore.temporal.getState().undo())
  expect(await state(page)).toBe('suggested')
  expect(await stepCount(page)).toBe(14)
  await expect(line).toHaveText(SUGGESTED)
  await expect(inBand).toHaveCount(1)
})

test('a script that changes the order of a confirmed plan makes it a suggestion again, and the window says so', async ({ page }) => {
  await load(page)
  await page.getByTestId('assembly-panel').getByRole('button', { name: /^(Reihenfolge vorschlagen|Suggest an order)$/ }).click()
  await expect.poll(() => stepCount(page), { timeout: 20_000 }).toBe(14)
  await overview(page)
  await page.getByTestId('assembly-order-confirm').click()
  expect(await state(page)).toBe('confirmed')

  // the plan as a file, and the real script on it: it moves the second step to the front
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-order-'))
  try {
    const file = join(dir, 'Musterregal.abrichten.json')
    const saved = await page.evaluate(() => JSON.stringify(window.__projectStore.getState().project))
    await writeFile(file, saved)
    const steps = (JSON.parse(saved).assemblySteps as Step[]).map((s) => s.id)
    const request = join(dir, 'request.json')
    const sha = (text: string): string => createHash('sha256').update(text).digest('hex')
    // a script cannot confirm …
    await writeFile(request, JSON.stringify({ expectedSha256: sha(saved), actions: [{ action: 'setAssemblyOrderState', args: ['confirmed'] }] }))
    const refused = await run(process.execPath, ['scripts/edit-project.mjs', '--lang', 'en', file, request], { cwd: process.cwd(), windowsHide: true }).catch((e) => e)
    expect(JSON.parse(refused.stdout).error.message).toMatch(/A script cannot confirm the assembly order/)
    expect(await readFile(file, 'utf8')).toBe(saved)
    // … and what it puts in order is a suggestion again
    await writeFile(request, JSON.stringify({ expectedSha256: sha(saved), actions: [{ action: 'moveAssemblyStep', args: [steps[1], 0] }] }))
    const { stdout } = await run(process.execPath, ['scripts/edit-project.mjs', '--lang', 'en', file, request], { cwd: process.cwd(), windowsHide: true })
    const result = JSON.parse(stdout)
    expect(result.ok).toBe(true)
    expect([result.assemblyOrder.was, result.assemblyOrder.now]).toEqual(['confirmed', 'suggested'])
    const edited = JSON.parse(await readFile(file, 'utf8'))
    expect(edited.assemblyOrderState).toBe('suggested')
    expect(edited.assemblySteps[0].id).toBe(steps[1])

    // the window with the file the script wrote: suggested again, with the button
    await page.evaluate((p) => {
      window.__projectStore.getState().loadProject(p)
      window.__uiStore.getState().setWorkspace('assembly')
      window.__uiStore.getState().setAssemblyLevel(1)
    }, edited)
    await expect(page.getByTestId('assembly-order-state')).toHaveText(SUGGESTED)
    await expect(page.getByTestId('assembly-order-confirm')).toBeEnabled()
    await expect(page.getByTestId('assembly-band-order')).toHaveCount(1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
