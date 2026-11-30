import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { bootWithSample, unfoldDrillingList } from './helpers'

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
    // the list starts as its parts, folded (decision 0332): unfolded, every hole is a row under its group
    await unfoldDrillingList(boring)
    const joint = boring.locator('tbody tr[data-source="joint"]')
    // 4 joints × 3 Confirmat: Ø 7 through the side panel, Ø 5 × 32 into the edge of bottom or top
    await expect(joint).toHaveCount(24)
    // the holes stand under their part (decision 0270), and what they share is said once, in their group's line
    // (decision 0332; it was a cell in every hole's row): six holes through the left side, for the bottom and the top
    const left = boring.locator('tbody[data-part-name="Seitenwand Links"] tr[data-source="joint"]')
    await expect(left).toHaveCount(6)
    const leftGroup = boring.locator('[data-testid="drilling-part-block"][data-part-name="Seitenwand Links"] [data-testid="drilling-group"][data-source="joint"]')
    await expect(leftGroup).toHaveCount(1)
    await expect(leftGroup.locator('[data-col="count"]')).toHaveText('6 ×')
    await expect(leftGroup.locator('[data-col="diameter"]')).toHaveText('7')
    await expect(leftGroup.locator('[data-col="depth"]')).toHaveText(/durch \(18\)/)
    await expect(leftGroup.locator('[data-col="into"]')).toHaveText('Fläche links')
    // the parts it joins are chips by their numbers; the row's name says them in words
    await expect(leftGroup.locator('[data-col="source"]')).toContainText('Confirmat · Schraubenverbindung mit')
    await expect(leftGroup).toHaveAccessibleName(/Confirmat · Schraubenverbindung mit Wandschrank 3 Boden, Wandschrank 4 Deckel/)
    const bottom = boring.locator('tbody[data-part="Wandschrank 3"] tr[data-source="joint"]')
    await expect(bottom).toHaveCount(6)
    const bottomGroup = boring.locator('[data-testid="drilling-part-block"][data-part="Wandschrank 3"] [data-testid="drilling-group"]').first()
    await expect(bottomGroup.locator('[data-col="depth"]')).toHaveText('32 tief')
    await expect(bottomGroup.locator('[data-col="into"]')).toHaveText(/Kante E3 links|Kante E4 rechts/)
    // every part unfolded shows its diagram beside its holes, the holes coloured by source
    await expect(boring.getByTestId('drilling-diagram')).toHaveCount(4)
    await expect(boring.getByTestId('drilling-diagram').first().locator('g[data-source="joint"]')).toHaveCount(6)
    // the back's nails need no drilling: said with its part, not skipped
    await expect(boring.locator('[data-testid="drilling-note"][data-source="joint"]').filter({ hasText: /Klammer\/Nagel: 6 Stück, ohne Bohrung befestigt/ }).first()).toBeVisible()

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
    await unfoldDrillingList(boring)
    // said with the shelf's holes; the other part is a chip by its number, with its whole name as the chip's name
    const noScrew = boring.locator('[data-testid="drilling-note"][data-source="joint"]').filter({ hasText: /Schraubenverbindung mit\s*Wandschrank 1\s*· kein Verbindungsmittel eingetragen/ })
    await expect(noScrew).toHaveCount(1)
    await expect(noScrew.getByRole('button', { name: 'Wandschrank 1 Seitenwand Links' })).toBeVisible()
    // the holes only: the rows of the groups' small tables (decision 0332)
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
