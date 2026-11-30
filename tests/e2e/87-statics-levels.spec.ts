import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, setView, fitView } from './helpers'

/**
 * The statics view in three levels (backlog "A statics view in three levels", S30, S31), on the sample cabinet,
 * whose loose shelf is laid in without its shelf pins (the sample has four since S7), so it has no support:
 *  1 does it hold — one sentence, the counts by rating with the unsure and not checked apart, each a filter;
 *  2 where does it break — a row selects its part, frames the camera on it and keeps the view open, docked; the
 *    chain of parts down to the floor is listed and highlighted on the model, the rest steps back;
 *  3 why and what to do — the part's numbers, where its load goes, what to do;
 *  breadcrumbs between the levels, Esc one level back; in the four-view layout each label shows once.
 */

const open = (page: Page) => page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
const row = (page: Page, id: string) => page.getByTestId('static-row').and(page.locator(`[data-board-id="${id}"]`))
const focus = (page: Page) => page.getByTestId('static-focus')
/** The sample with its loose shelf laid in without the shelf pins it has: nothing holds it */
async function bootWithLooseShelf(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate(() => window.__projectStore.getState().updateBoard('asm-1', 'b-einlegeboden', { hardware: [] }))
}

test('level 1: the answer in one sentence, the counts by rating, unsure apart, each a filter', async ({ page }) => {
  await bootWithLooseShelf(page)
  await open(page)
  const answer = page.getByTestId('static-answer')
  await expect(answer).toHaveAttribute('data-verdict', 'fails')
  await expect(answer).toContainText('Hält nicht: 1 Teil ohne Auflager.')
  // the load stuck in the loose shelf: said apart, never a plain "holds"
  await expect(answer).toContainText('Außerdem:')
  await expect(page.getByTestId('static-chip-unsupported')).toHaveText('1 ohne Auflager')
  await expect(page.getByTestId('static-chip-ok')).toHaveText('5 OK')
  await expect(page.getByTestId('static-chip-critical')).toHaveText('0 kritisch')
  await expect(page.getByTestId('static-row')).toHaveCount(6)
  await page.getByTestId('static-chip-unsupported').click()
  await expect(page.getByTestId('static-row')).toHaveCount(1)
  await expect(row(page, 'b-einlegeboden')).toBeVisible()
  await page.getByTestId('static-chip-unsupported').click()
  await expect(page.getByTestId('static-row')).toHaveCount(6)
  // calm: a part that is fine is grey, its rating not green
  await expect(row(page, 'b-links').locator('[data-status="ok"]')).not.toHaveClass(/success/)
})

test('level 2: a row selects the part, frames the camera on it and keeps the view open; its load path is highlighted', async ({ page }) => {
  await bootWithLooseShelf(page)
  await setView(page, '3d')
  await fitView(page)
  const before = await page.evaluate(() => (window as any).__r3f.controls.target.toArray())
  await open(page)
  await row(page, 'b-deckel').click()
  await expect(focus(page)).toHaveAttribute('data-level', '2')
  expect(await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).toEqual(['b-deckel'])
  // the camera is framed on the top (S31): it looks at the top's centre, moved across the view only as far as puts
  // that centre in the middle of what the HUD, the tool strip and the card leave free (decision 0288)
  const framedOn = () => page.evaluate(() => {
    const b = window.__projectStore.getState().project.assemblies[0].boards.find((x: any) => x.id === 'b-deckel')
    const r = (window as any).__r3f
    const t = r.controls.target, p = r.camera.position
    const c = new r.THREE.Vector3(b.position.x + b.width / 2, b.position.y + b.height / 2, b.position.z + b.depth / 2)
    const view = p.clone().sub(t), across = t.clone().sub(c)
    const rect = r.gl.domElement.getBoundingClientRect()
    r.camera.updateMatrixWorld()
    const v = c.clone().project(r.camera)
    return { along: Math.abs(across.dot(view.clone().normalize())), share: across.length() / view.length(), x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height, rect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom } }
  })
  await expect.poll(async () => { const f = await framedOn(); return f.along < 1 && f.share < 0.25 }).toBe(true)
  const f = await framedOn()
  const strip = (await page.locator('[role="toolbar"][aria-orientation="vertical"]').boundingBox())!
  const hud = (await page.getByTestId('context-hud').boundingBox())!
  expect(f.x).toBeGreaterThan(strip.x + strip.width)
  expect(f.x).toBeLessThan(f.rect.right)
  expect(f.y).toBeGreaterThan(f.rect.top)
  expect(f.y).toBeLessThan(hud.y)
  expect(await page.evaluate(() => (window as any).__r3f.controls.target.toArray())).not.toEqual(before)
  // the chain: the top hands its load to the side panels and the back, they to the floor (through the bottom)
  await expect(page.getByTestId('static-path-answer')).toHaveAttribute('data-reaches', 'true')
  const links = page.getByTestId('static-chain-link')
  expect(await links.evaluateAll((els) => els.map((e) => e.getAttribute('data-id')))).toEqual(['b-deckel', 'b-rueckwand', 'b-links', 'b-rechts', 'b-boden'])
  await expect(page.getByTestId('static-chain-end')).toHaveCount(0)
  await expect(page.getByTestId('static-chain-to').and(page.locator('[data-to="floor"]'))).toHaveCount(3)
  // on the model: the chain highlighted, the loose shelf off it
  const focusOf = () => page.evaluate(() => {
    const out: Record<string, string | null> = {}
    window.__r3f.scene.traverse((o: any) => { if (o.isMesh && o.userData?.staticBoardId) out[o.userData.staticBoardId] = o.userData.focus })
    return out
  })
  await expect.poll(focusOf).toMatchObject({ 'b-deckel': 'path', 'b-links': 'path', 'b-rechts': 'path', 'b-rueckwand': 'path', 'b-boden': 'path', 'b-einlegeboden': 'off' })
  // the other place to look at: the loose shelf, which leads to its own level 2
  const place = page.getByTestId('static-place')
  await expect(place).toHaveCount(1)
  await place.click()
  await expect(page.getByTestId('static-path-answer')).toHaveAttribute('data-reaches', 'false')
  await expect(page.getByTestId('static-chain-end')).toContainText('kein ausreichendes Auflager')
  expect(await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).toEqual(['b-einlegeboden'])
})

test('level 3: why and what to do; breadcrumbs between the levels, Esc one level back, then closed', async ({ page }) => {
  await bootWithLooseShelf(page)
  await open(page)
  await row(page, 'b-einlegeboden').click()
  await page.getByTestId('static-to-level3').click()
  await expect(focus(page)).toHaveAttribute('data-level', '3')
  await expect(page.getByTestId('static-numbers')).toContainText('Last (kg)')
  await expect(page.getByTestId('static-supports')).toContainText('an nichts')
  await expect(page.getByTestId('static-advice').locator('[data-code="support"]')).toContainText('Ein Auflager geben')
  // its contacts, with what to do, as in the summary
  await expect(page.getByTestId('static-said').getByTestId('static-contact').first()).toBeVisible()
  await page.getByTestId('static-crumb-2').click()
  await expect(focus(page)).toHaveAttribute('data-level', '2')
  await page.getByTestId('static-crumb-3').click()
  await page.keyboard.press('Escape')
  await expect(focus(page)).toHaveAttribute('data-level', '2')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('static-answer')).toBeVisible()
  await expect(focus(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('static-answer')).toHaveCount(0)
  expect(await page.evaluate(() => window.__uiStore.getState().showStaticSummary)).toBe(false)
})

test('the four-view layout shows each label once (S30); only what fails is loud', async ({ page }) => {
  await bootWithLooseShelf(page)
  await page.evaluate(() => { const ui = window.__uiStore.getState(); if (!ui.showStaticOverlay) ui.toggleStaticOverlay() })
  // the statics are worked out in a worker (decision 0260): wait for the result of the model now, then for its labels
  await expect(page.getByTestId('hud-statics')).not.toHaveAttribute('data-computing', 'true', { timeout: 15_000 })
  await expect(page.locator('[data-testid="static-label"][data-board-id="b-einlegeboden"]')).toHaveCount(1, { timeout: 15_000 })
  const single = await page.getByTestId('static-label').evaluateAll((els) => els.map((e) => e.getAttribute('data-board-id')))
  expect(single.length).toBeGreaterThan(0)
  await page.evaluate(() => window.__uiStore.getState().setViewLayout('quad'))
  await page.waitForFunction(() => { const v = window.__r3fViews; return !!(v?.front && v.side && v.top && v['3d']) })
  // four canvases draw slowly here: wait until the labels are there, then make sure no more follow
  const labelsNow = () => page.getByTestId('static-label').evaluateAll((els) => els.map((e) => e.getAttribute('data-board-id')).sort())
  await expect.poll(labelsNow, { timeout: 15_000 }).toEqual([...single].sort())
  await page.waitForTimeout(1500)
  expect(await labelsNow()).toEqual([...single].sort())
  // they are drawn in the 3D quadrant only
  const quadrants = await page.evaluate(() => [...document.querySelectorAll('div.isolate')].map((d) => d.querySelectorAll('[data-testid="static-label"]').length))
  expect(quadrants).toEqual([0, 0, 0, single.length])
  // so are the quiet markers (decision 0285): one per part, in the 3D quadrant only
  const markers = await page.evaluate(() => [...document.querySelectorAll('div.isolate')].map((d) => d.querySelectorAll('[data-testid="static-marker"]').length))
  expect(markers.slice(0, 3)).toEqual([0, 0, 0])
  // the loose shelf has no support and reports its contacts: loud
  await expect(page.locator('[data-testid="static-label"][data-board-id="b-einlegeboden"]')).toHaveAttribute('data-loud', 'true')
})
