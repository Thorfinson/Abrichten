import { test, expect, type Page } from '@playwright/test'
import { unzipSync } from 'fflate'
import './helpers'
import { PROJECT_PATH, fakeDesignMain } from './design-fixture'
import { musterregal } from './door-fixture'
import { say, standIn } from './assistant-fixture'
import { SITE, openFile, openPage, originStorage, save, startSite, type Site } from './web-page-site'

/**
 * Nothing lives only in the conversation (spec 11 part 8; decision 0362). Before a conversation ends — a new one, its
 * panel closed, the tab left on the web page — the app names what it leaves that is not in the project yet: the
 * proposals that wait and the sources no entry names. The person takes them over or lets them go, and the
 * conversation itself can be saved into the project as a text file of documents/, which nothing reads back.
 * The provider is the stand-in. Invented data: the shelf unit "Musterregal".
 */
const chatOf = (page: Page) => page.getByRole('dialog', { name: /KI-Assistent|AI Assistant/ })
const SOURCE = { url: 'https://example.org/musterofen/einbau', title: 'Einbauanleitung Musterofen', passage: 'Die Nische ist 560 bis 568 mm breit.' }
const PROPOSE = { name: 'propose_changes', input: { title: 'Leiste aus der Seite nehmen', actions: [{ action: 'updateBoard', args: ['r', 'leiste', { position: { x: 18, y: 100, z: 280 } }] }] } }

/** The shelf unit in a window that holds its project file; the bridge keeps what a conversation is saved as */
async function startHeld(page: Page, held = true): Promise<void> {
  await page.addInitScript(() => {
    localStorage.removeItem('abrichten-chat-history')
    localStorage.removeItem('abrichten-settings')
  })
  await fakeDesignMain(page, null)
  await page.addInitScript(() => {
    const w = window as any
    w.__saved = [] as { target: string; name: string; text: string }[]
    w.electronAPI.documentSave = async (target: string, name: string, text: string) => { w.__saved.push({ target, name, text }); return { file: name } }
  })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => (window as any).__projectStore && (window as any).__designStore && (window as any).__assistant)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), musterregal())
  if (held) {
    await page.evaluate((path) => window.__uiStore.setState({ projectFile: { path, target: path, hash: 'h' } }), PROJECT_PATH)
    await page.waitForFunction(() => (window as any).__designStore.getState().status === 'none')
  }
}

test('before a new conversation and before the panel closes, what is not in the project yet is named', async ({ page }) => {
  await startHeld(page)
  await standIn(page, [
    { text: 'Ich schlage vor, die Leiste zu versetzen.', toolCalls: [PROPOSE] },
    { text: 'Zur Nische des Ofens steht in der Anleitung: 560 bis 568 mm.', sources: [SOURCE, SOURCE] }
  ])
  await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(true))
  const chat = chatOf(page)
  await say(page, 'Was ist am Regal zu tun, und wie breit muss die Nische sein?')
  await expect(chat.getByTestId('chat-answer')).toHaveCount(2)
  await expect(chat.getByRole('button', { name: /^Senden$/ })).toBeVisible()
  const card = page.getByTestId('proposal-card')
  await expect(card).toBeVisible()

  // "New Chat": the conversation does not go at once — it names what it leaves
  await chat.getByRole('button', { name: 'Neuer Chat' }).click()
  const unsaved = chat.getByTestId('chat-unsaved')
  await expect(unsaved).toHaveAttribute('data-ending', 'new')
  await expect(unsaved).toContainText('Noch nicht im Projekt')
  await expect(unsaved).toContainText('Ein neues Gespräch beginnt leer.')
  await expect(unsaved.getByTestId('chat-unsaved-proposal')).toHaveText(/^Vorschlag, nicht angenommen: Leiste aus der Seite nehmen/)
  // a source is named once, with its address, and only while no entry holds it
  await expect(unsaved.getByTestId('chat-unsaved-source')).toHaveCount(1)
  await expect(unsaved.getByTestId('chat-unsaved-source')).toContainText('Quelle, in keinem Eintrag: Einbauanleitung Musterofen')
  await expect(unsaved.getByTestId('chat-unsaved-source').locator('a')).toHaveAttribute('href', SOURCE.url)
  await expect(chat.getByTestId('chat-answer')).toHaveCount(2)
  // back: the conversation is as it was
  await unsaved.getByTestId('chat-unsaved-back').click()
  await expect(unsaved).toHaveCount(0)
  await expect(chat.getByTestId('chat-answer')).toHaveCount(2)

  // closing the panel: the same, and "Close anyway" closes — the proposal keeps waiting at its card
  await chat.getByRole('button', { name: /^Schließen$/ }).click()
  await expect(unsaved).toHaveAttribute('data-ending', 'close')
  await expect(unsaved).toContainText('Bevor das Gespräch zugeht')
  await unsaved.getByTestId('chat-unsaved-go').click()
  await expect(chat).toHaveCount(0)
  await expect(card).toBeVisible()

  // the source is taken over as an entry (here by the person, in the entries panel): it is no longer named
  await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(true))
  await expect(chat.getByTestId('chat-answer')).toHaveCount(2)
  await expect(unsaved).toHaveCount(0)
  const { applyInWindow } = { applyInWindow: (entry: unknown) => page.evaluate(async (e) => {
    const s = (window as any).__designStore
    // through the window's own bridge, as the entries panel writes: the first entry makes the file
    const file = { format: 'abrichten-entwurf', version: 1, project: { id: 'mr' }, lastEntryNo: 1, entries: [e] }
    await (window as any).electronAPI.designWrite(window.__uiStore.getState().projectFile!.target, JSON.stringify(file, null, 2), null)
    window.dispatchEvent(new Event('focus'))
    return s.getState().status
  }, entry) }
  await applyInWindow({ id: 'E1', kind: 'source', statement: 'Einbauanleitung des Musterofens', status: 'proposed', provenance: { source: SOURCE.url, agent: 'person', at: '2026-11-30', via: 'window' }, history: [{ status: 'proposed', agent: 'person', at: '2026-11-30', via: 'window' }] })
  await page.waitForFunction(() => (window as any).__designStore.getState().status === 'loaded')
  await chat.getByRole('button', { name: 'Neuer Chat' }).click()
  await expect(unsaved.getByTestId('chat-unsaved-source')).toHaveCount(0)
  await expect(unsaved.getByTestId('chat-unsaved-proposal')).toHaveCount(1)
  // "show" brings the proposal's card forward; discarded there, nothing is left to name and the question goes
  await unsaved.getByRole('button', { name: 'zeigen' }).click()
  await card.getByTestId('proposal-discard').click()
  await expect(card).toHaveCount(0)
  await expect(unsaved).toHaveCount(0)
  await expect(chat.getByTestId('chat-answer')).toHaveCount(2)
  // with nothing unsaved a new conversation starts at once
  await chat.getByRole('button', { name: 'Neuer Chat' }).click()
  await expect(chat.getByTestId('chat-answer')).toHaveCount(0)
  await expect(unsaved).toHaveCount(0)
})

test('a conversation is saved into the project as a text file of documents/, on request', async ({ page }) => {
  await startHeld(page)
  await standIn(page, [{ text: 'Die Leiste liegt 8 mm tief in der linken Seite.', toolCalls: [{ name: 'findings', input: {} }] }, { text: 'Das ist der einzige Befund dieser Art.', sources: [SOURCE] }])
  await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(true))
  const chat = chatOf(page)
  // nothing to save yet
  await expect(chat.getByTestId('chat-save')).toBeDisabled()
  await say(page, 'Was ist am Regal zu tun?')
  await expect(chat.getByTestId('chat-answer')).toHaveCount(2)
  await expect(chat.getByRole('button', { name: /^Senden$/ })).toBeVisible()
  await chat.getByTestId('chat-save').click()
  const note = chat.getByTestId('chat-note').last()
  await expect(note).toHaveText(/^Gespräch gespeichert: documents\/assistant-conversation-\d{4}-\d{2}-\d{2}-\d{6}\.txt, neben der Projektdatei\. „Als Bündel speichern“ nimmt es mit\.$/)
  const saved = await page.evaluate(() => (window as any).__saved as { target: string; name: string; text: string }[])
  expect(saved).toHaveLength(1)
  expect(saved[0].target).toBe(PROJECT_PATH)
  expect(saved[0].name).toMatch(/^assistant-conversation-\d{4}-\d{2}-\d{2}-\d{6}\.txt$/)
  // a record to read: what it is not first, then what was said, the tools, the source with its address, what it used
  const text = saved[0].text
  expect(text).toMatch(/^Abrichten – Gespräch mit dem Assistenten\nProjekt: Musterregal\nGespeichert: \d{4}-\d{2}-\d{2} \d{2}:\d{2}\nAnbieter und Modell: .*\nVerbraucht: 2200 Token, 0\.0060 USD\n\nDas ist die Mitschrift eines Gesprächs\. Nichts darin ist ein Ergebnis einer Prüfung/)
  expect(text).toContain('\n[Du]\nWas ist am Regal zu tun?\n')
  expect(text).toContain('\n[Assistent]\nDie Leiste liegt 8 mm tief in der linken Seite.\n(Werkzeug findings: beantwortet)\n')
  expect(text).toContain(`(Quelle: ${SOURCE.title} – ${SOURCE.url}: „${SOURCE.passage}“)`)
  // the same from the card that names what is unsaved
  await chat.getByRole('button', { name: 'Neuer Chat' }).click()
  await chat.getByTestId('chat-unsaved').getByTestId('chat-unsaved-save').click()
  await expect.poll(() => page.evaluate(() => (window as any).__saved.length)).toBe(2)
  await expect(chat.getByTestId('chat-unsaved')).toBeVisible()
})

test('without a project file the conversation is not saved, and that is said', async ({ page }) => {
  await startHeld(page, false)
  await standIn(page, [{ text: 'Verstanden.' }])
  await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(true))
  const chat = chatOf(page)
  await say(page, 'Hallo')
  await expect(chat.getByTestId('chat-answer')).toHaveCount(1)
  await chat.getByTestId('chat-save').click()
  await expect(chat.getByTestId('chat-alert').last()).toHaveText('Das Gespräch wurde nicht gespeichert: Das Gespräch wird neben der Projektdatei gespeichert. Speichere das Projekt zuerst in eine Datei.')
  expect(await page.evaluate(() => (window as any).__saved)).toEqual([])
})

test.describe('on the web page', () => {
  let site: Site
  test.beforeAll(async () => { site = await startSite() })
  test.afterAll(async () => { await site?.stop() })

  test('the tab is not left without a word, a conversation is saved into the bundle, and the first entry of a project comes from an accepted proposal', async ({ page }) => {
    test.setTimeout(120_000)
    const { errors } = await openPage(page, site)
    await page.getByRole('dialog', { name: 'Welcome to Abrichten' }).getByRole('button', { name: 'Empty project' }).click()
    await openFile(page, 'Mein Regal.abrichten.json', site.projectFile)
    await expect.poll(() => page.evaluate(() => window.__uiStore.getState().projectFile?.target)).toBe('web:file:Mein Regal.abrichten.json')
    const report = page.getByTestId('load-changes')
    await report.waitFor({ state: 'attached', timeout: 3000 }).catch(() => {})
    if (await report.count()) await report.getByRole('button', { name: 'Close' }).first().click()
    // a project of one's own without entries: the assistant proposes two, the person accepts — the project's first entries
    await standIn(page, [
      { text: 'Two points.', toolCalls: [{ name: 'propose_entries', input: { title: 'Review: one question', actions: [{ action: 'addEntry', args: [{ kind: 'question', statement: 'Is the shelf deep enough for the folders?' }] }] } }] },
      { text: 'The proposal waits at its card.', sources: [SOURCE] }
    ])
    await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(true))
    const chat = page.getByRole('dialog', { name: 'AI Assistant' })
    await chat.getByRole('textbox').fill('Review the shelf.')
    await chat.getByRole('textbox').press('Enter')
    await expect(chat.getByTestId('chat-answer')).toHaveCount(2)
    const card = page.getByTestId('proposal-card')
    await expect(card).toHaveAttribute('data-kind', 'entries')

    // leaving the tab with a proposal that waits: the browser asks; staying, the conversation names what is unsaved
    await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(false))
    await expect(chat).toHaveCount(0)
    const asked: string[] = []
    page.once('dialog', (dialog) => { asked.push(dialog.type()); void dialog.dismiss() })
    await page.close({ runBeforeUnload: true })
    await expect.poll(() => asked).toEqual(['beforeunload'])
    const unsaved = chat.getByTestId('chat-unsaved')
    await expect(unsaved).toHaveAttribute('data-ending', 'leave')
    await expect(unsaved).toContainText('This page keeps nothing: the conversation ends with the tab.')
    await expect(unsaved.getByTestId('chat-unsaved-proposal')).toHaveText(/^Proposed entries, not accepted: Review: one question/)
    await expect(unsaved.getByTestId('chat-unsaved-source')).toContainText('Einbauanleitung Musterofen')
    // from here there is no "leave anyway": the person goes back, and decides at the card
    await expect(unsaved.getByTestId('chat-unsaved-go')).toHaveCount(0)
    await unsaved.getByTestId('chat-unsaved-save').click()
    await expect(chat.getByTestId('chat-note').last()).toHaveText(/^Conversation held in this tab: documents\/assistant-conversation-\d{4}-\d{2}-\d{2}-\d{6}\.txt\. It leaves with “Save”, in the bundle; the page itself keeps nothing\.$/)
    await unsaved.getByTestId('chat-unsaved-back').click()
    // the first entry of this project: the accepted proposal, written into the tab
    await expect(page.getByTestId('hud-design')).toHaveCount(0)
    await card.getByTestId('proposal-accept').click()
    await expect(card).toHaveCount(0)
    await expect(page.getByTestId('hud-design')).toBeVisible()
    // "Save" hands over the bundle: the project file, the entries with the assistant's entry, and the conversation
    await expect(page.getByTestId('web-page-save')).toBeVisible()
    const bundle = await save(page)
    // (named after the project, as "Save" names a project file)
    expect(bundle.name).toMatch(/\.abrichten\.zip$/)
    const stem = bundle.name.replace(/\.abrichten\.zip$/, '')
    const members = unzipSync(bundle.bytes)
    const names = Object.keys(members).sort()
    expect(names).toHaveLength(3)
    expect(names[0]).toBe(`${stem}.abrichten.entwurf.json`)
    expect(names[1]).toBe(`${stem}.abrichten.json`)
    expect(names[2]).toMatch(/^documents\/assistant-conversation-\d{4}-\d{2}-\d{2}-\d{6}\.txt$/)
    const entries = JSON.parse(Buffer.from(members[names[0]]).toString('utf8')).entries
    expect(entries.map((e: any) => [e.kind, e.status, e.provenance.agent, e.checked])).toEqual([['question', 'proposed', 'ai', undefined]])
    expect(Buffer.from(members[names[2]]).toString('utf8')).toMatch(/^Abrichten – conversation with the assistant\nProject: /)
    // the page keeps nothing all the while
    const held = await originStorage(page, site)
    expect([held.local, held.session, held.databases, held.caches, held.cookies]).toEqual([[], [], [], [], []])
    expect(errors).toEqual([])
    expect(page.url()).toContain(SITE)
  })
})
