import { test, expect, type Page } from '@playwright/test'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { ENTRIES_NAME, designFile, entries, startWithEntries } from './design-fixture'

/**
 * An entry says through which door it came (decision 0194). A decision that scripts/edit-design.mjs writes in a
 * person's name, with her wording, reads in the window "entered by a script, not confirmed in the window", and is
 * not OK yet, until she confirms it there; the script itself cannot confirm it. An entry of a file written before the
 * door was recorded reads "not known", never "window"; an entry written in the window reads as the window's. The
 * decisions log says the same. The script runs for real, as a hidden child process, on the project file the window
 * holds. Invented data: the shelf unit "Musterregal" of the design fixture.
 */
const run = promisify(execFile)
const panel = (page: Page) => page.getByRole('dialog', { name: 'Entwurfseinträge' })
const entry = (page: Page, id: string) => panel(page).getByTestId('design-entry').and(page.locator(`[data-id="${id}"]`))

/** An entry opened to its detail: the panel shows each entry as one line that opens on a click (decision 0274) */
async function openEntry(page: Page, id: string): Promise<void> {
  const e = entry(page, id)
  if ((await e.getAttribute('open')) === null) await e.getByTestId('design-entry-row').click()
}
const sha = (text: string): string => createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex')

/** Run the script on the entries beside `file`; its result, also for a refused run (exit code 1) */
async function script(dir: string, file: string, request: unknown): Promise<any> {
  const req = join(dir, 'request.json')
  await writeFile(req, JSON.stringify(request))
  try {
    return JSON.parse((await run(process.execPath, ['scripts/edit-design.mjs', file, req], { cwd: process.cwd(), windowsHide: true })).stdout)
  } catch (err) {
    return JSON.parse((err as { stdout: string }).stdout)
  }
}

test('a decision a script entered in a person\'s name says so until she confirms it in the window', async ({ page }) => {
  test.setTimeout(90_000)
  const original = JSON.stringify(entries(), null, 2)
  await startWithEntries(page, original)
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-door-e2e-'))
  try {
    // the project file the window holds and the entries file beside it, as the script finds them
    const file = join(dir, 'Musterregal.abrichten.json')
    await writeFile(file, await page.evaluate(() => JSON.stringify(window.__projectStore.getState().project, null, 2)))
    await writeFile(join(dir, ENTRIES_NAME), original)
    const written = await script(dir, file, { expectedSha256: sha(original), agent: 'person', by: 'Planerin', at: '2026-03-02', actions: [{ action: 'addEntry', args: [{
      kind: 'decision', statement: 'Fachboden aus Multiplex', reason: 'Wie die Seiten.', wording: 'Nimm dasselbe Holz.', status: 'decided', links: [{ kind: 'part', id: 'fb' }]
    }] }] })
    expect(written.ok, JSON.stringify(written.error)).toBe(true)
    expect(written.entries.find((e: { id: string }) => e.id === 'E6').door).toBe('script')
    // the window reads what the script wrote
    const afterScript = await readFile(join(dir, ENTRIES_NAME), 'utf8')
    await page.evaluate((c) => { (window as any).__designFake.content = c; window.dispatchEvent(new Event('focus')) }, afterScript)
    await page.getByTestId('hud-design').click()

    // it reads as her decision, with her wording — and says through which door it came
    const e6 = entry(page, 'E6')
    await expect(e6).toContainText('Fachboden aus Multiplex')
    await expect(e6.getByTestId('design-wording')).toHaveText('Wortlaut: Nimm dasselbe Holz.')
    await expect(e6.getByTestId('design-provenance')).toContainText('von Planerin (Person) am 2026-03-02 per Skript')
    await expect(e6.getByTestId('design-door')).toHaveAttribute('data-door', 'script')
    await expect(e6.getByTestId('design-door')).toContainText('Per Skript eingetragen, im Fenster nicht bestätigt')
    await expect(e6).toHaveAttribute('data-not-ok', 'unchecked uncertain')
    // said once: the door is the reason's own line in the list of reasons, not a line of its own beside it (decision 0274)
    await expect(e6.getByTestId('design-reasons')).toContainText('unsicher: Per Skript eingetragen, im Fenster nicht bestätigt')
    await expect(e6.getByTestId('design-door')).toHaveCount(1)
    // an entry written before the door was recorded: not known, never "window"; a superseded one says nothing of it
    await expect(entry(page, 'E2').getByTestId('design-door')).toHaveAttribute('data-door', 'unknown')
    await expect(entry(page, 'E2').getByTestId('design-door')).toContainText('Nicht bekannt, ob im Fenster oder per Skript eingetragen')
    await expect(entry(page, 'E2')).toHaveAttribute('data-not-ok', 'unchecked')   // "not known" is said, it is no mark of its own
    await expect(entry(page, 'E4').getByTestId('design-door')).toHaveCount(0)

    // the decisions log says the same
    const download = page.waitForEvent('download')
    await panel(page).getByTestId('design-log-export').click()
    const log = await readFile((await (await download).path())!, 'utf8')
    expect(log).toContain('**Fachboden aus Multiplex**\n\n- Grund: Wie die Seiten.\n- Entschieden: von Planerin (Person) am 2026-03-02, per Skript\n- Eingetragen: von Planerin (Person) am 2026-03-02, per Skript\n- Per Skript eingetragen, im Fenster nicht bestätigt\n')
    expect(log).toContain('- Entschieden: Person am 2026-03-01\n- Nicht bekannt, ob im Fenster oder per Skript eingetragen\n')

    // the script cannot confirm it, whoever it says it is; nothing is written
    const refused = await script(dir, file, { expectedSha256: sha(afterScript), agent: 'person', by: 'Planerin', actions: [{ action: 'confirmInWindow', args: ['E6'] }] })
    expect([refused.ok, refused.error.code, refused.error.message]).toEqual([false, 'rule', 'Bestätigt wird nur im Fenster, von einer Person; ein Skript kann das nicht (E6).'])
    expect(await readFile(join(dir, ENTRIES_NAME), 'utf8')).toBe(afterScript)

    // she confirms it in the window: the mark is gone, and that a script entered it stays written
    await openEntry(page, 'E6')
    await e6.getByTestId('design-confirm-in-window').click()
    await expect(e6.getByTestId('design-door')).toHaveAttribute('data-door', 'confirmed')
    await expect(e6.getByTestId('design-door')).toContainText('Per Skript eingetragen, im Fenster bestätigt am ')
    await expect(e6.getByTestId('design-confirm-in-window')).toHaveCount(0)
    await expect(e6).toHaveAttribute('data-not-ok', 'unchecked')
    const saved = (await designFile(page)).entries.find((e: { id: string }) => e.id === 'E6')
    expect(saved.confirmedInWindow).toMatchObject({ agent: 'person', via: 'window' })
    expect(saved.entered).toMatchObject({ by: 'Planerin', agent: 'person', via: 'script' })
    // confirmed in the window is not "checked against the model"
    expect(saved).not.toHaveProperty('checked')
    expect((await designFile(page)).version).toBe(1)

    // an entry whose door is not known can be confirmed too; one written in the window needs none
    await openEntry(page, 'E2')
    await entry(page, 'E2').getByTestId('design-confirm-in-window').click()
    await expect(entry(page, 'E2').getByTestId('design-door')).toHaveAttribute('data-door', 'confirmed')
    await expect(entry(page, 'E2').getByTestId('design-door')).toContainText('Im Fenster bestätigt am ')
    await panel(page).getByTestId('design-new').click()
    await panel(page).getByTestId('design-form-statement').fill('Kanten gefast')
    await panel(page).getByTestId('design-form-save').click()
    await expect(entry(page, 'E7').getByTestId('design-door')).toHaveAttribute('data-door', 'window')
    await expect(entry(page, 'E7').getByTestId('design-door')).toHaveText('Im Fenster eingetragen')
    await expect(entry(page, 'E7').getByTestId('design-confirm-in-window')).toHaveCount(0)
    const e7 = (await designFile(page)).entries.find((e: { id: string }) => e.id === 'E7')
    expect([e7.provenance.via, e7.history[0].via, e7.entered.via]).toEqual(['window', 'window', 'window'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('in the assembly workspace the door is shown and nothing is confirmed', async ({ page }) => {
  await startWithEntries(page, JSON.stringify(entries(), null, 2))
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('assembly'))
  await page.getByTestId('hud-design').click()
  await expect(entry(page, 'E1').getByTestId('design-door')).toHaveAttribute('data-door', 'unknown')
  await expect(panel(page).getByTestId('design-confirm-in-window')).toHaveCount(0)
})
