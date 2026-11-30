import { test, expect, type Page } from '@playwright/test'
import { entries, musterregal, PROJECT_PATH, startWithEntries } from './design-fixture'

/**
 * The design module in the outputs that list a part and at the assembly step (decision 0142): with an entries file
 * beside the project, the cut list and the shop drawings carry each part's check list from the requirements that name
 * it (met, not met, unknown in the model) and what is not OK yet about its entries, on the screen, in print and in the
 * CSV; the step panel shows the entries that name the shown step, checked as built after it. Without an entries file
 * nothing of it shows. Invented data: the shelf unit "Musterregal" of the design fixture.
 */
const stubPrint = (page: Page) => page.evaluate(() => {
  const w = window as any
  w.__printed = []
  const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
    configurable: true,
    get() {
      const win = desc.get!.call(this)
      if (win && this.getAttribute('sandbox') !== '') win.print = () => w.__printed.push(win.document.documentElement.outerHTML)
      return win
    }
  })
})
const cutList = (page: Page) => page.getByRole('dialog', { name: /Zuschnittliste|Cutting list/ })

test('the cut list and the shop drawings carry each part\'s check list and its "not OK yet"', async ({ page }) => {
  await startWithEntries(page, JSON.stringify(entries(), null, 2))
  await stubPrint(page)
  await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
  const cells = cutList(page).getByTestId('cut-design')
  await expect(cells).toHaveCount(3)
  // the shelf: E2 asks for 18 mm, the model has 16; E2 and E5 name it and are not OK yet. On the screen the state's dot
  // and a number (decisions 0266, 0331): each entry once, with its title, the worst state first — not the lines
  // repeated per kind, and no chip with a word
  const shelfRow = cutList(page).locator('tr', { hasText: 'Fachboden' })
  await expect(shelfRow.getByTestId('cut-design')).toHaveAttribute('data-warn', 'true')
  const shelf = shelfRow.getByTestId('cut-design-count')
  await expect(shelf).toHaveAttribute('data-state', 'critical')
  await expect(shelf).toHaveAttribute('data-count', '2')
  await expect(shelf).toHaveAttribute('title', /E2 Fachboden mindestens 18 mm – nicht erfüllt \(16 mm\), ungeprüft\nE5 Fachboden 19 mm – ungeprüft/)
  // a click unfolds the row to its entries
  await shelf.click()
  await expect(cutList(page).getByTestId('cut-detail-open')).toContainText('E5 Fachboden 19 mm – ungeprüft')
  // the sides: no requirement with a criterion, but E1 is not checked yet
  const side = cutList(page).locator('tr', { hasText: 'Seite links' }).getByTestId('cut-design-count')
  await expect(side).toHaveAttribute('data-count', '1')
  await expect(side).toHaveAttribute('title', /E1 Seiten aus 18 mm Multiplex – ungeprüft/)

  // in print, a box to tick per line
  await cutList(page).getByRole('button', { name: /PDF drucken|Print PDF/ }).click()
  await expect.poll(() => page.evaluate(() => (window as any).__printed.length)).toBe(1)
  const html = await page.evaluate(() => (window as any).__printed[0] as string)
  expect(html).toContain('<th>Prüfliste (Entwurf)</th>')
  expect(html).toMatch(/<td class="d w" data-design-notes(="")?>☐ E2 Fachboden mindestens 18 mm – Modell: ✕ nicht erfüllt \(16 mm\)/)

  // the shop drawings: under the shelf's drawing, and in their parts list
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.__uiStore.getState().setShowShopDrawingsPanel(true))
  // the panel starts with the first part's sheet (decision 0333): every part is "Alle Teile"
  await page.getByTestId('shop-drawings-part').selectOption('')
  const srcdoc = await page.locator('iframe[sandbox=""]').getAttribute('srcdoc')
  expect(srcdoc).toContain('data-design-note>☐ E2 Fachboden mindestens 18 mm – Modell: ✕ nicht erfüllt (16 mm)</div>')
  expect(srcdoc).toContain('<th>Prüfliste (Entwurf)</th>')
})

test('without an entries file the outputs are as before; a file with problems is said where the check list would be', async ({ page }) => {
  await startWithEntries(page, null)
  await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
  await expect(cutList(page).getByTestId('cut-label')).toHaveCount(3)
  await expect(cutList(page).getByTestId('cut-design')).toHaveCount(0)
  await expect(cutList(page)).not.toContainText(/Prüfliste|Check list/)
  await expect(cutList(page).getByTestId('cut-design-problem')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.__uiStore.getState().setShowShopDrawingsPanel(true))
  await page.getByTestId('shop-drawings-part').selectOption('')
  expect(await page.locator('iframe[sandbox=""]').getAttribute('srcdoc')).not.toMatch(/data-design-note|Prüfliste/)

  // a file with a typo: no check list, and the list says why
  const bad = entries()
  bad.entries[1] = { ...bad.entries[1], status: 'decidd' }
  await page.evaluate((c) => { (window as any).__designFake.content = c; window.dispatchEvent(new Event('focus')) }, JSON.stringify(bad, null, 2))
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
  await expect(cutList(page).getByTestId('cut-design-problem')).toContainText('hat Fehler: die Prüfliste aus dem Entwurf fehlt hier')
  await expect(cutList(page).getByTestId('cut-design')).toHaveCount(0)
})

test('an entry that names a step is shown at that step, checked as built after it', async ({ page }) => {
  // the shelf unit planned in two steps: the left side alone, then the rest
  const withStep = entries([{ id: 'E6', kind: 'requirement', statement: 'Fachboden nach Schritt 1 eingebaut', status: 'decided',
    check: { kind: 'jointType', type: 'butt' }, links: [{ kind: 'step', id: 's1' }, { kind: 'part', id: 'fb' }], history: [{ status: 'decided', agent: 'person' }] }])
  withStep.lastEntryNo = 6
  await startWithEntries(page, JSON.stringify(withStep, null, 2))
  await page.evaluate(({ p, path }) => {
    window.__projectStore.getState().loadProject({ ...p, assemblySteps: [{ id: 's1', title: 'Linke Seite', boardIds: ['sl'] }, { id: 's2', title: 'Rest', boardIds: ['sr', 'fb'] }] })
    // the window holds the project file again (as after opening it), so the entries beside it are read
    window.__uiStore.setState({ projectFile: { path, target: path, hash: 'h2' } })
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyStep(0)
  }, { p: musterregal(), path: PROJECT_PATH })
  const section = page.getByTestId('assembly-panel').getByTestId('assembly-step-design')
  await expect(section.getByTestId('assembly-step-design-entry')).toHaveAttribute('data-id', 'E6')
  await expect(section.getByTestId('assembly-step-design-result')).toHaveAttribute('data-result', 'notMet')
  await expect(section.getByTestId('assembly-step-design-result')).toContainText('Regal 3 Fachboden – nicht erfüllt (dann noch nicht eingebaut)')
  // the next step names no entry
  await page.getByTestId('assembly-panel').getByRole('button', { name: /Nächster|Next/ }).click()
  await expect(page.getByTestId('assembly-panel').getByTestId('assembly-step-design')).toHaveCount(0)
})
