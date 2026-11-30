import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, setView, fitView } from './helpers'
import { m, roomProject } from './room-fixture'

/**
 * The room's open values on the model are calm (decision 0295): a short label — the element's name, shortened, and an
 * "open" mark — the full sentence on hover and while the room list has its row open, and labels that give way to each
 * other, so two elements at one spot never draw their labels over each other. Invented room and parts.
 */
const OPEN = { status: 'open' }
const valve = (id: string, name: string) =>
  ({ id, kind: 'valve', name, facing: '+z', position: { x: m(450), y: m(500), z: m(0) }, width: m(50), height: m(50), depth: OPEN })
const ELEMENTS = [
  { id: 'wall-back', kind: 'wall', name: 'Wand hinten', facing: '+z', position: { x: m(0, 'assumed'), y: m(0), z: { ...m(0, 'assumed'), at: 'max' } }, width: OPEN, height: OPEN, depth: OPEN },
  // two connections at one spot, with long names
  valve('valve-a', 'Musterhahn links unter dem Musterbecken (Kaltwasser)'),
  valve('valve-b', 'Musterhahn rechts unter dem Musterbecken (Warmwasser)')
]

/** The visible labels' boxes on the page */
const visibleBoxes = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="room-open-label"]')]
  .filter((el) => getComputedStyle(el).visibility === 'visible')
  .map((el) => { const r = el.getBoundingClientRect(); return { id: el.dataset.element!, x0: r.left, y0: r.top, x1: r.right, y1: r.bottom } }))

test('two room labels at one spot do not overlap; each is short, its sentence on hover', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), roomProject({ elements: ELEMENTS }))
  await setView(page, 'front')
  await fitView(page)

  const label = (id: string) => page.getByTestId('room-open-label').and(page.locator(`[data-element="${id}"]`))
  await expect(label('valve-a')).toBeVisible()
  // short: the name without its remark, cut, and the open mark
  await expect(label('valve-a')).toHaveAttribute('data-full', 'false')
  const short = (await label('valve-a').innerText()).trim()
  expect(short).toMatch(/^Musterhahn links.*…\s*offen$/)
  expect(short).not.toContain('Kaltwasser')
  await expect(label('valve-a').getByTestId('room-open-mark')).toHaveText('offen')

  // at one spot: the second stands a row away or gives way to its dot, never over the first
  const boxes = await visibleBoxes(page)
  for (const a of boxes) for (const b of boxes) {
    if (a.id >= b.id) continue
    const overlap = a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
    expect(overlap, `${a.id} and ${b.id} overlap`).toBe(false)
  }
  const bVisible = boxes.some((b) => b.id === 'valve-b')
  if (!bVisible) await expect(page.getByTestId('room-open-dot').and(page.locator('[data-element="valve-b"]'))).toBeVisible()

  // the pointer on a label opens its sentence
  await label('valve-a').hover()
  await expect(label('valve-a')).toHaveAttribute('data-full', 'true')
  await expect(label('valve-a')).toContainText('Musterhahn links unter dem Musterbecken (Kaltwasser) – offen: Tiefe · flach gezeichnet')
  await page.mouse.move(5, 5)
  await expect(label('valve-a')).toHaveAttribute('data-full', 'false')
})

test('the room list\'s open row shows its element\'s sentence on the model', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), roomProject({ elements: ELEMENTS }))
  await setView(page, '3d')
  await fitView(page)
  const label = page.getByTestId('room-open-label').and(page.locator('[data-element="wall-back"]'))
  await expect(label).toHaveAttribute('data-full', 'false')
  await page.getByTestId('hud-room-list').click()
  const dialog = page.getByRole('dialog', { name: 'Raum' })
  await dialog.getByTestId('room-element').and(page.locator('[data-id="wall-back"]')).getByTestId('room-element-toggle').click()
  await expect(label).toHaveAttribute('data-full', 'true')
  await expect(label).toContainText('Wand hinten – offen: Breite, Höhe, Tiefe')
  // folded again: short
  await dialog.getByTestId('room-element').and(page.locator('[data-id="wall-back"]')).getByTestId('room-element-toggle').click()
  await expect(label).toHaveAttribute('data-full', 'false')
})
