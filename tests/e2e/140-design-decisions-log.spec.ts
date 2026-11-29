import { test, expect, type Page } from '@playwright/test'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { ENTRIES_NAME, entries, startWithEntries } from './design-fixture'

/**
 * The project's decisions log from the window (decisions 0190, 0191): the entries panel exports the entries as a page
 * to read, decisions-log.md — every entry in the order written, a superseded one kept and marked — and, with the switch
 * "without provenance", without who, when, source and wording. It is byte for byte the page scripts/export-documents.mjs
 * writes for the same project file and entries file (one builder, design/decisionsLog.ts). Invented data: the shelf
 * unit "Musterregal" of the design fixture. The command runs as a hidden child process.
 */
const run = promisify(execFile)
const panel = (page: Page) => page.getByRole('dialog', { name: 'Entwurfseinträge' })

/** A file the window exports: its suggested name and its bytes */
async function download(page: Page, click: () => Promise<void>): Promise<{ name: string; text: string }> {
  const d = page.waitForEvent('download')
  await click()
  const file = await d
  return { name: file.suggestedFilename(), text: await readFile((await file.path())!, 'utf8') }
}

test('the entries panel exports the decisions log; the export command writes the same page', async ({ page }) => {
  test.setTimeout(90_000)
  const content = JSON.stringify(entries(), null, 2)
  await startWithEntries(page, content)
  await page.getByTestId('hud-design').click()
  const log = await download(page, () => panel(page).getByTestId('design-log-export').click())
  expect(log.name).toBe('decisions-log.md')
  expect(log.text).toContain('# Entscheidungsprotokoll: Musterregal')
  expect(log.text).toContain(`Erzeugt aus den Entwurfseinträgen (${ENTRIES_NAME})`)
  expect(log.text).toContain('Einträge: 5, davon abgelöst: 1.')
  // every entry, in the order written; the superseded one stays, struck through, with what superseded it
  expect([...log.text.matchAll(/^## (E\d+) /gm)].map((m) => m[1])).toEqual(['E1', 'E2', 'E3', 'E4', 'E5'])
  expect(log.text).toContain('## E4 · Entscheidung · abgelöst – gilt nicht mehr\n\n~~Fachboden 16 mm~~\n\n- Abgelöst durch E5 – gilt nicht mehr\n')
  expect(log.text).toContain('- Löst ab: E4\n')
  // who decided, the parts by their labels, the wording
  // (the fixture's entries were written before the door was recorded: not known, never "window")
  expect(log.text).toContain('## E2 · Anforderung · entschieden\n\n**Fachboden mindestens 18 mm**\n\n- Entschieden: Person am 2026-03-01\n- Nicht bekannt, ob im Fenster oder per Skript eingetragen\n- Zeigt im Modell auf: Regal 3 Fachboden\n')
  expect(log.text).toContain('- Zeigt im Modell auf: Regal 1 Seite links (Dicke); Regal 2 Seite rechts\n')
  expect(log.text).toContain('Wortlaut:\n\n> Beide Seiten aus Multiplex.\n')

  // without provenance: for a log that may be published
  await panel(page).getByTestId('design-log-no-provenance').check()
  const plain = await download(page, () => panel(page).getByTestId('design-log-export').click())
  expect(plain.name).toBe('decisions-log.md')
  expect(plain.text).toContain('Ohne Herkunft: Namen, Zeitpunkte, Quellen und Wortlaut sind ausgelassen; ob eine Person, eine KI oder ein Werkzeug entschieden hat, steht da.')
  for (const left of ['Wortlaut:', 'Beide Seiten aus Multiplex.', '- Datum:', '2026-03-01']) expect(plain.text).not.toContain(left)
  expect(plain.text).toContain('**Seiten aus 18 mm Multiplex**')
  expect(plain.text).toContain('**Fachboden mindestens 18 mm**\n\n- Entschieden: Person\n- Nicht bekannt, ob im Fenster oder per Skript eingetragen\n- Zeigt im Modell auf: Regal 3 Fachboden\n')

  // the command, from the project file the window holds and the entries file beside it: the same bytes, both ways
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-log-e2e-'))
  try {
    const file = join(dir, 'Musterregal.abrichten.json')
    await writeFile(file, await page.evaluate(() => JSON.stringify(window.__projectStore.getState().project, null, 2)))
    await writeFile(join(dir, ENTRIES_NAME), content)
    const settings = join(dir, 'settings.json')
    await writeFile(settings, JSON.stringify({ decisionsLog: { provenance: false } }))
    const command = async (out: string, extra: string[] = []): Promise<string> => {
      await run(process.execPath, ['scripts/export-documents.mjs', file, join(dir, out), '--only', 'decisionsLog', ...extra], { cwd: process.cwd(), windowsHide: true })
      return readFile(join(dir, out, 'decisions-log.md'), 'utf8')
    }
    expect(await command('mit') === log.text, 'the decisions log: the same bytes').toBe(true)
    expect(await command('ohne', ['--settings', settings]) === plain.text, 'without provenance: the same bytes').toBe(true)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('an entries file with problems offers no decisions log', async ({ page }) => {
  const bad = entries()
  bad.entries[1] = { ...bad.entries[1], status: 'decidd' }
  await startWithEntries(page, JSON.stringify(bad, null, 2))
  await page.getByTestId('hud-design').click()
  await expect(panel(page).getByTestId('design-problems')).toBeVisible()
  await expect(panel(page).getByTestId('design-log-export')).toHaveCount(0)
})
