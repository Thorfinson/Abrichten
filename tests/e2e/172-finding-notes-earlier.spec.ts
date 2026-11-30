import { test, expect } from '@playwright/test'
import { designFile, musterregal, PROJECT_PATH, startWithEntries } from './design-fixture'
import { openFinding, unfoldCheck } from './findings-helpers'

/**
 * A project file that holds notes on findings from an earlier version (Project.findingNotes, decisions 0211, 0234).
 * Nothing is dropped: loading keeps them and says that they are there and no longer apply; the findings they were
 * written on are open. The list of findings shows them apart, turns an accepted one into an entry of the design module
 * — which then is the one place it stands in: the note leaves the project file — and takes a note away on request.
 * Invented data: the shelf unit "Musterregal", its shelf pushed 8 mm into the left side.
 */
test('old notes are kept and said on loading, apply to nothing, and an accepted one becomes an entry', async ({ page }) => {
  await startWithEntries(page, null)
  const project = musterregal()
  project.assemblies[0].boards[2].position.x = 10
  const withNotes = { ...project, findingNotes: [
    // as the earlier version wrote it: the two parts in the order its check found them
    { key: 'collision:sl:fb', state: 'accepted', kind: 'collision', severity: 'critical', reason: 'Nut wird vor Ort gefräst', text: 'Regal 1 / Regal 3', at: '2026-01-03T00:00:00.000Z' },
    { key: 'statics:nirgends', state: 'seen', kind: 'statics', severity: 'warning' }
  ] }
  const said = await page.evaluate(([p, path]) => {
    const changes = window.__projectStore.getState().loadProject(p)
    window.__uiStore.setState({ projectFile: { path, target: path, hash: 'h' } })
    const st = window.__projectStore.getState()
    return { changes: changes.map((c: any) => [c.kind, c.field, c.before]), saved: st.savedProject === st.project, notes: st.project.findingNotes.length }
  }, [withNotes, PROJECT_PATH] as const)
  // kept, said in one line, and the file counts as saved: nothing was changed
  expect(said).toEqual({ changes: [['retired', 'findingNotes', { accepted: 1, seen: 1 }]], saved: true, notes: 2 })

  const light = page.getByTestId('hud-findings')
  await expect(light).not.toHaveAttribute('data-state', 'pending', { timeout: 10_000 })
  await light.click()
  const panel = page.getByTestId('findings-panel')
  await panel.getByTestId('findings-severity-all').click()
  // the list opens as its checks (decision 0334): the collision stands under its check
  await unfoldCheck(panel, 'collision')
  const row = panel.locator('[data-testid="finding"][data-kind="collision"]')
  // the old note accepts nothing: the finding is open and counts
  await expect(row).toHaveAttribute('data-state', 'open')
  await expect(light).toHaveAttribute('data-warn', 'true')
  await expect(light).not.toHaveAttribute('data-accepted', '1')

  // the notes, apart: what each was, and what became of its finding
  await panel.getByTestId('findings-state-earlier').click()
  const notes = panel.getByTestId('finding-earlier')
  await expect(notes).toHaveCount(2)
  const accepted = notes.and(page.locator('[data-state="accepted"]'))
  await expect(accepted).toHaveAttribute('data-finding', 'same')
  await expect(accepted).toContainText('Begründung: Nut wird vor Ort gefräst')
  const seen = notes.and(page.locator('[data-state="seen"]'))
  await expect(seen).toHaveAttribute('data-finding', 'gone')
  await expect(seen.getByTestId('finding-earlier-to-entry')).toHaveCount(0)

  // the accepted one becomes an entry: written by the window into a new entries file, and the note leaves the project
  await accepted.getByTestId('finding-earlier-to-entry').click()
  await expect(notes).toHaveCount(1)
  const file = await designFile(page)
  expect(file.entries[0]).toMatchObject({ id: 'E1', kind: 'decision', status: 'inModel', reason: 'Nut wird vor Ort gefräst' })
  expect(file.entries[0].links[0]).toMatchObject({ kind: 'finding', id: 'collision:fb:sl' })
  expect(file.entries[0].entered.via).toBe('window')
  expect(await page.evaluate(() => window.__projectStore.getState().project.findingNotes.map((n: any) => n.key))).toEqual(['statics:nirgends'])
  // the other is taken away on request; no empty list stays, and the section goes with it
  await seen.getByTestId('finding-earlier-remove').click()
  await expect(panel.getByTestId('findings-state-earlier')).toHaveCount(0)
  expect(await page.evaluate(() => 'findingNotes' in window.__projectStore.getState().project)).toBe(false)
  // the finding is accepted now, by the entry
  await expect(row).toHaveAttribute('data-state', 'accepted')
  // the opened row names the entry and its reason
  await openFinding(row)
  await expect(row.getByTestId('finding-reason')).toContainText('E1 · Begründung: Nut wird vor Ort gefräst')
  await expect(light).toHaveAttribute('data-accepted', '1')
})
