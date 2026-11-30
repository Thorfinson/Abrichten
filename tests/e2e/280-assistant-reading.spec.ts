import { test, expect } from '@playwright/test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { projectFileContent } from '../../src/shared/projectFile'
import { projectOf, read, script, start, tool } from './assistant-fixture'

/**
 * The assistant's reading tools in the window (spec 11 part 2, acceptance criterion 4): for an invented project they
 * return the verdicts, the findings and the query answers scripts/evaluate-project.mjs gives for the same project as a
 * file. The script is run as a command, on the file the window would save; the tools are run by name in the window,
 * where they read the window's own run of the statics and the list of findings the views show. The list the window
 * shows works out more checks than the script (the drilling list, the cross-checks of the outputs): for every check
 * both worked out, the findings are the same, in the same words.
 */
test('the reading tools return what the script returns for the same project', async ({ page }) => {
  await start(page)
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-e2e-reading-'))
  try {
    const file = join(dir, 'Musterregal.abrichten.json')
    await writeFile(file, projectFileContent(await projectOf(page)))
    const outside = JSON.parse((await script(['scripts/evaluate-project.mjs', file])).stdout)
    expect(outside.statics.parts.length).toBe(5)

    // the statics: the same verdict per part, the same problems, the same scope
    const statics = await read(page, 'statics')
    expect(statics.ok).toBe(true)
    expect(statics.data.statics).toEqual(outside.statics)
    expect(statics.data.scope).toEqual(outside.scope)
    expect(statics.data.payloadKg).toBe(outside.payloadKg)
    // a part is read by its verdict: the brace turned at an angle is not known, never ok, whatever its own rating says
    const brace = statics.data.statics.parts.find((p: any) => p.id === 'strebe')
    expect(brace.verdict).toBe('unknown')
    expect(statics.text).toContain('[unknown] Regal 5 Strebe [id strebe]')
    // what the model is handed is that text
    expect((await tool(page, 'statics')).text).toBe(statics.text)

    // the findings: the list the window shows
    const findings = await read(page, 'findings', { include_info: true })
    expect(findings.data.source).toBe('window')
    const mine = new Map<string, any>(findings.data.all.list.map((f: any) => [f.key, f]))
    // every finding the script gives is in the window's list, with the same severity and the same words
    for (const f of outside.findings.list) expect(mine.get(f.key), f.key).toEqual(f)
    expect(outside.findings.list.length).toBeGreaterThan(5)
    // and the window's list gives no other finding of a check the script worked out too
    const notByScript = new Set<string>([...outside.findings.pending, ...outside.findings.absent])
    const theirs = new Set<string>(outside.findings.list.map((f: any) => f.key))
    for (const f of findings.data.all.list) if (!notByScript.has(f.kind)) expect(theirs.has(f.key), `${f.key} is the window's alone`).toBe(true)
    // where the person stands is said with each: nothing is accepted or seen here
    expect(findings.data.list.every((f: any) => f.state === 'open')).toBe(true)
    expect(findings.text).toContain('read from the list the window shows')
    expect(findings.text).toContain('{collision:')

    // a spatial question: the parts at the bottom's height and not on the floor
    const query = JSON.parse((await script(['scripts/evaluate-project.mjs', '--parts', '--at', 'y=340', '--not-at', 'y=0', file])).stdout)
    const parts = await read(page, 'find_parts', { at: { y: 340 }, not_at: { y: 0 } })
    expect(parts.data.parts).toEqual(query.parts)
    expect(parts.data.scope).toEqual(query.scope)
    expect(parts.data.query).toEqual(query.query)
    expect(query.parts.map((p: any) => p.id)).toEqual(['boden'])
    const region = JSON.parse((await script(['scripts/evaluate-project.mjs', '--parts', '--region', '0,-,-,700,-,-', '--inside', file])).stdout)
    expect((await read(page, 'find_parts', { region: { min: { x: 0 }, max: { x: 700 } }, inside: true })).data.parts).toEqual(region.parts)
    expect(region.parts.length).toBe(4)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the outline says what the lights of the status row count, and reading changes nothing', async ({ page }) => {
  await start(page)
  const before = projectFileContent(await projectOf(page))
  const outline = await read(page, 'project_outline')
  expect(outline.ok).toBe(true)
  // the statics light of the HUD and the outline count the same parts
  const light = page.getByTestId('hud-statics')
  await expect(light.getByTestId('hud-statics-count')).toHaveText(String(outline.data.lights.statics.fail))
  await expect(light.getByTestId('hud-statics-unknown')).toContainText(String(outline.data.lights.statics.notKnown))
  await expect(page.getByTestId('hud-collision-count')).toHaveText(String(outline.data.lights.collisions.count))
  expect(outline.data.lights.collisions.count).toBe(1)
  // the findings light counts what asks for attention: critical and warning, and apart what is open
  const f = outline.data.lights.findings
  await expect(page.getByTestId('hud-findings-count')).toHaveText(String(f.critical + f.warning))
  await expect(page.getByTestId('hud-findings-unknown')).toContainText(String(f.open))
  expect(outline.text).toContain('- Zusatz [id z]: 1 part, unticked')
  // every reading tool, one after the other: none changes the model, makes an undo step or a proposal
  for (const [name, input] of [['find_parts', { name: 'seite' }], ['part_details', { ids: ['boden'] }], ['statics', {}], ['findings', {}], ['key_dimensions', {}], ['room', {}],
    ['appliance_installation', {}], ['entries', {}], ['actions_reference', {}], ['proposal_impact', {}]] as const) {
    const told = await tool(page, name, input)
    expect(typeof told.text, name).toBe('string')
    expect(told.proposalId, name).toBeUndefined()
  }
  expect(projectFileContent(await projectOf(page))).toBe(before)
  expect(await page.evaluate(() => (window.__projectStore.temporal as any).getState().pastStates.length)).toBe(0)
  await expect(page.getByTestId('proposal-card')).toHaveCount(0)
  expect((await tool(page, 'key_dimensions')).text).toContain('K1 Lichte Breite: 564 +1 / −1')
  expect((await tool(page, 'entries')).text).toBe('entries: none (no entries file beside the project file)')
})
