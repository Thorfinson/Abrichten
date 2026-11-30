import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard } from './helpers'
import { cutsOf, drawn, loadFrame, strut } from './end-cuts-fixture'

/**
 * The card's section "Schrägschnitte" (decision 0379): per end square, one cut or two that meet in a ridge, with the
 * angle, the side of the long point and the ridge; on a part turned at an angle each cut can be filled so that its face
 * is plumb or level in the room, shown as the angle that gives. A cut that does not read or fit is not taken and its
 * rule is said. The cut list then names the cuts and the long-point length, and the bar plan names the piece so.
 * Invented frame "Mustergestell" (end-cuts-fixture.ts).
 */

const openSection = async (page: Page, id: string) => {
  await selectBoard(page, 'a', id)
  const editor = page.getByTestId('end-cut-editor')
  if (!(await editor.isVisible())) await page.getByRole('button', { name: /^Schrägschnitte/ }).click()
  await expect(editor).toBeVisible()
  return editor
}

test('the panel sets a plumb and a level cut at the head and a level cut at the foot; the model and the cut list follow', async ({ page }) => {
  await bootWithSample(page)
  await loadFrame(page, strut())
  // with square ends the strut's box reaches into the post and both rails
  await expect(page.getByTestId('hud-collision-count')).toHaveText('3')

  const editor = await openSection(page, 'strebe')
  const head = editor.locator('[data-testid="end-cut-end"][data-end="max"]')
  const foot = editor.locator('[data-testid="end-cut-end"][data-end="min"]')
  // the ends by their edges, named in the room; both square
  await expect(head).toContainText('Ende E4 oben')
  await expect(foot).toContainText('Ende E3 unten')
  await expect(head.getByTestId('end-cut-shape')).toHaveValue('none')
  expect(await cutsOf(page, 'strebe')).toBeUndefined()

  // the head: one cut, 45° to begin with; the part is turned 55°, so "plumb" offers 55° and "level" 35°
  await head.getByTestId('end-cut-shape').selectOption('one')
  expect(await cutsOf(page, 'strebe')).toEqual([{ end: 'max', across: 'width', cuts: [{ angle: 45, long: 'max' }] }])
  await expect(head.getByTestId('end-cut-plumb')).toHaveText('lotrecht 55°')
  await expect(head.getByTestId('end-cut-level')).toHaveText('waagerecht 35°')
  await head.getByTestId('end-cut-plumb').click()
  expect(await cutsOf(page, 'strebe')).toEqual([{ end: 'max', across: 'width', cuts: [{ angle: 55, long: 'max' }] }])
  await expect(head.getByTestId('end-cut-angle')).toHaveValue('55')
  await expect(head.getByTestId('end-cut-long')).toHaveValue('max')
  await expect(head.getByTestId('end-cut-long').locator('option')).toHaveText(['lange Spitze: E1 rechts', 'lange Spitze: E2 links'])

  // a second cut that meets the first in a ridge, in the middle of the width; filled level
  await head.getByTestId('end-cut-shape').selectOption('two')
  await expect(head.getByTestId('end-cut-row')).toHaveCount(2)
  await expect(head.getByTestId('end-cut-ridge')).toHaveValue('30')
  await expect(head.getByLabel(/^Winkel zu E2 links hin/)).toHaveValue('55')
  await head.getByTestId('end-cut-row').nth(1).getByTestId('end-cut-level').click()
  expect(await cutsOf(page, 'strebe')).toEqual([{ end: 'max', across: 'width', cuts: [{ angle: 55, long: 'max' }, { angle: 35, long: 'min' }], ridge: 30 }])
  await expect(head.getByLabel(/^Winkel zu E1 rechts hin/)).toHaveValue('55')
  await expect(head.getByLabel(/^Winkel zu E2 links hin/)).toHaveValue('35')

  // the foot: one level cut
  await foot.getByTestId('end-cut-shape').selectOption('one')
  await foot.getByTestId('end-cut-level').click()
  expect(await cutsOf(page, 'strebe')).toEqual([
    { end: 'min', across: 'width', cuts: [{ angle: 35, long: 'max' }] },
    { end: 'max', across: 'width', cuts: [{ angle: 55, long: 'max' }, { angle: 35, long: 'min' }], ridge: 30 }
  ])

  // the model follows: the body ends in the corner and on the rail, and nothing collides any more
  await expect.poll(async () => (await drawn(page, 'strebe'))?.triangles).toBe(16)
  const body = (await drawn(page, 'strebe'))!
  expect([body.max[0], body.max[1], body.min[1]]).toEqual([700, 740, 60])
  await expect(page.getByTestId('hud-collision')).not.toHaveAttribute('data-warn', 'true')

  // an angle that is none, and a ridge outside the section: not taken, the rule is said, the file's data stays
  const held = await cutsOf(page, 'strebe')
  const angle = foot.getByTestId('end-cut-angle')
  await angle.fill('95')
  await angle.press('Enter')
  await expect(foot.getByTestId('end-cut-refused')).toHaveText('Nicht übernommen: der Winkel muss über 0° und höchstens 89° sein')
  await expect(angle).toHaveValue('35')
  const ridge = head.getByTestId('end-cut-ridge')
  await ridge.fill('60')
  await ridge.press('Enter')
  await expect(head.getByTestId('end-cut-refused')).toHaveText('Nicht übernommen: der First liegt nicht im Querschnitt')
  expect(await cutsOf(page, 'strebe')).toEqual(held)

  // set once, a cut is the workpiece's number: turning the part keeps 55° and 35° in the file
  await page.evaluate(() => window.__projectStore.getState().updateBoard('a', 'strebe', { rotation: { x: 0, y: 0, z: 40 } }))
  expect(await cutsOf(page, 'strebe')).toEqual(held)
  await expect(head.getByTestId('end-cut-row').first().getByTestId('end-cut-plumb')).toHaveText('lotrecht 40°')
  await page.evaluate(() => window.__projectStore.getState().updateBoard('a', 'strebe', { rotation: { x: 0, y: 0, z: 55 } }))

  // the cut list: both ends in the machining column, the length marked as the long point
  await page.evaluate(() => { window.__uiStore.getState().deselectAll(); window.__uiStore.getState().setShowCuttingList(true) })
  const list = page.getByRole('dialog', { name: /Zuschnitt|Cutting/ })
  const row = list.locator('tbody tr').filter({ has: page.locator('td:nth-child(3)', { hasText: /^Strebe$/ }) })
  const cell = row.getByTestId('cut-machining')
  await expect(cell).toContainText('Schrägschnitt 35° an E3 unten · über die Breite · lange Spitze: E2 links · kurze Seite 42 zurück · Länge 851.1 = Spitzmaß')
  await expect(cell).toContainText('Spitze an E4 oben: zwei Schrägschnitte über die Breite · First 30 von E1 rechts · 55° zu E1 rechts hin (42.8 zurück) · 35° zu E2 links hin (21 zurück) · Länge 851.1 = Spitzmaß')
  await expect(row.locator('td[data-length-note]')).toHaveText('851,1')
  await expect(row.locator('td[data-length-note]')).toHaveAttribute('title', 'Spitzmaß')
  await expect(list.locator('td[data-length-note]')).toHaveCount(1)
  // the bar plan, an output of its own (decision 0383), names the piece by its long point
  await page.evaluate(() => { window.__uiStore.getState().setShowCuttingList(false); window.__uiStore.getState().setShowBarPlanPanel(true) })
  const plan = page.getByRole('dialog', { name: /Stangenplan|Bar plan/ }).getByTestId('bar-plan')
  await expect(plan).toContainText('Gestell 5 Strebe (Spitzmaß)')
  await expect(plan).not.toContainText('Pfosten links (')
})

test('a part that is not turned has no plumb or level to fill; one that leans both ways says that one cut cannot do it', async ({ page }) => {
  await bootWithSample(page)
  const free = { id: 'frei', name: 'Freie Latte', width: 600, height: 60, depth: 40, position: { x: 1200, y: 300, z: 400 }, rotation: { x: 25, y: 0, z: 30 }, materialId: 'fichte', color: '#d2b48c' }
  await loadFrame(page, strut(), [free])

  // a post: standing square in the room. Its cut is entered by its numbers
  let editor = await openSection(page, 'pl')
  const top = editor.locator('[data-testid="end-cut-end"][data-end="max"]')
  await top.getByTestId('end-cut-shape').selectOption('one')
  await expect(top.getByTestId('end-cut-angle')).toHaveValue('45')
  await expect(top.getByTestId('end-cut-plumb')).toHaveCount(0)
  await top.getByTestId('end-cut-across').selectOption('thickness')
  const angle = top.getByTestId('end-cut-angle')
  await angle.fill('15')
  await angle.press('Enter')
  await top.getByTestId('end-cut-long').selectOption('min')
  expect(await cutsOf(page, 'pl')).toEqual([{ end: 'max', across: 'thickness', cuts: [{ angle: 15, long: 'min' }] }])
  // back to square: the field goes from the file's data
  await top.getByTestId('end-cut-shape').selectOption('none')
  expect(await cutsOf(page, 'pl')).toBeUndefined()

  // a batten leaning across its width and its thickness at once: a plumb or level face would be a compound cut
  editor = await openSection(page, 'frei')
  const end = editor.locator('[data-testid="end-cut-end"][data-end="max"]')
  await end.getByTestId('end-cut-shape').selectOption('one')
  for (const kind of ['plumb', 'level']) {
    const button = end.getByTestId(`end-cut-${kind}`)
    await expect(button).toBeDisabled()
    await expect(button).toHaveAttribute('data-problem', 'compound')
    await expect(button).toHaveAttribute('title', /geht nicht als ein Schnitt: Das Teil neigt sich über Breite und Dicke zugleich/)
  }
  await expect(end.getByTestId('end-cut-plumb')).toHaveText('lotrecht')
  // its cut entered by its numbers is taken all the same
  expect(await cutsOf(page, 'frei')).toEqual([{ end: 'max', across: 'width', cuts: [{ angle: 45, long: 'max' }] }])
})
