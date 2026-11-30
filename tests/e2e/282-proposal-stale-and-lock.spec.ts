import { test, expect } from '@playwright/test'
import { projectFileContent } from '../../src/shared/projectFile'
import { undoState } from './helpers'
import { CHANGE, accept, isMarked, markProject, projectOf, sceneObject, start, tool } from './assistant-fixture'

/**
 * A proposal is bound to the state it was made for (spec 11 part 3, acceptance criterion 6), and the design lock holds
 * (store/designLock.ts): a proposal made before the model changed is not applied, says so, and is made again; in the
 * assembly workspace the assistant reads and proposes no change, and none is accepted.
 */
test('a proposal made before the model changed is not applied, and says so', async ({ page }) => {
  await start(page)
  const told = await tool(page, 'propose_changes', { title: 'Regal breiter', actions: CHANGE })
  expect(told.ok, told.text).toBe(true)
  const card = page.getByTestId('proposal-card')
  await expect(card.getByTestId('proposal-accept')).toBeEnabled()
  expect(await sceneObject(page, 'proposal:added:fach')).not.toBeNull()

  // the person changes a part meanwhile
  await page.evaluate(() => window.__projectStore.getState().updateBoard('r', 'links', { depth: 310 }))
  await markProject(page)
  const changed = projectFileContent(await projectOf(page))
  // the card says that it was made for an earlier state, and offers no accepting; the 3D view no longer draws it
  await expect(card).toHaveAttribute('data-stale', 'true')
  await expect(card.getByTestId('proposal-stale')).toHaveText('Das Modell hat sich geändert, seit dieser Vorschlag gemacht wurde. Er wird nicht übernommen: Lass ihn neu machen.')
  await expect(card.getByTestId('proposal-accept')).toBeDisabled()
  await expect.poll(() => sceneObject(page, 'proposal:added:fach')).toBeNull()
  // and whoever asks all the same is told so: nothing is applied
  const refused = await accept(page, told.proposalId!)
  expect(refused).toEqual({ ok: false, stale: true, text: 'Das Modell hat sich geändert, seit dieser Vorschlag gemacht wurde. Er wird nicht übernommen: Lass ihn neu machen.' })
  expect(await isMarked(page)).toBe(true)
  expect(projectFileContent(await projectOf(page))).toBe(changed)
  expect((await undoState(page)).past).toBe(1)
  await expect(card).toBeVisible()

  // it is made again, for the model as it is, and that one is accepted
  await card.getByTestId('proposal-discard').click()
  const again = await tool(page, 'propose_changes', { title: 'Regal breiter', actions: CHANGE })
  await expect(card).toHaveAttribute('data-id', again.proposalId!)
  await expect(card).not.toHaveAttribute('data-stale', 'true')
  await card.getByTestId('proposal-accept').click()
  await expect(card).toHaveCount(0)
  const now = await projectOf(page)
  expect(now.assemblies[0].boards.map((b: any) => b.id)).toEqual(['links', 'rechts', 'leiste', 'strebe', 'fach'])
  expect(now.assemblies[0].boards[0].depth).toBe(310)
  expect((await undoState(page)).past).toBe(2)
})

test('in the assembly workspace the assistant reads and proposes no change, and none is accepted', async ({ page }) => {
  await start(page)
  const told = await tool(page, 'propose_changes', { title: 'Regal breiter', actions: CHANGE })
  expect(told.ok, told.text).toBe(true)
  await markProject(page)
  const original = projectFileContent(await projectOf(page))
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('assembly'))
  const key = process.platform === 'darwin' ? '⌘1' : 'Ctrl+1'
  const lock = `Hier schlägt der Assistent keine Änderung am Entwurf vor, und keine wird übernommen: Gehört zum Entwurf – dort ändern (${key})`

  // the proposal made in the design workspace waits; it is not accepted here
  const card = page.getByTestId('proposal-card')
  await expect(card).toBeVisible()
  await expect(card.getByTestId('proposal-accept')).toBeDisabled()
  expect(await accept(page, told.proposalId!)).toEqual({ ok: false, text: lock })
  // and none is made here, not even of what the assembly workspace itself may change
  expect(await tool(page, 'propose_changes', { title: 'Schritt', actions: [{ action: 'addAssemblyStep', args: ['Korpus stellen'] }] })).toEqual({ ok: false, text: lock })
  expect(await page.evaluate(() => (window as any).__assistant.proposals.getState().pending.length)).toBe(1)
  expect(await isMarked(page)).toBe(true)
  expect(projectFileContent(await projectOf(page))).toBe(original)
  // no toast of the store either: the refusal is the tool's answer
  expect((await page.getByTestId('app-toast').allTextContents()).join(' ')).not.toContain('Gehört zum Entwurf')
  // reading and explaining go on
  expect((await tool(page, 'project_outline')).text).toContain('workspace: assembly (the design is read only here: no change can be proposed)')
  expect((await tool(page, 'statics')).ok).toBe(true)

  // back in the design workspace the proposal is accepted: the model did not change meanwhile
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('design'))
  await expect(card.getByTestId('proposal-accept')).toBeEnabled()
  await card.getByTestId('proposal-accept').click()
  await expect(card).toHaveCount(0)
  expect((await projectOf(page)).assemblies[0].boards.some((b: any) => b.id === 'fach')).toBe(true)
})

test('what only a person may do is refused in words, and no proposal is made', async ({ page }) => {
  await start(page)
  await markProject(page)
  const release = await tool(page, 'propose_changes', { title: 'Freigeben', actions: [{ action: 'setReleased', args: [true] }] })
  expect(release.ok).toBe(false)
  expect(release.text).toContain('Freigeben und eine Freigabe zurücknehmen kann nur eine Person, im Fenster')
  // the sentence the script gives for a note that accepts a finding
  const note = await tool(page, 'propose_changes', { title: 'Befund annehmen', actions: [{ action: 'setFindingNote', args: ['statics:boden', { state: 'accepted', text: 'so gewollt' }] }] })
  expect(note.ok).toBe(false)
  expect(note.text).toContain('Ein Skript kann einen Befund nicht in der Projektdatei als akzeptiert markieren: Eine Annahme ist eine Entscheidung mit Begründung, und eine Person entscheidet.')
  const save = await tool(page, 'propose_changes', { title: 'Speichern', actions: [{ action: 'markSaved', args: [] }] })
  expect(save.text).toContain('„markSaved“ is not on the list of actions the assistant may propose')
  expect((await tool(page, 'save_project')).text).toContain('There is no tool "save_project"')
  await expect(page.getByTestId('proposal-card')).toHaveCount(0)
  expect(await isMarked(page)).toBe(true)
  expect((await undoState(page)).past).toBe(0)
})
