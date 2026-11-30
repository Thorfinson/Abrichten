import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard, unfoldDrillingList } from './helpers'

/**
 * Fastener positions per joint (spec 05, decision 0101): in the joint dialog a fastener row is spread evenly or
 * placed at stated distances from a named end of the contact; the drilling list drills there, the count follows
 * the places, and switching back to "spread evenly" restores the even spread.
 */

const jointById = (page: Page, id: string) => page.evaluate((i) =>
  window.__projectStore.getState().project.assemblies.flatMap((a: any) => a.joints).find((j: any) => j.id === i), id)

test.describe('Fastener positions per joint', () => {
  test('stated from the front: saved with the joint, drilled there, quantity follows', async ({ page }) => {
    await bootWithSample(page)
    await selectBoard(page, 'asm-1', 'b-links')
    await page.getByRole('button', { name: /· Wandschrank 3 Boden/ }).click()
    const dialog = page.getByRole('dialog', { name: /Verbindung bearbeiten|Edit Joint/ })
    await expect(dialog).toBeVisible()
    const section = dialog.getByTestId('joint-positions')
    // the contact runs from the back to the front of the cabinet
    await expect(section.getByTestId('joint-positions-contact')).toHaveText(/^Berührung (\d+) mm lang, von hinten nach vorn$/)
    const len = Number((await section.getByTestId('joint-positions-contact').textContent())!.match(/(\d+) mm/)![1])

    await section.getByRole('combobox', { name: 'Lage 1' }).selectOption('max')
    const field = section.getByRole('textbox', { name: 'Abstände 1' })
    // starts from where the three Confirmat sit now, measured from the front
    await expect(field).toHaveValue(/^\d+(,\d)?; \d+(,\d)?; \d+(,\d)?$/)
    await field.fill('40; 1.200')
    await expect(section.getByRole('alert')).toHaveText(/„1.200“ ist kein Abstand in mm/)
    await field.fill('40; 120')
    await expect(section.getByRole('alert')).toHaveCount(0)
    await expect(dialog.getByRole('spinbutton', { name: /Anzahl 1/ })).toBeDisabled()
    await expect(dialog.getByRole('spinbutton', { name: /Anzahl 1/ })).toHaveValue('2')
    await dialog.getByRole('button', { name: /^Speichern$/ }).click()
    await expect(dialog).toBeHidden()

    const j = await jointById(page, 'j1')
    expect(j.fasteners[0]).toMatchObject({ type: 'confirmat', quantity: 2, positions: [40, 120], positionsFrom: 'max' })

    // the drilling list: the left side panel, drawn with its back on the left, gets the two holes 40 and 120 from the front
    await page.evaluate(() => window.__uiStore.getState().setShowBoringPanel(true))
    const boring = page.getByRole('dialog', { name: /Bohrliste|Drilling list/ })
    // under its part (decision 0270); the side's holes for the bottom and the top are one group, and each hole's row
    // names the part it is for by its chip (decision 0332)
    await unfoldDrillingList(boring)
    const rows = boring.locator('tbody[data-part-name="Seitenwand Links"] tr[data-source="joint"]')
      .filter({ has: page.locator('td[data-col="with"]').getByRole('button', { name: 'Wandschrank 3 Boden' }) })
    await expect(rows).toHaveCount(2)
    const xs = (await rows.locator('td[data-col="x"]').allTextContents()).map(Number).sort((a, b) => a - b)
    expect(xs).toEqual([len - 120, len - 40])
    await page.keyboard.press('Escape')

    // back to "spread evenly": the stated places are gone, the count is the quantity again
    await page.getByRole('button', { name: /· Wandschrank 3 Boden/ }).click()
    await section.getByRole('combobox', { name: 'Lage 1' }).selectOption('even')
    await expect(section.getByRole('textbox', { name: 'Abstände 1' })).toHaveCount(0)
    await dialog.getByRole('button', { name: /^Speichern$/ }).click()
    const after = await jointById(page, 'j1')
    expect(after.fasteners[0].positions).toBeUndefined()
    expect(after.fasteners[0].quantity).toBe(2)
  })
})
