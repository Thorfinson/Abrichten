import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * Workshop output that only the dialogs show: the boring list drills every part that carries
 * hardware and names what it cannot place.
 */

const open = (page: Page, setter: string) =>
  page.evaluate((s) => (window.__uiStore.getState() as any)[s](true), setter)

/** A part added to the sample's assembly; returns its id */
const addPart = (page: Page, assemblyId: string, part: Record<string, unknown>) =>
  page.evaluate(({ a, p }) => window.__projectStore.getState().addBoard(a, {
    position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#E8D5B7', ...p
  } as any), { a: assemblyId, p: part })

test.describe('Workshop output', () => {
  test('boring list: a door, a lying part and project hardware get their bores or a note', async ({ page }) => {
    const { assemblyId } = await bootWithSample(page)
    await page.evaluate(() => window.__projectStore.getState().addCustomHardware({ name: 'Eigenes Band', nameEn: 'Own hinge', category: 'hinges', drillingDiameter: 35, unitPrice: 2 }))
    const ownHinge = await page.evaluate(() => window.__projectStore.getState().project.customHardware![0].id)
    await addPart(page, assemblyId, { name: 'Tür', width: 564, height: 700, depth: 19, position: { x: 18, y: 10, z: 300 }, hardware: [{ hardwareId: ownHinge, quantity: 2 }] })
    await addPart(page, assemblyId, { name: 'Schubkastenboden', width: 500, height: 16, depth: 450, position: { x: 50, y: 100, z: 20 }, hardware: [{ hardwareId: 'blum-tandem-450', quantity: 2 }] })
    await open(page, 'setShowBoringPanel')
    const boring = page.getByRole('dialog', { name: /32mm/ })
    // the door is no side panel, and its hinge is the project's own: before, neither gave a bore
    const cups = boring.locator('tbody tr').filter({ hasText: 'Tür' }).filter({ has: page.locator('td', { hasText: /^35$/ }) })
    await expect(cups).toHaveCount(2)
    // no cup depth for a project hinge: "?" instead of a made-up number, and a note
    await expect(cups.first().locator('td').last()).toHaveText('?')
    const notes = boring.getByTestId('boring-notes')
    await expect(notes).toContainText('Eigenes Band')
    await expect(notes).toContainText(/Topftiefe nicht angegeben/)
    // a runner on a lying part is not guessed onto it
    await expect(notes).toContainText('Schubkastenboden')
    await expect(notes).toContainText(/Vorderkante nicht bestimmbar/)
  })
})
