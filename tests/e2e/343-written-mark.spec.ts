import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, setView, fitView } from './helpers'

/*
 * What is written on a cut piece (Board.writtenMark, decision 0467) in the window: typed on the part's card in the
 * design workspace, it stands behind the part's number in the assembly steps — in the step's rows, in its lines and in the
 * hand move — and alone on the part on the model, so the piece in the hand is found in the step. A part without one is
 * named as before. Invented data: battens in a row, "Musterlatte 1" …, in the assembly "Musterreihe" (short word "Reihe").
 */
const batten = (id: string, no: number, extra: Record<string, unknown> = {}) => ({
  id, name: `Musterlatte ${no}`, partNo: no, width: 100, height: 100, depth: 300,
  position: { x: (no - 1) * 250, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#eeddcc', ...extra
})

async function load(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate((boards) => {
    window.__projectStore.getState().loadProject({
      id: 'musterreihe', name: 'Musterreihe', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterreihe', shortName: 'Reihe', visible: true, boards, joints: [] }],
      assemblySteps: [{ id: 'st-1', title: 'Musterschritt 1', boardIds: ['l1', 'l2', 'l3'] }]
    })
  }, [batten('l1', 1, { writtenMark: '12b' }), batten('l2', 2), batten('l3', 3)])
}
const showStep = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyLevel(2)
  })
  await setView(page, '3d')
  await fitView(page)
}
const callouts = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="step-callout"]')].map((el) => el.textContent ?? '').sort())

test('the mark stands behind the number in the step: in its rows, on the model and in the hand move', async ({ page }) => {
  await load(page)
  await showStep(page)
  const rows = page.getByTestId('assembly-step-parts')
  const chip = (id: string) => rows.locator(`li[data-part="${id}"]`).getByTestId('part-ref')
  await expect(chip('l1')).toHaveText('Reihe 1 · 12b')
  await expect(chip('l1').getByTestId('part-ref-mark')).toHaveAttribute('title', 'Am Teil angeschrieben: 12b')
  // the chip is still named by the part's full name; the mark is said besides
  await expect(chip('l1')).toHaveAccessibleName('Reihe 1 Musterlatte 1')
  await expect(chip('l1')).toHaveAccessibleDescription(/^Reihe 1 Musterlatte 1 · 300 × 100 × 100 mm · Am Teil angeschrieben: 12b$/)
  await expect(chip('l2')).toHaveText('Reihe 2')
  // the row stays one line in the panel
  const row = (await rows.locator('li[data-part="l1"]').boundingBox())!
  expect(row.height).toBeLessThan(26)

  // on the model: the mark alone, as on the wood; the part's number and name on the pointer
  await expect.poll(() => callouts(page)).toEqual(['12b', 'Reihe 2', 'Reihe 3'])
  await page.getByTestId('step-callout').filter({ hasText: '12b' }).hover()
  await expect(page.getByTestId('step-label-hint')).toHaveText('Reihe 1 Musterlatte 1 · Am Teil angeschrieben: 12b')

  // the hand move of the part
  await rows.locator('li[data-part="l1"]').getByTestId('assembly-open-part').click()
  await expect(page.getByTestId('assembly-handgrip-part').getByTestId('part-ref')).toHaveText('Reihe 1 · 12b')
})

test('typed on the part\'s card in the design workspace, it is there in the assembly steps', async ({ page }) => {
  await load(page)
  await page.evaluate(() => window.__uiStore.getState().selectBoard('a', 'l2'))
  const card = page.getByTestId('properties-card')
  // nothing written: the field waits under "+ N more" of "Material"
  await expect(card.getByTestId('written-mark')).toHaveCount(0)
  await card.getByTestId('part-modelling').locator('xpath=ancestor::*[.//*[@data-testid="card-more"]][1]').getByTestId('card-more').first().click()
  const field = card.getByTestId('written-mark')
  await field.fill('  1 a ')
  await field.press('Enter')
  await expect(field).toHaveValue('1 a')
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards.map((b: { writtenMark?: string }) => b.writtenMark ?? null))).toEqual(['12b', '1 a', null])
  await showStep(page)
  await expect(page.getByTestId('assembly-step-parts').locator('li[data-part="l2"]').getByTestId('part-ref')).toHaveText('Reihe 2 · 1 a')

  // taken away again: the part is named as before
  await page.evaluate(() => { window.__uiStore.getState().setWorkspace('design'); window.__uiStore.getState().selectBoard('a', 'l1') })
  await expect(card.getByTestId('written-mark')).toHaveValue('12b')
  await card.getByTestId('written-mark').fill('')
  await card.getByTestId('written-mark').press('Enter')
  expect(await page.evaluate(() => 'writtenMark' in JSON.parse(JSON.stringify(window.__projectStore.getState().project.assemblies[0].boards[0])))).toBe(false)
})
