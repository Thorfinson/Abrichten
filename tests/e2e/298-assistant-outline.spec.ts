import { test, expect } from '@playwright/test'
import { projectFileContent } from '../../src/shared/projectFile'
import { undoState } from './helpers'
import { boot, isMarked, markProject, projectOf, sceneObject } from './door-fixture'
import { largeKitchen } from './large-fixture'
import { openChat, say, standIn, standInLog } from './assistant-fixture'

/**
 * The standing context shrinks to the outline (spec 11 part 2; decision 0359). In the window: a message about a
 * project of the size the app is made for goes out with the assistant's rules and the project in outline — never the
 * parts with their sizes —, under the stated size; the assistant asks its tools for the rest. A new piece from a
 * description is a proposal like any other change: the preview, the card, and one undo step when the person accepts.
 * The provider is the stand-in. Invented data: the row of cabinets "Musterzeile" of the large fixture.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('abrichten-chat-history')
    localStorage.removeItem('abrichten-settings')
  })
})

test('a request for a large project stays under the stated size and carries the outline, not the parts', async ({ page }) => {
  test.setTimeout(120_000)
  await boot(page)
  const kitchen = largeKitchen()
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), kitchen)
  const parts = kitchen.assemblies.flatMap((a: any) => a.boards)
  expect(parts.length).toBeGreaterThan(150)
  await page.evaluate(([a, b]) => { window.__uiStore.getState().selectBoard(a, b) }, [kitchen.assemblies[0].id, parts[10].id])
  await standIn(page, [
    { text: 'Ich lese nach.', toolCalls: [{ name: 'project_outline', input: {} }, { name: 'find_parts', input: { name: 'Fachboden' } }] },
    { text: 'Die Zeile hat dreizehn Unterschränke.' }
  ])
  const chat = await openChat(page)
  // what is sent is said in the panel
  await expect(chat).toContainText('Der Assistent bekommt das Projekt im Überblick und liest den Rest über seine Werkzeuge.')
  await say(page, 'Wie viele Unterschränke hat die Zeile?')
  await expect(chat.getByTestId('chat-answer').last().getByTestId('chat-text')).toHaveText('Die Zeile hat dreizehn Unterschränke.', { timeout: 60_000 })

  const asked = await standInLog(page)
  expect(asked).toHaveLength(2)
  const first = asked[0]
  // the stated sizes (assistant/context.ts CONTEXT_MAX_CHARS, REQUEST_START_MAX_CHARS)
  const told = first.system.stable.length + first.system.changing.length
  expect(told).toBeLessThanOrEqual(40_000)
  expect(JSON.stringify(first).length).toBeLessThanOrEqual(64_000)
  // the project in outline: its name and counts, its assemblies, the one part that is selected
  expect(first.system.changing).toContain('## The project in outline (everything else: ask a tool)')
  expect(first.system.changing).toContain(`project: "${kitchen.name}" · unit mm · workspace: design`)
  expect(first.system.changing).toMatch(new RegExp(`parts: ${parts.length} counting, ${parts.length} in all · joints: \\d+ · assembly steps: \\d+`))
  expect(first.system.changing).toMatch(new RegExp(`selected \\(1; what the person points at\\):\\n- .* \\[id ${parts[10].id}\\] · assembly `))
  // no other part is sent: not its id, not its sizes
  const others = parts.filter((b: any) => b.id !== parts[10].id).filter((b: any) => first.system.changing.includes(`[id ${b.id}]`))
  expect(others.map((b: any) => b.id)).toEqual([])
  expect(first.system.changing).not.toMatch(/pos\(|\d+x\d+x\d+mm/)
  // the findings within their budget (decision 0236), in the window's words
  expect(first.system.changing).toContain('## Befunde der Prüfungen (die Liste, die das Fenster zeigt, in den Worten der Prüfungen; ihre Zeilen höchstens 6000 Zeichen)')
  // the rules: the same for every request of the run, so a provider reuses them
  expect(first.system.stable).toContain('2. **You read through your tools.**')
  expect(asked[1].system).toEqual(first.system)
  // the rest was asked for: the tools answered within their own budgets, naming what they left out
  const answers = (asked[1].messages as any[]).find((m) => m.role === 'tool').answers
  expect(answers.map((a: any) => [a.name, a.ok])).toEqual([['project_outline', true], ['find_parts', true]])
  expect(answers[0].text).toContain('the lights of the status row:')
  expect(answers[1].text).toMatch(/\d+ of them match/)
  for (const a of answers) expect(a.text.length).toBeLessThan(9000)
  // the whole request with the tools' answers is still far below the project sent whole
  expect(JSON.stringify(asked[1]).length).toBeLessThan(projectFileContent(kitchen as any).length)
})

test('a new piece from a description is a proposal: the preview, the card, and one undo step when the person accepts', async ({ page }) => {
  await boot(page)
  await page.evaluate(() => window.__projectStore.getState().loadProject({ id: 'neu', name: 'Musterregal', displayUnit: 'mm', language: 'de', assemblies: [] } as any))
  await markProject(page)
  const side = (name: string, x: number) => ({ name, width: 18, height: '70 cm', depth: 300, position: { x, y: 0, z: 0 }, materialId: 'multiplex' })
  const shelf = { name: 'Boden', width: 564, height: 18, depth: 300, positionX: 18, positionY: 0, positionZ: 0, material: 'Birke Multiplex' }
  await standIn(page, [
    // the first try names a material the app does not know: refused whole, with the reason, and nothing is proposed
    { text: 'Ich schlage das Regal vor.', toolCalls: [{ name: 'propose_changes', input: { title: 'Musterregal, 600 breit', actions: [{ action: 'addAssemblyWithBoards', args: ['Regal', [side('Seite links', 0), { ...shelf, material: 'Zirbe' }]] }] } }] },
    { text: 'Zirbe kennt die App nicht; ich nehme Multiplex.', toolCalls: [{ name: 'propose_changes', input: { title: 'Musterregal, 600 breit', actions: [{ action: 'addAssemblyWithBoards', id: 'regal', args: ['Regal', [{ ...side('Seite links', 0), id: 'sl' }, { ...side('Seite rechts', 582), id: 'sr' }, { ...shelf, id: 'bo' }]] }] } }] },
    { text: 'Der Vorschlag wartet an der Karte.' }
  ])
  const chat = await openChat(page)
  await say(page, 'Ein Regal, 600 breit, 700 hoch, 300 tief, aus Multiplex.')
  await expect(chat.getByTestId('chat-answer').last().getByTestId('chat-text')).toHaveText('Der Vorschlag wartet an der Karte.', { timeout: 30_000 })
  const asked = await standInLog(page)
  const refused = (asked[1].messages as any[]).findLast((m) => m.role === 'tool').answers[0]
  expect(refused.ok).toBe(false)
  expect(refused.text).toContain('A new part cannot be proposed as given; nothing was proposed.')
  expect(refused.text).toContain('boards[1] "Boden": material "Zirbe" names no material the app or the project knows')
  const made = (asked[2].messages as any[]).findLast((m) => m.role === 'tool').answers[0]
  expect(made.ok, made.text).toBe(true)
  expect(made.text).toContain('is made and NOT applied')

  // on the card and in the 3D view, and nothing has changed
  const card = page.getByTestId('proposal-card')
  await expect(card.getByTestId('proposal-title')).toHaveText('Musterregal, 600 breit')
  await expect(card.getByTestId('proposal-part')).toHaveCount(3)
  await expect(card.getByTestId('proposal-part').first()).toHaveAttribute('data-what', 'added')
  expect(await sceneObject(page, 'proposal:added:sl')).not.toBeNull()
  expect(await sceneObject(page, 'proposal:added:bo')).not.toBeNull()
  expect(await isMarked(page)).toBe(true)
  expect((await undoState(page)).past).toBe(0)
  // no button of the conversation applies anything
  await expect(chat.getByRole('button', { name: /Übernehmen/ })).toHaveCount(0)

  // accepted by the person: the piece as it was read — sizes as numbers, the material by its id —, in one undo step
  await card.getByTestId('proposal-accept').click()
  await expect(card).toHaveCount(0)
  const project = await projectOf(page)
  expect(project.assemblies.map((a: any) => [a.id, a.name, a.boards.map((b: any) => [b.id, b.name, b.width, b.height, b.depth, b.materialId, b.position.x])])).toEqual([
    ['regal', 'Regal', [['sl', 'Seite links', 18, 700, 300, 'multiplex-birke', 0], ['sr', 'Seite rechts', 18, 700, 300, 'multiplex-birke', 582], ['bo', 'Boden', 564, 18, 300, 'multiplex-birke', 18]]]
  ])
  expect((await undoState(page)).past).toBe(1)
  await page.evaluate(() => window.__projectStore.temporal.getState().undo())
  expect(await isMarked(page)).toBe(true)
})

test('research on the web is a switch of the conversation: off when one starts, offered where the model can', async ({ page }) => {
  await boot(page)
  await standIn(page, [{ text: 'eins' }, { text: 'zwei' }, { text: 'drei' }])
  const chat = await openChat(page)
  const research = chat.getByTestId('chat-research-switch')
  await expect(research).toHaveText('Im Web recherchieren')
  await expect(research).toHaveAttribute('aria-checked', 'false')
  await say(page, 'Ohne Recherche.')
  await expect(chat.getByTestId('chat-answer')).toHaveCount(1)
  await research.click()
  await expect(research).toHaveAttribute('aria-checked', 'true')
  await say(page, 'Mit Recherche.')
  await expect(chat.getByTestId('chat-answer')).toHaveCount(2)
  // a new conversation starts without it again
  await chat.getByRole('button', { name: 'Neuer Chat' }).click()
  await expect(research).toHaveAttribute('aria-checked', 'false')
  await say(page, 'Wieder ohne.')
  await expect(chat.getByTestId('chat-answer')).toHaveCount(1)
  expect((await standInLog(page)).map((r) => r.research)).toEqual([false, true, false])

  // a model that cannot search the web: no switch, and the panel says why
  await standIn(page, [{ text: 'vier' }], { model: 'stand-in/no-research' })
  await expect(research).toHaveCount(0)
  await expect(chat.getByTestId('chat-research-unavailable')).toHaveText('Dieses Modell kann nicht im Web suchen. Recherche ist mit ihm nicht verfügbar.')
  await say(page, 'Recherchiere.')
  await expect(chat.getByTestId('chat-answer')).toHaveCount(2)
  expect((await standInLog(page)).map((r) => r.research)).toEqual([false])
})
