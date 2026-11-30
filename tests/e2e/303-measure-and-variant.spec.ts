import { test, expect, type Page } from '@playwright/test'
import { projectFileContent } from '../../src/shared/projectFile'
import { undoState } from './helpers'
import { openChat, say, standIn } from './assistant-fixture'
import { designFile, entries, musterregal, startWithEntries } from './design-fixture'
import { projectOf, tool } from './door-fixture'

/**
 * Build: talk, measurements, options (spec 11 part 7; decision 0366), in the window. The main process is stood in for
 * by the design fixture's fake, which holds one entries file beside one project file.
 *  - A measurement the person gives in the conversation becomes a proposal for the place the app has for it: a value
 *    of the room with the status "measured" and the person as its source; a part's size as measured after machining;
 *    or an entry of the kind "measurement" with the person's own words. Each is accepted at the card like any other.
 *  - An option is a variant: a copy that does not count, with the change made on the copy; the card shows what the
 *    checks would say if it stood in place of the original, so the option is compared by the checks.
 *  - A proposal that changes a part a decision in force points at says so and names the entry.
 * Invented data: the shelf unit "Musterregal" of the design fixture — two sides and a shelf 16 mm thick, and the
 * decided requirement E2 "Fachboden mindestens 18 mm", which points at the shelf — in a room with one wall.
 */
const card = (page: Page) => page.getByTestId('proposal-card')
const v = (value: number, status = 'measured') => ({ value, status })
const WALL = { id: 'wand', kind: 'wall', name: 'Rückwand', position: { x: v(0), y: v(0), z: v(-100) }, width: { value: 3000, status: 'estimated', source: 'Skizze' }, height: v(2500), depth: v(100), facing: '+z' }

async function start(page: Page): Promise<void> {
  await page.addInitScript(() => { try { localStorage.removeItem('abrichten-chat-history'); localStorage.removeItem('abrichten-settings') } catch { /* */ } })
  await startWithEntries(page, JSON.stringify(entries(), null, 2))
  await page.waitForFunction(() => (window as any).__assistant && (window as any).__designStore.getState().status === 'loaded')
  // the room's one wall, through the store's own action (one undo step): the window keeps holding its project file
  expect(await page.evaluate((wall) => window.__projectStore.getState().setRoomElement(wall), WALL)).toBe('wand')
}

test('what the person measured becomes a proposal for its place: a value of the room, a part\'s measured size, an entry', async ({ page }) => {
  await start(page)
  const wording = 'Die Rückwand ist 2412 mm breit, eben nachgemessen.'
  await standIn(page, [
    { toolCalls: [{ name: 'propose_measurement', input: { wording, mm: 2412, room: { element_id: 'wand', value: 'width' } } }] },
    { text: 'Als gemessener Raumwert vorgeschlagen.' }
  ])
  const chat = await openChat(page)
  await say(page, wording)
  await expect(chat.getByTestId('chat-answer')).toHaveCount(2)

  // a value of the room: nothing has changed; the card says where it would go and whose word it is
  expect((await projectOf(page)).room.elements[0].width).toEqual({ value: 3000, status: 'estimated', source: 'Skizze' })
  await expect(card(page)).toHaveAttribute('data-kind', 'design')
  await expect(card(page).getByTestId('proposal-title')).toHaveText('Gemessener Raumwert: Rückwand')
  await expect(card(page).getByTestId('proposal-note')).toHaveText(`Als gemessener Wert des Raums, mit dir als Quelle („${wording}“). Der Wert davor bleibt in der Geschichte des Werts.`)
  await card(page).getByTestId('proposal-accept').click()
  await expect(card(page)).toHaveCount(0)
  const width = (await projectOf(page)).room.elements[0].width
  expect([width.value, width.status]).toEqual([2412, 'measured'])
  expect(width.source).toMatch(new RegExp(`^von der Person im Gespräch mit dem Assistenten genannt am \\d{4}-\\d{2}-\\d{2}: „${wording}“$`))
  expect(width.history).toEqual([{ value: 3000, status: 'estimated', source: 'Skizze' }])
  expect((await undoState(page)).past).toBe(2)

  // a part's size as measured after machining: a record beside the design; the part keeps its size
  const sized = await tool(page, 'propose_measurement', { wording: 'Der Fachboden ist 563,5 mm breit geworden.', mm: 563.5, part: { part_id: 'fb', size: 'width' } })
  expect(sized.ok, sized.text).toBe(true)
  await expect(card(page).getByTestId('proposal-title')).toHaveText(/^Gemessenes Maß: Regal \d+ Fachboden$/)
  await card(page).getByTestId('proposal-accept').click()
  await expect(card(page)).toHaveCount(0)
  const now = await projectOf(page)
  expect(now.measured).toEqual({ fb: { width: 563.5 } })
  expect(now.assemblies[0].boards.find((b: any) => b.id === 'fb').width).toBe(564)

  // what the model has no place for: an entry with the person's own words, proposed, by the assistant
  const gap = 'Die Fuge an der Wand ist 9 mm.'
  const noted = await tool(page, 'propose_measurement', { wording: gap, part_ids: ['sl'] })
  expect(noted.ok, noted.text).toBe(true)
  await expect(card(page)).toHaveAttribute('data-kind', 'entries')
  await expect(card(page).getByTestId('proposal-entry')).toContainText('Messung · vorgeschlagen · neu')
  await expect(card(page).getByTestId('proposal-entry')).toContainText(gap)
  await card(page).getByTestId('proposal-accept').click()
  await expect(card(page)).toHaveCount(0)
  const e6 = (await designFile(page)).entries.find((e: any) => e.id === 'E6')
  expect([e6.kind, e6.status, e6.statement, e6.wording, e6.known]).toEqual(['measurement', 'proposed', gap, gap, 'measured'])
  expect(e6.provenance).toMatchObject({ source: 'von der Person im Gespräch mit dem Assistenten genannt', sourceKind: 'site', agent: 'ai', via: 'window' })
  expect((await designFile(page)).entries.slice(0, 5)).toEqual(entries().entries)
})

test('an option is a variant: a copy that does not count, changed; the card compares it with the original by what the checks say', async ({ page }) => {
  await start(page)
  // a key dimension the option would move: the clear height above the shelf, 334 mm with 1 mm either way
  expect(await page.evaluate(() => window.__projectStore.getState().setKeyDimension({ id: 'kd-hoehe', name: 'Lichte Höhe über dem Fachboden', a: { boardId: 'fb', face: '+y' }, b: { boardId: 'sl', face: '+y' }, target: 334, minus: 1, plus: 1 }))).toBe('kd-hoehe')
  const before = projectFileContent(await projectOf(page))
  await standIn(page, [
    { toolCalls: [{ name: 'propose_variant', input: { title: 'Fachboden 19 mm', assembly_id: 'regal', name: 'Regal mit dickerem Boden', changes: [{ action: 'updateBoard', args: ['regal', 'fb', { height: 19 }] }] } }] },
    { text: 'Als Variante vorgeschlagen, mit dem Vergleich an der Karte.' }
  ])
  const chat = await openChat(page)
  await say(page, 'Probier den Fachboden 19 mm dick.')
  await expect(chat.getByTestId('chat-answer')).toHaveCount(2)
  expect(projectFileContent(await projectOf(page))).toBe(before)

  // the card: three copies in an assembly that does not count, and the comparison as its effect
  await expect(card(page).getByTestId('proposal-title')).toHaveText('Fachboden 19 mm')
  const parts = card(page).getByTestId('proposal-part')
  await expect(parts).toHaveCount(3)
  expect(await parts.evaluateAll((all) => all.map((li) => li.getAttribute('data-what')))).toEqual(['added', 'added', 'added'])
  await expect(card(page).getByTestId('proposal-note').filter({ hasText: 'ist eine Kopie von „Regal“, die nicht zählt' }))
    .toContainText('Die Wirkung unten ist der Vergleich: was die Prüfungen sagten, wenn die Variante statt „Regal“ zählte.')
  // the thicker shelf would take 3 mm of the clear height: the key dimension is read on the copies, where the
  // original's stand, and would be out of its limits — said before anything of the design changes
  await expect(card(page).getByTestId('proposal-effect')).toHaveAttribute('data-state', 'done', { timeout: 30_000 })
  await expect(card(page).getByTestId('proposal-effect')).toHaveAttribute('data-key-dims', '1')
  const moved = card(page).getByTestId('proposal-key-dims').locator('li')
  await expect(moved).toHaveAttribute('data-state-before', 'ok')
  await expect(moved).toHaveAttribute('data-state-after', 'out')
  await expect(moved).toContainText('Lichte Höhe über dem Fachboden')
  await expect(moved).toContainText('331')

  // accepted: the variant is there, unticked; the parts that count are the ones that did, unchanged
  await card(page).getByTestId('proposal-accept').click()
  await expect(card(page)).toHaveCount(0)
  const now = await projectOf(page)
  expect(now.assemblies.map((a: any) => [a.name, a.visible])).toEqual([['Regal', true], ['Regal mit dickerem Boden', false]])
  expect(now.assemblies[0].boards.find((b: any) => b.id === 'fb').height).toBe(16)
  const variant = now.assemblies[1]
  expect(variant.boards.map((b: any) => [b.name, b.height])).toEqual([['Seite links', 700], ['Seite rechts', 700], ['Fachboden', 19]])
  expect((await undoState(page)).past).toBe(3)
  // the key dimension still names the parts that count, and holds: nothing that counts has changed
  expect(now.keyDimensions[0].a.boardId).toBe('fb')

  // the two options compared again, by the checks; nothing is chosen
  const compared = await tool(page, 'compare_options', { counting: [variant.id] })
  expect(compared.ok, compared.text).toBe(true)
  expect(compared.text).toContain('option A: Regal (the model as it is)\noption B: Regal mit dickerem Boden')
  expect(compared.text).toContain('Regal mit dickerem Boden is read in place of Regal')
  expect(compared.text).toContain('- key dimensions that would move (1):')
  expect(compared.text).toMatch(/now .*Lichte Höhe über dem Fachboden.*331/)
  expect((await projectOf(page)).assemblies.map((a: any) => a.visible)).toEqual([true, false])
})

test('a proposal that changes a part a decision in force points at says so and names the entry', async ({ page }) => {
  await start(page)
  const told = await tool(page, 'propose_changes', { title: 'Fachboden schmaler', actions: [{ action: 'updateBoard', args: ['regal', 'fb', { depth: 260 }] }] })
  expect(told.ok, told.text).toBe(true)
  // E2 is decided and points at the shelf; E1 and E5 are proposals, E4 is superseded: none of them is in force
  const note = 'Der Vorschlag ändert Teile, auf die geltende Einträge zeigen: E2 („Fachboden mindestens 18 mm“). Geht er gegen einen davon, löst nur du ihn ab.'
  await expect(card(page).getByTestId('proposal-note')).toHaveText(note)
  expect(told.text).toContain(note)
  await card(page).getByTestId('proposal-discard').click()
  // a change of a part no entry in force points at says nothing
  const other = await tool(page, 'propose_changes', { title: 'Seite höher', actions: [{ action: 'updateBoard', args: ['regal', 'sr', { height: 710 }] }] })
  expect(other.ok, other.text).toBe(true)
  await expect(card(page).getByTestId('proposal-note')).toHaveCount(0)
})
