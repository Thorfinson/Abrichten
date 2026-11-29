import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard, getBoard } from './helpers'
import { roomProject, SOCKET, WALLS } from './room-fixture'

/**
 * The room list and the smaller panels (review 5.4, 5.8; notes panels 21, 24–26, 29, 30; decision 0282):
 *  - the room list says first what it finds — one line of counts, then the findings, then the elements, each
 *    folded to its header and its open values; a value's history behind "Verlauf (n)"; the colour key under the
 *    intro; its state colours and its two-step removal as before;
 *  - the tolerance reference draws its sketches in the chrome's tokens, shows its values in German numbers, and has
 *    one control to move the selection instead of sixty disabled buttons;
 *  - the hardware's gap reads "kein Spalt" with an action, prices as currency, sizes with a space before the unit,
 *    and the add column has a header;
 *  - parameters: the value's placeholder an example, the add button as tall as the fields;
 *  - measurements: no export button on an empty list, and the list says it is not saved with the project;
 *  - the Korpus generator names the groove's depth and the back's thickness apart.
 * Invented data: the room fixture's shelf "Musterregal", the sample project.
 */
const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name })

test('the room list starts with what it finds, then the findings, then the folded elements', async ({ page }) => {
  await bootWithSample(page)
  // the socket's x was read from a photo and measured again: one history line
  const socket = { ...SOCKET, height: { status: 'open' }, position: { ...SOCKET.position, x: { value: 404, status: 'measured', source: 'Aufmaß', history: [{ value: 400, status: 'photo', source: 'Foto 1' }] } } }
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), roomProject({ elements: [...WALLS, socket] }))
  await page.getByTestId('hud-room-list').click()
  const room = dialog(page, 'Raum')
  await expect(room).toBeVisible()

  // the order: intro, colour key, counts, findings, cutouts, elements
  const y = async (l: ReturnType<Page['getByTestId']>) => (await l.first().boundingBox())!.y
  const summary = room.getByTestId('room-summary')
  await expect(summary).toHaveText(/^\d+ Konflikte? · \d+ Toleranzen? · \d+ unbekannt$/)
  expect(await y(room.getByTestId('known-key'))).toBeLessThan(await y(summary))
  expect(await y(summary)).toBeLessThan(await y(room.getByTestId('room-finding')))
  expect(await y(room.getByTestId('room-finding'))).toBeLessThan(await y(room.getByTestId('room-element')))
  // the counts are those of the findings shown
  const unknown = Number(await summary.getAttribute('data-unknown'))
  expect(unknown).toBe(await room.getByTestId('room-finding').and(page.locator('[data-state="unknown"]')).count() + await room.getByTestId('room-cutout').and(page.locator('[data-state="unknown"], [data-state="noElement"]')).count())
  // the section headings in the one section style (10 px, uppercase)
  const heading = room.getByRole('heading', { level: 3 }).first()
  expect(await heading.evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).textTransform])).toEqual(['10px', 'uppercase'])

  // folded: the header and the open value; a click shows the rest
  const card = room.getByTestId('room-element').and(page.locator('[data-id="socket"]'))
  const value = (field: string) => card.getByTestId('room-value').and(page.locator(`[data-field="${field}"]`))
  await expect(card).toHaveAttribute('data-expanded', 'false')
  await expect(value('height')).toHaveAttribute('data-status', 'open')
  await expect(value('position.x')).toHaveCount(0)
  await card.getByTestId('room-element-more').click()
  await expect(card).toHaveAttribute('data-expanded', 'true')
  await expect(value('position.x')).toContainText('404 mm (gemessen)')
  // the history waits behind its fold
  await expect(value('position.x').getByTestId('room-value-before')).toHaveCount(0)
  await value('position.x').getByTestId('room-value-history').click()
  await expect(value('position.x').getByTestId('room-value-before')).toHaveText('vorher: 400 mm (aus Foto) · Quelle: Foto 1')
  await card.getByTestId('room-element-fold').click()
  await expect(value('position.x')).toHaveCount(0)

  // removing still asks once more
  await card.getByTestId('room-element-remove').click()
  await expect(card.getByTestId('room-element-remove-confirm')).toBeVisible()
})

test('the tolerance reference: chrome sketches, German numbers, one control to move the selection', async ({ page }) => {
  const { assemblyId } = await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().deselectAll())
  await page.evaluate(() => window.__uiStore.getState().setShowTolerancePanel(true))
  const panel = dialog(page, 'Toleranz-Referenz')
  await expect(panel).toBeVisible()
  // the sketches: no light tiles, no red, no "X" (review notes, panel 24)
  const fills = await panel.getByTestId('tolerance-sketch').evaluateAll((svgs) => svgs.flatMap((s) => [...s.querySelectorAll('rect, line, text')].map((e) => [getComputedStyle(e).fill, getComputedStyle(e).stroke, e.tagName])))
  expect(fills.some(([, , tag]) => tag === 'text')).toBe(false)
  const light = (c: string) => { const m = c.match(/rgb\((\d+), (\d+), (\d+)\)/); return !!m && Number(m[1]) + Number(m[2]) + Number(m[3]) > 600 }
  expect(fills.filter(([fill]) => light(fill))).toEqual([])
  expect(fills.filter(([, stroke]) => stroke === 'rgb(239, 68, 68)')).toEqual([])
  // German numbers
  await expect(panel.getByTestId('tolerance-row').and(page.locator('[data-key="drawer_side_blum"]'))).toContainText('12,5')
  await expect(panel.getByTestId('tolerance-row').and(page.locator('[data-key="domino_gap"]'))).toContainText('0,1')
  // nothing selected: no buttons to press, one line that says what to do
  expect(await panel.getByRole('button', { name: /mm entlang/ }).count()).toBe(0)
  await expect(panel.getByTestId('tolerance-select-hint')).toHaveText('Ein Teil wählen, um es um einen dieser Werte zu verschieben.')

  // a part selected: one control; a row hands it its value
  await page.keyboard.press('Escape')
  await selectBoard(page, assemblyId, 'b-links')
  await page.evaluate(() => window.__uiStore.getState().setShowTolerancePanel(true))
  await expect(panel.getByTestId('tolerance-nudge')).toBeVisible()
  await panel.getByRole('button', { name: '12,5 mm übernehmen' }).click()
  await expect(panel.getByTestId('tolerance-nudge-value')).toHaveValue('12,5')
  const before = (await getBoard(page, 'b-links')).position.x
  await panel.getByRole('button', { name: '+12,5 mm entlang X' }).click()
  expect((await getBoard(page, 'b-links')).position.x).toBeCloseTo(before + 12.5, 5)
  expect(await panel.getByRole('button', { name: /mm entlang/ }).count()).toBe(2)
})

test('hardware: "kein Spalt" with an action, prices as currency, sizes with a space, a header for adding', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setShowHardwarePanel(true))
  const panel = dialog(page, 'Beschläge')
  await expect(panel).toBeVisible()
  const firstRow = panel.locator('tbody tr').first()
  await expect(firstRow.getByTestId('hardware-no-gap')).toHaveText('kein Spalt')
  await expect(firstRow.getByTestId('hardware-set-gap')).toHaveText('Spalt angeben …')
  await expect(firstRow.getByTestId('hardware-price')).toHaveText(/^\d+,\d{2}\s€$/)
  await expect(panel.locator('thead')).toContainText('Hinzufügen')
  await expect(panel.locator('tbody')).toContainText(/\d mm/)
  // giving a gap opens the pair; leaving it empty closes it again, nothing stored
  await firstRow.getByTestId('hardware-set-gap').click()
  await expect(firstRow.getByRole('textbox').first()).toBeFocused()
  await panel.locator('thead').click()
  await expect(firstRow.getByTestId('hardware-no-gap')).toHaveText('kein Spalt')
  expect(await page.evaluate(() => window.__projectStore.getState().project.hardwareBridges ?? null)).toBeNull()
})

test('parameters, measurements and the Korpus generator say what they mean', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => { const s = window.__projectStore.getState(); for (const k of Object.keys(s.project.parameters ?? {})) s.removeParameter(k) })
  await page.evaluate(() => window.__uiStore.getState().setShowParametersPanel(true))
  const params = dialog(page, 'Parameter')
  await expect(params.getByPlaceholder('z. B. 720')).toBeVisible()
  const field = (await params.getByPlaceholder('z. B. 720').boundingBox())!
  const add = (await params.getByTestId('parameters-add').boundingBox())!
  expect(Math.abs(add.height - field.height), 'the add button as tall as the fields').toBeLessThanOrEqual(1)
  expect(Math.abs((add.y + add.height) - (field.y + field.height))).toBeLessThanOrEqual(1)
  await expect(params).toContainText('Lege zuerst den Parameter an')
  await page.keyboard.press('Escape')

  // measurements: none, so nothing to export; one, and the list says it is not kept with the project
  await page.evaluate(() => window.__uiStore.getState().setShowMeasurementPanel(true))
  const measurements = dialog(page, 'Messungen')
  await expect(measurements.getByTestId('measurements-csv')).toHaveCount(0)
  await expect(measurements.getByTestId('measurements-start')).toBeVisible()
  await page.evaluate(() => window.__uiStore.getState().addMeasurement({ type: 'distance', pointA: { x: 0, y: 0 }, pointB: { x: 600, y: 0 }, distance: 600, view: 'front' }))
  await expect(measurements.getByTestId('measurements-csv')).toHaveText('CSV exportieren')
  await expect(measurements.getByTestId('measurements-not-saved')).toContainText('nicht mit dem Projekt gespeichert')
  await page.keyboard.press('Escape')

  // the Korpus generator: the groove's depth and the back's thickness, apart
  await page.evaluate(() => window.__uiStore.getState().setShowKorpusPanel(true))
  const korpus = dialog(page, 'Korpus-Generator')
  await expect(korpus.locator('option[value="groove"]')).toHaveText('In Nut (8 mm tief), 6 mm')
  await expect(korpus.locator('option[value="face"]')).toHaveText('Angeschraubt, 6 mm')
})
