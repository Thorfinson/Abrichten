import { test, expect, type Page } from '@playwright/test'
import { fakeDesignMain, PROJECT_PATH } from './design-fixture'

/**
 * The cutting list reads as a list (decision 0331, after the UI review of 2026-11-30): a row is one line, the assembly
 * a narrow column with the last name of its path, the name on one line with its end in view, cut-outs and machining one
 * narrow column of flags, the design module's open entries said once above the table with a filter and as a dot with a
 * number in the row, and no column for the part role. At 1280 × 720 at least 15 rows are in view, as a dialog and
 * docked; docked at 1440 × 900 the table does not scroll sideways. The print and the CSV keep every column.
 *
 * Invented data: a cabinet "Musterschrank" of 60 parts in the assembly "Musterschrank › Gestell", long names that
 * differ at their end, one part with a cut-out, one with a groove, an entry that names 50 of the parts and a
 * requirement on one more, which the model meets and nobody has checked yet.
 */
const part = (i: number) => ({
  id: `p${i}`, name: `Musterriegel quer, hinten, Fensterseite, Feld ${i}`, width: 564, height: 18, depth: 280,
  position: { x: 18, y: 30 * i, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: i % 2 ? 'carcass' : 'substructure',
  ...(i === 2 ? { cutouts: [{ id: 'c1', x: 100, z: 60, width: 80, depth: 50, purpose: 'Musterkabel' }] } : {}),
  ...(i === 3 ? { machining: [{ id: 'm1', kind: 'groove', edge: 'e2', face: 'min', offset: 10, width: 4, depth: 3 }] } : {})
})
const parts = Array.from({ length: 60 }, (_, i) => part(i + 1))
const project = {
  id: 'musterschrank', name: 'Musterschrank', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'schrank', name: 'Musterschrank', visible: true, joints: [], boards: [] },
    { id: 'gestell', name: 'Gestell', parentId: 'schrank', visible: true, joints: [], boards: parts }
  ]
}
const entries = {
  format: 'abrichten-entwurf', version: 1, project: { id: 'musterschrank' }, lastEntryNo: 2,
  entries: [
    { id: 'E1', kind: 'decision', statement: 'Riegel aus Multiplex', status: 'proposed', links: parts.slice(0, 50).map((p) => ({ kind: 'part', id: p.id })) },
    { id: 'E2', kind: 'requirement', statement: 'Riegel mindestens 18 mm', status: 'decided', check: { kind: 'dimension', field: 'thickness', min: 18 },
      links: [{ kind: 'part', id: 'p60' }], history: [{ status: 'decided', agent: 'person' }] }
  ]
}

async function start(page: Page): Promise<void> {
  await fakeDesignMain(page, JSON.stringify(entries, null, 2))
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => (window as any).__projectStore && (window as any).__designStore)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), project)
  await page.evaluate((path) => window.__uiStore.setState({ projectFile: { path, target: path, hash: 'h' } }), PROJECT_PATH)
  await page.waitForFunction(() => (window as any).__designFake.reads > 0)
}

/** The table's rows as a reader sees them: how many lie wholly in view below the sticky head, the tallest, the sideways scroll */
const measure = (page: Page, holder: string) => page.evaluate((holder) => {
  const table = document.querySelector(`${holder} [data-testid="cut-table"]`)!
  const scroller = table.parentElement!
  const rows = [...table.querySelectorAll('tr[data-testid="cut-row"]')]
  const view = scroller.getBoundingClientRect()
  const top = table.querySelector('thead')!.getBoundingClientRect().bottom
  return {
    rows: rows.length,
    inView: rows.filter((r) => { const b = r.getBoundingClientRect(); return b.top >= top - 1 && b.bottom <= view.bottom + 1 }).length,
    tallest: Math.max(...rows.map((r) => r.getBoundingClientRect().height)),
    sideways: scroller.scrollWidth - scroller.clientWidth
  }
}, holder)

test('as a dialog at 1280 × 720: one line a row, 15 rows in view, flags, the entries said once, no part role column', async ({ page }) => {
  await start(page)
  await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
  const list = page.getByRole('dialog', { name: 'Zuschnittliste' })
  await expect(list.getByTestId('cut-row')).toHaveCount(60)

  const box = await measure(page, '[role="dialog"]')
  expect(box.tallest, 'one line a row').toBeLessThanOrEqual(24)
  expect(box.inView, 'rows in view at 1280 × 720 (9 before)').toBeGreaterThanOrEqual(15)
  expect(box.sideways, 'no sideways scrolling').toBeLessThanOrEqual(1)

  // the assembly: the last name of its path, the whole path a tooltip away; sorting by it still works
  const first = list.getByTestId('cut-row').first()
  await expect(first.getByTestId('cut-assembly')).toHaveText('Gestell')
  await expect(first.getByTestId('cut-assembly')).toHaveAttribute('title', 'Musterschrank › Gestell')
  await list.getByRole('columnheader', { name: 'Baugruppe' }).click()
  await expect(list.getByRole('columnheader', { name: 'Baugruppe' })).toHaveAttribute('aria-sort', 'ascending')
  await list.getByRole('columnheader', { name: /^Nr\./ }).click()

  // the name: whole in the row's text and its tooltip, on one line, and its end — where the names differ — in view
  const name = first.getByTestId('cut-name')
  await expect(name).toHaveText('Musterriegel quer, hinten, Fensterseite, Feld 1')
  await expect(name.locator('span[title]')).toHaveAttribute('title', 'Musterriegel quer, hinten, Fensterseite, Feld 1')
  const ends = await name.evaluate((td) => {
    const tail = td.querySelector('span[title] > span:last-child')!
    return { tail: tail.textContent, tailRight: tail.getBoundingClientRect().right, cellRight: td.getBoundingClientRect().right }
  })
  expect(ends.tail).toBe(' Feld 1')
  expect(ends.tailRight, 'the end of the name is not cut off').toBeLessThanOrEqual(ends.cellRight)

  // the unit of the sizes is said once above the table; a head still names it for a screen reader
  await expect(list.getByTestId('cut-hint')).toContainText('in mm')
  await expect(list.getByRole('columnheader', { name: 'Länge (mm)' })).toBeVisible()
  await expect(list.getByRole('columnheader', { name: 'Länge (mm)' })).toHaveText(/^Länge/)

  // cut-outs and machining: one narrow column of flags, each with what it is as its name; nothing where a part has neither
  await expect(list.getByRole('columnheader', { name: /^Ausschnitte$|^Bearbeitung$/ })).toHaveCount(0)
  await expect(list.getByTestId('cut-flags-head')).toHaveAttribute('title', 'A: Ausschnitte · B: Bearbeitung')
  const row = (n: number) => list.locator('tr[data-testid="cut-row"]', { has: page.getByTestId('cut-label').filter({ hasText: new RegExp(`^Gestell ${n}$`) }) })
  await expect(row(2).getByRole('button', { name: /^Ausschnitte: .*Musterkabel/ })).toHaveText(/^A/)
  await expect(row(3).getByRole('button', { name: /^Bearbeitung: Nut 4 × 3/ })).toHaveText(/^B/)
  await expect(row(2).getByTestId('cut-machining')).toHaveCount(0)
  expect((await row(1).getByTestId('cut-flags').innerText()).trim(), 'no dash where a part has no flag').toBe('')
  // a flag opens the row's details, where its text can be read and copied
  await row(3).getByTestId('cut-machining-flag').click()
  await expect(list.getByTestId('cut-detail-machining')).toContainText('Nut 4 × 3 · 10 von E2')
  await expect(list.getByTestId('cut-detail')).toContainText('Musterriegel quer, hinten, Fensterseite, Feld 3 · Musterschrank › Gestell')
  await row(3).getByTestId('cut-machining-flag').click()
  await expect(list.getByTestId('cut-detail')).toHaveCount(0)

  // the open design entries: said once above the table, with the entries one click away …
  const summary = list.getByTestId('cut-design-summary')
  await expect(summary).toHaveText('51 von 60 Teilen haben offene Entwurfseinträge')
  await list.getByTestId('cut-design-which').click()
  await expect(list.getByTestId('cut-design-entries')).toHaveText(/E1 Riegel aus Multiplex – ungeprüft\s*50 Teile/)
  await list.getByTestId('cut-design-which').click()
  // … and in the row a dot and a number: no word, no frame; nothing where a part has none
  const mark = row(1).getByTestId('cut-design-count')
  await expect(mark).toHaveText('1')
  await expect(mark).toHaveAttribute('data-state', 'unknown')
  await expect(mark).toHaveAccessibleName('1 offener Entwurfseintrag')
  await expect(mark).toHaveAttribute('title', /E1 Riegel aus Multiplex – ungeprüft/)
  expect(await mark.evaluate((el) => getComputedStyle(el).borderTopWidth), 'no chip frame').toBe('0px')
  // a requirement the model meets is still open while its entry is not checked: one entry, counted once
  await expect(row(60).getByTestId('cut-design-count')).toHaveText('1')
  await expect(row(60).getByTestId('cut-design-count')).toHaveAttribute('title', /E2 Riegel mindestens 18 mm – ungeprüft/)
  expect((await row(55).getByTestId('cut-design').innerText()).trim()).toBe('')
  // the filter: only the parts with open entries; the line above says the same
  await list.getByRole('checkbox', { name: 'nur Teile mit offenen Einträgen' }).check()
  await expect(list.getByTestId('cut-row')).toHaveCount(51)
  await expect(summary).toHaveText('51 von 60 Teilen haben offene Entwurfseinträge')
  await list.getByRole('checkbox', { name: 'nur Teile mit offenen Einträgen' }).uncheck()
  await expect(list.getByTestId('cut-row')).toHaveCount(60)

  // the part role: its filter and "Nach Bauteilart" stay, its column is gone from the screen
  await expect(list.getByRole('columnheader', { name: 'Bauteilart' })).toHaveCount(0)
  await expect(list.getByRole('combobox', { name: 'Bauteilart' })).toBeVisible()
  await list.getByLabel('Nach Bauteilart').check()
  await expect(list.getByTestId('role-group')).toHaveText([/Korpus.*30 Teile/, /Unterkonstruktion.*30 Teile/])
})

test('the print and the CSV keep every column and every row', async ({ page }) => {
  await start(page)
  await page.evaluate(() => {
    const w = window as any
    w.__printed = []
    const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      configurable: true,
      get() { const win = desc.get!.call(this); if (win && this.getAttribute('sandbox') !== '') win.print = () => w.__printed.push(win.document.documentElement.outerHTML); return win }
    })
  })
  await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
  const list = page.getByRole('dialog', { name: 'Zuschnittliste' })
  await list.getByRole('button', { name: 'PDF drucken' }).click()
  await expect.poll(() => page.evaluate(() => (window as any).__printed.length)).toBe(1)
  const html = await page.evaluate(() => (window as any).__printed[0] as string)
  for (const head of ['Baugruppe', 'Länge (mm)', 'Kantenband', 'Ausschnitte', 'Bearbeitung', 'Prüfliste (Entwurf)', 'Bauteilart']) expect(html, head).toContain(`<th>${head}</th>`)
  expect((html.match(/<td>Musterschrank › Gestell<\/td>/g) ?? []).length, 'the whole path of the assembly, in every row').toBe(60)
  expect(html).toContain('Nicht OK – ungeprüft: E1')
  expect(html).not.toContain('Gefiltert')
  // a filtered list says on paper that it is filtered
  await list.getByRole('checkbox', { name: 'nur Teile mit offenen Einträgen' }).check()
  await list.getByRole('button', { name: 'PDF drucken' }).click()
  await expect.poll(() => page.evaluate(() => (window as any).__printed.length)).toBe(2)
  expect(await page.evaluate(() => (window as any).__printed[1] as string)).toContain('Gefiltert nach nur Teile mit offenen Einträgen: nicht alle Teile stehen in dieser Liste.')
})

test('docked in manufacturing at 1280 × 720: 15 rows in view', async ({ page }) => {
  await start(page)
  await page.getByTestId('workspace-manufacturing').click()
  await page.getByTestId('manufacturing-out-cutList').click()
  const pane = page.getByRole('region', { name: 'Zuschnittliste' })
  await expect(pane.getByTestId('cut-row')).toHaveCount(60)
  const box = await measure(page, '[data-testid="output-pane"]')
  expect(box.tallest, 'one line a row').toBeLessThanOrEqual(24)
  expect(box.inView, 'rows in view, docked at 1280 × 720 (8 before)').toBeGreaterThanOrEqual(15)
})

test.describe('at 1440 × 900', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('docked with the default split: no sideways scroll, and the list fills the pane', async ({ page }) => {
    await start(page)
    await page.getByTestId('workspace-manufacturing').click()
    await page.getByTestId('manufacturing-out-cutList').click()
    const pane = page.getByRole('region', { name: 'Zuschnittliste' })
    await expect(pane.getByTestId('cut-row')).toHaveCount(60)
    // the model beside it, at the split the workspace starts with
    await expect(page.getByTestId('output-model-toggle')).toHaveAttribute('aria-pressed', 'true')
    const box = await measure(page, '[data-testid="output-pane"]')
    expect(box.sideways, 'no sideways scrolling (263 px before)').toBeLessThanOrEqual(1)
    expect(box.inView, 'rows in view, docked at 1440 × 900 (13 before)').toBeGreaterThanOrEqual(20)
  })
})
