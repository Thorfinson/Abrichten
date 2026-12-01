import { test, expect, type Locator, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The workshop outputs are one list (decisions 0387 and 0388). The manufacturing workspace's column listed them in one
 * list; the Panels menu split the same outputs across "Produktion" and "Export & Berichte", and the command palette
 * across "Analyse" and "Exportieren" — a search for "Stangen" showed the order list under one heading and the bar plan
 * under another. Each place had its own descriptions, and the column its own names ("Bohrliste und Bohrbilder" for
 * the "Bohrliste"). Now the three read one list: the same outputs in the same order under the same heading, each with
 * the same name and description. The head of an output's findings in the column: spec 275. The sample project; the
 * window in German, as it starts.
 */
const OUTPUTS = ['cutList', 'barPlan', 'nesting', 'drilling', 'drawings', 'order', 'binder', 'planSet', 'keyDims']
const NAMES = ['Zuschnittliste', 'Stangenplan', 'Plattenbelegung', 'Bohrliste', 'Werkstattzeichnungen', 'Bestellliste', 'Werkstattmappe', 'Plansatz', 'Schlüsselmaße']

/** What a place shows of each output: its id, name and description, in the place's order */
type Shown = { id: string; name: string; desc: string }
const rows = (items: Locator, prefix: string, name: string, desc: string): Promise<Shown[]> =>
  items.evaluateAll((els, [prefix, name, desc]) => els.map((el) => ({
    id: (el.getAttribute('data-testid') ?? el.id).replace(prefix, ''),
    name: (el.querySelector(name)?.textContent ?? '').trim(),
    desc: (el.querySelector(desc)?.textContent ?? '').trim()
  })), [prefix, name, desc] as const)

async function openPalette(page: Page): Promise<Locator> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Control+k')
  const palette = page.getByRole('dialog', { name: 'Befehlspalette' })
  await expect(palette).toBeVisible()
  return palette
}

test('the column, the Panels menu and the command palette list the same outputs: one order, one name, one description', async ({ page }) => {
  await bootWithSample(page)

  // the manufacturing workspace's column: the index of the outputs, with the DXF, which it exports at once
  await page.getByTestId('workspace-manufacturing').click()
  const column = page.getByTestId('manufacturing-column')
  await expect(column.getByRole('heading', { name: 'Werkstattunterlagen' })).toBeVisible()
  const inColumn = await rows(column.locator('[data-output-index] button'), 'manufacturing-out-', 'span > span:nth-child(1)', 'span > span:nth-child(2)')
  expect(inColumn.map((o) => o.id)).toEqual([...OUTPUTS.slice(0, 5), 'dxf', ...OUTPUTS.slice(5)])
  const panels = inColumn.filter((o) => o.id !== 'dxf')
  expect(panels.map((o) => o.name)).toEqual(NAMES)
  for (const o of panels) expect(o.desc, o.id).not.toBe('')
  // the drilling list's entry has the document's name, and says what the list holds
  expect(panels[3]).toEqual({ id: 'drilling', name: 'Bohrliste', desc: 'Jede Bohrung je Teil, nummeriert; CSV, SVG' })
  await page.getByTestId('workspace-design').click()

  // the Panels menu: one group under the column's heading — the release gate, the same outputs, the assembly workspace
  await page.getByRole('button', { name: /^Panels$/ }).click()
  const hub = page.getByRole('dialog', { name: 'Werkzeuge & Panels' })
  await expect(hub.getByRole('group').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).resolves.toEqual(['hub-group-design', 'hub-group-outputs', 'hub-group-analysis'])
  const group = hub.getByRole('group', { name: 'Werkstattunterlagen' })
  await expect(group).toHaveAttribute('data-testid', 'hub-group-outputs')
  const inMenu = await rows(group.locator('button'), 'hub-', '[data-testid="hub-label"]', '[data-testid="hub-desc"]')
  expect(inMenu.map((o) => o.id)).toEqual(['release', ...OUTPUTS, 'assembly'])
  expect(inMenu.slice(1, -1)).toEqual(panels)
  // no output is left in another group, and the two that are no outputs stand with what is read
  for (const id of OUTPUTS) await expect(hub.getByTestId(`hub-${id}`)).toHaveCount(1)
  for (const id of ['hardware', 'cost']) await expect(hub.getByTestId('hub-group-analysis').getByTestId(`hub-${id}`)).toHaveCount(1)
  // the release gate is still on screen without scrolling (the test window; the status bar takes the last 28 px)
  const release = (await hub.getByTestId('hub-release').boundingBox())!
  expect(release.y + release.height).toBeLessThanOrEqual(page.viewportSize()!.height - 28)
  await page.keyboard.press('Escape')

  // the command palette: the same group under the same heading, in the same order
  const palette = await openPalette(page)
  const category = palette.getByRole('group', { name: 'Werkstattunterlagen' })
  await expect(category).toHaveAttribute('data-category', 'outputs')
  const inPalette = await rows(category.getByRole('option'), 'command-', 'div > div:nth-child(1)', 'div > div:nth-child(2)')
  expect(inPalette.map((o) => o.id).slice(0, OUTPUTS.length + 2)).toEqual(['release', ...OUTPUTS, 'assembly'])
  expect(inPalette.slice(1, OUTPUTS.length + 1)).toEqual(panels)
  await expect(palette.locator('[data-category="export"]')).toHaveCount(0)
})

test('a search in the palette shows the outputs it finds under one heading, and an old name still finds its output', async ({ page }) => {
  await bootWithSample(page)
  const palette = await openPalette(page)
  const search = palette.getByRole('combobox')
  const found = () => palette.getByTestId('palette-group').evaluateAll((groups) => groups.map((g) => ({
    category: g.getAttribute('data-category'), ids: [...g.querySelectorAll('[role="option"]')].map((o) => o.id.replace('command-', ''))
  })))

  // "Stangen": the bar plan and the order list, which orders the bars — both among the workshop outputs
  await search.fill('Stangen')
  const stangen = await found()
  const outputs = stangen.find((g) => g.category === 'outputs')
  expect(outputs?.ids).toEqual(['barPlan', 'order'])
  for (const g of stangen.filter((x) => x.category !== 'outputs')) expect(g.ids, g.category ?? '').not.toContain('order')

  // the names the sheet layout and the drilling list have had
  for (const [word, id] of [['Plattenzuschnitt', 'nesting'], ['Plattenaufteilung', 'nesting'], ['Bohrbild', 'drilling']] as const) {
    await search.fill(word)
    expect((await found()).find((g) => g.category === 'outputs')?.ids, word).toContain(id)
  }

  // an output opens from the palette as before
  await search.fill('Bohrliste')
  await palette.getByRole('option', { name: /^Bohrliste/ }).click()
  await expect(page.getByRole('dialog', { name: 'Bohrliste', exact: true })).toBeVisible()
})
