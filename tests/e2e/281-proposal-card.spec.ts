import { test, expect } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { projectFileContent } from '../../src/shared/projectFile'
import { undoState } from './helpers'
import { CHANGE, isMarked, markProject, projectOf, sceneObject, script, start, tool } from './assistant-fixture'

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
