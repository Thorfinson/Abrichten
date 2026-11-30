import { test, expect } from '@playwright/test'
import { bootWithSample, selectBoard } from './helpers'

/**
 * Key dimensions, stage 1 (utils/keyDims, decision 0102): added between two selected parts in the key dimension
 * panel, checked against the model, shown on the parts (3D), in the shop drawing as a toleranced dimension and in
 * the assembly workspace at the step it is checked in; read-only in the assembly workspace.
 */

test.describe('Key dimensions', () => {
  test('added from two parts, checked, on the parts, in the shop drawing and at its step', async ({ page }) => {
    await bootWithSample(page)
    await page.evaluate(() => {
      const store = window.__projectStore.getState()
      const all = store.project.assemblies.flatMap((a: any) => a.boards.map((b: any) => b.id))
      store.setAssemblySteps([{ id: 's1', title: 'Korpus', boardIds: all }, { id: 's2', title: 'Rest', boardIds: [] }])
    })
    await selectBoard(page, 'asm-1', 'b-boden')
    await page.evaluate(() => window.__uiStore.getState().toggleBoardSelection('asm-1', 'b-einlegeboden'))
    await page.evaluate(() => window.__uiStore.getState().setShowKeyDimensionsPanel(true))
    const panel = page.getByRole('dialog', { name: 'Schlüsselmaße' })
    await expect(panel.getByText(/Noch keine Schlüsselmaße/)).toBeVisible()

    await panel.getByTestId('key-dimension-add').click()
    const form = panel.getByTestId('key-dimension-form')
    // the two selected parts, with the faces that face each other: the bottom's top, the shelf's underside
    await expect(form.getByRole('combobox', { name: 'Fläche A' })).toHaveValue('+y')
    await expect(form.getByRole('combobox', { name: 'Fläche B' })).toHaveValue('-y')
    await form.getByRole('textbox', { name: 'Bezeichnung' }).fill('Lichte Höhe')
    await form.getByRole('button', { name: /aus dem Modell/ }).click()
    const target = await form.getByRole('textbox', { name: 'Sollmaß (mm)' }).inputValue()
    expect(Number(target.replace(',', '.'))).toBeGreaterThan(0)
    await form.getByRole('textbox', { name: /größer sein um/ }).fill('1')
    await form.getByRole('combobox', { name: 'Geprüft in Schritt' }).selectOption('s1')
    await panel.getByTestId('key-dimension-save').click()

    const state = panel.getByTestId('key-dimension-state')
    await expect(state).toHaveText(new RegExp(`^✓ ${target} im Modell$`))
    // on the parts: a line with its toleranced value and the result — in full, as in the lists, while one of its
    // parts is selected (decision 0250)
    const label = page.getByTestId('key-dimension-label')
    await expect(label).toHaveText(new RegExp(`^K1 Lichte Höhe: ${target} \\+1 / −0 · .* · ✓ ${target} im Modell$`))
    await expect(label).toHaveAttribute('data-state', 'ok')

    // a target 5 mm smaller: the model is outside, said in the panel and on the part
    await panel.getByRole('button', { name: 'Ändern' }).click()
    await form.getByRole('textbox', { name: 'Sollmaß (mm)' }).fill(String(Number(target.replace(',', '.')) - 5).replace('.', ','))
    await panel.getByTestId('key-dimension-save').click()
    await expect(state).toHaveText(/^✗ .* im Modell \(\+5\)$/)
    await expect(label).toHaveAttribute('data-state', 'out')
    await page.keyboard.press('Escape')

    // the shop drawing lists it under both parts, as a toleranced dimension
    await page.evaluate(() => window.__uiStore.getState().setShowShopDrawingsPanel(true))
    // the panel starts with the first part's sheet (decision 0333): both parts are in "Alle Teile"
    await page.getByTestId('shop-drawings-part').selectOption('')
    const drawing = page.frameLocator('iframe[title]')
    await expect(drawing.locator('[data-key-dimension]').filter({ hasText: /^K1 Lichte Höhe: / })).toHaveCount(2)
    // the release mark on top, as on every workshop output (utils/releaseText; the title blocks shorten it to fit)
    await expect(drawing.locator('.release-mark')).toHaveText('Entwurf – nicht freigegeben')
    await page.keyboard.press('Escape')

    // the assembly workspace: shown at step 1 as the check of that step, short (nothing is selected there), not at
    // step 2; the panel reads only
    await page.evaluate(() => { window.__uiStore.getState().setWorkspace('assembly'); window.__uiStore.getState().setAssemblyStep(0) })
    await expect(label).toHaveText(`Prüfen: K1 ${target} ✗`)
    await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(1))
    await expect(label).toHaveCount(0)
    await page.evaluate(() => window.__uiStore.getState().setShowKeyDimensionsPanel(true))
    await expect(panel.getByTestId('key-dimension-add')).toHaveCount(0)
    await expect(panel.getByRole('button', { name: 'Ändern' })).toHaveCount(0)
    await expect(panel.getByRole('cell', { name: /Schritt 1: Korpus/ })).toBeVisible()
  })
})
