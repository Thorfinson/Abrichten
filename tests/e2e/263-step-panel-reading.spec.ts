import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * Reading first in the step panel, planning one click away (decision 0324; UI review of 2026-11-30): the step's title
 * is a heading with its number and the count, its note is text; "Edit" shows the planning tools — title and note as
 * fields, order, add, split, merge, delete, suggest from here, each row's menu, the picture view — and they start open
 * on a step without parts; the bottom bar keeps "Print instructions"; the step's number stands once in the panel; and
 * nothing wraps at 1280 × 720 in German. Invented data: a shelf "Musterregal" with long step titles.
 */
async function loadShelf(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate(() => {
    const board = (id: string, name: string, [w, h, d]: number[], [x, y, z]: number[]) => ({
      id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', role: 'carcass'
    })
    const boards = [
      board('links', 'Musterseite links', [18, 720, 300], [0, 0, 0]), board('rechts', 'Musterseite rechts', [18, 720, 300], [582, 0, 0]),
      board('boden', 'Musterboden', [564, 18, 300], [18, 0, 0]), board('deckel', 'Musterdeckel', [564, 18, 300], [18, 702, 0]),
      board('rueck', 'Musterrückwand', [600, 720, 8], [0, 0, -8])
    ]
    window.__projectStore.getState().loadProject({
      id: 'regal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterregal', shortName: 'Regal', visible: true, boards, joints: [
        { id: 'j', type: 'screw', boardA: 'deckel', boardB: 'links', position: { x: 0, y: 0, z: 0 }, fasteners: [{ id: 'f', type: 'wood_screw', diameter: 4.5, length: 60, quantity: 2, headType: 'countersunk', material: 'steel' }] }
      ] }],
      assemblySteps: [
        { id: 's1', title: 'Unterkonstruktion: Musterregal › Musterrahmen, Abschnitt 4 (5) – verschrauben', note: 'Erst ausrichten,\ndann verschrauben', boardIds: ['links', 'rechts', 'boden'] },
        { id: 's2', title: 'Deckel', boardIds: ['deckel'] },
        { id: 's3', title: 'Rückwand', boardIds: ['rueck'] }
      ]
    })
    const ui = window.__uiStore.getState()
    ui.setWorkspace('assembly'); ui.setAssemblyLevel(2); ui.setAssemblyStep(1); ui.setAssemblyEdit(false)
  })
}
const steps = (page: Page) => page.evaluate(() => (window.__projectStore.getState().project.assemblySteps ?? []).map((s: { id: string; title: string; note?: string; boardIds: string[] }) => [s.id, s.title, s.note ?? '', s.boardIds.length]))

test('a step is read first: a heading with its number, the note as text, one button in the bottom bar', async ({ page }) => {
  await loadShelf(page)
  const panel = page.getByTestId('assembly-panel')
  // the title is a heading that carries the number and the count; no field, no row of planning buttons
  const heading = panel.getByRole('heading', { level: 2 })
  await expect(heading).toHaveText(/^2 \/ 3\s*Deckel$/)
  await expect(panel.getByTestId('assembly-step-label')).toHaveAttribute('title', /^(Schritt 2 von 3|Step 2 of 3)$/)
  await expect(panel.getByRole('textbox')).toHaveCount(0)
  await expect(panel.getByTestId('assembly-edit-row')).toHaveCount(0)
  for (const id of ['assembly-split', 'assembly-merge', 'assembly-remove-step', 'assembly-suggest-here', 'assembly-part-menu', 'assembly-step-view']) await expect(panel.getByTestId(id)).toHaveCount(0)
  // the note of a step is text, with its line break
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(0))
  await expect(panel.getByTestId('assembly-step-note')).toHaveText('Erst ausrichten,\ndann verschrauben')
  await expect(heading).toContainText('Unterkonstruktion: Musterregal › Musterrahmen, Abschnitt 4 (5) – verschrauben')
  // the bottom bar: the instruction and the language it prints in (the outputs' one switch, spec 13, decision 0435),
  // nothing else; "suggest an order" is on the overview, where the whole plan is
  const footer = panel.locator('> div').last()
  await expect(footer.locator('> button')).toHaveCount(1)
  await expect(footer.locator('> button')).toHaveText(/^(Anleitung drucken|Print instructions)$/)
  await expect(footer.getByTestId('output-language').getByRole('button')).toHaveText(['Deutsch', 'English'])
  await panel.getByTestId('assembly-level-1').click()
  await expect(footer.locator('> button')).toHaveText([/^(Reihenfolge vorschlagen|Suggest an order)$/, /^(Anleitung drucken|Print instructions)$/])
  await expect(panel.getByTestId('assembly-suggest')).toBeVisible()
})

test('the step\'s number stands once in the panel; the breadcrumbs say where you are on one line', async ({ page }) => {
  await loadShelf(page)
  const panel = page.getByTestId('assembly-panel')
  const crumbs = page.getByTestId('assembly-levels')
  // level 2: "Overview › Step", the number and the count in the heading only
  await expect(crumbs).toHaveText(/^(Übersicht›Schritt|Overview›Step)$/)
  const numbers = async (): Promise<number> => panel.evaluate((el) => ((el as HTMLElement).innerText.match(/\b2\s*\/\s*3\b|(Schritt|Step) 2\b/g) ?? []).length)
  expect(await numbers()).toBe(1)
  await expect(panel.getByRole('button', { name: /^(Nächster Schritt|Next step)/ })).toHaveText('›')
  await expect(panel.getByRole('button', { name: /^(Voriger Schritt|Previous step)/ })).toHaveText('‹')
  // level 3: the heading is gone, so the crumb carries the number; the hand move by the part's number, on one line
  await panel.getByTestId('assembly-open-part').first().click()
  await expect(crumbs).toHaveAttribute('data-level', '3')
  await expect(crumbs).toHaveText(/^(Übersicht›Schritt 2›Regal 4|Overview›Step 2›Regal 4)$/)
  expect(await numbers()).toBe(1)
  const box = await crumbs.boundingBox()
  expect(box!.height).toBeLessThan(22)
  // also for a line of fasteners with a long name: it gives way with "…", the levels before it stay whole
  await page.evaluate(() => window.__uiStore.getState().setAssemblyLevel(3, { kind: 'fastener', index: 0 }))
  await expect(page.getByTestId('assembly-level-3')).toHaveText(/(Holzschraube|Wood screw)/)
  expect((await crumbs.boundingBox())!.height).toBeLessThan(22)
  expect(await page.getByTestId('assembly-level-2').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
})

test('"Edit" shows the planning tools; a step without parts starts with them', async ({ page }) => {
  await loadShelf(page)
  const panel = page.getByTestId('assembly-panel')
  const edit = panel.getByTestId('assembly-edit')
  await expect(edit).toHaveText(/^(Bearbeiten|Edit)$/)
  await expect(edit).toHaveAttribute('aria-expanded', 'false')
  await edit.click()
  await expect(edit).toHaveAttribute('aria-expanded', 'true')
  const row = panel.getByTestId('assembly-edit-row')
  // title and note as fields, each one undo step
  const title = row.getByRole('textbox', { name: /Titel des Schritts|Step title/ })
  await expect(title).toHaveValue('Deckel')
  await title.fill('Musterdeckel aufsetzen')
  await title.press('Enter')
  await row.getByRole('textbox', { name: /Hinweis zum Schritt|Note for this step/ }).fill('zu zweit')
  await row.getByRole('textbox', { name: /Hinweis zum Schritt|Note for this step/ }).blur()
  expect((await steps(page))[1]).toEqual(['s2', 'Musterdeckel aufsetzen', 'zu zweit', 1])
  // order, add, split, merge, suggest from here, delete (the last of its row, asking twice), a row's menu, the picture view
  for (const name of [/^(Schritt früher|Move step earlier)$/, /^(Schritt später|Move step later)$/, /^\+ (Schritt|Step)$/, /^(Teilen|Split)$/, /^(Zusammenlegen|Merge)$/, /^(Ab hier vorschlagen|Suggest from here)$/, /^(Schritt löschen|Delete step)$/]) {
    await expect(row.getByRole('button', { name })).toBeVisible()
  }
  expect(await row.getByTestId('assembly-remove-step').evaluate((el) => el === el.parentElement!.lastElementChild)).toBe(true)
  await expect(panel.getByTestId('assembly-part-menu')).toHaveCount(1)
  await expect(panel.getByTestId('assembly-step-view')).toBeVisible()
  // it stays open from step to step (someone planning plans every step), and closes again
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(0))
  await expect(panel.getByTestId('assembly-edit-row')).toBeVisible()
  await edit.click()
  await expect(panel.getByTestId('assembly-edit-row')).toHaveCount(0)
  await expect(panel.getByRole('heading', { level: 2 })).toContainText('Unterkonstruktion')

  // a step without parts starts with its tools, though "Edit" is off: there is nothing to read yet
  expect(await page.evaluate(() => window.__uiStore.getState().assemblyEdit)).toBe(false)
  await page.evaluate(() => { window.__projectStore.getState().addAssemblyStep('Noch leer', 1); window.__uiStore.getState().setAssemblyStep(1) })
  expect((await steps(page))[1].slice(1)).toEqual(['Noch leer', '', 0])
  await expect(panel.getByTestId('assembly-edit-row')).toBeVisible()
  await expect(edit).toHaveAttribute('aria-expanded', 'true')
  await expect(panel.getByTestId('assembly-step-parts-section')).toContainText(/Keine Teile in diesem Schritt|No parts in this step/)
  // they stay while that step is shown, also once it has a part: the row does not vanish under the hand
  await page.evaluate(() => window.__projectStore.getState().assignBoardsToStep(['deckel'], window.__projectStore.getState().project.assemblySteps![1].id))
  await expect(panel.getByTestId('assembly-step-parts').locator('> li')).toHaveCount(1)
  await expect(panel.getByTestId('assembly-edit-row')).toBeVisible()
  await page.evaluate(() => window.__projectStore.temporal.getState().undo())
  // a step with parts beside it is still read first
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(0))
  await expect(panel.getByTestId('assembly-edit-row')).toHaveCount(0)
  // and the empty step's tools can be closed; they stay closed for it
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(1))
  await edit.click()
  await expect(panel.getByTestId('assembly-edit-row')).toHaveCount(0)
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(/^2 \/ 4\s*Noch leer$/)
})

test('nothing wraps at 1280 × 720 in German: the edit rows, the bottom bar, the header', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await loadShelf(page)
  // the app starts in German where no language was chosen (i18n/index.ts)
  const panel = page.getByTestId('assembly-panel')
  await expect(panel.getByTestId('assembly-edit')).toHaveText('Bearbeiten')
  await panel.getByTestId('assembly-edit').click()
  // the last step: "suggest from here" and the confirmation of a delete are the widest row
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(2))
  await panel.getByTestId('assembly-remove-step').click()
  await expect(panel.getByTestId('assembly-remove-step-confirm')).toBeVisible()
  const wrapped = await panel.evaluate((el) => {
    const out: string[] = []
    // every button says its words on one line and stays inside the panel
    const edge = el.getBoundingClientRect().right
    for (const b of el.querySelectorAll('button')) {
      const r = b.getBoundingClientRect()
      if (r.height === 0) continue
      const lines = Math.round(r.height / parseFloat(getComputedStyle(b).lineHeight || '16'))
      if (r.height > 28 || r.right > edge + 0.5) out.push(`${b.textContent?.trim()} (${Math.round(r.height)} px high, ${lines} lines, right ${Math.round(r.right - edge)})`)
    }
    // the rows of the edit tools are one line each: every button of a row on the same baseline
    for (const row of el.querySelectorAll('[data-testid="assembly-edit-row"] > div')) {
      const tops = new Set([...row.querySelectorAll('button')].map((b) => Math.round(b.getBoundingClientRect().top)))
      if (tops.size > 1) out.push(`a row of the edit tools breaks into ${tops.size} lines`)
    }
    return out
  })
  expect(wrapped).toEqual([])
  // the header is one line: breadcrumbs, the two arrows, the close button
  expect((await panel.locator('> div').first().boundingBox())!.height).toBeLessThan(44)
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})
