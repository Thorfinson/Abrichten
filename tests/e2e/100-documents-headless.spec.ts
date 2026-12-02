import { test, expect, type Page, type Locator } from '@playwright/test'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { bootWithSample, unfoldDrillingList } from './helpers'
import { ENTRIES_NAME, entries, startWithEntries } from './design-fixture'

/**
 * The window and the command write the same documents (scripts/export-documents.mjs, utils/documentSet): for the same
 * project and the same settings, every workshop document the window exports or prints is byte for byte what the
 * command writes — cut list (CSV, print), DXF, sheet SVG, drilling list and drilling diagram, shop drawings (all and
 * one part), order list (CSV, print), list of findings, assembly instruction, bar plan (CSV, print), plan set and binder
 * — and under the same name.
 * The project file the command reads is the window's project as it saves it. Pictures need WebGL in the window; here
 * WebGL is taken away for them, and the command makes none ("pictures": "none"), so both print the same pages.
 */

const ROOT = process.cwd()
const run = promisify(execFile)

/** Today as the window dates its documents, and as the command is told */
const today = (): string => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

/** Keep every printed document as the app hands it to the print frame (its srcdoc, unchanged) */
async function catchPrints(page: Page): Promise<() => Promise<string[]>> {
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
  return () => page.evaluate(() => (window as any).__printed as string[])
}

/** No WebGL for canvases made from now on (the 3D view keeps its own): the instruction's pictures are left out */
const noNewWebGL = (page: Page) => page.evaluate(() => {
  const get = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    return /webgl/i.test(type) ? null : (get as any).call(this, type, ...rest)
  } as typeof get
})

/** A file the window exports: its suggested name and its bytes */
async function download(page: Page, click: () => Promise<void>): Promise<{ name: string; text: string }> {
  const d = page.waitForEvent('download')
  await click()
  const file = await d
  return { name: file.suggestedFilename(), text: await readFile((await file.path())!, 'utf8') }
}

/** The project as the window saves it, written to a file the command reads */
async function saveProject(page: Page, dir: string, name: string): Promise<string> {
  const file = join(dir, name)
  await writeFile(file, await page.evaluate(() => JSON.stringify(window.__projectStore.getState().project, null, 2)))
  return file
}

/** The command's documents of a project file, by kind, in its manifest's order (`extra`: settings besides the day and no
 *  pictures; `lang`: the documents' language, the command's own German without) */
async function exportSet(dir: string, file: string, only: string[], tag: string, extra: Record<string, unknown> = {}, lang?: 'de' | 'en'): Promise<{ file: string; document: string; text: string }[]> {
  const settings = join(dir, `${tag}.settings.json`)
  await writeFile(settings, JSON.stringify({ date: today(), pictures: 'none', ...extra }))
  const out = join(dir, tag)
  const { stdout } = await run(process.execPath, ['scripts/export-documents.mjs', file, out, '--settings', settings, '--only', only.join(','), ...(lang ? ['--lang', lang] : [])], { cwd: ROOT, windowsHide: true })
  const result = JSON.parse(stdout)
  expect(result.ok, JSON.stringify(result.error)).toBe(true)
  const manifest = JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8'))
  return Promise.all(manifest.documents.map(async (d: { file: string; document: string }) => ({ ...d, text: await readFile(join(out, d.file), 'utf8') })))
}

/** Every step a step of its own parts, so the instruction has pages */
const plan = (page: Page) => page.evaluate(() => {
  const store = window.__projectStore.getState()
  const all = store.project.assemblies.flatMap((a: any) => a.boards.map((b: any) => b.id))
  store.setAssemblySteps([{ id: 's1', title: 'Korpus', boardIds: all.slice(0, 3) }, { id: 's2', title: 'Rest', boardIds: all.slice(3) }])
})

const dialog = (page: Page, name: string): Locator => page.getByRole('dialog', { name })

test.describe('Every workshop document without the window', () => {
  let dir: string
  test.beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'abrichten-e2e-docs-')) })
  test.afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

  test('lists, drawings, DXF, sheets, drillings and the instruction: the same bytes from the window and the command', async ({ page }) => {
    test.setTimeout(90_000)
    await bootWithSample(page)
    await plan(page)
    const printed = await catchPrints(page)
    await noNewWebGL(page)
    const file = await saveProject(page, dir, 'Wandschrank.abrichten.json')
    const set = await exportSet(dir, file, ['cutList', 'dxf', 'nesting', 'drillingList', 'drillingDiagrams', 'shopDrawings', 'partDrawings', 'orderList', 'instruction', 'findings'], 'set')
    const of = (document: string, ext: string) => set.filter((d) => d.document === document && d.file.endsWith(ext))
    const same = (window: { name: string; text: string }, script: { file: string; text: string } | undefined, what: string) => {
      expect(script, what).toBeTruthy()
      expect(window.name, what).toBe(script!.file)
      expect(window.text === script!.text, `${what}: the same bytes`).toBe(true)
    }
    let prints = 0
    const print = async (click: () => Promise<void>): Promise<string> => {
      await click()
      await expect.poll(async () => (await printed()).length).toBe(++prints)
      return (await printed())[prints - 1]
    }

    // the cut list: CSV, DXF and print
    await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
    const cut = dialog(page, 'Zuschnittliste')
    same(await download(page, () => cut.getByRole('button', { name: 'Als CSV exportieren' }).click()), of('cutList', '.csv')[0], 'cut list CSV')
    same(await download(page, () => cut.getByRole('button', { name: 'DXF exportieren' }).click()), of('dxf', '.dxf')[0], 'DXF')
    const cutPrint = await print(() => cut.getByRole('button', { name: 'PDF drucken' }).click())
    expect(cutPrint === of('cutList', '.html')[0].text, 'cut list print: the same bytes').toBe(true)
    await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(false))

    // the sheet layout: the first sheet as SVG
    await page.evaluate(() => window.__uiStore.getState().setShowNestingPanel(true))
    const nesting = dialog(page, 'Plattenbelegung')
    await expect(nesting.getByTestId('nesting-preview')).toBeVisible()
    same(await download(page, () => nesting.getByRole('button', { name: 'Diese Platte als SVG' }).click()), of('nesting', '.svg')[0], 'first sheet')
    // every sheet in one print (decision 0268): the set's nesting document
    expect(await print(() => nesting.getByRole('button', { name: 'Alle Platten drucken' }).click()) === of('nesting', '.html')[0].text, 'sheet layout print: the same bytes').toBe(true)
    await page.evaluate(() => window.__uiStore.getState().setShowNestingPanel(false))

    // the drilling list and the first part's drilling diagram
    await page.evaluate(() => window.__uiStore.getState().setShowBoringPanel(true))
    const boring = dialog(page, 'Bohrliste')
    same(await download(page, () => boring.getByRole('button', { name: 'Als CSV exportieren' }).click()), of('drillingList', '.csv')[0], 'drilling list')
    // the list as a print, grouped by part (decision 0270)
    expect(await print(() => boring.getByRole('button', { name: 'PDF drucken' }).click()) === of('drillingList', '.html')[0].text, 'drilling list print: the same bytes').toBe(true)
    const diagrams = of('drillingDiagrams', '.svg')
    // the screen shows a part's diagram beside its holes once the part is unfolded (decision 0332; it was a strip of
    // them all): unfolded, every drilled part has one. The files compared below are what they were.
    await unfoldDrillingList(boring)
    await expect(boring.getByTestId('drilling-diagram')).toHaveCount(diagrams.length)
    same(await download(page, () => boring.getByTestId('drilling-diagram-svg').first().click()), diagrams[0], 'drilling diagram')
    // the diagram on the screen is the file's drawing
    const shown = await boring.getByTestId('drilling-diagram').first().locator('svg g[data-source]').count()
    expect((diagrams[0].text.match(/<g data-source=/g) ?? []).length).toBe(shown)
    await page.evaluate(() => window.__uiStore.getState().setShowBoringPanel(false))

    // the shop drawings, all and one part
    await page.evaluate(() => window.__uiStore.getState().setShowShopDrawingsPanel(true))
    const shop = dialog(page, 'Werkstattzeichnung')
    expect(await print(() => shop.getByRole('button', { name: 'PDF drucken' }).click()) === of('shopDrawings', '.html')[0].text, 'shop drawings: the same bytes').toBe(true)
    await shop.getByTestId('shop-drawings-part').selectOption({ index: 2 })
    // "PDF drucken" prints every part; the one sheet shown has its own button (decision 0333). The bytes are what they were.
    const one = await print(() => shop.getByRole('button', { name: 'Dieses Blatt drucken' }).click())
    const parts = of('partDrawings', '.html')
    expect(one === parts[1].text, 'the second part\'s shop drawing: the same bytes').toBe(true)
    expect((one.match(/<svg xmlns/g) ?? []).length).toBe(1)
    await page.evaluate(() => window.__uiStore.getState().setShowShopDrawingsPanel(false))

    // the order list: CSV and print
    await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
    const order = dialog(page, 'Bestellliste')
    same(await download(page, () => order.getByRole('button', { name: 'Als CSV exportieren' }).click()), of('orderList', '.csv')[0], 'order list CSV')
    expect(await print(() => order.getByRole('button', { name: 'PDF drucken' }).click()) === of('orderList', '.html')[0].text, 'order list print: the same bytes').toBe(true)
    await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(false))

    // the list of findings: every finding once every check is worked out, with the release mark
    await page.evaluate(() => window.__uiStore.getState().setShowFindingsPanel(true))
    const findings = page.getByTestId('findings-panel')
    await findings.getByTestId('findings-severity-all').click()
    await expect(findings.getByTestId('finding').first()).toBeVisible({ timeout: 15_000 })
    await expect(findings.getByTestId('findings-pending')).toHaveCount(0, { timeout: 15_000 })
    const findingsPage = await print(() => findings.getByRole('button', { name: 'Drucken', exact: true }).click())
    expect(findingsPage).toContain('<div class="release-mark" data-release="draft"')
    expect(findingsPage === of('findings', '.html')[0].text, 'list of findings: the same bytes').toBe(true)
    await page.evaluate(() => window.__uiStore.getState().setShowFindingsPanel(false))

    // the assembly instruction, printed in the assembly workspace, with the release mark
    await page.evaluate(() => window.__uiStore.getState().setWorkspace('assembly'))
    const instruction = await print(() => page.getByTestId('assembly-panel').getByRole('button', { name: 'Anleitung drucken' }).click())
    expect(instruction).toContain('<div class="release-mark" data-release="draft"')
    expect(instruction === of('instruction', '.html')[0].text, 'instruction: the same bytes').toBe(true)
  })

  test('the bar plan, the plan set and the binder: the same bytes, the plan set\'s revision as printed', async ({ page }) => {
    test.setTimeout(90_000)
    await bootWithSample(page)
    await plan(page)
    const printed = await catchPrints(page)
    await noNewWebGL(page)
    let prints = 0
    const print = async (click: () => Promise<void>): Promise<string> => {
      await click()
      await expect.poll(async () => (await printed()).length).toBe(++prints)
      return (await printed())[prints - 1]
    }
    const binder = dialog(page, 'Werkstattmappe')

    // a batten, so the bar plan holds a bar
    await page.evaluate(() => {
      const st = window.__projectStore.getState()
      st.addBoard(st.project.assemblies[0].id, { name: 'Musterlatte', width: 1500, height: 40, depth: 60, position: { x: 0, y: 0, z: 500 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#f5deb3' })
    })
    // the bar plan, an output of its own (decision 0383): its panel's CSV and print are the set's two files
    const before = await saveProject(page, dir, 'vorher.abrichten.json')
    const bars = await exportSet(dir, before, ['barPlan'], 'bars')
    expect(bars.map((d) => d.file.replace(/^.*(?=_bar_plan)/, ''))).toEqual(['_bar_plan_Entwurf.csv', '_bar_plan_Entwurf.html'])
    const [barsCsv, barsPrint] = bars
    await page.evaluate(() => window.__uiStore.getState().setShowBarPlanPanel(true))
    const barPlan = dialog(page, 'Stangenplan')
    const csv = await download(page, () => barPlan.getByRole('button', { name: 'Als CSV exportieren' }).click())
    expect(csv.name).toBe(barsCsv.file)
    expect(csv.text === barsCsv.text, 'bar plan CSV: the same bytes').toBe(true)
    expect(csv.text).toContain('Musterlatte')
    expect(await print(() => barPlan.getByRole('button', { name: 'PDF drucken' }).click()) === barsPrint.text, 'bar plan print: the same bytes').toBe(true)
    await page.evaluate(() => window.__uiStore.getState().setShowBarPlanPanel(false))
    // and it is what the binder prints as its bar plan alone
    await page.evaluate(() => window.__uiStore.getState().setShowBinderPanel(true))
    await binder.getByRole('button', { name: 'Stangenplan: nur dieser' }).click()
    expect(await print(() => binder.getByRole('button', { name: 'Mappe drucken' }).click()) === barsPrint.text, 'bar plan: the binder\'s section alone is the same bytes').toBe(true)
    await page.evaluate(() => window.__uiStore.getState().setShowBinderPanel(false))

    // the plan set: printing records Rev. 1; the command reads the file with it and writes the set as printed
    await page.evaluate(() => window.__uiStore.getState().setShowPlanSetPanel(true))
    const planSetPrint = await print(() => dialog(page, 'Plansatz').getByRole('button', { name: 'Plansatz drucken' }).click())
    await page.evaluate(() => window.__uiStore.getState().setShowPlanSetPanel(false))
    const [planSet] = await exportSet(dir, await saveProject(page, dir, 'plansatz.abrichten.json'), ['planSet'], 'plan')
    expect(planSetPrint).toMatch(/Rev\. 1 · [^<]* · erster Plansatz</)
    expect(planSetPrint === planSet.text, 'plan set: the same bytes').toBe(true)

    // the whole binder: printing records Rev. 2 with its plan set
    await page.evaluate(() => window.__uiStore.getState().setShowBinderPanel(true))
    await binder.getByRole('button', { name: 'Alle', exact: true }).click()
    await binder.getByRole('checkbox', { name: 'Teile-Etiketten zum Aufkleben' }).uncheck()
    const binderPrint = await print(() => binder.getByRole('button', { name: 'Mappe drucken' }).click())
    const [whole] = await exportSet(dir, await saveProject(page, dir, 'mappe.abrichten.json'), ['binder'], 'binder')
    expect(binderPrint).toMatch(/Rev\. 2 · /)
    expect(binderPrint === whole.text, 'binder: the same bytes').toBe(true)
  })

  // the outputs' language chosen in a frame (spec 13, decision 0433): in a German window the drawings, the plan set and
  // the binder printed in English are what the command writes with --lang en, byte for byte
  test('in English: the shop drawings, their DXF, the plan set and the binder are the command\'s --lang en bytes', async ({ page }) => {
    test.setTimeout(90_000)
    await bootWithSample(page)
    await plan(page)
    const printed = await catchPrints(page)
    await noNewWebGL(page)
    let prints = 0
    const print = async (click: () => Promise<void>): Promise<string> => {
      await click()
      await expect.poll(async () => (await printed()).length).toBe(++prints)
      return (await printed())[prints - 1]
    }
    const set = await exportSet(dir, await saveProject(page, dir, 'Wandschrank.abrichten.json'), ['shopDrawings', 'partDrawings', 'dxf'], 'en', {}, 'en')
    const of = (document: string) => set.filter((d) => d.document === document)

    // the shop drawings: the frame's switch says the window's language until English is chosen; the panel's own
    // words stay German
    await page.evaluate(() => window.__uiStore.getState().setShowShopDrawingsPanel(true))
    const shop = dialog(page, 'Werkstattzeichnung')
    const switcher = shop.getByTestId('output-language')
    await expect(switcher).toHaveAttribute('data-lang', 'de')
    await switcher.getByTestId('output-language-en').click()
    await expect(switcher).toHaveAttribute('data-lang', 'en')
    const all = await print(() => shop.getByRole('button', { name: 'PDF drucken' }).click())
    expect(all).toContain('Shop drawings')
    expect(all === of('shopDrawings')[0].text, 'shop drawings in English: the same bytes').toBe(true)
    await shop.getByTestId('shop-drawings-part').selectOption({ index: 2 })
    const one = await print(() => shop.getByRole('button', { name: 'Dieses Blatt drucken' }).click())
    expect(one === of('partDrawings')[1].text, 'the second part\'s sheet in English: the same bytes').toBe(true)
    const dxf = await download(page, () => shop.getByRole('button', { name: 'Als DXF exportieren' }).click())
    expect(dxf.name).toMatch(/_shop_drawings_draft\.dxf$/)
    expect(dxf.text === of('dxf')[0].text, 'the DXF in English: the same bytes').toBe(true)
    await page.evaluate(() => window.__uiStore.getState().setShowShopDrawingsPanel(false))

    // the plan set: the language chosen holds for every output; printing records Rev. 1
    await page.evaluate(() => window.__uiStore.getState().setShowPlanSetPanel(true))
    const planSet = dialog(page, 'Plansatz')
    await expect(planSet.getByTestId('output-language')).toHaveAttribute('data-lang', 'en')
    const planSetPrint = await print(() => planSet.getByRole('button', { name: 'Plansatz drucken' }).click())
    await page.evaluate(() => window.__uiStore.getState().setShowPlanSetPanel(false))
    const [sheets] = await exportSet(dir, await saveProject(page, dir, 'plansatz.abrichten.json'), ['planSet'], 'plan-en', {}, 'en')
    expect(planSetPrint).toMatch(/Rev\. 1 · [^<]* · first plan set</)
    expect(planSetPrint === sheets.text, 'plan set in English: the same bytes').toBe(true)

    // the binder: every section in English
    await page.evaluate(() => window.__uiStore.getState().setShowBinderPanel(true))
    const binder = dialog(page, 'Werkstattmappe')
    await expect(binder.getByTestId('output-language')).toHaveAttribute('data-lang', 'en')
    await binder.getByRole('button', { name: 'Alle', exact: true }).click()
    await binder.getByRole('checkbox', { name: 'Teile-Etiketten zum Aufkleben' }).uncheck()
    const binderPrint = await print(() => binder.getByRole('button', { name: 'Mappe drucken' }).click())
    const [whole] = await exportSet(dir, await saveProject(page, dir, 'mappe.abrichten.json'), ['binder'], 'binder-en', {}, 'en')
    expect(binderPrint).toContain('Workshop binder')
    expect(binderPrint === whole.text, 'binder in English: the same bytes').toBe(true)
  })
})

test.describe('The model\'s fields in the documents, without the window', () => {
  let dir: string
  test.beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'abrichten-e2e-docs-')) })
  test.afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

  // how a material is bought, where a part comes from, a surface finish and the assembly's front (decisions 0131,
  // 0134–0136): the window's panels and the command read them through the same builders
  test('stock forms, origin, finish and front: the same bytes from the window and the command', async ({ page }) => {
    test.setTimeout(90_000)
    await bootWithSample(page)
    await plan(page)
    await page.evaluate(() => {
      const s = window.__projectStore.getState()
      s.setMaterialStock('multiplex-birke', [{ kind: 'sheet', lengthMm: 2500, widthMm: 1250 }])
      s.setAssemblyFront('asm-1', '+x')
      s.updateBoard('asm-1', 'b-boden', { finish: { kind: 'oiled' } })
      s.updateBoard('asm-1', 'b-einlegeboden', { origin: 'stock' })
    })
    const printed = await catchPrints(page)
    await noNewWebGL(page)
    let prints = 0
    const print = async (click: () => Promise<void>): Promise<string> => {
      await click()
      await expect.poll(async () => (await printed()).length).toBe(++prints)
      return (await printed())[prints - 1]
    }
    const file = await saveProject(page, dir, 'Wandschrank.abrichten.json')
    const set = await exportSet(dir, file, ['cutList', 'nesting', 'shopDrawings', 'orderList'], 'model', { order: { groupBy: 'origin' } })
    const of = (document: string, ext: string) => set.filter((d) => d.document === document && d.file.endsWith(ext))
    const same = (window: { name: string; text: string }, script: { file: string; text: string } | undefined, what: string) => {
      expect(script, what).toBeTruthy()
      expect(window.name, what).toBe(script!.file)
      expect(window.text === script!.text, `${what}: the same bytes`).toBe(true)
    }

    // the cut list: the bottom's finish, its edges named from the front
    await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
    const cut = dialog(page, 'Zuschnittliste')
    const csv = await download(page, () => cut.getByRole('button', { name: 'Als CSV exportieren' }).click())
    expect(csv.text).toContain('Oberfläche: geölt')
    same(csv, of('cutList', '.csv')[0], 'cut list CSV')
    expect(await print(() => cut.getByRole('button', { name: 'PDF drucken' }).click()) === of('cutList', '.html')[0].text, 'cut list print: the same bytes').toBe(true)
    await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(false))

    // the sheet layout: the plywood on its own sheet size, the shelf from stock on a sheet of its own; each group's first sheet
    await page.evaluate(() => window.__uiStore.getState().setShowNestingPanel(true))
    const nesting = dialog(page, 'Plattenbelegung')
    await expect(nesting.getByTestId('nesting-preview')).toBeVisible()
    await expect(nesting).toContainText('2500 × 1250')
    const groups = nesting.locator('nav button[aria-pressed]')
    const sheets = of('nesting', '.svg')
    expect(sheets.some((s) => /_stock_sheet1_/.test(s.file)), sheets.map((s) => s.file).join(', ')).toBe(true)
    for (let gi = 0; gi < await groups.count(); gi++) {
      await groups.nth(gi).click()
      const shown = await download(page, () => nesting.getByRole('button', { name: 'Diese Platte als SVG' }).click())
      same(shown, sheets.find((s) => s.file === shown.name), `group ${gi + 1}, first sheet`)
    }
    await page.evaluate(() => window.__uiStore.getState().setShowNestingPanel(false))

    // the shop drawings: the finish under the bottom's drawing
    await page.evaluate(() => window.__uiStore.getState().setShowShopDrawingsPanel(true))
    const shop = dialog(page, 'Werkstattzeichnung')
    const drawings = await print(() => shop.getByRole('button', { name: 'PDF drucken' }).click())
    expect(drawings).toContain('data-finish')
    expect(drawings === of('shopDrawings', '.html')[0].text, 'shop drawings: the same bytes').toBe(true)
    await page.evaluate(() => window.__uiStore.getState().setShowShopDrawingsPanel(false))

    // the order list, grouped by where the parts come from: the stock apart, the plywood on its own sheet size
    await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
    const order = dialog(page, 'Bestellliste')
    await order.getByTestId('order-group-by').selectOption('origin')
    await expect(order.getByTestId('order-section-stock')).toBeVisible()
    const orderCsv = await download(page, () => order.getByRole('button', { name: 'Als CSV exportieren' }).click())
    expect(orderCsv.text).toContain('Platte 2500 × 1250 × 18 mm')
    same(orderCsv, of('orderList', '.csv')[0], 'order list CSV')
    expect(await print(() => order.getByRole('button', { name: 'PDF drucken' }).click()) === of('orderList', '.html')[0].text, 'order list print: the same bytes').toBe(true)
  })
})

test.describe('The design module\'s entries in the documents, without the window', () => {
  let dir: string
  test.beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'abrichten-e2e-docs-')) })
  test.afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

  // with an entries file beside the project (decision 0142), the window's cut list, shop drawings and instruction carry
  // each part's check list and the entries at a step; the command reads the same file beside the project file it is
  // given and writes the same bytes
  test('check lists and step entries: the same bytes from the window and the command', async ({ page }) => {
    test.setTimeout(90_000)
    const withStep = entries([{ id: 'E6', kind: 'requirement', statement: 'Fachboden nach Schritt 1 eingebaut', status: 'decided',
      check: { kind: 'jointType', type: 'butt' }, links: [{ kind: 'step', id: 's1' }, { kind: 'part', id: 'fb' }], history: [{ status: 'decided', agent: 'person' }] }])
    withStep.lastEntryNo = 6
    const content = JSON.stringify(withStep, null, 2)
    await startWithEntries(page, content)
    await page.evaluate(() => window.__projectStore.getState().setAssemblySteps([{ id: 's1', title: 'Linke Seite', boardIds: ['sl'] }, { id: 's2', title: 'Rest', boardIds: ['sr', 'fb'] }]))
    const printed = await catchPrints(page)
    await noNewWebGL(page)
    let prints = 0
    const print = async (click: () => Promise<void>): Promise<string> => {
      await click()
      await expect.poll(async () => (await printed()).length).toBe(++prints)
      return (await printed())[prints - 1]
    }
    // the project file the window holds, and the entries file beside it, as the command finds them
    const file = await saveProject(page, dir, 'Musterregal.abrichten.json')
    await writeFile(join(dir, ENTRIES_NAME), content)
    const set = await exportSet(dir, file, ['cutList', 'shopDrawings', 'instruction'], 'design')
    const of = (document: string, ext: string) => set.filter((d) => d.document === document && d.file.endsWith(ext))

    await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
    const cut = dialog(page, 'Zuschnittliste')
    await expect(cut.getByTestId('cut-design')).toHaveCount(3)
    const csv = await download(page, () => cut.getByRole('button', { name: 'Als CSV exportieren' }).click())
    expect(csv.text).toContain('☐ E2 Fachboden mindestens 18 mm – Modell: ✕ nicht erfüllt (16 mm)')
    expect(csv.name).toBe(of('cutList', '.csv')[0].file)
    expect(csv.text === of('cutList', '.csv')[0].text, 'cut list CSV: the same bytes').toBe(true)
    expect(await print(() => cut.getByRole('button', { name: 'PDF drucken' }).click()) === of('cutList', '.html')[0].text, 'cut list print: the same bytes').toBe(true)
    await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(false))

    await page.evaluate(() => window.__uiStore.getState().setShowShopDrawingsPanel(true))
    const shop = dialog(page, 'Werkstattzeichnung')
    const drawings = await print(() => shop.getByRole('button', { name: 'PDF drucken' }).click())
    expect(drawings).toContain('data-design-note')
    expect(drawings === of('shopDrawings', '.html')[0].text, 'shop drawings: the same bytes').toBe(true)
    await page.evaluate(() => window.__uiStore.getState().setShowShopDrawingsPanel(false))

    await page.evaluate(() => window.__uiStore.getState().setWorkspace('assembly'))
    const instruction = await print(() => page.getByTestId('assembly-panel').getByRole('button', { name: 'Anleitung drucken' }).click())
    expect(instruction).toContain('Entwurf an diesem Schritt')
    expect(instruction === of('instruction', '.html')[0].text, 'instruction: the same bytes').toBe(true)
  })
})
