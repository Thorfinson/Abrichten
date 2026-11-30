import { test, expect, type Page } from '@playwright/test'
import { designFile, entries, startWithEntries } from './design-fixture'
import { accept, tool } from './assistant-fixture'

/**
 * Entries by the assistant (spec 11 parts 3 and 6, acceptance criteria 7 and 8): what it proposes is written only when
 * the person accepts it, as proposed, by an AI, and reads "entered by the assistant, not confirmed in the window"
 * until a person confirms it there — which no tool can. No tool sets an entry to decided, supersedes, confirms or
 * releases: a call that tries is refused in the sentence a script is given. The main process is stood in for by the
 * design fixture's fake, which holds one entries file beside one project file. Invented data: "Musterregal".
 */
const panel = (page: Page) => page.getByRole('dialog', { name: 'Entwurfseinträge' })
const entry = (page: Page, id: string) => panel(page).getByTestId('design-entry').and(page.locator(`[data-id="${id}"]`))
const writes = (page: Page): Promise<{ expected: string | null; content: string }[]> => page.evaluate(() => (window as any).__designFake.writes)
const measurement = { kind: 'measurement', statement: 'Die Fuge an der Wand ist 9 mm.', known: 'measured', provenance: { source: 'im Gespräch gesagt', sourceKind: 'site' }, links: [{ kind: 'part', id: 'sl' }] }

test('an entry the assistant proposes is written when the person accepts it, and reads "not confirmed" until a person confirms it', async ({ page }) => {
  const original = JSON.stringify(entries(), null, 2)
  await startWithEntries(page, original)
  await page.waitForFunction(() => (window as any).__assistant && (window as any).__designStore.getState().status === 'loaded')
  const told = await tool(page, 'propose_entries', { title: 'Gemessene Fuge festhalten', actions: [{ action: 'addEntry', args: [measurement] }] })
  expect(told.ok, told.text).toBe(true)
  expect(told.text).toContain('is made and NOT written')

  // nothing is written by a proposal; the card says what would be written
  expect(await writes(page)).toHaveLength(0)
  const card = page.getByTestId('proposal-card')
  await expect(card).toHaveAttribute('data-kind', 'entries')
  await expect(card.getByTestId('proposal-title')).toHaveText('Gemessene Fuge festhalten')
  await expect(card.getByTestId('proposal-entry')).toHaveCount(1)
  await expect(card.getByTestId('proposal-entry')).toContainText('E6')
  await expect(card.getByTestId('proposal-entry')).toContainText('Messung · vorgeschlagen · neu')
  await expect(card.getByTestId('proposal-entry')).toContainText('Die Fuge an der Wand ist 9 mm.')
  await expect(card.getByTestId('proposal-entry')).toContainText('verweist auf: Regal 1 Seite links')
  await expect(card.getByTestId('proposal-not-yet')).toContainText('im Fenster nicht bestätigt, bis du sie im Eintragsfenster bestätigst')

  // the person accepts: one write, over the version the proposal was made for
  await card.getByTestId('proposal-accept').click()
  await expect(card).toHaveCount(0)
  await expect(page.getByTestId('app-toast')).toContainText('1 Eintrag geschrieben: vorgeschlagen, von einer KI, im Fenster nicht bestätigt.')
  const w = await writes(page)
  expect(w).toHaveLength(1)
  expect(w[0].expected).toBe(original)
  const e6 = (await designFile(page)).entries.find((e: any) => e.id === 'E6')
  expect(e6.status).toBe('proposed')
  expect(e6.provenance).toMatchObject({ agent: 'ai', via: 'window', source: 'im Gespräch gesagt', sourceKind: 'site' })
  expect(e6.history.map((h: any) => [h.status, h.agent])).toEqual([['proposed', 'ai']])
  expect(e6.entered).toMatchObject({ agent: 'ai', via: 'window' })
  expect(e6.checked).toBeUndefined()
  expect(e6.confirmedInWindow).toBeUndefined()
  // every other entry of the file is as it was
  expect((await designFile(page)).entries.slice(0, 5)).toEqual(entries().entries)

  // the entries panel says through which door it came, and offers the one thing only a person does
  await page.getByTestId('hud-design').click()
  await expect(entry(page, 'E6')).toHaveAttribute('data-status', 'proposed')
  await entry(page, 'E6').getByTestId('design-entry-row').click()
  const door = entry(page, 'E6').getByTestId('design-door')
  await expect(door).toHaveAttribute('data-door', 'assistant')
  await expect(door).toContainText('Vom Assistenten eingetragen, im Fenster nicht bestätigt')
  await expect(entry(page, 'E6').getByTestId('design-provenance')).toContainText('(KI)')
  await door.getByTestId('design-confirm-in-window').click()
  await expect(door).toHaveAttribute('data-door', 'confirmed')
  await expect(door).toContainText('Vom Assistenten eingetragen, im Fenster bestätigt')
  const confirmed = (await designFile(page)).entries.find((e: any) => e.id === 'E6')
  expect(confirmed.confirmedInWindow).toMatchObject({ agent: 'person', via: 'window' })
  expect(confirmed.status).toBe('proposed')
})

test('no tool decides, supersedes, confirms or releases; a proposal made before the entries changed is not written', async ({ page }) => {
  const original = JSON.stringify(entries(), null, 2)
  await startWithEntries(page, original)
  await page.waitForFunction(() => (window as any).__assistant && (window as any).__designStore.getState().status === 'loaded')
  const refused = async (actions: unknown[]): Promise<string> => {
    const told = await tool(page, 'propose_entries', { title: 'x', actions })
    expect(told.ok, JSON.stringify(actions)).toBe(false)
    expect(told.proposalId).toBeUndefined()
    return told.text
  }
  // the sentence a script is given
  expect(await refused([{ action: 'confirmInWindow', args: ['E1'] }])).toContain('Bestätigt wird nur im Fenster, von einer Person; ein Skript kann das nicht (E1).')
  expect(await refused([{ action: 'addBundle', args: [{ title: 'Seiten', entries: ['E1'] }] }, { action: 'releaseBundle', args: ['B1'] }])).toContain('Ein Bündel gibt nur eine Person frei (B1).')
  // and the assistant's own, where a script may
  expect(await refused([{ action: 'setStatus', args: ['E1', 'decided'] }])).toContain('Den Status eines Eintrags setzt eine Person: Der Assistent schlägt vor, er entscheidet nichts und löst keine Entscheidung ab (E1).')
  expect(await refused([{ action: 'supersede', args: ['E5', 'E2'] }])).toContain('Den Status eines Eintrags setzt eine Person')
  expect(await refused([{ action: 'confirm', args: ['E1'] }])).toContain('„Gegen das Modell geprüft“ sagt eine Person, nicht der Assistent (E1).')
  expect(await refused([{ action: 'addEntry', args: [{ ...measurement, status: 'decided' }] }])).toContain('Der Assistent trägt nur Vorschläge ein')
  expect(await refused([{ action: 'updateEntry', args: ['E2', { statement: 'Fachboden mindestens 16 mm' }] }])).toContain('Der Assistent ändert nur vorgeschlagene Einträge; E2 ist entschieden')
  await expect(page.getByTestId('proposal-card')).toHaveCount(0)
  expect(await writes(page)).toHaveLength(0)
  expect(JSON.stringify(await designFile(page), null, 2)).toBe(original)

  // a proposed entry it may change: proposed, then the file changes outside before the person decides
  const told = await tool(page, 'propose_entries', { title: 'Wortlaut', actions: [{ action: 'updateEntry', args: ['E1', { reason: 'Wie die übrigen Korpusse.' }] }] })
  expect(told.ok, told.text).toBe(true)
  const card = page.getByTestId('proposal-card')
  await expect(card.getByTestId('proposal-entry')).toContainText('geändert')
  const changed = entries()
  changed.entries[1] = { ...changed.entries[1], statement: 'Fachboden mindestens 19 mm' }
  await page.evaluate((c) => { (window as any).__designFake.content = c; window.dispatchEvent(new Event('focus')) }, JSON.stringify(changed, null, 2))
  await expect(card).toHaveAttribute('data-stale', 'true')
  await expect(card.getByTestId('proposal-stale')).toContainText('Das Modell oder die Einträge haben sich geändert, seit dieser Vorschlag gemacht wurde')
  await expect(card.getByTestId('proposal-accept')).toBeDisabled()
  expect(await accept(page, told.proposalId!)).toEqual({ ok: false, stale: true, text: 'Das Modell oder die Einträge haben sich geändert, seit dieser Vorschlag gemacht wurde. Er wird nicht geschrieben: Lass ihn neu machen.' })
  expect(await writes(page)).toHaveLength(0)
  expect((await designFile(page)).entries[0].reason).toBeUndefined()
})
