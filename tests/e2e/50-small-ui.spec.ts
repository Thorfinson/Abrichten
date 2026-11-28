import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * Small parts of the UI that were dead or missing (E34): the assembly dimensions had no switch
 * (toggleAssemblyDims was never called), and Esc did not close the AI chat.
 */
test.describe('Small UI parts', () => {
  test('the tools overview has a switch for the assembly dimensions', async ({ page }) => {
    await bootWithSample(page)
    expect(await page.evaluate(() => window.__uiStore.getState().showAssemblyDims)).toBe(false)
    await page.evaluate(() => window.__uiStore.getState().setShowPanelHub(true))
    await page.getByRole('switch', { name: /Baugruppen-Maße|Assembly dimensions/ }).click()
    await expect.poll(() => page.evaluate(() => window.__uiStore.getState().showAssemblyDims)).toBe(true)
  })

  test('the joint markers have a legend of the joint types in the model (E29)', async ({ page }) => {
    await bootWithSample(page)
    await expect(page.getByTestId('joint-legend')).toHaveCount(0)
    await page.getByRole('switch', { name: /^(Verbindungen|Joints)$/ }).click()
    // the sample has screwed joints and rabbets
    await expect(page.getByTestId('joint-legend')).toHaveText(/Falz.*Schraubenverbindung|Schraubenverbindung.*Falz/)
  })

  test('Esc in the AI chat closes it, wherever the focus is in it', async ({ page }) => {
    await bootWithSample(page)
    await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(true))
    const chat = page.locator('[role="dialog"]:not([aria-modal="true"])')
    await expect(chat).toBeVisible()
    // without an API key the chat shows a hint and no text field: any control in it will do
    await chat.getByRole('button').first().focus()
    await page.keyboard.press('Escape')
    await expect.poll(() => page.evaluate(() => window.__uiStore.getState().showChatPanel)).toBe(false)
  })
})
