import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The shell (review 6.1, notes panels 11 and 32; decision 0281):
 *  - the toolbar: the project name takes the free space before it is cut; at 1024 px the workspace switcher keeps
 *    its names and keeps off "Speichern" — the brand, the search and the panel button give way first;
 *  - the panel hub: every panel named as its dialog names itself, the release gate with its state at the top of
 *    the workshop outputs and on screen without scrolling, descriptions readable in full, the key dimensions with
 *    the outputs as the manufacturing workspace's column has them (decision 0388; the group itself: spec 316),
 *    a heading in the dialogs' style;
 *  - the command palette: with an empty query panels and tools first and the board presets last, a preset's size
 *    with its thickness named, the category labels in the section-label style.
 * Invented data: the sample project, renamed.
 */
const LONG_NAME = 'Musterregal fürs Arbeitszimmer – zweiter Entwurf'

const box = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!

test('at 1024 px the workspaces keep their names and keep off "Speichern"; at 1600 px the project name is not cut', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 })
  await bootWithSample(page)
  await page.evaluate((n) => window.__projectStore.getState().setProjectName(n), LONG_NAME)
  const name = page.getByTestId('toolbar-project-name')
  const cut = () => name.evaluate((el) => el.scrollWidth > el.clientWidth + 1)
  expect(await cut(), 'there is room for the whole name').toBe(false)
  // wider than the 160 px it was held to before (review 6.1)
  expect((await name.boundingBox())!.width).toBeGreaterThan(160)

  await page.setViewportSize({ width: 1024, height: 768 })
  for (const w of ['design', 'assembly', 'manufacturing']) {
    const label = page.getByTestId(`workspace-${w}`).locator('span')
    await expect(label, w).toBeVisible()
    expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `${w} label not cut`).toBe(true)
  }
  const save = (await page.getByRole('button', { name: /^(Speichern|Save)$/ }).boundingBox())!
  const switcher = await box(page, 'toolbar-workspaces')
  const group = (await page.getByRole('group', { name: /Arbeitsbereich|Workspace/ }).boundingBox())!
  expect(group.x - (save.x + save.width), 'a gap between "Speichern" and the switcher').toBeGreaterThanOrEqual(8)
  expect(switcher.x).toBeGreaterThanOrEqual(save.x + save.width)
  // nothing runs off the toolbar; the name is what gave way
  const toolbar = page.getByTestId('toolbar')
  expect(await toolbar.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  expect(await cut(), 'the name is cut first').toBe(true)
  // the desktop app has its assistant button, named although only its icon shows at this width
  await expect(page.getByRole('button', { name: /^(KI-Assistent|AI Assistant)$/ })).toBeVisible()
})

test('the hub names each panel as its dialog does, shows the release first among the workshop outputs, and reads in full', async ({ page }) => {
  await bootWithSample(page)
  await page.getByRole('button', { name: /^Panels$/ }).click()
  const hub = page.getByRole('dialog', { name: /Werkzeuge & Panels|Tools & Panels/ })
  await expect(hub).toBeVisible()
  // the heading in the dialogs' title style: 14 px, not uppercase
  const heading = hub.getByRole('heading', { level: 2 })
  expect(await heading.evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).textTransform])).toEqual(['14px', 'none'])

  // the release gate: first among the workshop outputs, with its state, on screen without scrolling
  const outputs = hub.getByTestId('hub-group-outputs')
  await expect(outputs.locator('button').first()).toHaveAttribute('data-testid', 'hub-release')
  await expect(hub.getByTestId('hub-release-state')).toHaveAttribute('data-state', 'draft')
  await expect(hub.getByTestId('hub-release-state')).toHaveText(/^(Entwurf – nicht freigegeben|Draft – not released)$/)
  const release = (await hub.getByTestId('hub-release').boundingBox())!
  // (the window of these tests is 1280 × 720; the status bar takes the last 28 px)
  expect(release.y + release.height, 'the release gate without scrolling').toBeLessThanOrEqual(page.viewportSize()!.height - 28)
  expect(await hub.evaluate((el) => el.scrollTop)).toBe(0)
  // the key dimensions are one of the workshop outputs, as in the manufacturing workspace's column
  await expect(outputs.getByTestId('hub-keyDims')).toHaveCount(1)
  await expect(hub.getByTestId('hub-group-analysis').getByTestId('hub-keyDims')).toHaveCount(0)
  // a description is never cut without the whole of it in reach
  const cutting = hub.getByTestId('hub-cutList')
  const desc = await cutting.getByTestId('hub-desc').innerText()
  expect(await cutting.getAttribute('title')).toContain(desc)
  expect(await cutting.getByTestId('hub-desc').evaluate((el) => getComputedStyle(el).fontSize)).toBe('11px')

  // each item opens the dialog that has its name
  for (const id of ['korpus', 'tolerance', 'parameters', 'keyDims', 'room', 'measurements', 'release', 'cutList', 'barPlan', 'nesting', 'drilling', 'hardware', 'cost', 'order', 'drawings', 'planSet', 'binder']) {
    if (!(await hub.isVisible())) await page.getByRole('button', { name: /^Panels$/ }).click()
    const label = (await hub.getByTestId(`hub-${id}`).getByTestId('hub-label').innerText()).trim()
    await hub.getByTestId(`hub-${id}`).click()
    await expect(page.getByRole('dialog', { name: label, exact: true }), `${id}: "${label}"`).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: label, exact: true })).toHaveCount(0)
  }
})

test('the palette lists panels and tools first and the presets last, a preset with its thickness named', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Control+k')
  const palette = page.getByRole('dialog', { name: /Befehlspalette|Command palette/ })
  await expect(palette).toBeVisible()
  const categories = await palette.getByTestId('palette-group').evaluateAll((els) => els.map((e) => e.getAttribute('data-category')))
  expect(categories[0]).not.toBe('preset')
  expect(categories.at(-1)).toBe('preset')
  expect(categories.filter((c) => c === 'preset')).toHaveLength(1)
  // the first option is a panel or a tool, not a board
  await expect(palette.getByRole('option').first()).not.toContainText(/^(Brett|Board)/)
  // the category labels in the section-label style (chrome hint), not in the action blue
  const labelColour = await palette.getByTestId('palette-group').first().locator('div').first().evaluate((el) => getComputedStyle(el).color)
  expect(labelColour).toBe('rgb(142, 142, 150)')   // the hint grey, raised to 4.6:1 (decision 0297)

  // a side panel stands on its edge: 19 mm is its thickness, and the words say so
  await palette.getByRole('combobox').fill('Regalseite')
  await expect(palette.getByRole('option').first()).toContainText('800 × 400 mm, 19 mm stark')
  await palette.getByRole('combobox').fill('Rückwand')
  await expect(palette.getByRole('option').filter({ hasText: /× .* mm, 3 mm stark/ }).first()).toBeVisible()
})
