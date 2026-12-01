import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The workshop binder (utils/binder, decision 0104): one print with every workshop document, each section usable
 * alone, every page with the project's name, its number and the draft mark (page margins); printing draws the
 * assembly pictures and records the plan set's revision; it works in the assembly workspace too.
 */

/** Stub print() on every iframe window the app creates, keeping what would be printed. */
async function catchPrints(page: Page): Promise<() => Promise<string[]>> {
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
  return () => page.evaluate(() => (window as any).__printed as string[])
}

const SECTIONS = ['cover', 'cutList', 'nesting', 'bars', 'drawings', 'drillings', 'orderList', 'assembly', 'planSet', 'labels']

test.describe('Workshop binder', () => {
  test('all sections in one print, each usable alone, every page marked', async ({ page }) => {
    await bootWithSample(page)
    const printed = await catchPrints(page)
    await page.evaluate(() => {
      const store = window.__projectStore.getState()
      const all = store.project.assemblies.flatMap((a: any) => a.boards.map((b: any) => b.id))
      store.setAssemblySteps([{ id: 's1', title: 'Korpus', boardIds: all.slice(0, 3) }, { id: 's2', title: 'Rest', boardIds: all.slice(3) }])
    })
    await page.evaluate(() => window.__uiStore.getState().setShowBinderPanel(true))
    const panel = page.getByRole('dialog', { name: 'Werkstattmappe' })
    const preview = page.frameLocator('iframe[title="Vorschau der Werkstattmappe"]')
    const shown = () => preview.locator('section[data-section]').evaluateAll((els) => els.map((e) => e.getAttribute('data-section')))

    // the labels are optional: everything else at start
    await expect.poll(shown).toEqual(SECTIONS.filter((s) => s !== 'labels'))
    await expect(preview.locator('[data-section="cover"] [data-draft]')).toHaveText('Entwurf – nicht freigegeben')
    await expect(preview.locator('[data-part-count]')).toHaveText(/^\d+ Teile/)
    // the cut list and the order list as their own prints hold them (decision 0391): the cut list lists parts and no
    // fastener; the order list, after the drilling list, has the fasteners with their material and their box
    const cut = preview.locator('[data-section="cutList"] [data-cut-list]')
    await expect(cut.locator('tbody tr').first().locator('td').first()).toHaveText('Wandschrank 1')
    await expect(cut).not.toContainText(/Verbindungsmittel|Confirmat/)
    const order = preview.locator('[data-section="orderList"]')
    await expect(order.locator('h1')).toHaveText('Bestellliste')
    await expect(order.locator('[data-order-list] tr.g', { hasText: 'Verbindungsmittel' })).toHaveCount(1)
    await expect(order.locator('[data-order-list] tr', { hasText: 'Confirmat Senkkopf 7 × 50 Stahl' }).locator('td.r').first()).toHaveText('12')
    await expect(preview.locator('[data-section="cover"] ol li')).toHaveText(['Zuschnittliste', 'Plattenbelegung', 'Stangenplan', 'Werkstattzeichnungen', 'Bohrliste', 'Bestellliste', 'Montageanleitung', 'Plansatz'])

    // one section alone
    await panel.getByRole('button', { name: 'Bohrliste: nur dieser' }).click()
    await expect.poll(shown).toEqual(['drillings'])
    await expect(preview.locator('[data-drilling-part]').first()).toBeVisible()
    await panel.getByRole('button', { name: 'Alle', exact: true }).click()
    await expect.poll(shown).toEqual(SECTIONS)
    await expect(preview.locator('[data-part-label]').first()).toBeVisible()

    // printed: every page names the project and its number, the plan set is recorded as a revision
    await panel.getByRole('button', { name: 'Mappe drucken' }).click()
    await expect.poll(async () => (await printed()).length).toBe(1)
    const html = (await printed())[0]
    expect([...html.matchAll(/data-section="(\w+)"/g)].map((m) => m[1])).toEqual(SECTIONS)
    expect(html).toMatch(/@top-left\{content:"Wandschrank[^"]*"/)
    expect(html).toMatch(/@top-right\{content:"Entwurf – nicht freigegeben"/)
    expect(html).toMatch(/@bottom-right\{content:"Seite" " " counter\(page\) " " "von" " " counter\(pages\)/)
    expect(html).toMatch(/Rev\. 1 · [^<]* · erster Plansatz</)
    expect(html).not.toContain('<script')
    for (const src of html.match(/<img src="[^"]*"/g) ?? []) expect(src).toMatch(/^<img src="data:image\/(png|jpeg);base64,/)
    expect(await page.evaluate(() => window.__projectStore.getState().project.planSets.revisions.length)).toBe(1)

    // the assembly workspace prints the binder too
    await page.evaluate(() => window.__uiStore.getState().setWorkspace('assembly'))
    await page.evaluate(() => window.__uiStore.getState().setShowBinderPanel(true))
    await panel.getByRole('button', { name: 'Zuschnittliste: nur dieser' }).click()
    await panel.getByRole('button', { name: 'Mappe drucken' }).click()
    await expect.poll(async () => (await printed()).length).toBe(2)
    expect([...(await printed())[1].matchAll(/data-section="(\w+)"/g)].map((m) => m[1])).toEqual(['cutList'])
  })

  // the release state of the project, the same as on every workshop output (decisions 0080, 0104, 0085)
  test('released, the binder says so on every page; printing its plan set keeps the release', async ({ page }) => {
    await bootWithSample(page)
    const printed = await catchPrints(page)
    await page.evaluate(() => window.__projectStore.getState().setReleased(true))
    await page.evaluate(() => window.__uiStore.getState().setShowBinderPanel(true))
    const panel = page.getByRole('dialog', { name: 'Werkstattmappe' })
    const preview = page.frameLocator('iframe[title="Vorschau der Werkstattmappe"]')
    await expect(preview.locator('[data-section="cover"] [data-release="released"]')).toHaveText(/^Freigegeben zum Zuschnitt am .+ · Stand [0-9a-f]{8}$/)
    await expect(preview.locator('[data-draft]')).toHaveCount(0)
    await panel.getByRole('button', { name: 'Mappe drucken' }).click()
    await expect.poll(async () => (await printed()).length).toBe(1)
    const html = (await printed())[0]
    expect(html).toMatch(/@top-right\{content:"Freigegeben zum Zuschnitt am [^"]+"/)
    expect(html).toMatch(/<div class="release-mark-page" data-release="released">Freigegeben zum Zuschnitt/)
    expect(html).not.toContain('Entwurf – nicht freigegeben')
    expect(await page.evaluate(() => window.__projectStore.getState().project.planSets.revisions.length)).toBe(1)
    // a part changed afterwards: a draft again, with what changed
    await page.evaluate(() => {
      const s = window.__projectStore.getState()
      const a = s.project.assemblies[0]
      s.nudgeBoards(a.id, [a.boards[0].id], { x: 0, y: 0, z: 5 })
    })
    await expect(preview.locator('.release-mark')).toHaveAttribute('data-release', 'void')
    await expect(preview.locator('[data-section="cover"] [data-release-changes]')).toContainText('(Lage)')
  })
})
