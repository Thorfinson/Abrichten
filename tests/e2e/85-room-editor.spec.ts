import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, undoState } from './helpers'
import { roomProject } from './room-fixture'

/**
 * The room edited in the window (spec 07): an element created with its kind, name, side facing the room, values
 * with how each is known and where it comes from, and a keep-free zone; a measured value replaced only with a
 * reason, the old one kept in its history; an element removed after asking, one undo step; in the assembly
 * workspace the room list is read only. Invented data: the room of the "Musterregal" fixture.
 */

const roomOf = (page: Page) => page.evaluate(() => window.__projectStore.getState().project.room)
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Raum' })
const field = (page: Page, kind: string, f: string) => page.getByTestId(`room-edit-${kind}-${f}`)

async function setValue(page: Page, f: string, text: string, status: string, source = ''): Promise<void> {
  await field(page, 'number', f).fill(text)
  await field(page, 'status', f).selectOption(status)
  // where a value comes from is a text: a text field (components/ui/TextField, spec 13), its own language's input first
  if (source) await field(page, 'source', f).getByRole('textbox').first().fill(source)
}

test('an element is created in the window with every value, its status and source, and a keep-free zone', async ({ page }) => {
  await bootWithSample(page)
  // from the tools menu: the room list, also before there is a room
  await page.evaluate(() => window.__uiStore.getState().setShowPanelHub(true))
  await page.getByRole('dialog', { name: /Werkzeuge|Tools/ }).getByRole('button', { name: /^Raum/ }).click()
  await expect(dialog(page).getByTestId('room-empty')).toBeVisible()
  await dialog(page).getByTestId('room-add').click()
  await page.getByTestId('room-edit-kind').selectOption('socket')
  await page.getByTestId('room-edit-name').getByRole('textbox').first().fill('Steckdose Probe')
  await page.getByTestId('room-edit-facing').selectOption('+z')
  await page.getByTestId('room-edit-tolerance').fill('2')
  await setValue(page, 'position.x', '400', 'measured', 'Aufmaß 1')
  await setValue(page, 'position.y', '300', 'photo', 'Foto 2')
  await field(page, 'at', 'position.y').selectOption('middle')
  await setValue(page, 'position.z', '0', 'measured')
  await setValue(page, 'width', '80', 'measured')
  await setValue(page, 'height', '80', 'estimated')
  // the depth is not known: open, no number
  await field(page, 'status', 'depth').selectOption('open')
  await page.getByTestId('room-edit-keepfree').check()
  await setValue(page, 'keepFree.depth', '60,5', 'assumed')
  await page.getByTestId('room-edit-save').click()

  const room = await roomOf(page)
  expect(room.elements).toHaveLength(1)
  const e = room.elements[0]
  expect(e).toMatchObject({ kind: 'socket', name: 'Steckdose Probe', facing: '+z', tolerance: 2 })
  expect(e.position.x).toEqual({ value: 400, status: 'measured', source: 'Aufmaß 1' })
  expect(e.position.y).toEqual({ value: 300, status: 'photo', source: 'Foto 2', at: 'middle' })
  expect(e.depth).toEqual({ status: 'open' })
  expect(e.keepFree).toEqual({ depth: { value: 60.5, status: 'assumed' } })
  // the list shows it as measured, the open value as open
  const item = dialog(page).getByTestId('room-element')
  await expect(item.getByTestId('room-value').and(page.locator('[data-field="position.x"]'))).toContainText('400 mm (gemessen) · Quelle: Aufmaß 1')
  await expect(item.getByTestId('room-value').and(page.locator('[data-field="depth"]'))).toHaveText(/offen/)
  await expect(page.getByTestId('room-message')).toContainText('gespeichert')
})

test('a value without a status, or an open one with a number, is not saved; the form says why', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setShowRoomPanel(true))
  await dialog(page).getByTestId('room-add').click()
  await field(page, 'number', 'width').fill('80')
  await page.getByTestId('room-edit-save').click()
  await expect(page.getByTestId('room-edit-error')).toContainText('Breite: wie ist der Wert bekannt?')
  await field(page, 'status', 'width').selectOption('open')
  await page.getByTestId('room-edit-save').click()
  await expect(page.getByTestId('room-edit-error')).toContainText('Breite: ein offener Wert hat keine Zahl')
  expect(await roomOf(page)).toBeUndefined()
  // Esc goes back to the list, the dialog stays
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('room-edit-form')).toHaveCount(0)
  await expect(dialog(page)).toBeVisible()
})

test('a measured value is replaced only with a reason; the old one stays in its history, untouched values keep theirs', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), roomProject())
  await page.getByTestId('hud-room-list').click()
  const socket = dialog(page).getByTestId('room-element').and(page.locator('[data-id="socket"]'))
  await socket.getByTestId('room-element-edit').click()
  await field(page, 'number', 'position.y').fill('310')
  await page.getByTestId('room-edit-save').click()
  await expect(page.getByTestId('room-edit-error')).toContainText('Lage y: ein gemessener Wert wird ersetzt')
  await field(page, 'reason', 'position.y').fill('nachgemessen')
  await page.getByTestId('room-edit-save').click()

  const e = (await roomOf(page)).elements.find((x: any) => x.id === 'socket')
  expect(e.position.y).toEqual({ value: 310, status: 'measured', reason: 'nachgemessen', history: [{ value: 300, status: 'measured' }] })
  // the photo reading was not touched: same number, status and source, no history
  expect(e.position.x).toEqual({ value: 400, status: 'photo', source: 'Foto 1' })
  const y = socket.getByTestId('room-value').and(page.locator('[data-field="position.y"]'))
  await expect(y).toContainText('310 mm (gemessen) · Grund: nachgemessen')
  // the element just saved is shown unfolded; its history behind "Verlauf (1)" (decision 0282)
  await y.getByTestId('room-value-history').click()
  await expect(y.getByTestId('room-value-before')).toHaveText('vorher: 300 mm (gemessen)')
})

test('an element is removed after asking, in one undo step; in the assembly workspace the list is read only', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), roomProject())
  await page.getByTestId('hud-room-list').click()
  const socket = dialog(page).getByTestId('room-element').and(page.locator('[data-id="socket"]'))
  const past = (await undoState(page)).past
  await socket.getByTestId('room-element-remove').click()
  expect((await roomOf(page)).elements).toHaveLength(4)
  await socket.getByTestId('room-element-remove-confirm').click()
  expect((await roomOf(page)).elements.map((x: any) => x.id)).not.toContain('socket')
  expect((await undoState(page)).past).toBe(past + 1)
  await page.evaluate(() => (window.__projectStore.temporal.getState() as any).undo())
  expect((await roomOf(page)).elements.map((x: any) => x.id)).toContain('socket')

  await page.keyboard.press('Escape')
  await page.evaluate(() => { window.__uiStore.getState().setWorkspace('assembly'); window.__uiStore.getState().setShowRoomPanel(true) })
  await expect(dialog(page).getByTestId('room-add')).toBeDisabled()
  await expect(dialog(page).getByTestId('room-import-open')).toBeDisabled()
  await expect(dialog(page).getByTestId('room-element-edit').first()).toBeDisabled()
  await expect(dialog(page).getByTestId('room-element-remove').first()).toBeDisabled()
})
