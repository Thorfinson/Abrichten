import { test, expect, type Locator, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * The small text of the step panel is readable (UI review of 2026-11-29): the critical "cannot be reached"
 * heading and what a check says it does not cover are at least 11 px, the section labels are the one uppercase label of
 * the type scale (10 px, decision 0297), and all stand at 4.5:1 or more on the panel (they were 9 px at 3.2:1). Invented data: two shelf units "Regal" side by side; the left unit's side
 * stands in the tool's path of the right unit's screws.
 */
async function loadUnits(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate(() => {
    const board = (id: string, name: string, x: number, width: number, height: number) => ({
      id, name, width, height, depth: 300, position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#eeddcc', role: 'carcass'
    })
    const screws = [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }]
    window.__projectStore.getState().loadProject({
      id: 'regale', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [
        { id: 'l', name: 'Regal links', shortName: 'Links', visible: true, boards: [board('neighbour', 'Seite', -118, 18, 720)], joints: [] },
        { id: 'r', name: 'Regal rechts', shortName: 'Rechts', visible: true, boards: [board('side', 'Seite', 0, 18, 720), board('bottom', 'Boden', 18, 564, 18)],
          joints: [{ id: 'j', type: 'screw', boardA: 'bottom', boardB: 'side', position: { x: 0, y: 0, z: 0 }, fasteners: screws }] }
      ],
      assemblySteps: [{ id: 'a', title: 'Regal links', boardIds: ['neighbour'] }, { id: 'b', title: 'Regal rechts', boardIds: ['side', 'bottom'] }]
    })
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyLevel(2)
    window.__uiStore.getState().setAssemblyStep(1)
    // the step's picture view is a planning tool: shown with "Edit" (decision 0324)
    window.__uiStore.getState().setAssemblyEdit(true)
  })
}

/** Font size in px and the contrast of the text's colour on the panel's ground (WCAG 2), a colour with alpha laid over it */
async function legibility(text: Locator): Promise<{ size: number; contrast: number }> {
  return text.evaluate((el) => {
    const rgba = (c: string): number[] => (c.match(/[\d.]+/g) ?? []).map(Number)
    const panel = el.closest('[data-testid="assembly-panel"]')!
    const [br, bg, bb] = rgba(getComputedStyle(panel).backgroundColor)
    const [r, g, b, a = 1] = rgba(getComputedStyle(el).color)
    const mix = [r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a)]
    const lum = (c: number[]): number => {
      const [x, y, z] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
      return 0.2126 * x + 0.7152 * y + 0.0722 * z
    }
    const [l1, l2] = [lum(mix), lum([br, bg, bb])].sort((p, q) => q - p)
    return { size: parseFloat(getComputedStyle(el).fontSize), contrast: (l1 + 0.05) / (l2 + 0.05) }
  })
}

test('the critical heading and what the checks do not cover are 11 px, the section labels the one label, all readable', async ({ page }) => {
  await loadUnits(page)
  const panel = page.getByTestId('assembly-panel')
  await expect(panel.getByTestId('assembly-step-reach')).toContainText(/ist im Weg|is in the way/)
  // what a check covers stands once per section behind "What is checked" (decision 0322): opened, it is read here
  for (const method of await panel.getByTestId('assembly-method').all()) await method.locator('summary').click()
  const texts = [
    panel.getByTestId('assembly-step-reach').getByRole('heading', { name: /^(Nicht erreichbar|Cannot be reached)$/ }),
    panel.getByText(/^(Geprüft: ein gerader Weg|Checked: a straight way)/),
    panel.getByText(/^(Geprüft: ein freier Werkzeugweg|Checked: a free tool path)/),
    panel.getByText(/^(Die Statik der bis zu diesem Schritt|The structural check of the parts installed up to this step)/)
  ]
  for (const text of texts) {
    await expect(text).toBeVisible()
    const { size, contrast } = await legibility(text)
    expect(size, await text.textContent() ?? '').toBeGreaterThanOrEqual(11)
    expect(contrast, await text.textContent() ?? '').toBeGreaterThanOrEqual(4.5)
  }
  // the disclosure itself is readable too
  for (const summary of await panel.getByTestId('assembly-method').locator('summary').all()) {
    const { size, contrast } = await legibility(summary)
    expect(size).toBeGreaterThanOrEqual(11)
    expect(contrast).toBeGreaterThanOrEqual(4.5)
  }
  // the section labels: the type scale's label, 10 px in capitals, readable
  const labels = [
    panel.getByRole('heading', { name: /^(Teile|Parts)$/ }),
    panel.getByRole('heading', { name: /^(Verbindungsmittel|Fixings)$/ }),
    panel.getByTestId('assembly-step-view').getByRole('heading')
  ]
  for (const label of labels) {
    await expect(label).toBeVisible()
    const { size, contrast } = await legibility(label)
    expect(size, await label.textContent() ?? '').toBe(10)
    expect(await label.evaluate((el) => getComputedStyle(el).textTransform)).toBe('uppercase')
    expect(contrast, await label.textContent() ?? '').toBeGreaterThanOrEqual(4.5)
  }
})
