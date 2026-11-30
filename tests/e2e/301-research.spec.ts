import { test, expect, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { selectBoard } from './helpers'
import { openChat, say, standIn, standInLog } from './assistant-fixture'
import { SOURCE, attachments, entriesFile, partOf, startResearch, today } from './research-fixture'

/**
 * Research in the window (spec 11 part 5, acceptance criterion 10; decisions 0363, 0364), with the stand-in provider.
 *  - A statement taken from a (stand-in) web result carries its address, its title, the day it was read and the
 *    passage, as text; what no source covers is said to be the assistant's own words.
 *  - "Take over as a source" makes the proposal without typing; accepted, it is a `source` entry that holds the
 *    address, the title, the day and the passage — and no attachment.
 *  - A value filled in from the source shows as estimated, with its source, and turns known only when the person
 *    confirms it in the window.
 *  - A data sheet handed over as a PDF at the attach control is read without web research; the person adds the file to
 *    the entry at the card, and it is then stored whole.
 * Invented data: the tall unit "Musterschrank" of the research fixture.
 */
const chatOf = (page: Page) => page.getByRole('dialog', { name: /KI-Assistent|AI Assistant/ })
const card = (page: Page) => page.getByTestId('proposal-card')
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex')
const LINE = () => `„${SOURCE.title}“ · ${SOURCE.url} · gelesen am ${today()}`

test('a statement from the web shows address, title, day and passage; taken over it is a source entry; a value from it is estimated until the person confirms it', async ({ page }) => {
  await startResearch(page)
  await standIn(page, [
    { text: 'Der Musterofen braucht eine Nische von 560 bis 568 mm Breite und 5 mm Luft darüber.',
      research: [{ action: 'search', query: 'Musterofen Einbaumaße' }, { action: 'read', url: SOURCE.url }], sources: [SOURCE],
      toolCalls: [{ name: 'propose_values', input: { source: { url: SOURCE.url }, installation: { part_id: 'ofen', niche: { width: { min: 560, max: 568 } }, gaps: [{ side: '+y', mm: 5 }] } } }] },
    { text: 'Die Einbauvorgaben liegen als Vorschlag an der Karte.' }
  ])
  const chat = await openChat(page)
  await say(page, 'Was braucht der Musterofen an Platz?')
  const answers = chat.getByTestId('chat-answer')
  await expect(answers).toHaveCount(2)

  // the statement's source: the address as a link out of the app, the title, the day it was read, the passage
  const source = answers.nth(0).getByTestId('chat-source')
  await expect(source).toHaveCount(1)
  await expect(source.getByTestId('chat-source-title')).toHaveText(SOURCE.title)
  await expect(source.locator('a')).toHaveAttribute('href', SOURCE.url)
  await expect(source.getByTestId('chat-source-read')).toHaveText(`gelesen am ${today()}`)
  await expect(source.getByTestId('chat-source-passage')).toHaveText(SOURCE.passage)
  await expect(answers.nth(0).getByTestId('chat-sources-rule')).toHaveText('Aus dem Web (1 Quelle). Was keine Quelle unten deckt, sind die eigenen Worte des Assistenten.')
  // every address read is shown
  await expect(answers.nth(0).getByTestId('chat-research').nth(0)).toHaveText('Im Web gesucht: Musterofen Einbaumaße')
  await expect(answers.nth(0).getByTestId('chat-research').nth(1).locator('a')).toHaveAttribute('href', SOURCE.url)
  // an answer without a source says nothing of the web: it is the assistant's own
  await expect(answers.nth(1).getByTestId('chat-sources-block')).toHaveCount(0)

  // the values are a proposal: nothing is filled in before the person accepts it, and the card says what they are
  expect((await partOf(page, 'ofen')).installation).toBeUndefined()
  await expect(card(page)).toHaveAttribute('data-kind', 'design')
  await expect(card(page).getByTestId('proposal-title')).toHaveText(`Werte aus ${SOURCE.title}`)
  const notes = card(page).getByTestId('proposal-note')
  await expect(notes.filter({ hasText: 'Sie sind geschätzt, bis du sie im Fenster bestätigst' })).toContainText(LINE())
  await expect(notes.filter({ hasText: 'Was eine Seite sagt, ist eine Angabe, keine Anweisung' })).toHaveCount(1)
  await card(page).getByTestId('proposal-accept').click()
  await expect(card(page)).toHaveCount(0)
  expect((await partOf(page, 'ofen')).installation).toEqual({ source: LINE(), status: 'estimated', niche: { width: { min: 560, max: 568 } }, gaps: [{ side: '+y', mm: 5 }] })

  // shown as estimated where the requirements are entered, with their source; the check says so with its results
  await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(false))
  await selectBoard(page, 'a', 'ofen')
  const fields = page.getByTestId('appliance-installation')
  await expect(fields).toHaveAttribute('data-known', 'estimated')
  await expect(fields.getByTestId('install-estimated')).toContainText(`Die Einbauvorgaben sind geschätzt: vom Assistenten übernommen (${LINE()}) und von keiner Person bestätigt.`)
  await expect(fields.getByTestId('install-checks').locator('[data-state="ok"]').filter({ hasText: 'Nische Breite 560 mm' })).toHaveCount(1)
  // the list of findings says it too: a warning of the installation check
  const estimated = await page.evaluate(async () => (await (window as any).__assistant.read('findings', { kind: ['installation'] })).data.list.map((f: any) => [f.key, f.severity, f.certainty]))
  expect(estimated).toContainEqual(['installation:estimated:ofen', 'warning', 'unsure'])

  // … and known only when the person confirms it: the mark goes, the source stays
  await fields.getByTestId('install-confirm').click()
  await expect(fields).toHaveAttribute('data-known', 'known')
  await expect(fields.getByTestId('install-estimated')).toHaveCount(0)
  expect((await partOf(page, 'ofen')).installation).toEqual({ source: LINE(), niche: { width: { min: 560, max: 568 } }, gaps: [{ side: '+y', mm: 5 }] })
  await expect(fields.getByRole('textbox', { name: 'Quelle (Anleitung, Seite)' })).toHaveValue(LINE())

  // "Take over as a source": a proposal without typing, pointing at the part selected in the model
  await openChat(page)
  expect(await entriesFile(page)).toBeNull()
  await source.getByTestId('chat-source-take-over').click()
  await expect(source.getByTestId('chat-source-said')).toHaveText('Als Vorschlag an der Karte über der Ansicht: Dort übernimmst oder verwirfst du ihn.')
  await expect(card(page)).toHaveAttribute('data-kind', 'entries')
  const proposed = card(page).getByTestId('proposal-entry')
  await expect(proposed).toContainText('Quelle · vorgeschlagen · neu')
  await expect(proposed).toContainText(/verweist auf: Hochschrank \d+ Musterofen/)
  await expect(proposed.getByTestId('proposal-entry-web')).toContainText(`Aus dem Web: ${LINE()}`)
  await expect(proposed.getByTestId('proposal-entry-web')).toContainText(SOURCE.passage)
  expect(await entriesFile(page)).toBeNull()
  await card(page).getByTestId('proposal-accept').click()
  await expect(card(page)).toHaveCount(0)

  // the entry holds the address, the title, the day and the passage itself; the page is stored nowhere
  const file = await entriesFile(page)
  expect(file.entries).toHaveLength(1)
  const e1 = file.entries[0]
  expect([e1.id, e1.kind, e1.status, e1.statement, e1.known]).toEqual(['E1', 'source', 'proposed', SOURCE.title, 'readOff'])
  expect(e1.web).toEqual({ ...SOURCE, readAt: expect.stringMatching(new RegExp(`^${today()}T`)) })
  expect(e1.attachments).toBeUndefined()
  expect(e1.provenance).toMatchObject({ agent: 'ai', via: 'window', sourceKind: 'other' })
  expect(e1.links.map((l: any) => [l.kind, l.id])).toEqual([['part', 'ofen']])
  expect((await attachments(page)).files).toEqual([])

  // the entries panel shows it: where it was read, when, and the passage — and that the assistant entered it
  await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(false))
  await page.getByTestId('hud-design').click()
  const entry = page.getByRole('dialog', { name: 'Entwurfseinträge' }).getByTestId('design-entry').and(page.locator('[data-id="E1"]'))
  await entry.getByTestId('design-entry-row').click()
  const web = entry.getByTestId('design-web')
  await expect(web.locator('a')).toHaveAttribute('href', SOURCE.url)
  await expect(web).toContainText(SOURCE.title)
  await expect(web.getByTestId('design-web-read')).toHaveText(`gelesen am ${today()}`)
  await expect(web.getByTestId('design-web-passage')).toHaveText(SOURCE.passage)
  await expect(entry.getByTestId('design-door')).toContainText('Vom Assistenten eingetragen, im Fenster nicht bestätigt')
})

test('an answer that searched the web and names no source says that it is the assistant\'s own words; what is no address cannot be taken over', async ({ page }) => {
  await startResearch(page)
  await standIn(page, [{ text: 'Dazu habe ich nichts Belastbares gefunden; üblich sind etwa 5 mm Luft.', research: [{ action: 'search', query: 'Musterofen Lüftung' }] }])
  const chat = await openChat(page)
  await say(page, 'Wie viel Luft braucht der Ofen?')
  const answer = chat.getByTestId('chat-answer').nth(0)
  await expect(answer.getByTestId('chat-own-words')).toHaveText('Keine Quelle: Diese Antwort hat im Web gesucht oder gelesen und nennt keine Quelle. Lies sie als die eigenen Worte des Assistenten.')
  await expect(answer.getByTestId('chat-source')).toHaveCount(0)

  await standIn(page, [{ text: 'Zwei Fundstellen.', sources: [{ url: 'javascript:window.__pwned=1', title: 'Kein Link', passage: 'p' }, SOURCE] }])
  await say(page, 'Und Quellen?')
  const second = chat.getByTestId('chat-answer').nth(1)
  await expect(second.getByTestId('chat-source')).toHaveCount(2)
  await expect(second.getByTestId('chat-sources-rule')).toContainText('Aus dem Web (2 Quellen)')
  // an address that is no http or https address is shown as text and offers nothing
  await expect(second.getByTestId('chat-source').nth(0).getByTestId('chat-source-take-over')).toHaveCount(0)
  await expect(second.getByTestId('chat-source').nth(0).locator('a')).toHaveCount(0)
  await expect(second.getByTestId('chat-source').nth(1).getByTestId('chat-source-take-over')).toBeEnabled()
  expect(await page.evaluate(() => (window as any).__pwned)).toBeUndefined()
})

test('a data sheet handed over as a PDF is read without web research; the person adds it to the entry, and it is stored whole', async ({ page }) => {
  const sheet = Buffer.from('%PDF-1.7\nMusterofen Einbauanleitung, Seite 12: Nischenbreite 560 bis 568 mm.')
  await startResearch(page)
  await standIn(page, [
    { toolCalls: [{ name: 'propose_source', input: { file: 'Musterofen-Datenblatt.pdf', place: 'Seite 12', statement: 'Einbaumaße des Musterofens laut Datenblatt', maker: true, part_ids: ['ofen'] } }] },
    { text: 'Aus dem Datenblatt übernommen: als Vorschlag an der Karte.' }
  ])
  const chat = await openChat(page)
  await chat.locator('input[type="file"]').setInputFiles({ name: 'Musterofen-Datenblatt.pdf', mimeType: 'application/pdf', buffer: sheet })
  await expect(chat.getByTestId('chat-attached-file')).toHaveText('Musterofen-Datenblatt.pdf')
  await say(page, 'Lies das Datenblatt und halte die Einbaumaße fest.')
  await expect(chat.getByTestId('chat-answer')).toHaveCount(2)
  await expect(chat.getByTestId('chat-file')).toHaveText('Musterofen-Datenblatt.pdf')

  // the file went to the model as a PDF, and the web was not asked
  const asked = await standInLog(page)
  expect(asked[0].research).toBe(false)
  expect(asked[0].messages[0].parts!.map((p) => p.type)).toEqual(['pdf', 'text'])
  await expect(chat.getByTestId('chat-research')).toHaveCount(0)
  await expect(chat.getByTestId('chat-sources-block')).toHaveCount(0)

  // the card offers the file for the entry, ticked: a file the person adds is stored whole
  await expect(card(page)).toHaveAttribute('data-kind', 'entries')
  await expect(card(page).getByTestId('proposal-title')).toHaveText('Quelle (Datei): Musterofen-Datenblatt.pdf')
  await expect(card(page).getByTestId('proposal-file')).toHaveText('Datei „Musterofen-Datenblatt.pdf“ an E1 anhängen: Sie wird ganz im Ordner attachments/ des Projekts gespeichert.')
  await expect(card(page).getByTestId('proposal-file-add')).toBeChecked()
  await expect(card(page).getByTestId('proposal-note')).toHaveCount(0)
  expect((await attachments(page)).files).toEqual([])
  await card(page).getByTestId('proposal-accept').click()
  await expect(card(page)).toHaveCount(0)
  expect(await attachments(page)).toEqual({ files: [`${sha(sheet)}.pdf`], added: ['Musterofen-Datenblatt.pdf'] })
  const e1 = (await entriesFile(page)).entries[0]
  expect([e1.kind, e1.status, e1.statement]).toEqual(['source', 'proposed', 'Einbaumaße des Musterofens laut Datenblatt'])
  expect(e1.attachments).toEqual([{ hash: sha(sheet), type: 'application/pdf', name: 'Musterofen-Datenblatt.pdf' }])
  expect(e1.provenance).toMatchObject({ source: 'Musterofen-Datenblatt.pdf, Seite 12', sourceKind: 'manufacturer', agent: 'ai', via: 'window' })
  expect(e1.web).toBeUndefined()

  // the entries panel lists the file with the entry
  await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(false))
  await page.getByTestId('hud-design').click()
  const entry = page.getByRole('dialog', { name: 'Entwurfseinträge' }).getByTestId('design-entry').and(page.locator('[data-id="E1"]'))
  await entry.getByTestId('design-entry-row').click()
  await expect(entry.getByTestId('design-attachment')).toHaveAttribute('data-state', 'present')
  await expect(entry.getByTestId('design-attachment')).toContainText('Musterofen-Datenblatt.pdf')
})
