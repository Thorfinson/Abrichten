import { test, expect } from '@playwright/test'
import { startWithEntries } from './design-fixture'

/**
 * What the assistant is sent about the findings (decision 0236): the list the window shows, in the checks' own words,
 * with where the person stands with each finding. A finding an entry accepts stands apart with the entry and its
 * reason, never among the open ones; what the statics sections of the context say already is counted, not repeated.
 * The request to the model is stood in for and kept; nothing leaves the machine. Invented data: the shelf unit
 * "Musterregal" of the design fixture, its shelf pushed 8 mm into the left side.
 */
test('a message to the assistant carries the list of findings; an accepted finding is named as accepted with its entry', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('abrichten-settings', JSON.stringify({ apiKey: 'test-key', modelId: 'test/model' }))
    localStorage.removeItem('abrichten-chat-history')
    const w = window as any
    w.__chatRequests = []
    const realFetch = window.fetch.bind(window)
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).includes('/chat/completions')) return realFetch(input, init)
      w.__chatRequests.push(JSON.parse(String(init?.body)))
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Verstanden"}}]}\n\ndata: [DONE]\n\n'))
          controller.close()
        }
      })
      return Promise.resolve(new Response(body, { status: 200 }))
    }
  })
  await startWithEntries(page, null)
  await page.evaluate(() => window.__projectStore.getState().updateBoard('regal', 'fb', { position: { x: 10, y: 350, z: 0 } }))
  const light = page.getByTestId('hud-findings')
  await expect(light).not.toHaveAttribute('data-state', 'pending', { timeout: 10_000 })
  const send = async (text: string): Promise<string> => {
    const before = await page.evaluate(() => (window as any).__chatRequests.length)
    await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(true))
    const chat = page.getByRole('dialog', { name: /KI-Assistent|AI Assistant/ })
    await chat.getByRole('textbox').fill(text)
    await chat.getByRole('textbox').press('Enter')
    await expect.poll(() => page.evaluate(() => (window as any).__chatRequests.length)).toBe(before + 1)
    await expect(chat.getByRole('textbox')).toBeEnabled()
    const requests = await page.evaluate(() => (window as any).__chatRequests)
    await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(false))
    expect(requests[before].messages[0].role).toBe('system')
    return requests[before].messages[0].content
  }

  // the collision is open: it stands among the open findings, in the window's words
  const open = await send('Was ist am Regal noch zu tun?')
  expect(open).toContain('## Befunde der Prüfungen (die Liste, die das Fenster zeigt, in den Worten der Prüfungen; ihre Zeilen höchstens 6000 Zeichen)')
  const row = page.getByTestId('findings-panel').locator('[data-testid="finding"][data-kind="collision"]')
  await light.click()
  await page.getByTestId('findings-panel').getByTestId('findings-severity-all').click()
  const words = (await row.locator('button').first().locator('span.block').last().textContent()) ?? ''
  expect(words).toContain('8 mm')
  expect(open).toContain(`\n- [kritisch · Kollisionen] ${words}\n`)
  expect(open).not.toContain('Angenommen (')
  // what the statics sections say is not said a second time, and the text says so
  expect(open).toMatch(/\n\d+ weiterer? Befunde? der Statik und der Standsicherheit steh(t|en) oben in den Abschnitten zur Statik, ausführlicher/)
  expect(open.indexOf('Statik-Warnungen')).toBeLessThan(open.indexOf('## Befunde der Prüfungen'))

  // the person accepts it, with a reason: an entry in the entries file
  await row.locator('button').first().click()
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
