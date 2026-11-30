import { test, expect } from '@playwright/test'
import { startWithEntries } from './design-fixture'
import { standIn, standInLog, systemOf } from './assistant-fixture'
import { openFinding, unfoldAllChecks, unfoldCheck } from './findings-helpers'

/**
 * What the assistant is sent about the findings (decision 0236): the list the window shows, in the checks' own words,
 * with where the person stands with each finding. A finding an entry accepts stands apart with the entry and its
 * reason, never among the open ones. The list is whole: the statics' findings stand in it like every other check's
 * (spec 11 part 2: the statics sections that said them before are no longer sent; the assistant asks its tools).
 * The provider is the stand-in (spec 11): it answers from a script and keeps what it was asked; nothing leaves the
 * machine. Invented data: the shelf unit "Musterregal" of the design fixture, its shelf pushed 8 mm into the left side.
 */
test('a message to the assistant carries the list of findings; an accepted finding is named as accepted with its entry', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('abrichten-settings')
    localStorage.removeItem('abrichten-chat-history')
  })
  await startWithEntries(page, null)
  await standIn(page, [{ text: 'Verstanden' }, { text: 'Verstanden' }])
  await page.evaluate(() => window.__projectStore.getState().updateBoard('regal', 'fb', { position: { x: 10, y: 350, z: 0 } }))
  const light = page.getByTestId('hud-findings')
  await expect(light).not.toHaveAttribute('data-state', 'pending', { timeout: 10_000 })
  /** Sends a message and gives what the assistant was told before the conversation: its rules, then the project */
  const send = async (text: string): Promise<string> => {
    const before = (await standInLog(page)).length
    await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(true))
    const chat = page.getByRole('dialog', { name: /KI-Assistent|AI Assistant/ })
    await chat.getByRole('textbox').fill(text)
    await chat.getByRole('textbox').press('Enter')
    await expect(chat.getByTestId('chat-answer')).toHaveCount(before + 1)
    await expect(chat.getByRole('button', { name: /^(Senden|Send)$/ })).toBeVisible()
    const requests = await standInLog(page)
    expect(requests).toHaveLength(before + 1)
    await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(false))
    // the findings follow the project: they are part of what changes, not of the assistant's rules
    expect(requests[before].system.stable).not.toContain('## Befunde der Prüfungen')
    return systemOf(requests[before])
  }

  // the collision is open: it stands among the open findings, in the window's words
  const open = await send('Was ist am Regal noch zu tun?')
  expect(open).toContain('## Befunde der Prüfungen (die Liste, die das Fenster zeigt, in den Worten der Prüfungen; ihre Zeilen höchstens 6000 Zeichen)')
  const row = page.getByTestId('findings-panel').locator('[data-testid="finding"][data-kind="collision"]')
  await light.click()
  await page.getByTestId('findings-panel').getByTestId('findings-severity-all').click()
  // the list opens as its checks (decision 0334); a finding's whole sentence stands in its opened row
  await unfoldCheck(page.getByTestId('findings-panel'), 'collision')
  await openFinding(row)
  const words = (await row.getByTestId('finding-text').textContent()) ?? ''
  expect(words).toContain('8 mm')
  expect(open).toContain(`\n- [kritisch · Kollisionen] ${words}\n`)
  expect(open).not.toContain('Angenommen (')
  // the statics' findings stand in the list too: no section before it says them, and nothing refers to one
  expect(open).not.toContain('Abschnitten zur Statik')
  expect(open).not.toContain('Statik-Warnungen')
  // (every check unfolded: a row's line carries its finding's whole sentence as its tooltip)
  await unfoldAllChecks(page.getByTestId('findings-panel'))
  const statics = page.getByTestId('findings-panel').locator('[data-testid="finding"][data-kind="statics"], [data-testid="finding"][data-kind="stability"]')
  for (const text of await statics.getByTestId('finding-line').evaluateAll((lines) => lines.map((el) => el.getAttribute('title') ?? ''))) expect(open).toContain(text)
  // the project comes before the findings, in outline
  expect(open.indexOf('## The project in outline')).toBeLessThan(open.indexOf('## Befunde der Prüfungen'))

  // the person accepts it, with a reason: an entry in the entries file
  await openFinding(row)
  await row.getByTestId('finding-accept').click()
  await row.getByTestId('finding-reason-input').fill('Nut wird vor Ort gefräst')
  await row.getByTestId('finding-reason-input').press('Enter')
  await expect(row).toHaveAttribute('data-state', 'accepted')

  const accepted = await send('Und jetzt?')
  expect(accepted).toContain('\nAngenommen (1 Befund): Die Person lässt ihn mit Begründung so, festgehalten als Entwurfseintrag. Behandle ihn nicht als offen')
  expect(accepted).toContain(`\n- [kritisch · Kollisionen] ${words} – angenommen mit E1: Nut wird vor Ort gefräst\n`)
  // named once: as accepted, never as open
  expect(accepted.split(words).length - 1).toBe(1)
  // the entry itself is among the decisions in force, after the findings
  expect(accepted).toContain('- E1 [Entscheidung, im Modell] Befund angenommen, bleibt wie er ist: Kollisionen – Grund: Nut wird vor Ort gefräst')
  expect(accepted.indexOf('## Befunde der Prüfungen')).toBeLessThan(accepted.indexOf('Geltende Entscheidungen ('))
})
