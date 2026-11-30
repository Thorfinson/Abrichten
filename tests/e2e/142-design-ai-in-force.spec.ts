import { test, expect } from '@playwright/test'
import { entries, startWithEntries } from './design-fixture'
import { standIn, standInLog, systemOf } from './assistant-fixture'

/**
 * What the assistant is sent with a message (decision 0193): the decisions in force of the project's entries file,
 * in short, whatever is selected — also one about the whole piece that points at no part — and the rule that a change
 * against one of them is named as such and that the assistant does not decide. A superseded entry's statement is
 * never sent as valid. The provider is the stand-in (spec 11): it answers from a script and keeps what it was asked;
 * nothing leaves the machine. Invented data: the shelf unit "Musterregal" of the design fixture.
 */
test('a message to the assistant carries the decisions in force, also one no selected part is linked to', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('abrichten-settings')
    localStorage.removeItem('abrichten-chat-history')
  })
  // a decision about the whole piece: decided by a person, with its reason, pointing at no part and at no entry
  const whole = { id: 'E6', kind: 'decision', statement: 'Alles sichtbare Holz ist Multiplex', reason: 'Ein Material, eine Kante.', status: 'decided',
    history: [{ status: 'decided', agent: 'person', at: '2026-03-01' }] }
  const file = entries([whole])
  file.lastEntryNo = 6
  await startWithEntries(page, JSON.stringify(file, null, 2))
  await standIn(page, [{ text: 'Verstanden' }])
  // the left side is selected: only E1 points at it
  await page.evaluate(() => window.__uiStore.getState().selectBoard('regal', 'sl'))
  await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(true))
  const chat = page.getByRole('dialog', { name: /KI-Assistent|AI Assistant/ })
  await chat.getByRole('textbox').fill('Mach die Seiten aus Spanplatte')
  await chat.getByRole('textbox').press('Enter')
  await expect(chat.getByText('Verstanden')).toBeVisible()

  const requests = await standInLog(page)
  expect(requests).toHaveLength(1)
  // what the assistant is told before the conversation: its rules, then the project with its findings and entries
  const prompt: string = systemOf(requests[0])
  // (the rules are written once, in English, for the model: spec 11 part 2, decision 0359)
  expect(requests[0].system.stable).toContain('1. **You decide nothing.**')
  expect(requests[0].system.changing).toContain('Geltende Entscheidungen (')
  // the rule, where the assistant's rules are
  expect(requests[0].system.stable).toContain('6. **Decisions in force** (listed below when the project has entries) hold for the whole piece, also for parts that are not selected. If a suggestion of yours goes against one of them, say so first and name its id')
  // the project comes in outline, with what is selected: the left side, not the other parts with their sizes
  expect(requests[0].system.changing).toMatch(/selected \(1; what the person points at\):\n- Regal 1 Seite links \[id sl\] · assembly Regal · 18 × 700 × 300 mm/)
  expect(requests[0].system.changing).not.toContain('[id sr]')
  // the decisions in force, in short: the whole-piece decision and the decided requirement on the shelf, neither linked to the selection
  expect(prompt).toContain('Geltende Entscheidungen (entschieden oder im Modell, nicht abgelöst; kurz, höchstens 8000 Zeichen)')
  expect(prompt).toContain('\n- E6 [Entscheidung, entschieden] Alles sichtbare Holz ist Multiplex – Grund: Ein Material, eine Kante.\n')
  expect(prompt).toContain('\n- E2 [Anforderung, entschieden] Fachboden mindestens 18 mm\n')
  // the entries around the selection stay, with their detail
  expect(prompt).toContain('Ausgewählt: Einträge um Regal 1 Seite links')
  expect(prompt).toContain('- E1 [Entscheidung, vorgeschlagen] Seiten aus 18 mm Multiplex (weil: betrifft Regal 1 Seite links)')
  // a proposal is not in force, and the superseded entry's statement is not sent at all. (The proposed entry may stand
  // among the findings once the window's list is worked out — "never checked against the model" —, which is no claim
  // that it is in force: the list of the decisions in force is what is asked here.)
  const inForce = prompt.slice(prompt.indexOf('Geltende Entscheidungen ('), prompt.indexOf('Ausgewählt: Einträge um'))
  expect(inForce).toContain('E6 [Entscheidung, entschieden]')
  expect(inForce).not.toContain('Fachboden 19 mm')
  expect(prompt).not.toContain('Fachboden 16 mm')
  // the fixture's file was written before the door was recorded (decision 0194): said in one line, never as "window"
  expect(prompt).toContain('\nBei 3 der geltenden Einträge ist nicht bekannt, ob sie im Fenster oder per Skript eingetragen wurden.\n')
  expect(prompt.indexOf('Geltende Entscheidungen (')).toBeLessThan(prompt.indexOf('Ausgewählt: Einträge um'))
})
