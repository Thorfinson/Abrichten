import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The manufacturing workspace (components/manufacturing, decision 0182): a third workspace beside design and assembly.
 * Its band says the release state and that the design is read only; its column opens every workshop output — docked
 * beside the model, one at a time, no dialog (decision 0328, 268-outputs-dock.spec.ts) —, shows the
 * release gate (releasing waits for the design workspace, decision 0081), the cross-checks of the outputs (how many
 * agree, differ or are not known; all of them in the file checks, decision 0172) and the findings the workshop acts on.
 * The design does not change here.
 */
test.describe('Manufacturing workspace', () => {
  test('the outputs, the release gate and the cross-checks together; the design is read only', async ({ page }) => {
    const { assemblyId } = await bootWithSample(page)
    await page.getByTestId('workspace-manufacturing').click()
    await expect(page.getByTestId('workspace-manufacturing')).toHaveAttribute('aria-pressed', 'true')

    // the band: the release state of every output, a draft until released
    await expect(page.getByTestId('manufacturing-band')).toBeVisible()
    await expect(page.getByTestId('manufacturing-release')).toHaveAttribute('data-state', 'draft')
    await expect(page.getByTestId('manufacturing-release')).toContainText('Entwurf – nicht freigegeben')
    const column = page.getByTestId('manufacturing-column')
    await expect(column).toBeVisible()

    // each output opens docked beside the model (decision 0328): no dialog that Esc closes; the next one replaces it,
    // and the × of its header closes it
    await column.getByTestId('manufacturing-out-cutList').click()
    expect(await page.evaluate(() => window.__uiStore.getState().showCuttingList)).toBe(true)
    await expect(page.getByRole('region', { name: 'Zuschnittliste' })).toBeVisible()
    await page.keyboard.press('Escape')
    expect(await page.evaluate(() => window.__uiStore.getState().showCuttingList)).toBe(true)
    await column.getByTestId('manufacturing-out-order').click()
    expect(await page.evaluate(() => window.__uiStore.getState().showOrderListPanel)).toBe(true)
    expect(await page.evaluate(() => window.__uiStore.getState().showCuttingList)).toBe(false)
    await page.getByTestId('output-close').click()
    expect(await page.evaluate(() => window.__uiStore.getState().showOrderListPanel)).toBe(false)

    // the release gate opens, its release is locked here with the hint where it is done
    await column.getByTestId('manufacturing-open-release').click()
    await expect(page.getByTestId('release-locked')).toBeVisible()
    await page.keyboard.press('Escape')

    // the cross-checks of the outputs: on the sample every output agrees with the others, and the button lists them all
    const cross = column.getByTestId('manufacturing-cross-summary')
    await expect(cross).toBeVisible()
    await expect(cross).toHaveAttribute('data-differs', '0')
    await expect(cross).toHaveAttribute('data-unknown', '0')
    await expect(cross).toContainText(/^[1-9]\d* stimmen überein/)
    await column.getByTestId('manufacturing-cross-open').click()
    await expect(page.getByTestId('file-checks-table').locator('[data-check="parts"]')).toContainText('Plattenzuschnitt')
    await page.getByTestId('file-checks').getByRole('button', { name: 'Schließen', exact: true }).last().click()
    await expect(page.getByTestId('file-checks')).toHaveCount(0)

    // the design does not change here: the store refuses and says where it belongs
    const before = await page.evaluate((a) => window.__projectStore.getState().project.assemblies.find((x: { id: string }) => x.id === a).boards[0].width, assemblyId)
    await page.evaluate((a) => {
      const s = window.__projectStore.getState()
      const b = s.project.assemblies.find((x: { id: string }) => x.id === a).boards[0]
      s.updateBoard(a, b.id, { width: b.width + 50 })
    }, assemblyId)
    expect(await page.evaluate((a) => window.__projectStore.getState().project.assemblies.find((x: { id: string }) => x.id === a).boards[0].width, assemblyId)).toBe(before)

    // a collision is a finding the workshop acts on: listed in the column
    await page.evaluate((a) => {
      // back in the design workspace a part is moved into another
      window.__uiStore.getState().setWorkspace('design')
      window.__projectStore.getState().updateBoard(a, 'b-einlegeboden', { position: { x: 10, y: 340, z: 10 } })
      window.__uiStore.getState().setWorkspace('manufacturing')
    }, assemblyId)
    await expect(column.locator('[data-testid="manufacturing-finding"][data-kind="collision"]')).toHaveCount(1)

    // the band leaves to the design (its other button is the way to the release gate, decision 0329)
    await page.getByTestId('manufacturing-band').getByRole('button', { name: 'Verlassen', exact: true }).click()
    await expect(page.getByTestId('workspace-design')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('manufacturing-column')).toHaveCount(0)
  })
})
