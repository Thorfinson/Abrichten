import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { bootWithSample, showAllCardFields, unfoldDrillingList } from './helpers'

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
    const boring = page.getByRole('dialog', { name: /Bohrliste|Drilling list/ })
    // the door is no side panel, and its hinge is the project's own: before, neither gave a bore
    // under its part (decision 0270), in one group that says the diameter and the depth once (decision 0332)
    await unfoldDrillingList(boring)
    const door = boring.locator('[data-testid="drilling-part-block"][data-part-name="Tür"]')
    const cups = door.locator('[data-testid="drilling-group"][data-diameter="35"]')
    await expect(cups).toHaveAttribute('data-count', '2')
    await expect(door.locator('tbody tr[data-source]')).toHaveCount(2)
    // no cup depth for a project hinge: said in words instead of a made-up number, and a note with the door
    await expect(cups.locator('[data-col="depth"]')).toHaveText('Tiefe nicht bekannt')
    await expect(door.getByTestId('drilling-note').filter({ hasText: /Topftiefe nicht angegeben/ })).toContainText('Eigenes Band')
    // a runner on a lying part is not guessed onto it: the part has no hole, and is listed with why
    const drawer = boring.locator('[data-testid="drilling-part-block"][data-part-name="Schubkastenboden"]')
    await expect(drawer.getByTestId('drilling-part-holes')).toHaveText('0 Löcher')
    await expect(drawer.getByTestId('drilling-note').filter({ hasText: /Vorderkante nicht bestimmbar/ })).toHaveCount(1)
  })

  test('a door knows its hinge side: picked in the calculator, drilled there, named in the drawing', async ({ page }) => {
    const { assemblyId } = await bootWithSample(page)
    const doorId = await addPart(page, assemblyId, { name: 'Tür', width: 564, height: 700, depth: 19, position: { x: 18, y: 10, z: 300 } })
    await page.evaluate(({ a, b }) => window.__uiStore.getState().selectBoard(a, b), { a: assemblyId, b: doorId })
    await open(page, 'setShowHingeCalcPanel')
    const calc = page.getByRole('dialog', { name: /Scharnier|Hinge/ })
    await calc.getByLabel(/^(Anschlagseite|Hinge side)$/).selectOption('right')
    await expect(calc.locator('svg[data-hinge-side="right"]')).toBeVisible()
    await calc.getByRole('button', { name: /Auf gewählte Tür anwenden|Apply to selected door/ }).click()
    // the door is drawn from the front: its right side is the far end of its width, E4
    const hardware = await page.evaluate((id) => window.__projectStore.getState().project.assemblies[0].boards.find((b: any) => b.id === id).hardware, doorId)
    expect(hardware).toEqual([{ hardwareId: 'blum-clip-top-110', quantity: 2, edge: 'e4' }])

    await open(page, 'setShowBoringPanel')
    const boring = page.getByRole('dialog', { name: /Bohrliste|Drilling list/ })
    await unfoldDrillingList(boring)
    const cups = boring.locator('tbody[data-part-name="Tür"] tr[data-source]')
    await expect(cups).toHaveCount(2)
    // 22 mm from the right edge of the 564 mm wide door
    expect(new Set((await cups.locator('td[data-col="x"]').allInnerTexts()).map((s) => s.trim()))).toEqual(new Set(['542']))
    await page.keyboard.press('Escape')

    await open(page, 'setShowShopDrawingsPanel')
    // the panel starts with the first part's sheet (decision 0333): every part is "Alle Teile"
    await page.getByTestId('shop-drawings-part').selectOption('')
    await expect(page.frameLocator('iframe[title]').getByText('Anschlag rechts (E4)')).toBeVisible()
  })

  test('hinge calculator: the door thickness is used, the count is a rule of thumb without a tick', async ({ page }) => {
    await bootWithSample(page)
    await open(page, 'setShowHingeCalcPanel')
    const calc = page.getByRole('dialog', { name: /Scharnier|Hinge/ })
    await expect(calc.getByTestId('hinge-rule')).toContainText(/Faustregel ohne Herstellerquelle|Rule of thumb/)
    await expect(calc.getByTestId('hinge-rule')).not.toContainText('✓')
    // the side thickness was read and never used: the field is gone
    await expect(calc.locator('label', { hasText: /^(Seitendicke|Cabinet Side Thickness)$/ })).toHaveCount(0)
    await expect(calc.getByTestId('hinge-cup-through')).toHaveCount(0)
    const thickness = calc.locator('label', { hasText: /Türdicke|Door thickness/ }).locator('xpath=following-sibling::input')
    await thickness.fill('12')
    await expect(calc.getByTestId('hinge-cup-through')).toBeVisible()
  })

  test('an empty number field is not 0: boring list, sheet layout and hinge calculator wait for it', async ({ page }) => {
    await bootWithSample(page)
    await open(page, 'setShowBoringPanel')
    const boring = page.getByRole('dialog', { name: /Bohrliste|Drilling list/ })
    await boring.getByRole('combobox', { name: /Lochreihen für Bodenträger|Rows for shelf pins/ }).selectOption('all')
    await unfoldDrillingList(boring)
    const rows = boring.locator('tbody tr[data-source="row"]')
    await expect(rows.first()).toBeVisible()
    // an empty start offset used to drill the first hole at the very edge (0 mm)
    const startOffset = boring.locator('label', { hasText: /Startabstand|Start Offset/ }).locator('input')
    await startOffset.fill('')
    await expect(boring.getByTestId('boring-field-empty')).toBeVisible()
    await expect(rows).toHaveCount(0)
    await startOffset.fill('37')
    await expect(rows.first()).toBeVisible()
    await page.keyboard.press('Escape')

    await open(page, 'setShowNestingPanel')
    const nesting = page.getByRole('dialog', { name: /Plattenbelegung|Sheet layout/ })
    await expect(nesting.getByTestId('nesting-preview').locator('svg')).toBeVisible()
    // an empty sheet width used to be a 0 mm sheet on which no part fits; the width is a workshop setting of the project
    // now (decision 0265): an empty field is not taken, and the width that holds shows again
    const width = nesting.getByLabel(/Plattenbreite|Sheet Width/i)
    await width.fill('')
    await width.press('Tab')
    await expect(width).toHaveValue('2800')
    expect(await page.evaluate(() => window.__projectStore.getState().project.workshopSettings)).toBeUndefined()
    await expect(nesting.getByText(/passt nicht auf die Platte|does not fit the sheet/)).toHaveCount(0)
    await page.keyboard.press('Escape')

    await open(page, 'setShowHingeCalcPanel')
    const calc = page.getByRole('dialog', { name: /Scharnier|Hinge/ })
    await calc.locator('label', { hasText: /^(Anzahl Scharniere|Hinge Count)$/ }).locator('xpath=following-sibling::input').fill('')
    await expect(calc.getByRole('button', { name: /Auf gewählte Tür anwenden|Apply to selected door/ })).toBeDisabled()
  })

  test('cutting list CSV: the edge banding total stands under the edge banding column', async ({ page }) => {
    await bootWithSample(page)
    await open(page, 'setShowCuttingList')
    const dialog = page.getByRole('dialog', { name: /Zuschnittliste|Cutting List/ })
    const download = page.waitForEvent('download')
    await dialog.getByRole('button', { name: /Als CSV exportieren|Export as CSV/ }).click()
    const csv = await readFile((await (await download).path())!, 'utf8')
    const rows = csv.split('\n').map((l) => l.split(';'))
    const header = rows[0]
    const total = rows.find((r) => r[0] === '"Kantenband gesamt"')!
    expect(total).toBeDefined()
    const at = total.findIndex((c, i) => i > 0 && c !== '""' && c !== '')
    // it used to land one column early, under "Faser"
    expect(header[at]).toBe('"Kantenband"')
    // in the reader's numbers: a decimal comma in German (it was "5.73 m")
    expect(total[at]).toMatch(/^"\d+,\d\d m"$/)
  })

  test('cost: a material without a price reads "no price" on screen and in the CSV, with a note', async ({ page }) => {
    const { assemblyId } = await bootWithSample(page)
    const mat = await page.evaluate(() => window.__projectStore.getState().addCustomMaterial({
      name: 'Eigene Platte', nameEn: 'Own board', category: 'panel', density: 600, eModul: 3000, bendingStrength: 15,
      defaultThickness: [18], color: '#cccccc', grain: false
    }))
    await addPart(page, assemblyId, { name: 'Zwischenboden', width: 564, height: 18, depth: 280, position: { x: 18, y: 500, z: 10 }, materialId: mat })
    await open(page, 'setShowCostPanel')
    const row = page.getByTestId('cost-no-price')
    await expect(row).toContainText('Eigene Platte')
    await expect(row.locator('td').nth(2)).toHaveText('Kein Preis')
    // it used to show "—" as if it cost nothing, and the total said nothing
    await expect(row.locator('td').nth(3)).toHaveText('–')
    await expect(page.getByTestId('cost-no-price-note')).toContainText(/Summe ist darum zu niedrig/)
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: /Als CSV exportieren|Export as CSV/ }).click()
    const csv = await readFile((await (await download).path())!, 'utf8')
    const line = csv.split('\n').find((l) => l.includes('Eigene Platte'))!
    expect(line.split(';').slice(3)).toEqual(['"Kein Preis"', '"–"'])
    expect(csv).toContain('Ein Material hat keinen Preis')
  })

  test('an appliance is an item, not a sawn part: out of the cut list, the sheets and the sheet cost', async ({ page }) => {
    const { assemblyId } = await bootWithSample(page)
    await addPart(page, assemblyId, { name: 'Backofen', width: 595, height: 595, depth: 560, position: { x: 700, y: 0, z: 0 }, materialId: 'stahl', role: 'appliance' })
    await addPart(page, assemblyId, { name: 'Latte', width: 1200, height: 40, depth: 60, position: { x: 0, y: 800, z: 0 }, materialId: 'fichte' })
    await open(page, 'setShowCuttingList')
    const list = page.getByRole('dialog', { name: /Zuschnittliste|Cutting List/ })
    await expect(list.getByTestId('cut-label').filter({ hasText: /^Wandschrank 7$/ })).toHaveCount(0)
    // what is not sawn is one folded line under the list, with its number, opened by the person (decision 0384)
    const items = list.getByTestId('cut-items')
    await expect(items).toHaveText(/^(Nicht gesägt: 1 Einbaugerät oder Kaufteil|Not sawn: 1 appliance or bought part)\s*›$/)
    await expect(items).not.toContainText('Backofen')
    await items.getByTestId('cut-items-toggle').click()
    await expect(items).toContainText('Backofen')
    await page.keyboard.press('Escape')

    await open(page, 'setShowNestingPanel')
    const nesting = page.getByRole('dialog', { name: /Plattenbelegung|Sheet layout/ })
    // the steel placeholder used to be nested as a steel sheet, the batten laid on a sheet and planned on bars. What is
    // not on sheets is one folded line per reason with its count, opened by the person (decision 0394; it was a
    // paragraph of names per reason)
    await expect(nesting.getByTestId('nesting-left-out-notSawn-toggle')).toHaveText(/^(Nicht gesägt|Not sawn): 1\s*›$/)
    await expect(nesting.getByTestId('nesting-left-out-barStock-toggle')).toHaveText(/^(Stangenware|Bar stock): 1\s*›$/)
    await expect(nesting.getByTestId('nesting-left-out')).not.toContainText('Backofen')
    await nesting.getByTestId('nesting-left-out-notSawn-toggle').click()
    await expect(nesting.getByTestId('nesting-left-out-notSawn').getByTestId('nesting-left-out-part').locator('td')).toHaveText(['Wandschrank 7', 'Backofen'])
    await nesting.getByTestId('nesting-left-out-barStock-toggle').click()
    await expect(nesting.getByTestId('nesting-left-out-barStock').getByTestId('nesting-left-out-part').locator('td')).toHaveText(['Wandschrank 8', 'Latte'])
    await expect(nesting.getByRole('navigation').getByRole('button', { name: /Stahl|Steel/ })).toHaveCount(0)
    await page.keyboard.press('Escape')

    await open(page, 'setShowCostPanel')
    const cost = page.getByRole('dialog', { name: /Kalkulation|Cost/ })
    await expect(cost.locator('tbody tr').filter({ hasText: /^Stahl|^Steel/ })).toHaveCount(0)
    await expect(cost.getByTestId('cost-items-note')).toContainText('Wandschrank 7 Backofen')
  })

  test('sheet layout: the sheet names its grain direction, and a part that fits nowhere is named', async ({ page }) => {
    const { assemblyId } = await bootWithSample(page)
    // a small HDF part that fits, so the HDF group has a sheet to export next to the back that does not
    await addPart(page, assemblyId, { name: 'Füllstück', width: 300, height: 300, depth: 8, position: { x: 700, y: 0, z: 0 }, materialId: 'hdf' })
    await open(page, 'setShowNestingPanel')
    const nesting = page.getByRole('dialog', { name: /Plattenbelegung|Sheet layout/ })
    await expect(nesting.getByLabel(/Faser der Platte entlang|Sheet grain along/)).toHaveValue('width')
    // too low for the 684 mm back panel: it used to be counted only
    await nesting.getByLabel(/Plattenhöhe|Sheet Height/i).fill('500')
    await nesting.getByLabel(/Plattenhöhe|Sheet Height/i).press('Enter')
    await expect(nesting.getByTestId('nesting-unplaced').first()).toContainText('Wandschrank 6 Rückwand')
    // and the exported sheet says so too
    const hdf = nesting.getByRole('navigation').getByRole('button', { name: /HDF/ })
    await hdf.click()
    await expect(nesting.getByTestId('nesting-preview').locator('text[data-note="unplaced"]')).toContainText('Wandschrank 6 Rückwand')
  })

  test('a cutout a resize cut back is named in the cut list and the shop drawing', async ({ page }) => {
    const { assemblyId } = await bootWithSample(page)
    // a hole measured from the right edge of a part that has become narrower: it now reaches past the left edge
    await addPart(page, assemblyId, { name: 'Zwischenboden', width: 300, height: 18, depth: 280, position: { x: 700, y: 300, z: 0 },
      cutouts: [{ id: 'c1', x: 250, z: 0, width: 100, depth: 60, uFrom: 'max' }] })
    await open(page, 'setShowCuttingList')
    const row = page.getByRole('dialog').locator('tbody tr').filter({ hasText: 'Zwischenboden' })
    await expect(row.getByTestId('cut-cutouts')).toContainText('⚠ Ausschnitt 1: reicht über den Rand des Teils – wird dort gekürzt')
    await page.keyboard.press('Escape')
    await open(page, 'setShowShopDrawingsPanel')
    // the panel starts with the first part's sheet (decision 0333): every part is "Alle Teile"
    await page.getByTestId('shop-drawings-part').selectOption('')
    await expect(page.frameLocator('iframe[title]').locator('[data-cutout-warning]')).toContainText('Ausschnitt 1')
  })

  test('a part names its sheet thickness in the properties card, and the cut list follows', async ({ page }) => {
    const { assemblyId } = await bootWithSample(page)
    // an apron 600 wide and 15 high, cut from 18 mm sheet
    const id = await addPart(page, assemblyId, { name: 'Zarge', width: 600, height: 15, depth: 18, position: { x: 0, y: 800, z: 0 } })
    await page.evaluate(({ a, b }) => window.__uiStore.getState().selectBoard(a, b), { a: assemblyId, b: id })
    // the thickness is the smallest size until the part names another: the field waits under "+ N more" (decision 0251)
    await showAllCardFields(page)
    const picker = page.getByRole('combobox', { name: /^(Plattendicke|Sheet thickness)$/ })
    if (!(await picker.isVisible())) await page.getByRole('button', { name: /^Material/ }).first().click()
    await expect(picker).toHaveValue('')
    await picker.selectOption('depth')
    expect(await page.evaluate((b) => window.__projectStore.getState().project.assemblies[0].boards.find((x: any) => x.id === b).thicknessAxis, id)).toBe('depth')
    await open(page, 'setShowCuttingList')
    // length × width × thickness: 600 × 15 × 18 (it used to read 600 × 18 × 15)
    const cells = await page.getByRole('dialog').locator('tbody tr').filter({ hasText: 'Zarge' }).first().locator('td').allInnerTexts()
    expect(cells.slice(4, 7)).toEqual(['600', '15', '18'])
  })

  test('a band thickness makes the banded edge sawn smaller; without one the cut list says so', async ({ page }) => {
    const { assemblyId } = await bootWithSample(page)
    await open(page, 'setShowCuttingList')
    const list = page.getByRole('dialog', { name: /Zuschnittliste|Cutting List/ })
    // the sample bands one edge of five parts without a thickness: cut to the model size, and said
    await expect(list.getByTestId('cut-band-missing')).toContainText(/5 Teile mit Kantenband haben keine Kantenstärke/)
    await page.keyboard.press('Escape')
    // the shelf 564 × 288 with E1 (its back edge) banded 2 mm
    await page.evaluate(({ a }) => window.__uiStore.getState().selectBoard(a, 'b-einlegeboden'), { a: assemblyId })
    const field = page.getByRole('textbox', { name: /^(Kantenstärke|Band thickness)$/ })
    if (!(await field.isVisible())) await page.getByRole('button', { name: /^(Kantenband|Edge Banding)/ }).first().click()
    await field.fill('2')
    await field.press('Enter')
    expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards.find((b: any) => b.id === 'b-einlegeboden').edgeBanding))
      .toEqual({ e1: true, thickness: 2 })
    await open(page, 'setShowCuttingList')
    const cells = await list.locator('tbody tr').filter({ hasText: 'Einlegeboden' }).first().locator('td').allInnerTexts()
    expect(cells.slice(4, 7)).toEqual(['564', '286', '18'])
    expect(cells[8]).toBe('E1 hinten · 2 mm')
    await expect(list.getByTestId('cut-band-missing')).toContainText(/4 Teile/)
  })

  test('the printed cut list holds what the screen shows: fasteners, edge total, what is left out', async ({ page }) => {
    await bootWithSample(page)
    // an unticked variant, so "1 hidden assembly not included" is shown
    await page.evaluate(() => {
      const st = window.__projectStore.getState()
      const a = st.addAssembly('Variante')
      st.addBoard(a, { name: 'Brett', width: 400, height: 18, depth: 300, position: { x: 900, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#ccc' } as any)
      st.toggleAssemblyVisibility(a)
    })
    await page.evaluate(() => {
      const w = window as any
      w.__printed = []
      const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
      Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
        configurable: true,
        get() {
          const win = desc.get!.call(this)
          if (win) win.print = () => w.__printed.push(win.document.documentElement.outerHTML)
          return win
        }
      })
    })
    await open(page, 'setShowCuttingList')
    const list = page.getByRole('dialog', { name: /Zuschnittliste|Cutting List/ })
    await list.getByLabel(/Name \/ Gruppe filtern|Filter by name/).fill('Seitenwand')
    await list.getByRole('button', { name: /PDF drucken|Print PDF/ }).click()
    await expect.poll(() => page.evaluate(() => (window as any).__printed.length)).toBe(1)
    const html = await page.evaluate(() => (window as any).__printed[0] as string)
    // the print says what the list leaves out, as the screen does
    expect(html).toContain('1 ausgeblendete Baugruppe nicht enthalten')
    expect(html).toContain('Gefiltert nach „Seitenwand“')
    expect(html).toContain('Kantenband gesamt')
    // the fasteners stand in the order list, the bar plan is an output of its own (decisions 0383, 0384)
    expect(html).not.toContain('Verbindungsmittel')
    expect(html).not.toContain('Confirmat')
    expect(html).not.toContain('Stangenplan')
  })

  test('the shop drawings\' parts list follows the display unit and names edges', async ({ page }) => {
    await bootWithSample(page)
    await page.evaluate(() => window.__projectStore.getState().setDisplayUnit('cm'))
    await open(page, 'setShowShopDrawingsPanel')
    const frame = page.frameLocator('iframe[title]')
    // in cm, as the cut list: 72 where it used to say 720
    // the row of the side panel itself (the back's row names it too: its rabbet joint with it)
    const row = frame.locator('tr').filter({ has: frame.locator('td:nth-child(2)', { hasText: /^Seitenwand Links$/ }) })
    // the list is the cut list's (decision 0390), with the cut list's columns: the assembly stands before the material
    await expect(frame.locator('[data-parts-list] thead th')).toHaveText(['Nr.', 'Name', 'Baugruppe', 'Material', 'Länge (cm)', 'Breite (cm)', 'Dicke (cm)', 'Faser', 'Kantenband', 'Bearbeitung'])
    await expect(row.locator('td').nth(2)).toHaveText('Wandschrank')
    await expect(row.locator('td').nth(4)).toHaveText('72')
    await expect(row).toContainText('E1 hinten')
    await expect(frame.locator('th', { hasText: 'Länge (cm)' })).toBeVisible()
  })

  test('two assemblies with one short word: the cut list says so and grouping keeps both labels', async ({ page }) => {
    await bootWithSample(page)
    await page.evaluate(() => {
      const st = window.__projectStore.getState()
      for (const name of ['Regal links', 'Regal rechts']) {
        const a = st.addAssembly(name)
        st.addBoard(a, { name: 'Fachboden', width: 400, height: 18, depth: 300, position: { x: 900, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#ccc' } as any)
      }
    })
    await open(page, 'setShowCuttingList')
    const list = page.getByRole('dialog', { name: /Zuschnittliste|Cutting List/ })
    // the warning used to be only in the parts column
    await expect(list.getByTestId('cut-doubled')).toContainText('Regal')
    await list.getByLabel(/Gleiche gruppieren|Group identical/).check()
    // both parts are "Regal 1": the group of two used to show one label
    await expect(list.getByTestId('cut-label').filter({ hasText: 'Regal 1 ×2' })).toHaveCount(1)
  })

  test('the hardware catalogue attaches a hinge with the side picked there', async ({ page }) => {
    const { assemblyId } = await bootWithSample(page)
    const doorId = await addPart(page, assemblyId, { name: 'Tür', width: 564, height: 700, depth: 19, position: { x: 18, y: 10, z: 300 } })
    await page.evaluate(({ a, b }) => window.__uiStore.getState().selectBoard(a, b), { a: assemblyId, b: doorId })
    await open(page, 'setShowHardwarePanel')
    const dialog = page.getByRole('dialog', { name: /Beschläge|Hardware/ })
    await dialog.getByLabel(/Anschlagseite|Hinge side/).selectOption('left')
    await dialog.getByRole('button', { name: /^(Zum Brett hinzufügen|Add to Board): Blum CLIP top 110°/ }).click()
    const hardware = await page.evaluate((id) => window.__projectStore.getState().project.assemblies[0].boards.find((b: any) => b.id === id).hardware, doorId)
    expect(hardware).toEqual([{ hardwareId: 'blum-clip-top-110', quantity: 1, edge: 'e3' }])
  })
})
