import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * Same function, same material, the grade of a material, and replace before delete, in the window (decisions 0152,
 * 0154, 0156). Invented kitchen run "Musterzeile": four carcass sides, one of them oak; a project material on two parts.
 */

async function loadRun(page: Page): Promise<void> {
  await page.evaluate(() => {
    const p = (id: string, name: string, x: number, materialId: string) =>
      ({ id, name, width: 19, height: 720, depth: 560, position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId, color: '#d2b48c', role: 'carcass' })
    window.__projectStore.getState().loadProject({
      id: 'p-run', name: 'Musterzeile', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      customMaterials: [{ id: 'eigen', name: 'Eigene Platte', nameEn: 'Own board', category: 'panel', density: 650, eModul: 3000, bendingStrength: 15, defaultThickness: [19], color: '#abcdef', grain: false }],
      assemblies: [{ id: 'a', name: 'Zeile', visible: true, joints: [], boards: [
        p('s1', 'Seite 1', 0, 'eigen'), p('s2', 'Seite 2', 600, 'eigen'), p('s3', 'Seite 3', 1200, 'spanplatte'), p('s4', 'Seite 4', 1800, 'spanplatte'), p('s5', 'Seite 5', 2400, 'eiche')
      ] }]
    })
  })
}

test('same function, same material: the oak side is a finding; its reason makes it accepted', async ({ page }) => {
  await bootWithSample(page)
  await loadRun(page)
  // two of five in the own board, two in chipboard, one oak: no majority
  await page.evaluate(() => window.__projectStore.getState().replaceMaterial('eigen', 'spanplatte', false))
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Befehlspalette' }).fill('gleicher Werkstoff')
  await page.locator('#command-same-material').click()
  const dialog = page.getByRole('dialog', { name: 'Gleiche Funktion, gleicher Werkstoff' })
  await expect(dialog.getByTestId('same-finding-open')).toContainText('Die meisten: Spanplatte 19 mm')
  await expect(dialog.getByTestId('same-finding-open')).toContainText('anderer Werkstoff')
  await dialog.getByTestId('same-reason').getByRole('textbox').first().fill('Sichtseite am Ende der Zeile')
  await dialog.getByTestId('same-reason').getByRole('textbox').first().press('Enter')
  await expect(dialog.getByTestId('same-finding-accepted')).toHaveCount(1)
  await expect(dialog.getByTestId('same-summary')).toHaveText('0 offen von 1 Befunden · 1 Gruppen verglichen')
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[4].materialReason)).toBe('Sichtseite am Ende der Zeile')
})

test('spruce graded C16 in the materials panel; the statics takes its values', async ({ page }) => {
  await bootWithSample(page)
  await loadRun(page)
  await page.evaluate(() => window.__uiStore.getState().setShowMaterialsPanel(true))
  const panel = page.getByRole('dialog', { name: 'Materialien' })
  // spruce is used by no part here: it is among the other catalogue materials, folded, and its grade opens from its row (MaterialsPanel)
  await panel.getByTestId('materials-more').click()
  await panel.getByTestId('material-row-fichte').getByTestId('material-supply').click()
  const spruce = panel.getByTestId('grade-fichte')
  await expect(spruce.getByTestId('grade-summary')).toHaveText('Sortierklasse: keine (die Werte des Werkstoffs)')
  await spruce.getByTestId('grade-edit').click()
  await spruce.getByTestId('grade-class').selectOption('C16')
  // the source is a text field of the project's texts now (spec 13): its field in the window's language
  await spruce.getByTestId('grade-source').getByRole('textbox').first().fill('Händler, visuell')
  await spruce.getByTestId('grade-save').click()
  await expect(spruce.getByTestId('grade-summary')).toHaveText('Sortierklasse: C16 (Händler, visuell) – Statik rechnet mit f_m 16, E 8000, ρ 370')
  expect(await page.evaluate(() => window.__projectStore.getState().project.materialGrades)).toEqual({ fichte: { strengthClass: 'C16', source: 'Händler, visuell' } })
  // a panel gets no grade
  await expect(panel.getByTestId('grade-mdf')).toHaveCount(0)
})

test('spruce whose grade is not known: the statics light counts its part as not checked, as the statics view does', async ({ page }) => {
  await bootWithSample(page)
  await loadRun(page)
  expect(await page.evaluate(() => window.__uiStore.getState().showStaticOverlay)).toBe(false)
  const light = page.getByTestId('hud-statics')
  // one side of spruce as the catalogue has it: every side is checked
  await page.evaluate(() => window.__projectStore.getState().updateBoard('a', 's5', { materialId: 'fichte' }))
  await expect(light).toHaveAttribute('title', /^Kein Teil bricht/)
  await expect(page.getByTestId('hud-statics-unknown')).toHaveCount(0)
  // old stock, its class not known: the part is not checked, and the light says so with its overlay off
  await page.evaluate(() => window.__projectStore.getState().setMaterialGrade('fichte', { strengthClass: 'unknown' }))
  await expect(page.getByTestId('hud-statics-unknown')).toHaveText('1 offen')
  await expect(light).toHaveAttribute('title', /1 offen: 1 Teil nicht geprüft oder unsicher/)
  // the statics view counts the same part
  await light.click()
  await expect(page.getByTestId('static-legend')).toContainText('1 nicht geprüft')
  await expect(page.getByTestId('hud-statics-unknown')).toHaveText('1 offen')
})

test('deleting a material two parts use: replaced first, then deleted; without a replacement it stays', async ({ page }) => {
  await bootWithSample(page)
  await loadRun(page)
  await page.evaluate(() => window.__uiStore.getState().setShowMaterialsPanel(true))
  const panel = page.getByRole('dialog', { name: 'Materialien' })
  await panel.getByRole('button', { name: 'Löschen' }).click()
  const replace = page.getByRole('dialog', { name: 'Werkstoff Eigene Platte ersetzen und löschen' })
  await expect(replace.getByTestId('replace-users')).toHaveText('2 Teile sind aus diesem Werkstoff.')
  // keep: nothing is deleted
  await replace.getByRole('button', { name: 'Behalten' }).click()
  expect(await page.evaluate(() => window.__projectStore.getState().project.customMaterials.length)).toBe(1)
  await page.getByRole('dialog', { name: 'Materialien' }).getByRole('button', { name: 'Löschen' }).click()
  await page.getByTestId('replace-with').selectOption('mdf')
  await page.getByTestId('replace-apply').click()
  const after = await page.evaluate(() => {
    const p = window.__projectStore.getState().project
    return { own: p.customMaterials.length, ids: p.assemblies[0].boards.map((b: { materialId: string }) => b.materialId) }
  })
  expect(after).toEqual({ own: 0, ids: ['mdf', 'mdf', 'spanplatte', 'spanplatte', 'eiche'] })
})
