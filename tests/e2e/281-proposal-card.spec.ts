import { test, expect } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { projectFileContent } from '../../src/shared/projectFile'
import { undoState } from './helpers'
import { CHANGE, isMarked, markProject, projectOf, sceneObject, script, start, tool } from './door-fixture'
import { openChat, say, standIn, standInLog } from './assistant-fixture'

/**
 * A change by the assistant is a proposal the person accepts (spec 11 part 3, acceptance criterion 5). The proposing
 * tool is run by name, as a conversation runs it; the person sees a card over the canvas with what would change and
 * the effect on the checks, and the change in the 3D view before it counts. Accepted, the model is what
 * scripts/edit-project.mjs writes for the same actions, in one undo step; discarded, the model is unchanged byte for byte.
 */
const sha = (s: string): string => createHash('sha256').update(s).digest('hex')

test('a proposal shows its actions and its effect, and the change in the 3D view; accepted, the model is what the script writes, in one undo step', async ({ page }) => {
  await start(page)
  await markProject(page)
  const original = projectFileContent(await projectOf(page))
  const told = await tool(page, 'propose_changes', { title: 'Regal 10 mm breiter, mit Fachboden', actions: CHANGE })
  expect(told.ok, told.text).toBe(true)
  expect(told.text).toContain('is made and NOT applied')

  // nothing has changed: the very object, the same bytes, no undo step
  expect(await isMarked(page)).toBe(true)
  expect(projectFileContent(await projectOf(page))).toBe(original)
  expect((await undoState(page)).past).toBe(0)

  // the card: what would change, as a list
  const card = page.getByTestId('proposal-card')
  await expect(card).toBeVisible()
  await expect(card).toHaveAttribute('data-id', told.proposalId!)
  await expect(card.getByTestId('proposal-title')).toHaveText('Regal 10 mm breiter, mit Fachboden')
  const part = (id: string) => card.getByTestId('proposal-part').and(page.locator(`[data-id="${id}"]`))
  await expect(card.getByTestId('proposal-part')).toHaveCount(4)
  await expect(part('fach')).toHaveAttribute('data-what', 'added')
  await expect(part('fach')).toContainText('Regal 6 Fachboden')
  await expect(part('fach')).toContainText('neu')
  await expect(part('rechts')).toHaveAttribute('data-moved', 'true')
  await expect(part('rechts')).toContainText('Lage oder Maß')
  await expect(part('boden')).toHaveAttribute('data-what', 'removed')
  await expect(part('boden')).toContainText('entfällt')
  await card.getByTestId('proposal-in-words').click()
  await expect(card.getByTestId('proposal-lines')).toContainText('Seite rechts: Lage, x 582 → 592')
  await expect(card.getByTestId('proposal-not-yet')).toContainText('Noch nichts geändert')

  // its effect on the checks: the collision goes, the bottom's finding goes, the new shelf has nothing to hold it, and
  // the key dimension leaves its limits — each in the colour of how bad it is
  const effect = card.getByTestId('proposal-effect')
  await expect(effect).toHaveAttribute('data-state', 'done', { timeout: 20_000 })
  await expect(card.getByTestId('proposal-gone')).toContainText('Regal 3 Boden: ohne Auflager')
  const effectOf = await page.evaluate(() => (window as any).__assistant.proposals.getState().pending[0].effect)
  expect(effectOf.gone.some((f: any) => f.key.startsWith('collision:') && /Leiste/.test(f.text)), 'the collision of the rail with the side goes').toBe(true)
  expect(effectOf.come.some((f: any) => f.key.startsWith('keyDimension:'))).toBe(true)
  await expect(card.getByTestId('proposal-gone')).toHaveAttribute('data-count', String(effectOf.gone.length))
  await expect(card.getByTestId('proposal-come')).toContainText('Regal 6 Fachboden: ohne Auflager')
  await expect(card.getByTestId('proposal-come').locator('[data-severity="critical"]').first()).toBeVisible()
  await expect(card.getByTestId('proposal-key-dims')).toContainText('✓ 564 im Modell')
  await expect(card.getByTestId('proposal-key-dims')).toContainText('✗ 574 im Modell')
  await expect(card.getByTestId('proposal-not-worked-out')).toContainText('Bohrungen')

  // the 3D view shows the change before it counts: the new part, the moved part with where it was, the removed part
  expect(await sceneObject(page, 'proposal:added:fach')).toMatchObject({ x: 18 + 574 / 2, y: 500 + 9, z: 140 })
  expect(await sceneObject(page, 'proposal:was:rechts')).toMatchObject({ x: 582 + 9, y: 360, z: 150 })
  expect(await sceneObject(page, 'proposal:now:rechts')).toMatchObject({ x: 592 + 9, y: 360, z: 150 })
  expect(await sceneObject(page, 'proposal:removed:boden')).toMatchObject({ x: 18 + 282, y: 349, z: 150 })
  expect(await sceneObject(page, 'proposal:now:leiste')).not.toBeNull()
  // the model's own parts are where they were: the right side's mesh has not moved
  expect(await sceneObject(page, 'rechts')).toMatchObject({ x: 591, y: 360, z: 150 })
  expect(await sceneObject(page, 'fach')).toBeNull()

  // accepted: one undo step, and the model the script writes for the same actions
  await card.getByTestId('proposal-accept').click()
  await expect(card).toHaveCount(0)
  await expect(page.getByTestId('app-toast')).toContainText('Vorschlag übernommen')
  expect((await undoState(page)).past).toBe(1)
  expect(await sceneObject(page, 'proposal:added:fach')).toBeNull()
  expect(await sceneObject(page, 'fach')).toMatchObject({ x: 18 + 574 / 2, y: 509, z: 140 })
  const now = await projectOf(page)
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-e2e-proposal-'))
  try {
    const file = join(dir, 'Musterregal.abrichten.json')
    const request = join(dir, 'request.json')
    await writeFile(file, original)
    await writeFile(request, JSON.stringify({ expectedSha256: sha(original), at: now.updatedAt, actions: CHANGE }))
    const run = await script(['scripts/edit-project.mjs', file, request])
    expect(run.code, run.stdout).toBe(0)
    expect(await readFile(file, 'utf8')).toBe(projectFileContent(now))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }

  // one step back: the very project from before
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z')
  expect(await isMarked(page)).toBe(true)
  expect(projectFileContent(await projectOf(page))).toBe(original)
})

test('discarded, the model is unchanged byte for byte', async ({ page }) => {
  await start(page)
  await markProject(page)
  const original = projectFileContent(await projectOf(page))
  const told = await tool(page, 'propose_changes', { title: 'Regal breiter', actions: CHANGE })
  expect(told.ok, told.text).toBe(true)
  const card = page.getByTestId('proposal-card')
  await expect(card).toBeVisible()
  expect(await sceneObject(page, 'proposal:added:fach')).not.toBeNull()

  // the card keeps inside the model's area, also where that is as narrow as an output docked beside it leaves it
  const area = page.locator('[data-canvas-area]')
  await area.evaluate((el) => { (el as HTMLElement).style.maxWidth = '360px' })
  await expect.poll(async () => Math.round((await area.boundingBox())!.width)).toBe(360)
  const [a, c] = [(await area.boundingBox())!, (await card.boundingBox())!]
  expect(c.x).toBeGreaterThanOrEqual(a.x)
  expect(c.x + c.width).toBeLessThanOrEqual(a.x + a.width)
  expect(c.y).toBeGreaterThanOrEqual(a.y)
  expect(c.y + c.height).toBeLessThanOrEqual(a.y + a.height)
  await expect(card.getByTestId('proposal-accept')).toBeVisible()
  await expect(card.getByTestId('proposal-discard')).toBeVisible()
  await area.evaluate((el) => { (el as HTMLElement).style.maxWidth = '' })

  await card.getByTestId('proposal-discard').click()
  await expect(card).toHaveCount(0)
  await expect(page.getByTestId('app-toast')).toContainText('Vorschlag verworfen')
  expect(await isMarked(page)).toBe(true)
  expect(projectFileContent(await projectOf(page))).toBe(original)
  expect((await undoState(page)).past).toBe(0)
  expect(await sceneObject(page, 'proposal:added:fach')).toBeNull()
  expect(await page.evaluate(() => (window as any).__assistant.proposals.getState().pending.length)).toBe(0)
})

test('two proposals wait: the card steps between them, and the 3D view shows the one the card shows', async ({ page }) => {
  await start(page)
  const a = await tool(page, 'propose_changes', { title: 'Leiste aus der Seite', actions: [CHANGE[0]] })
  const b = await tool(page, 'propose_changes', { title: 'Seite 10 mm weiter', actions: [CHANGE[1]] })
  const card = page.getByTestId('proposal-card')
  // the newest is shown
  await expect(card).toHaveAttribute('data-id', b.proposalId!)
  await expect(card.getByTestId('proposal-position')).toContainText('2 von 2')
  expect(await sceneObject(page, 'proposal:now:rechts')).not.toBeNull()
  expect(await sceneObject(page, 'proposal:now:leiste')).toBeNull()
  await card.getByRole('button', { name: 'Vorheriger Vorschlag' }).click()
  await expect(card).toHaveAttribute('data-id', a.proposalId!)
  await expect(card.getByTestId('proposal-title')).toHaveText('Leiste aus der Seite')
  expect(await sceneObject(page, 'proposal:now:leiste')).not.toBeNull()
  expect(await sceneObject(page, 'proposal:now:rechts')).toBeNull()
  // accepting one makes the other a proposal for an earlier state: said, and not to be accepted
  await card.getByTestId('proposal-accept').click()
  await expect(card).toHaveAttribute('data-id', b.proposalId!)
  await expect(card).toHaveAttribute('data-stale', 'true')
  await expect(card.getByTestId('proposal-stale')).toContainText('Das Modell hat sich geändert, seit dieser Vorschlag gemacht wurde')
  await expect(card.getByTestId('proposal-accept')).toBeDisabled()
})

test('the conversation runs the tools: a reading is answered to the model, a proposal comes to the card, and only the person accepts it', async ({ page }) => {
  await start(page)
  await markProject(page)
  // the stand-in provider answers as a model would: it reads, then proposes — and tries what only a person may do
  await standIn(page, [
    { text: 'Ich sehe nach.', toolCalls: [{ name: 'statics', input: { verdict: 'unknown' } }] },
    { text: 'Dann schlage ich das vor.', toolCalls: [
      { name: 'propose_changes', input: { title: 'Regal 10 mm breiter, mit Fachboden', actions: CHANGE } },
      { name: 'propose_changes', input: { title: 'Freigeben', actions: [{ action: 'setReleased', args: [true] }] } }
    ] },
    { text: 'Der Vorschlag wartet auf dich.' }
  ])
  const chat = await openChat(page)
  await say(page, 'Mach das Regal 10 mm breiter und gib es frei.')
  const answers = chat.getByTestId('chat-answer')
  await expect(answers).toHaveCount(3, { timeout: 20_000 })
  await expect(answers.nth(2).getByTestId('chat-text')).toHaveText('Der Vorschlag wartet auf dich.')
  await expect(answers.nth(0).getByTestId('chat-tools').locator('li')).toHaveAttribute('data-state', 'ok')
  const calls = answers.nth(1).getByTestId('chat-tools').locator('li')
  await expect(calls).toHaveCount(2)
  await expect(calls.nth(0)).toHaveAttribute('data-state', 'ok')
  await expect(calls.nth(1)).toHaveAttribute('data-state', 'failed')

  // every request carried the door's tools, and each call was answered to the model in the app's words
  const asked = await standInLog(page)
  expect(asked).toHaveLength(3)
  expect(asked[0].tools.map((t) => t.name)).toEqual(['project_outline', 'find_parts', 'part_details', 'statics', 'findings', 'key_dimensions', 'room',
    'appliance_installation', 'entries', 'proposal_impact', 'explain_finding', 'view_picture', 'actions_reference', 'propose_changes', 'propose_entries',
    // research and build (spec 11 parts 5 and 7)
    'propose_source', 'propose_values', 'propose_measurement', 'propose_variant', 'compare_options'])
  const read = asked[1].messages.at(-1)!.answers!
  expect(read).toHaveLength(1)
  expect(read[0]).toMatchObject({ name: 'statics', ok: true })
  expect(read[0].text).toContain('[unknown] Regal 5 Strebe [id strebe]')
  const [made, refused] = asked[2].messages.at(-1)!.answers!
  expect(made).toMatchObject({ name: 'propose_changes', ok: true })
  expect(made.text).toContain('is made and NOT applied')
  expect(made.text).toContain('- findings that would go')
  // releasing is a person's: refused in words, and no proposal of it
  expect(refused).toMatchObject({ name: 'propose_changes', ok: false })
  expect(refused.text).toContain('Freigeben und eine Freigabe zurücknehmen kann nur eine Person, im Fenster')

  // the proposal waits at the card; the model is the very object it was
  const card = page.getByTestId('proposal-card')
  await expect(card).toBeVisible()
  await expect(card.getByTestId('proposal-title')).toHaveText('Regal 10 mm breiter, mit Fachboden')
  expect(await page.evaluate(() => (window as any).__assistant.proposals.getState().pending.length)).toBe(1)
  expect(await isMarked(page)).toBe(true)
  expect((await undoState(page)).past).toBe(0)
  expect(await sceneObject(page, 'proposal:added:fach')).not.toBeNull()

  // only the person accepts it: one undo step
  await card.getByTestId('proposal-accept').click()
  await expect(card).toHaveCount(0)
  expect((await undoState(page)).past).toBe(1)
  expect((await projectOf(page)).assemblies[0].boards.map((b: any) => b.id)).toEqual(['links', 'rechts', 'leiste', 'strebe', 'fach'])
  expect((await projectOf(page)).release).toBeUndefined()
})

test('a proposal that changes an assembly order a person confirmed says so on its card, and accepted the order is a suggestion again', async ({ page }) => {
  await start(page)
  // a plan of two steps whose order a person confirmed (decision 0338)
  await page.evaluate(() => {
    const s = window.__projectStore.getState()
    s.setAssemblySteps([{ id: 's1', title: 'Seiten', boardIds: ['links', 'rechts'] }, { id: 's2', title: 'Boden', boardIds: ['boden'] }])
    s.setAssemblyOrderState('confirmed')
    ;(window.__projectStore.temporal as any).getState().clear()
  })
  expect((await projectOf(page)).assemblyOrderState).toBe('confirmed')
  await markProject(page)

  // no proposal confirms an order: refused, in the sentence a script is given
  const confirm = await tool(page, 'propose_changes', { title: 'Bestätigen', actions: [{ action: 'setAssemblyOrderState', args: ['confirmed'] }] })
  expect(confirm.ok).toBe(false)
  expect(confirm.text).toContain('Bestätigen heißt, dass eine Person die Reihenfolge geprüft hat')

  const told = await tool(page, 'propose_changes', { title: 'Boden zuerst', actions: [{ action: 'moveAssemblyStep', args: ['s2', 0] }] })
  expect(told.ok, told.text).toBe(true)
  const note = 'Die Montagereihenfolge ist von einer Person bestätigt; dieser Vorschlag ändert sie, und sie gilt dann wieder als Vorschlag, bis eine Person sie im Fenster bestätigt.'
  expect(told.text).toContain(note)
  const card = page.getByTestId('proposal-card')
  await expect(card.getByTestId('proposal-note')).toHaveText(note)
  // nothing has changed yet
  expect(await isMarked(page)).toBe(true)
  expect((await projectOf(page)).assemblyOrderState).toBe('confirmed')

  await card.getByTestId('proposal-accept').click()
  await expect(card).toHaveCount(0)
  const now = await projectOf(page)
  expect(now.assemblySteps.map((s: any) => s.id)).toEqual(['s2', 's1'])
  expect(now.assemblyOrderState).toBe('suggested')
  expect((await undoState(page)).past).toBe(1)
})
