import { test, expect, type Locator, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The sheet layout shows sheets; what is not on sheets is one folded line per reason, with its count (decision 0394).
 * The lines stand under the list of materials and sheets, outside its scroll box: in view at 1280 × 720 with every
 * one of the six reasons there, without a part's name until the person opens one. An open reason lists its parts in a
 * box of its own, so the other lines stay in view, and stays open while the app runs. Docked beside the model its rows
 * are linked to their parts, and a part chosen in the model that is on no sheet opens the line of its reason. The
 * warning for parts that fit no sheet is no such line. The print says each reason with its count and where its parts
 * stand, and names none of them.
 * Invented data: a kitchen run "Musterzeile" with a part for every reason and forty battens.
 */

const COUNTS = { notSawn: 2, barStock: 40, supplierCut: 1, piece: 4, area: 1, survey: 1 }
const LINES: [keyof typeof COUNTS, string][] = [['notSawn', 'Nicht gesägt'], ['barStock', 'Stangenware'], ['supplierCut', 'Zuschnitt beim Lieferanten'], ['piece', 'Stückware'], ['area', 'Ware nach m²'], ['survey', 'Nach Aufmaß']]

async function loadRun(page: Page): Promise<void> {
  await page.evaluate(() => {
    const p = (id: string, name: string, materialId: string, width: number, height: number, depth: number, extra: object = {}) =>
      ({ id, name, width, height, depth, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId, color: '#d2b48c', ...extra })
    const many = <T,>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i + 1))
    const cork = { id: 'kork', name: 'Kork', nameEn: 'Cork', category: 'panel', density: 200, eModul: 50, bendingStrength: 1, defaultThickness: [4], color: '#c96', grain: false }
    const shim = { id: 'keil', name: 'Keil', nameEn: 'Shim', category: 'panel', density: 500, eModul: 1000, bendingStrength: 5, defaultThickness: [5], color: '#ca8', grain: false }
    window.__projectStore.getState().loadProject({
      id: 'p-zeile', name: 'Musterzeile', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      customMaterials: [cork, shim], materialStock: { keil: [{ kind: 'piece' }], kork: [{ kind: 'area' }] },
      assemblies: [{ id: 'z', name: 'Zeile', visible: true, joints: [], boards: [
        // three materials on sheets, the first on three of them: the list of materials and sheets fills its box
        ...many(26, (i) => p(`seite-${i}`, `Musterseite ${i}`, 'spanplatte', 19, 720, 560)),
        ...many(9, (i) => p(`front-${i}`, `Musterfront ${i}`, 'mdf', 596, 19, 716)),
        ...many(7, (i) => p(`fach-${i}`, `Musterfach ${i}`, 'multiplex-birke', 562, 18, 500)),
        // a part for every reason a part is on no sheet
        p('ofen', 'Backofen', 'stahl', 595, 595, 560, { role: 'appliance' }), p('spuele', 'Spüle', 'stahl', 800, 200, 500, { role: 'bought' }),
        ...many(40, (i) => p(`latte-${i}`, `Musterlatte ${i}`, 'fichte', 400 + (i % 9) * 150, 35, 55)),
        p('stein', 'Arbeitsplatte', 'granit', 1800, 30, 620),
        ...many(4, (i) => p(`keil-${i}`, `Keil ${i}`, 'keil', 60, 5, 40)),
        p('matte', 'Korkmatte', 'kork', 600, 4, 300),
        p('aufmass', 'Abdeckplatte', 'eiche', 2400, 38, 620, { origin: 'survey' })
      ] }]
    } as any)
  })
}
const ui = (page: Page, fn: string, on = true) => page.evaluate(([f, v]) => (window.__uiStore.getState() as any)[f](v), [fn, on] as const)
const toggle = (panel: Locator, reason: string) => panel.getByTestId(`nesting-left-out-${reason}-toggle`)
const line = (panel: Locator, reason: string) => panel.getByTestId(`nesting-left-out-${reason}`)

test.describe('at 1280 × 720', () => {
  test.use({ viewport: { width: 1280, height: 720 } })

  test('one folded line per reason with its count, in view under the list; it opens to its parts and stays as it was left', async ({ page }) => {
    await bootWithSample(page)
    await loadRun(page)
    await ui(page, 'setShowNestingPanel')
    const nesting = page.getByRole('dialog', { name: 'Plattenbelegung' })
    await expect(nesting.getByTestId('nesting-preview').locator('svg')).toBeVisible()
    const section = nesting.getByTestId('nesting-left-out')
    const nav = nesting.getByRole('navigation')

    // every reason is one line with its count, all of them in view at once, and no part is named
    await expect(section).toHaveAttribute('data-count', '49')
    await expect(section).toContainText('Nicht auf Platten')
    for (const [reason, words] of LINES) {
      await expect(toggle(nesting, reason)).toHaveText(new RegExp(`^${words}: ${COUNTS[reason]}\\s*›$`))
      await expect(toggle(nesting, reason)).toBeInViewport({ ratio: 1 })
      await expect(toggle(nesting, reason)).toHaveAttribute('aria-expanded', 'false')
      await expect(line(nesting, reason)).toHaveAttribute('data-count', String(COUNTS[reason]))
    }
    await expect(section.getByTestId('nesting-left-out-part')).toHaveCount(0)
    await expect(nesting).not.toContainText('Musterlatte')
    await expect(nesting).not.toContainText('Backofen')
    // the lines stand outside the list of materials and sheets, which scrolls in its own box
    await expect(nav.getByTestId('nesting-left-out')).toHaveCount(0)
    await expect(nav.getByRole('button', { name: /Spanplatte/ })).toBeVisible()
    // a line says in its tooltip where its parts stand
    await expect(line(nesting, 'barStock')).toHaveAttribute('title', '40 Teile aus Stangenware, im Stangenplan')
    await expect(line(nesting, 'notSawn')).toHaveAttribute('title', '2 Teile nicht gesägt (Einbaugeräte, Kaufteile), in der Zuschnittliste unter „Nicht gesägt“')
    await expect(line(nesting, 'supplierCut')).toHaveAttribute('title', '1 Teil vom Lieferanten zugeschnitten, in der Bestellliste')

    // opened, a reason lists its parts with their labels, in a box of its own: the other lines stay in view
    await toggle(nesting, 'barStock').click()
    await expect(line(nesting, 'barStock')).toHaveAttribute('data-open', 'true')
    const rows = line(nesting, 'barStock').getByTestId('nesting-left-out-part')
    await expect(rows).toHaveCount(40)
    await expect(rows.first().locator('td')).toHaveText(['Zeile 45', 'Musterlatte 1'])
    await expect(line(nesting, 'barStock').getByTestId('nesting-left-out-where')).toHaveText('Diese Teile stehen im Stangenplan.')
    for (const [reason] of LINES) await expect(toggle(nesting, reason)).toBeInViewport({ ratio: 1 })
    await expect(rows.first()).toBeInViewport()
    await expect(rows.last()).not.toBeInViewport()
    const list = line(nesting, 'barStock').getByTestId('nesting-left-out-list')
    expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY === 'auto')).toBe(true)
    // the sheets are still what the panel shows
    await expect(nesting.getByTestId('nesting-preview').locator('svg')).toBeVisible()
    await expect(line(nesting, 'notSawn').getByTestId('nesting-left-out-part')).toHaveCount(0)

    // closed and opened again, the panel is as the person left it: that reason open, the others folded
    await nesting.getByRole('button', { name: /^Schließen$/ }).last().click()
    await expect(nesting).toHaveCount(0)
    await ui(page, 'setShowNestingPanel')
    await expect(line(nesting, 'barStock')).toHaveAttribute('data-open', 'true')
    await expect(rows).toHaveCount(40)
    await expect(line(nesting, 'notSawn')).not.toHaveAttribute('data-open', 'true')
    // and it folds again
    await toggle(nesting, 'barStock').click()
    await expect(rows).toHaveCount(0)
    await expect(toggle(nesting, 'barStock')).toHaveAttribute('aria-expanded', 'false')
  })
})

test('a part that fits no sheet is a warning on its material, as before, and no line of what is not on sheets', async ({ page }) => {
  await bootWithSample(page)
  await loadRun(page)
  await page.evaluate(() => window.__projectStore.getState().addBoard('z', { name: 'Übergroße Platte', width: 3200, height: 19, depth: 2200, position: { x: 0, y: 900, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c' } as any))
  await ui(page, 'setShowNestingPanel')
  const nesting = page.getByRole('dialog', { name: 'Plattenbelegung' })
  const warning = nesting.getByRole('navigation').getByTestId('nesting-unplaced')
  await expect(warning).toHaveText(/^⚠ 1 Teil passt nicht auf die Platte: Zeile \d+ Übergroße Platte$/)
  const section = nesting.getByTestId('nesting-left-out')
  await expect(section).toHaveAttribute('data-count', '49')
  await expect(section).not.toContainText('Übergroße')
})

test('docked beside the model: a row is linked to its part, and a part chosen in the model opens the line of its reason', async ({ page }) => {
  await bootWithSample(page)
  await loadRun(page)
  await page.getByTestId('workspace-manufacturing').click()
  await page.getByTestId('manufacturing-out-nesting').click()
  const pane = page.getByRole('region', { name: 'Plattenbelegung' })
  await expect(pane.getByTestId('nesting-preview').locator('svg')).toBeVisible()
  const selected = () => page.evaluate(() => window.__uiStore.getState().selectedBoardIds as string[])
  for (const [reason] of LINES) await expect(toggle(pane, reason)).toHaveAttribute('aria-expanded', 'false')

  // a batten chosen in the model is on no sheet: its reason opens, its row is marked and brought into view
  await page.evaluate(() => window.__uiStore.getState().selectBoard('z', 'latte-37'))
  await expect(line(pane, 'barStock')).toHaveAttribute('data-open', 'true')
  const batten = pane.locator('tr[data-part-id="latte-37"]')
  await expect(batten).toHaveAttribute('aria-current', 'true')
  await expect(batten).toBeInViewport()
  await expect(pane.locator('tr[aria-current="true"]')).toHaveCount(1)
  for (const [reason] of LINES) await expect(toggle(pane, reason)).toBeInViewport({ ratio: 1 })

  // a row chooses its part: selected and framed in the model
  await toggle(pane, 'notSawn').click()
  const before = await page.evaluate(() => window.__uiStore.getState().frameRequest.n as number)
  await pane.locator('tr[data-part-id="ofen"]').getByText('Backofen', { exact: true }).click()
  expect(await selected()).toEqual(['ofen'])
  const framed = await page.evaluate(() => window.__uiStore.getState().frameRequest as { ids: string[]; n: number })
  expect([framed.n, framed.ids]).toEqual([before + 1, ['ofen']])
  await expect(pane.locator('tr[data-part-id="ofen"]')).toHaveAttribute('aria-current', 'true')
  // a part on a sheet chosen in the model turns the layout to its sheet and opens no line
  await toggle(pane, 'notSawn').click()
  await toggle(pane, 'barStock').click()
  await page.evaluate(() => window.__uiStore.getState().selectBoard('z', 'front-3'))
  await expect(pane.getByRole('navigation').getByRole('button', { name: /MDF/ })).toHaveAttribute('aria-pressed', 'true')
  for (const [reason] of LINES) await expect(toggle(pane, reason)).toHaveAttribute('aria-expanded', 'false')
})

test('the print of the sheets says each reason with its count and where its parts stand, and names none of them', async ({ page }) => {
  await bootWithSample(page)
  await loadRun(page)
  // keep the printed document as the app hands it to the print frame (its srcdoc, unchanged)
  await page.evaluate(() => {
    const w = window as any
    w.__printed = []
    const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      configurable: true,
      get() {
        const win = desc.get!.call(this)
        const frame = this as HTMLIFrameElement
        if (win) win.print = () => w.__printed.push(frame.getAttribute('srcdoc'))
        return win
      }
    })
  })
  await ui(page, 'setShowNestingPanel')
  const nesting = page.getByRole('dialog', { name: 'Plattenbelegung' })
  await expect(nesting.getByTestId('nesting-preview').locator('svg')).toBeVisible()
  await nesting.getByRole('button', { name: 'Alle Platten drucken' }).click()
  await expect.poll(() => page.evaluate(() => ((window as any).__printed as string[]).length)).toBe(1)
  const print = await page.evaluate(() => ((window as any).__printed as string[])[0])
  expect(print).toContain('<p class="muted" data-not-on-sheets>Nicht auf Platten:<br>'
    + '2 Teile nicht gesägt (Einbaugeräte, Kaufteile), in der Zuschnittliste unter „Nicht gesägt“<br>'
    + '40 Teile aus Stangenware, im Stangenplan<br>'
    + '1 Teil vom Lieferanten zugeschnitten, in der Bestellliste<br>'
    + '4 Teile als Stückware, in der Bestellliste<br>'
    + '1 Teil als Ware nach m², in der Bestellliste<br>'
    + '1 Teil nach Aufmaß, später zugeschnitten, in der Bestellliste</p>')
  for (const name of ['Musterlatte', 'Backofen', 'Spüle', 'Arbeitsplatte', 'Korkmatte', 'Abdeckplatte']) expect(print).not.toContain(name)
  // the parts on the sheets are named on them as before
  expect(print).toContain('Musterseite 1')
})
