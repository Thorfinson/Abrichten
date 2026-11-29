import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { bootWithSample } from './helpers'

/**
 * Spec 05 in the window: the joints' fasteners give drillings on both parts, in the drilling list, the drilling
 * diagram of each part and the DXF, from one list; deleting a joint takes its holes out; a joint whose fastener
 * cannot be drilled is named.
 */

const open = (page: Page, setter: string) =>
  page.evaluate((s) => (window.__uiStore.getState() as any)[s](true), setter)
const boringDialog = (page: Page) => page.getByRole('dialog', { name: /Bohrliste|Drilling list/ })

test.describe('Drillings from joints', () => {
  test('the sample cabinet: the Confirmat joints drill the sides and the edges of bottom and top', async ({ page }) => {
    await bootWithSample(page)
    await open(page, 'setShowBoringPanel')
    const boring = boringDialog(page)
    const joint = boring.locator('tbody tr[data-source="joint"]')
    // 4 joints × 3 Confirmat: Ø 7 through the side panel, Ø 5 × 32 into the edge of bottom or top
    await expect(joint).toHaveCount(24)
    // the holes are grouped by part (decision 0270): the part's name is in its group's head, not in every row
    const left = boring.locator('tbody[data-part-name="Seitenwand Links"] tr[data-source="joint"]')
    await expect(left).toHaveCount(6)
    await expect(left.first().locator('td[data-col="diameter"]')).toHaveText('7')
    await expect(left.first().locator('td[data-col="depth"]')).toHaveText(/durch \(18\)/)
    await expect(left.first().locator('td[data-col="into"]')).toHaveText('Fläche links')
    await expect(left.first().locator('td[data-col="source"]')).toContainText(/Confirmat · Schraubenverbindung mit Wandschrank [34] (Boden|Deckel)/)
    const bottom = joint.filter({ hasText: /^Wandschrank 3/ })
    await expect(bottom).toHaveCount(6)
    await expect(bottom.first().locator('td[data-col="depth"]')).toHaveText('32')
    await expect(bottom.first().locator('td[data-col="into"]')).toHaveText(/Kante E3 links|Kante E4 rechts/)
    // every drilled part has its diagram, the holes coloured by source
    await expect(boring.getByTestId('drilling-diagram')).toHaveCount(4)
    await expect(boring.getByTestId('drilling-diagram').first().locator('g[data-source="joint"]')).toHaveCount(6)
    // the back's nails need no drilling: said, not skipped
    await expect(boring.getByTestId('drilling-joint-notes')).toContainText(/Klammer\/Nagel: 6 Stück, ohne Bohrung befestigt/)

    // deleting a joint takes its holes out of the list
    await page.evaluate(() => window.__projectStore.getState().removeJoint('asm-1', 'j1'))
    await expect(joint).toHaveCount(18)
    await expect(left).toHaveCount(3)
  })

  test('a screw joint without its screw is named; the DXF holds the holes of the list', async ({ page }) => {
    await bootWithSample(page)
    await page.evaluate(() => window.__projectStore.getState().addJoint('asm-1', {
      type: 'screw', boardA: 'b-einlegeboden', boardB: 'b-links', position: { x: 18, y: 349, z: 154 }, fasteners: []
    }))
    await open(page, 'setShowBoringPanel')
    const boring = boringDialog(page)
    await expect(boring.getByTestId('drilling-joint-notes')).toContainText(/Schraubenverbindung mit Wandschrank 1 Seitenwand Links · kein Verbindungsmittel eingetragen/)
    // the holes only, not the head row of each part's group (decision 0270)
    const listed = await boring.locator('tbody tr[data-source]').count()
    // the sample's loose shelf rests on four shelf pins (S7): the 32 mm rows of the two side panels beside it are holes too
    const rowHoles = await boring.locator('tbody tr[data-source="row"]').count()
    expect(rowHoles).toBeGreaterThan(0)
    await page.keyboard.press('Escape')

    await open(page, 'setShowCuttingList')
    const download = page.waitForEvent('download')
    await page.getByRole('dialog', { name: /Zuschnitt|Cutting/ }).getByRole('button', { name: /DXF/ }).click()
    const dxf = await readFile((await (await download).path())!, 'utf8')
    const lines = dxf.split('\n')
    let circles = 0, edges = 0
    for (let i = 0; i < lines.length - 3; i++) {
      if (lines[i] === 'CIRCLE' && /^DRILL/.test(lines[i + 2])) circles++
      if (lines[i] === 'POLYLINE' && lines[i + 2] === 'DRILL_EDGE') edges++
    }
    expect(circles + edges).toBe(listed)
    expect(circles).toBe(12 + rowHoles)
    expect(edges).toBe(12)
    // the holes in words below each part, as in the list
    // numbered after the shelf-pin rows of that side
    expect(dxf).toMatch(/\b\d+ Durchgangsloch Ø 7 × durch \(18\), Senkung Ø 10 · X 50 Y 9 · Fläche links · Confirmat/)
  })
})
