import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, deselectAll, selectBoard, showAllCardFields } from './helpers'

/*
 * A calm interface, a first step (decisions 0250, 0251). An invented shelf unit "Musterregal" with five key
 * dimensions: K1 within its limits, K2 out of them, K3 to mark, K4 without limits (not checked), K5 within. The views
 * draw, by default, only those not within their limits, with short labels inside the view that give way to each
 * other; the full line on hover and for a selected part. The properties card shows the fields that are set, the
 * rest under "+ N more".
 */

const loadRegal = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    const board = (id: string, name: string, w: number, h: number, d: number, x: number, y: number, z: number, extra = {}) => ({ id, name, width: w, height: h, depth: d,
      position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', ...extra })
    const dim = (id: string, name: string, a: string, fa: string, b: string, fb: string, target: number, extra = {}) =>
      ({ id, name, a: { boardId: a, face: fa }, b: { boardId: b, face: fb }, target, minus: 0.5, plus: 0.5, ...extra })
    window.__projectStore.getState().loadProject({
      id: 'calm', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'r', name: 'Regal', visible: true, boards: [
        board('links', 'Seite links', 18, 720, 300, 0, 0, 0, { grainDirection: 'height' }),
        board('rechts', 'Seite rechts', 18, 720, 300, 582, 0, 0, { grainDirection: 'height' }),
        board('boden', 'Boden', 564, 18, 300, 18, 100, 0, { grainDirection: 'width' }),
        board('fach', 'Fachboden', 564, 18, 300, 18, 400, 0, { grainDirection: 'width' }),
        board('deckel', 'Deckel', 564, 18, 300, 18, 702, 0, { grainDirection: 'width' }),
        // a solid-wood batten on the top, named by no key dimension
        board('latte', 'Kranzleiste', 564, 24, 44, 18, 720, 0, { materialId: 'fichte', grainDirection: 'width' })
      ], joints: [] }],
      keyDimensions: [
        dim('k1', 'Lichte Höhe unten', 'boden', '+y', 'fach', '-y', 282),
        dim('k2', 'Lichte Höhe oben', 'fach', '+y', 'deckel', '-y', 280, { checkStepId: 's1' }),
        dim('k3', 'Fachabstand', 'fach', '+y', 'deckel', '-y', 284, { mark: true }),
        dim('k4', 'Innenhöhe', 'boden', '+y', 'deckel', '-y', 584, { minus: undefined, plus: undefined }),
        dim('k5', 'Innenbreite', 'links', '+x', 'rechts', '-x', 564)
      ]
    })
    window.__uiStore.getState().triggerFitView()
  })
}

type Box = { x: number; y: number; width: number; height: number }
const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const inside = (a: Box, area: Box): boolean => a.x >= area.x && a.y >= area.y && a.x + a.width <= area.x + area.width && a.y + a.height <= area.y + area.height

test('key dimensions: only those not within their limits by default, short, inside the view; in full on hover and for a selected part', async ({ page }) => {
  await bootWithSample(page)
  await loadRegal(page)
  const labels = page.getByTestId('key-dimension-label')
  // the default: out of limits, to mark, not checked — not the two within them
  await expect(labels).toHaveText([/^K2 284 ✗$/, /^K3 284 ✎$/, /^K4 584 \?$/])
  for (const label of await labels.all()) {
    await expect(label).toBeVisible()
    await expect(label).toHaveAttribute('data-full', 'false')
  }
  // inside the view, and none over another (K2 and K3 lie on one line: one moves a row)
  const canvas = (await page.locator('canvas').first().boundingBox())!
  const boxes = await Promise.all((await labels.all()).map(async (l) => (await l.boundingBox())!))
  for (const [i, b] of boxes.entries()) {
    expect(inside(b, canvas)).toBe(true)
    for (const o of boxes.slice(i + 1)) expect(overlap(b, o)).toBe(false)
  }

  // the light: the setting, out of limits in red, not checked as "1 offen" (decision 0284)
  const light = page.getByTestId('hud-key-dims')
  await expect(light).toHaveAttribute('data-shown', 'open')
  await expect(page.getByTestId('hud-key-dims-count')).toHaveText('1')
  await expect(page.getByTestId('hud-key-dims-unknown')).toHaveText('1 offen')
  await expect(light).toHaveAttribute('title', /^Schlüsselmaße in den Ansichten: nur die nicht in ihren Grenzen\n/)
  await expect(light).toHaveAttribute('title', /1 außerhalb seiner Grenzen:\nK2 284 ✗ Lichte Höhe oben/)

  // on hover the full line of the lists: name, limits, the two ends, the state
  const k2 = labels.filter({ hasText: /^K2 / })
  await k2.hover()
  await expect(k2).toHaveAttribute('data-full', 'true')
  await expect(k2).toHaveText(/^K2 Lichte Höhe oben: 280 \+0,5 \/ −0,5 · Regal \d+ Fachboden Oberseite – Regal \d+ Deckel Unterseite · ✗ 284 im Modell \(\+4\)$/)
  await page.mouse.move(canvas.x + 5, canvas.y + 5)
  await expect(k2).toHaveText('K2 284 ✗')

  // a selected part: its key dimensions are drawn, whatever the setting, and in full
  await selectBoard(page, 'r', 'links')
  const k5 = labels.filter({ hasText: /^K5 / })
  await expect(k5).toHaveText(/^K5 Innenbreite: 564 \+0,5 \/ −0,5 · .* · ✓ 564 im Modell$/)
  await expect(k5).toHaveAttribute('data-full', 'true')
  await expect(labels).toHaveCount(4)
  await deselectAll(page)
  await expect(labels).toHaveCount(3)

  // the light steps through the settings: all, none, back to the default — remembered per viewer
  await light.click()
  await expect(light).toHaveAttribute('data-shown', 'all')
  await expect(labels).toHaveText([/^K1 282 ✓$/, /^K2 /, /^K3 /, /^K4 /, /^K5 564 ✓$/])
  await light.click()
  await expect(light).toHaveAttribute('data-shown', 'none')
  await expect(labels).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('abrichten-key-dims-shown'))).toBe('none')
  // with none, a selected part still shows its own, in full: the shelf is an end of K1, K2 and K3
  await selectBoard(page, 'r', 'fach')
  await expect(labels).toHaveText([/^K1 Lichte Höhe unten: /, /^K2 Lichte Höhe oben: /, /^K3 Fachabstand: .* anzeichnen, nicht endgültig: 284 im Modell$/])
  await deselectAll(page)
  await light.click()
  await expect(light).toHaveAttribute('data-shown', 'open')

  // the command palette has the same three settings
  await page.evaluate(() => window.__uiStore.getState().setShowCommandPalette(true))
  await page.getByPlaceholder('Werkzeuge, Rechner, Einstellungen …').fill('Schlüsselmaße in den Ansichten: alle')
  await page.locator('#command-palette-list').getByText('Schlüsselmaße in den Ansichten: alle').click()
  await expect(light).toHaveAttribute('data-shown', 'all')
  await expect(labels).toHaveCount(5)
  await page.evaluate(() => window.__uiStore.getState().setKeyDimsShown('open'))

  // four views: each draws each of them once, its labels inside it
  await page.evaluate(() => { window.__uiStore.getState().setViewLayout('quad'); window.__uiStore.getState().triggerFitView() })
  await expect(page.locator('canvas')).toHaveCount(4)
  await expect(labels).toHaveCount(12)
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => {
    const view = c.closest('.isolate')!
    const area = view.getBoundingClientRect()
    const own = [...view.querySelectorAll<HTMLElement>('[data-testid="key-dimension-label"]')]
    const placed = own.filter((l) => l.dataset.placed === 'true').map((l) => l.getBoundingClientRect())
    return {
      names: own.map((l) => l.dataset.keyDimension).join(','),
      placed: placed.length,
      inside: placed.every((r) => r.left >= area.left && r.top >= area.top && r.right <= area.right && r.bottom <= area.bottom),
      apart: placed.every((r, i) => placed.slice(i + 1).every((o) => r.right <= o.left || o.right <= r.left || r.bottom <= o.top || o.bottom <= r.top))
    }
  })), { timeout: 20_000 }).toEqual(Array(4).fill({ names: 'K2,K3,K4', placed: 3, inside: true, apart: true }))
  await page.evaluate(() => window.__uiStore.getState().setViewLayout('single'))

  // the assembly workspace keeps its rule: those checked at the shown step, short, as its check
  await page.evaluate(() => {
    window.__projectStore.getState().setAssemblySteps([{ id: 's1', title: 'Korpus', boardIds: ['links', 'rechts', 'boden', 'fach', 'deckel', 'latte'] }])
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyStep(0)
  })
  await expect(labels).toHaveText(['Prüfen: K2 284 ✗'])
})

test('the card shows what is set; "+ N more" opens the fields at their default, remembered; every control is a field of the list', async ({ page }) => {
  await bootWithSample(page)
  await loadRegal(page)
  await selectBoard(page, 'r', 'latte')
  const card = page.locator('div.absolute.bottom-4.right-4').filter({ has: page.getByTestId('card-part-label') })
  // a plain batten: its material, its grain (the wood has one) and its role; nothing that only says "not given"
  await expect(card.locator('[data-card-field="material"]')).toBeVisible()
  await expect(card.locator('[data-card-field="grain"]')).toBeVisible()
  await expect(card.locator('[data-card-field="role"]')).toBeVisible()
  for (const id of ['part-origin', 'comp-kind', 'carries-nothing', 'piece-of', 'measured-width', 'material-reason']) await expect(card.getByTestId(id)).toHaveCount(0)
  await expect(card.getByRole('combobox', { name: 'Plattendicke' })).toHaveCount(0)
  const more = card.getByTestId('card-more')
  await expect(more.first()).toHaveText('+ 8 weitere Felder')

  // "+ N more" opens them in every section, and the card remembers it for the next part
  await showAllCardFields(page)
  for (const id of ['part-origin', 'comp-kind', 'carries-nothing', 'piece-of', 'measured-width', 'material-reason']) await expect(card.getByTestId(id)).toBeVisible()
  await expect(card.getByRole('combobox', { name: 'Plattendicke' })).toBeVisible()
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('abrichten-card-sections') ?? '{}').more)).toBe(true)
  await selectBoard(page, 'r', 'boden')
  await expect(card.getByTestId('part-origin')).toBeVisible()

  // a field that is set shows when the others fold again
  await selectBoard(page, 'r', 'latte')
  await card.getByTestId('part-origin').getByRole('combobox', { name: 'Herkunft' }).selectOption('stock')
  await card.getByTestId('card-fewer').first().click()
  await expect(card.getByTestId('part-origin')).toBeVisible()
  await expect(card.getByTestId('comp-kind')).toHaveCount(0)
  await expect(more.first()).toHaveText('+ 7 weitere Felder')
  // the fold only hides: the part keeps what was set
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[5].origin)).toBe('stock')

  // with every field shown (and the statics fields of a lying part), every control of the card lies in a field of
  // the one list (utils/cardFields; tests/unit/card-fields.test.mjs holds the list against the sources)
  await page.evaluate(() => window.__uiStore.getState().toggleStaticOverlay())
  await selectBoard(page, 'r', 'boden')
  await showAllCardFields(page)
  await expect(card.locator('[data-card-field="load"]')).toBeVisible()
  // a part chip in the card's findings (components/ui/PartRef, decision 0322) names another part and selects it in the
  // model: it is a reference, no control of this part's fields, so it is left out by its own mark
  const loose = await card.evaluate((root) => [...root.querySelectorAll<HTMLElement>('select, input, textarea, button[aria-pressed]:not([data-testid="part-ref"])')]
    .filter((el) => !el.closest('[data-card-field]')).map((el) => el.getAttribute('aria-label') ?? el.outerHTML.slice(0, 80)))
  expect(loose).toEqual([])
})
