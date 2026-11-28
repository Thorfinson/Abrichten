import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'
import { roomProject, WALLS } from './room-fixture'

/**
 * For a selected part the app shows the gap to each wall surface it stands in front of (spec 07), measured
 * from the finished surface (decision 0040): in the properties card, and as a line with its value in the
 * views. A side panel 10 mm from the left wall reads "links: 10 mm"; a wall that may lie off by more than the
 * gap says so; a wall whose position is open gives an unknown gap, never 0.
 */
test.describe('Gap to the wall', () => {
  test('a part 10 mm from a wall: the gap is shown on that side', async ({ page }) => {
    await bootWithSample(page)
    await page.evaluate((p) => window.__projectStore.getState().loadProject(p), roomProject())
    await page.evaluate(() => window.__uiStore.getState().selectBoard('regal', 'side'))

    const left = page.getByTestId('room-gap').and(page.locator('[data-element="wall-left"]'))
    await expect(left).toHaveText('links: 10 mm zu Wand links')
    await expect(left).toHaveAttribute('data-state', 'clear')
    await expect(page.getByTestId('room-gap').and(page.locator('[data-element="wall-back"]'))).toHaveText('hinten: 0 mm zu Wand hinten')
    // and in the view, a line with the value
    await expect(page.getByTestId('room-gap-label').and(page.locator('[data-element="wall-left"]'))).toHaveText('10 mm')

    // the part moved 4 mm closer: the gap follows
    await page.evaluate(() => window.__projectStore.getState().updateBoard('regal', 'side', { position: { x: 6, y: 0, z: 0 } }))
    await expect(left).toHaveText('links: 6 mm zu Wand links')

    // the room switched off: no line in the view; the card still says it
    await page.getByTestId('hud-room').click()
    await expect(page.getByTestId('room-gap-label')).toHaveCount(0)
    await expect(left).toHaveText('links: 6 mm zu Wand links')
  })

  test('within the wall\'s tolerance it is said; an open wall position gives an unknown gap', async ({ page }) => {
    await bootWithSample(page)
    const wobbly = WALLS.map((w) => (w.id === 'wall-left' ? { ...w, tolerance: 15 } : w))
    await page.evaluate((p) => window.__projectStore.getState().loadProject(p), roomProject({ elements: wobbly }))
    await page.evaluate(() => window.__uiStore.getState().selectBoard('regal', 'side'))
    const left = page.getByTestId('room-gap').and(page.locator('[data-element="wall-left"]'))
    await expect(left).toHaveText('links: 10 mm ± 15 mm zu Wand links – näher als die Toleranz')
    await expect(left).toHaveAttribute('data-state', 'tolerance')

    const open = WALLS.map((w) => (w.id === 'wall-left' ? { ...w, width: { status: 'open' } } : w))
    await page.evaluate((p) => window.__projectStore.getState().loadProject(p), roomProject({ elements: open }))
    await page.evaluate(() => window.__uiStore.getState().selectBoard('regal', 'side'))
    await expect(left).toHaveText('links: unbekannt zu Wand links – offen: Breite')
    await expect(left).toHaveAttribute('data-state', 'unknown')
    await expect(page.getByTestId('room-gap-label').and(page.locator('[data-element="wall-left"]'))).toHaveCount(0)
  })
})
