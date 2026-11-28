import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * Collisions are found whether the overlay is on or not (utils/collision projectCollisions). The light in
 * the HUD turns red and counts them; its tooltip and the overlay name the two parts and how far they reach
 * into each other. A part the eye hides still collides (decision 0004: the eye only hides).
 * Before, they were computed only with the overlay on, and the light was red only with it off, so it
 * never lit; and a part hidden by the eye dropped out of the check.
 */
test.describe('Collisions', () => {
  test('the HUD light counts a collision with the overlay off, also with a part hidden by the eye', async ({ page }) => {
    const { assemblyId } = await bootWithSample(page)
    const light = page.getByTestId('hud-collision')
    await expect(light).not.toHaveAttribute('data-warn', 'true')

    // the loose shelf pushed 8 mm into the left side panel
    await page.evaluate((a) => window.__projectStore.getState().updateBoard(a, 'b-einlegeboden', { position: { x: 10, y: 340, z: 10 } }), assemblyId)
    expect(await page.evaluate(() => window.__uiStore.getState().showCollisionOverlay)).toBe(false)
    await expect(light).toHaveAttribute('data-warn', 'true')
    await expect(page.getByTestId('hud-collision-count')).toHaveText('1')
    await expect(light).toHaveAttribute('title', /Wandschrank 1 × Wandschrank 5: 8 mm/)

    // the eye hides the side panel: it is still there, and still collides
    await page.evaluate(() => window.__uiStore.getState().togglePartsInView(['b-links']))
    await expect(page.getByTestId('hud-collision-count')).toHaveText('1')

    // the overlay names the pair at the box
    await light.click()
    await expect(page.getByTestId('collision-label').first()).toHaveText('Wandschrank 1 × Wandschrank 5: 8 mm')

    // moved back: no collision, the light goes out
    await page.evaluate((a) => window.__projectStore.getState().updateBoard(a, 'b-einlegeboden', { position: { x: 18, y: 340, z: 10 } }), assemblyId)
    await expect(light).not.toHaveAttribute('data-warn', 'true')
    await expect(page.getByTestId('collision-label')).toHaveCount(0)
  })
})
