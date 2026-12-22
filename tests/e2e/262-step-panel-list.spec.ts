import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * The step panel reads as a list, not as paragraphs (decisions 0322, 0323; UI review of 2026-11-30): the parts of a
 * step stand once, as rows with their number as a chip, a short name, the way in and marks; every other line names a
 * part by its chip, more than five fold to "+N"; lines that say the same about several parts are one line; a state
 * colours a marker and a lead, never a sentence; what a check covers is behind one disclosure per section; the parts
 * not checked at a step are one line with their count. Invented data: a shelf "Musterregal" on feet, with a stone top.
 */
const STATE_COLOURS = ['rgb(252, 165, 165)', 'rgb(252, 211, 77)', 'rgb(196, 181, 253)', 'rgb(239, 68, 68)', 'rgb(245, 158, 11)', 'rgb(167, 139, 250)', 'rgb(203, 213, 225)', 'rgb(148, 163, 184)']

async function loadShelf(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate(() => {
    const board = (id: string, name: string, [w, h, d]: number[], [x, y, z]: number[], extra: Record<string, unknown> = {}) => ({
      id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', role: 'carcass', ...extra
    })
    const foot = { kind: 'foot', axis: 'y', minusMm: 5, plusMm: 15 }
    const shelves = [1, 2, 3, 4, 5, 6, 7].map((n) => board(`fach${n}`, `Musterfachboden ${n} (lose eingelegt)`, [564, 18, 280], [18, n * 90, 10]))
    const boards = [
      board('f1', 'Musterfuß links', [40, 30, 40], [0, -30, 0], { compensation: foot }),
      board('f2', 'Musterfuß rechts', [40, 30, 40], [560, -30, 0], { compensation: foot }),
      board('links', 'Musterseite links', [18, 720, 300], [0, 0, 0]),
      board('rechts', 'Musterseite rechts', [18, 720, 300], [582, 0, 0]),
      board('boden', 'Musterboden unten', [564, 18, 300], [18, 0, 0]),
      ...shelves,
      board('leiste', 'Musterleiste ohne Werkstoff', [564, 40, 18], [18, 18, 100], { materialId: 'fehlt' }),
      board('platte', 'Musterplatte aus Stein', [600, 30, 300], [0, 720, 0], { materialId: 'granit', weightKg: 40 }),
      board('blende', 'Musterblende (nach Aufmaß, E7)', [600, 80, 18], [0, 750, 0], { origin: 'survey' })
    ]
    const screws = [{ id: 's', type: 'wood_screw', diameter: 4, length: 50, quantity: 2, headType: 'countersunk', material: 'steel' }]
    const joint = (a: string, b: string, type = 'screw', fasteners: unknown[] = screws) => ({ id: `${a}~${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
    window.__projectStore.getState().loadProject({
      id: 'regal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterregal', shortName: 'Regal', visible: true, boards,
        joints: [joint('boden', 'links'), joint('boden', 'rechts'), joint('platte', 'links', 'bed', []), joint('platte', 'rechts', 'bed', []), joint('blende', 'platte', 'glued', [])] }],
      assemblySteps: [
        { id: 's1', title: 'Füße', boardIds: ['f1', 'f2'] },
        { id: 's2', title: 'Korpus', boardIds: ['links', 'rechts', 'boden', ...shelves.map((b) => b.id), 'leiste'] },
        { id: 's3', title: 'Platte', boardIds: ['platte'] },
        { id: 's4', title: 'Blende', boardIds: ['blende'] }
      ]
    })
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyLevel(2)
  })
}
const toStep = async (page: Page, index: number): Promise<void> => {
  await page.evaluate((i) => { const s = window.__uiStore.getState(); s.setAssemblyStep(i); s.setAssemblyLevel(2) }, index)
  await expect(page.getByTestId('assembly-step-state')).not.toHaveAttribute('data-computing', 'true', { timeout: 30_000 })
}
/** How often each of these names is written in the panel's text */
const written = (page: Page, names: string[]) => page.getByTestId('assembly-panel').evaluate((el, list) => {
  const text = (el as HTMLElement).innerText
  return Object.fromEntries(list.map((n) => [n, text.split(n).length - 1]))
}, names)

test('the parts stand once, as rows; every other line names a part by its chip, and more than five fold to "+N"', async ({ page }) => {
  await loadShelf(page)
  await toStep(page, 1)
  const panel = page.getByTestId('assembly-panel')
  const rows = panel.getByTestId('assembly-step-parts').locator('> li')
  await expect(rows).toHaveCount(11)
  // a row: the number as a chip, the name without its remark in brackets, the way it comes in
  const shelf = rows.filter({ has: page.locator('[data-part="fach3"]') })
  await expect(shelf.getByTestId('part-ref')).toHaveText('Regal 8')
  await expect(shelf.getByTestId('assembly-open-part')).toHaveText('Musterfachboden 3')
  await expect(shelf.getByTestId('assembly-open-part')).toHaveAttribute('title', /Regal 8 Musterfachboden 3 \(lose eingelegt\)/)
  await expect(shelf.getByTestId('assembly-part-way')).toHaveAttribute('data-way', /^(front|top|left|right|back)$/)
  // no part's full name is written more than once, though its lines name it again and again: by its chip
  const names = ['Musterseite links', 'Musterseite rechts', 'Musterboden unten', 'Musterfachboden 1', 'Musterfachboden 7']
  for (const [name, count] of Object.entries(await written(page, names))) expect(count, name).toBeLessThanOrEqual(1)
  expect((await written(page, ['(lose eingelegt)']))['(lose eingelegt)']).toBe(0)
  // "level" is about the bottom and seven shelves: five chips and "+3", which unfolds in place
  const level = panel.getByTestId('assembly-step-checks').locator('[data-kind="level"]')
  await expect(level.locator('[data-lead]')).toHaveText(/^(Waage|Level):$/)
  await expect(level.getByTestId('part-ref')).toHaveCount(5)
  const more = level.getByTestId('part-refs-more')
  await expect(more).toHaveText('+3')
  await expect(more).toHaveAccessibleName(/^3 (weitere Teile|more parts)$/)
  await more.click()
  await expect(level.getByTestId('part-ref')).toHaveCount(8)
  await level.getByTestId('part-refs-less').click()
  await expect(level.getByTestId('part-ref')).toHaveCount(5)

  // a chip is a button named by the part's full name, with the cut size in its tooltip; it selects and frames the part
  const chip = panel.getByTestId('assembly-step-checks').locator('[data-kind="plumb"]').getByRole('button', { name: 'Regal 3 Musterseite links' })
  await expect(chip).toHaveText('Regal 3')
  await expect(chip).toHaveAttribute('title', /^Regal 3 Musterseite links · 720 × 300 × 18 mm$/)
  const framed = await page.evaluate(() => window.__uiStore.getState().frameRequest.n)
  await chip.click()
  expect(await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).toEqual(['links'])
  expect(await page.evaluate(() => window.__uiStore.getState().frameRequest)).toEqual({ ids: ['links'], n: framed + 1 })
  await expect(chip).toHaveAttribute('aria-pressed', 'true')
  // from the keyboard too
  const other = panel.getByTestId('assembly-step-checks').locator('[data-kind="plumb"]').getByRole('button', { name: 'Regal 4 Musterseite rechts' })
  await other.focus()
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).toEqual(['rechts'])
})

test('a state colours a marker and a lead, never a sentence; marks stand in the part\'s row', async ({ page }) => {
  await loadShelf(page)
  const panel = page.getByTestId('assembly-panel')
  // the stone top: two people, a slab that is set once
  await toStep(page, 2)
  const crew = panel.getByTestId('assembly-step-before').locator('[data-kind="crew"]')
  await expect(crew).toHaveAttribute('data-state', 'warning')
  await expect(crew.locator('[data-state-dot="warning"]')).toHaveCount(1)
  await expect(crew.locator('[data-lead]')).toHaveText(/^(Zwei Personen|Two people):$/)
  await expect(crew.getByTestId('part-ref')).toHaveText('Regal 14')
  expect(await crew.locator('[data-lead]').evaluate((el) => getComputedStyle(el).color)).toBe('rgb(252, 211, 77)')
  expect(STATE_COLOURS).not.toContain(await crew.evaluate((el) => getComputedStyle(el).color))
  await expect(panel.getByTestId('assembly-step-parts').locator('[data-mark="twoPeople"]')).toHaveCount(1)
  // the strip cut after a survey: its mark in its row; the hold point names what the lines above list, without the list
  await toStep(page, 3)
  await expect(panel.getByTestId('assembly-step-parts').locator('[data-mark="toMeasure"]')).toHaveCount(1)
  const hold = panel.getByTestId('assembly-hold-point')
  // in the order of the work: measure, then glue (decision 0472)
  await expect(hold).toHaveAttribute('data-reasons', 'toMeasure glue')
  await expect(hold.getByTestId('part-ref')).toHaveCount(0)
  await expect(panel.getByTestId('assembly-step-before').locator('[data-kind="toMeasure"]').getByTestId('part-ref')).toHaveText('Regal 15')
  await expect(hold.locator('li').first()).toContainText('☐')
  // what to do before is the tick list; what if it does not fit is a click away, said by its own words
  await expect(hold.getByText(/^(Wenn es nicht passt: vor dem Leimen aufhören|If it does not fit: stop before gluing)/)).toBeHidden()
  await hold.getByTestId('assembly-hold-if-not').locator('summary').click()
  await expect(hold.getByText(/^(Wenn es nicht passt: vor dem Leimen aufhören|If it does not fit: stop before gluing)/)).toBeVisible()
  // on every step: nothing longer than a lead is painted in a state's colour
  for (const i of [0, 1, 2, 3]) {
    await toStep(page, i)
    const painted = await panel.evaluate((el, colours) => [...el.querySelectorAll('*')].filter((x) => {
      const own = [...x.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? '').join('').trim()
      return own.length > 60 && colours.includes(getComputedStyle(x).color)
    }).map((x) => (x.textContent ?? '').slice(0, 80)), STATE_COLOURS)
    expect(painted, `step ${i + 1}`).toEqual([])
  }
})

test('lines that say the same are one line; what a check covers is one disclosure; not checked is a count', async ({ page }) => {
  await loadShelf(page)
  const panel = page.getByTestId('assembly-panel')
  // two feet that take up the same: one line with their count and two chips, and the mark in each row
  await toStep(page, 0)
  const comp = panel.getByTestId('assembly-step-compensation')
  await expect(comp.getByTestId('step-line')).toHaveCount(1)
  await expect(comp.locator('[data-lead]')).toHaveText(/^(2 Teile gleichen aus|2 parts compensate):$/)
  await expect(comp.getByTestId('part-ref')).toHaveText(['Regal 1', 'Regal 2'])
  await expect(panel.getByTestId('assembly-step-parts').locator('[data-mark="compensates"]')).toHaveCount(2)
  // the ways in: one line per way
  await toStep(page, 1)
  const ways = panel.getByTestId('assembly-step-way')
  expect(await ways.count()).toBeLessThanOrEqual(5)
  await expect(ways.first().locator('[data-lead]')).toHaveText(/^(Von (vorn|oben|links|rechts|hinten)|From (the front|above|the left|the right|the back)):$/)
  // what the check covers: closed as it starts, its words a click away; three sections, each once
  const methods = panel.getByTestId('assembly-method')
  await expect(methods).toHaveCount(3)
  await expect(panel.getByText(/^(Geprüft: ein gerader Weg|Checked: a straight way)/)).toBeHidden()
  await methods.first().locator('summary').click()
  await expect(panel.getByText(/^(Geprüft: ein gerader Weg|Checked: a straight way)/)).toBeVisible()
  await expect(panel.getByText(/(Nicht geprüft: Drehen und Kippen|Not checked: turning and tilting)/)).toHaveCount(1)
  // a part the check cannot rate (no material): not known who lifts it, and not checked at this step — one line with
  // the count, in the state "not checked", which unfolds to its chip; it is information, not a warning
  await expect(panel.getByTestId('assembly-step-before').locator('[data-kind="weightUnknown"]')).toHaveAttribute('data-state', 'unknown')
  const unchecked = panel.getByTestId('assembly-step-state').locator('[data-kind="notChecked"]')
  await expect(unchecked).toHaveAttribute('data-state', 'notChecked')
  await expect(unchecked).not.toHaveAttribute('data-warn', 'true')
  await expect(unchecked.getByTestId('part-ref')).toHaveCount(0)
  await expect(unchecked.getByTestId('part-refs-count')).toHaveText(/^1 (Teil|part)/)
  await unchecked.getByTestId('part-refs-count').click()
  await expect(unchecked.getByTestId('part-ref')).toHaveText('Regal 13')
  // counts in words that count: no plural in brackets anywhere in the panel
  expect(await panel.evaluate((el) => /\((s|n|e|en)\)/.test((el as HTMLElement).innerText))).toBe(false)
  await expect(panel.getByTestId('assembly-step-checks').locator('[data-kind="joints"] [data-lead]')).toHaveText(/^(2 Verbindungen, 4 Verbindungsmittel|2 joints, 4 fasteners):$/)
})
