import { test, expect, type Page } from '@playwright/test'
import { projectFileContent } from '../../src/shared/projectFile'
import { undoState } from './helpers'
import { fakeDesignMain, PROJECT_PATH } from './design-fixture'
import { musterregal, projectOf, tool } from './door-fixture'
import { say, standIn, standInLog } from './assistant-fixture'
import { openFinding, unfoldAllChecks, unfoldCheck } from './findings-helpers'

/**
 * Check (spec 11 part 6; decision 0361). The checks stay rules: the assistant runs none and is never the source of a
 * result. It explains a finding — why the rule says so, with the numbers the check used and the parts, and what would
 * clear it —, offers a fix as a proposal, and on request reviews the plan: each point a proposed entry of the kind
 * question or finding, written as an AI's. The person reaches all of it without typing: "Ask the assistant" at a
 * finding and at a part, "Review the plan" in the conversation.
 * Nothing the assistant writes sets an entry's `checked`, and "the assistant found nothing" appears nowhere as OK.
 * The provider is the stand-in. Invented data: the shelf unit "Musterregal" of the door fixture — a rail that lies
 * 8 mm deep in the left side (a collision), a bottom that nothing holds.
 */

const chatOf = (page: Page) => page.getByRole('dialog', { name: /KI-Assistent|AI Assistant/ })
const written = (page: Page) => page.evaluate(() => (window as any).__designFake.writes as { expected: string | null; content: string }[])

/** The shelf unit in a window that holds its project file, with no entries file beside it yet (the main process stood in) */
async function startHeld(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.removeItem('abrichten-chat-history')
    localStorage.removeItem('abrichten-settings')
  })
  await fakeDesignMain(page, null)
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => (window as any).__projectStore && (window as any).__designStore && (window as any).__assistant)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), musterregal())
  await page.evaluate((path) => window.__uiStore.setState({ projectFile: { path, target: path, hash: 'h' } }), PROJECT_PATH)
  await page.waitForFunction(() => (window as any).__designFake.reads > 0 && (window as any).__designStore.getState().status === 'none')
  // the window's list of findings is worked out
  await expect(page.getByTestId('hud-findings')).not.toHaveAttribute('data-state', 'pending', { timeout: 20_000 })
}

/** What the lights of the status row and the stores say: none of it may move by what the assistant says */
const standing = (page: Page) => page.evaluate(() => {
  const light = document.querySelector('[data-testid="hud-findings"]')!
  const project = window.__projectStore.getState().project
  return {
    findings: [light.getAttribute('data-state'), light.textContent],
    released: JSON.stringify((project as any).release ?? null),
    entries: JSON.stringify((window as any).__designStore.getState().design?.entries ?? null),
    proposals: (window as any).__assistant.proposals.getState().pending.length
  }
})

test('"Ask the assistant" at a finding: it explains with the check\'s numbers and offers a fix as a proposal', async ({ page }) => {
  await startHeld(page)
  await standIn(page, [
    { text: 'Ich lese den Befund.', toolCalls: [{ name: 'explain_finding', input: { key: 'collision:leiste:links' } }] },
    { text: 'Die Leiste liegt 8 mm tief in der linken Seite. Ich schlage vor, sie 8 mm nach rechts zu setzen.',
      toolCalls: [{ name: 'propose_changes', input: { title: 'Leiste aus der Seite nehmen', actions: [{ action: 'updateBoard', args: ['r', 'leiste', { position: { x: 18, y: 100, z: 280 } }] }] } }] },
    { text: 'Der Vorschlag wartet an der Karte: Die Kollision ginge damit weg.' }
  ])
  const before = projectFileContent(await projectOf(page))
  const steps = (await undoState(page)).past
  // the entry point: at the finding's own actions, in the list of findings — no typing
  await page.getByTestId('hud-findings').click()
  const panel = page.getByTestId('findings-panel')
  await panel.getByTestId('findings-severity-all').click()
  // the list opens as its checks, and what can be done with a finding stands in its opened row (decision 0334)
  await unfoldCheck(panel, 'collision')
  const row = panel.locator('[data-testid="finding"][data-kind="collision"]')
  await openFinding(row)
  const words = (await row.getByTestId('finding-text').textContent()) ?? ''
  expect(words).toContain('8 mm')
  const ask = row.getByTestId('finding-actions').getByTestId('ask-assistant')
  await expect(ask).toHaveText('Assistenten fragen')
  await ask.click()

  // the conversation opens with the request as the person's message: the finding's sentence and its key
  const chat = chatOf(page)
  await expect(chat).toBeVisible()
  await expect(chat.getByTestId('chat-question')).toHaveText(`Erkläre mir diesen Befund: Warum sagt die Prüfung das, mit welchen Zahlen und Teilen, und was würde ihn beheben? „${words}“ (Kennung des Befunds: collision:leiste:links)`)
  await expect(chat.getByTestId('chat-answer').last().getByTestId('chat-text')).toHaveText('Der Vorschlag wartet an der Karte: Die Kollision ginge damit weg.')
  await expect(chat.getByRole('textbox')).toHaveValue('')

  // what the assistant was handed: the check's sentence, its numbers, the parts, what would clear it
  const asked = await standInLog(page)
  expect(asked).toHaveLength(3)
  const explained = (asked[1].messages as any[]).find((m) => m.role === 'tool').answers[0]
  expect(explained.ok).toBe(true)
  expect(explained.text).toContain(`what the check says: ${words}`)
  expect(explained.text).toContain('- depth of the overlap: 8 mm (its smallest side)')
  expect(explained.text).toMatch(/- overlap of .*: x 10–18, y 100–140, z 280–300 mm/)
  expect(explained.text).toContain('[id leiste] · assembly r · 200 × 40 × 20 mm')
  expect(explained.text).toContain('what would clear it:')
  expect(explained.text).toContain('where the person stands: open')

  // the fix is a proposal: on the card, with its effect on the checks, and nothing has changed
  const card = page.getByTestId('proposal-card')
  await expect(card).toBeVisible()
  await expect(card.getByTestId('proposal-title')).toHaveText('Leiste aus der Seite nehmen')
  await expect(card.getByTestId('proposal-effect')).toHaveAttribute('data-state', 'done', { timeout: 20_000 })
  await expect(card.getByTestId('proposal-gone')).toContainText('Leiste')
  expect(projectFileContent(await projectOf(page))).toBe(before)
  expect((await undoState(page)).past).toBe(steps)
  // the finding is as it was: open, not accepted, not seen — explaining it and proposing a fix decide nothing
  await expect(row).toHaveAttribute('data-state', 'open')
  expect(await written(page)).toEqual([])
  // accepted by the person, the finding goes: the checks say so, not the assistant
  await card.getByTestId('proposal-accept').click()
  await expect(card).toHaveCount(0)
  await expect(panel.locator('[data-testid="finding"][data-kind="collision"]')).toHaveCount(0, { timeout: 20_000 })
  expect((await undoState(page)).past).toBe(steps + 1)
})

test('"Ask the assistant" in a part\'s menu asks what the checks say about that part', async ({ page }) => {
  await startHeld(page)
  await standIn(page, [{ text: 'Ich sehe nach.', toolCalls: [{ name: 'explain_finding', input: { part_id: 'boden' } }] }, { text: 'Der Boden hat kein Auflager.' }])
  await page.evaluate(() => window.__uiStore.getState().setContextMenu({ x: 300, y: 300, boardId: 'boden', assemblyId: 'r' }))
  const menu = page.getByRole('menu', { name: /Bauteil|Board/ }).first()
  const item = menu.getByTestId('ask-assistant')
  await expect(item).toHaveAttribute('role', 'menuitem')
  await item.click()
  await expect(menu).toHaveCount(0)
  const chat = chatOf(page)
  await expect(chat.getByTestId('chat-question')).toHaveText('Was sagen die Prüfungen zu diesem Teil, und warum? Regal 3 Boden (Kennung des Teils: boden)')
  await expect(chat.getByTestId('chat-answer').last().getByTestId('chat-text')).toHaveText('Der Boden hat kein Auflager.')
  const told = ((await standInLog(page))[1].messages as any[]).find((m) => m.role === 'tool').answers[0]
  expect(told.ok).toBe(true)
  expect(told.text).toMatch(/^what the checks say about Regal 3 Boden \[id boden\]: \d+ findings?/)
  expect(told.text).toContain('{statics:boden}')
  // outside the design workspace the conversation is not shown: the entry point is there and says why it waits
  await page.evaluate(() => { window.__uiStore.getState().setShowChatPanel(false); window.__uiStore.getState().setWorkspace('manufacturing') })
  await page.evaluate(() => window.__uiStore.getState().setShowFindingsPanel(true))
  const list = page.getByTestId('findings-panel')
  await expect(list.getByTestId('findings-check').first()).toBeVisible({ timeout: 20_000 })
  await unfoldAllChecks(list)
  const row = list.locator('[data-testid="finding"]').first()
  await openFinding(row)
  const ask = row.getByTestId('ask-assistant')
  await expect(ask).toBeDisabled()
  await expect(ask).toHaveAttribute('title', 'Der Assistent ist im Arbeitsbereich Entwurf.')
})

test('"Review the plan": each point is a proposed entry of the kind question or finding, written as an AI\'s; nothing is marked checked', async ({ page }) => {
  await startHeld(page)
  const QUESTION = { kind: 'question', statement: 'Soll die Leiste wirklich in der Seite sitzen, oder davor?', links: [{ kind: 'part', id: 'leiste' }, { kind: 'part', id: 'links' }] }
  const FINDING = { kind: 'finding', statement: 'Auf dem Bild von vorn wirkt die Strebe schräg angesetzt, ohne Verbindung zum Regal.', links: [{ kind: 'part', id: 'strebe' }] }
  await standIn(page, [
    { text: 'Ich sehe den Plan durch.', toolCalls: [{ name: 'findings', input: {} }, { name: 'entries', input: {} }, { name: 'view_picture', input: { view: 'front' } }] },
    { toolCalls: [{ name: 'propose_entries', input: { title: 'Durchsicht: zwei Punkte', actions: [{ action: 'addEntry', args: [QUESTION] }, { action: 'addEntry', args: [FINDING] }] } }] },
    // the model overreaches in its last words: the app's own line stands beside them
    { text: 'Sonst ist alles in Ordnung, der Plan ist geprüft.' }
  ])
  const before = await standing(page)
  await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(true))
  const chat = chatOf(page)
  const review = chat.getByTestId('chat-review')
  await expect(review).toHaveText('Plan durchsehen')
  await review.click()
  // sent as the person's message, without typing
  await expect(chat.getByTestId('chat-question')).toHaveText(/^Sieh den Plan durch: gegen die geltenden Entscheidungen und Anforderungen, die Befundliste und mit Bildern aus mehreren Ansichten\./)
  await expect(chat.getByTestId('chat-answer').last().getByTestId('chat-text')).toHaveText('Sonst ist alles in Ordnung, der Plan ist geprüft.')
  // the app says itself what a review is, whatever the answer says
  await expect(chat.getByTestId('chat-note').last()).toHaveText('Die Durchsicht ist ein Blick einer KI, keine Prüfung: Sie nennt, was ihr aufgefallen ist. Was sie nicht nennt, ist damit nicht in Ordnung. Die Prüfungen der App stehen in der Befundliste.')
  // it looked with a picture, which is shown
  await expect(chat.getByTestId('chat-picture')).toHaveCount(1)

  // the points: a proposal of entries on the card, each of the kind question or finding, proposed
  const card = page.getByTestId('proposal-card')
  await expect(card).toHaveAttribute('data-kind', 'entries')
  const entries = card.getByTestId('proposal-entry')
  await expect(entries).toHaveCount(2)
  await expect(entries.nth(0)).toContainText('Frage · vorgeschlagen')
  await expect(entries.nth(1)).toContainText('Befund · vorgeschlagen')
  // nothing is written, and nothing the window shows of the checks has moved
  expect(await written(page)).toEqual([])
  expect(await standing(page)).toEqual({ ...before, proposals: 1 })

  // accepted by the person: the first entries of this project, written as an AI's, proposed, never marked checked
  await card.getByTestId('proposal-accept').click()
  await expect(card).toHaveCount(0)
  const writes = await written(page)
  expect(writes).toHaveLength(1)
  expect(writes[0].expected).toBeNull()
  const file = JSON.parse(writes[0].content)
  expect(file.entries.map((e: any) => [e.id, e.kind, e.status, e.provenance.agent])).toEqual([['E1', 'question', 'proposed', 'ai'], ['E2', 'finding', 'proposed', 'ai']])
  for (const e of file.entries) {
    expect(e.checked, 'nothing the assistant writes sets an entry\'s checked').toBeUndefined()
    expect(e.confirmedInWindow).toBeUndefined()
    expect(e.history.map((h: any) => [h.status, h.agent])).toEqual([['proposed', 'ai']])
  }
  // in the window they read as the assistant's, not confirmed, and never as OK
  await page.getByTestId('hud-design').click()
  const panel = page.getByRole('dialog', { name: 'Entwurfseinträge' })
  await expect(panel.locator('[data-testid="design-entry"]')).toHaveCount(2)
  const first = panel.locator('[data-testid="design-entry"]').first()
  await first.getByTestId('design-entry-row').click()
  await expect(first.getByTestId('design-door')).toHaveAttribute('data-door', 'assistant')
  await expect(first.getByTestId('design-door')).toContainText('Vom Assistenten eingetragen, im Fenster nicht bestätigt')
  expect(await page.getByTestId('hud-design').getAttribute('data-not-ok')).toBe('2')
  expect(await page.getByTestId('hud-design').getAttribute('data-state')).not.toBe('ok')
})

test('a review that names nothing writes nothing and shows nothing as OK; the assistant cannot mark an entry checked', async ({ page }) => {
  await startHeld(page)
  await standIn(page, [
    { text: 'Ich sehe den Plan durch.', toolCalls: [{ name: 'findings', input: {} }] },
    { text: 'Mir ist nichts aufgefallen. Alles in Ordnung.' }
  ])
  const before = await standing(page)
  const lights = async () => page.locator('[data-testid^="hud-"]').evaluateAll((all) => all.map((el) => [el.getAttribute('data-testid'), el.getAttribute('data-state'), el.textContent]))
  const lightsBefore = await lights()
  await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(true))
  const chat = chatOf(page)
  await chat.getByTestId('chat-review').click()
  await expect(chat.getByTestId('chat-answer').last().getByTestId('chat-text')).toHaveText('Mir ist nichts aufgefallen. Alles in Ordnung.')
  await expect(chat.getByTestId('chat-note').last()).toHaveText(/^Die Durchsicht ist ein Blick einer KI, keine Prüfung/)
  // "the assistant found nothing" is nowhere a state: no entry, no proposal, no light moved, no finding gone or accepted
  expect(await standing(page)).toEqual(before)
  expect(await lights()).toEqual(lightsBefore)
  expect(await written(page)).toEqual([])
  await expect(page.getByTestId('proposal-card')).toHaveCount(0)
  // the findings the checks give are all still there, open
  await page.getByTestId('hud-findings').click()
  await expect(page.getByTestId('findings-panel').getByTestId('findings-check').first()).toBeVisible({ timeout: 20_000 })
  await unfoldAllChecks(page.getByTestId('findings-panel'))
  const rows = page.getByTestId('findings-panel').locator('[data-testid="finding"]')
  expect(await rows.count()).toBeGreaterThan(0)
  expect(await rows.evaluateAll((all) => all.map((el) => el.getAttribute('data-state')).filter((s) => s !== 'open'))).toEqual([])
  // what the conversation shows of the review carries no state of a check: the answer is text, the note is the app's
  expect(await chat.locator('[data-state="ok"], [data-severity], [data-testid="finding"]').count()).toBe(0)

  // the assistant cannot say "checked": its tool refuses, in the design module's own sentence
  const made = await tool(page, 'propose_entries', { title: 'Eine Frage', actions: [{ action: 'addEntry', args: [{ kind: 'question', statement: 'Reicht die Tiefe?' }] }] })
  expect(made.ok, made.text).toBe(true)
  await page.getByTestId('proposal-card').getByTestId('proposal-accept').click()
  await expect(page.getByTestId('proposal-card')).toHaveCount(0)
  for (const actions of [[{ action: 'confirm', args: ['E1'] }], [{ action: 'setStatus', args: ['E1', 'decided'] }], [{ action: 'addEntry', args: [{ kind: 'finding', statement: 'x', status: 'inModel' }] }], [{ action: 'addEntry', args: [{ kind: 'finding', statement: 'x', checked: { at: '2026-11-30' } }] }]]) {
    const refused = await tool(page, 'propose_entries', { title: 'x', actions })
    expect(refused.ok, JSON.stringify(actions)).toBe(false)
  }
  const told = await tool(page, 'propose_entries', { title: 'x', actions: [{ action: 'confirm', args: ['E1'] }] })
  expect(told.text).toMatch(/gegen das Modell geprüft|geprüft/)
  const file = JSON.parse((await written(page)).at(-1)!.content)
  expect(file.entries).toHaveLength(1)
  expect(file.entries[0].checked).toBeUndefined()
})
