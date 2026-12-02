import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * Regression: opening the cutting list threw React #310 ("rendered more hooks
 * than during the previous render") because an early `return null` sat above
 * the useMemo hooks, and without an error boundary the whole tree unmounted
 * (white window). Every panel toggle is exercised once; none may raise a page
 * error or empty the root.
 */
const PANEL_SETTERS = [
  'setShowCuttingList', 'setShowBarPlanPanel', 'setShowNestingPanel', 'setShowCostPanel', 'setShowHardwarePanel', 'setShowOrderListPanel',
  'setShowBoringPanel', 'setShowParametersPanel', 'setShowTolerancePanel', 'setShowShopDrawingsPanel',
  'setShowBinderPanel', 'setShowPlanSetPanel', 'setShowKeyDimensionsPanel',
  'setShowKorpusPanel', 'setShowDrawerCalcPanel', 'setShowHingeCalcPanel', 'setShowPanelHub',
  'setShowStaticSummary', 'setShowMeasurementPanel', 'setShowTextsPanel', 'setShowMaterialsPanel', 'setShowRoomPanel', 'setShowCommandPalette',
  'setShowAssemblyDrawer', 'setShowShortcutsOverlay', 'setShowChatPanel', 'setSettingsOpen',
  // the release gate of the workshop outputs (decision 0080)
  'setShowReleasePanel',
  // the one list of findings, docked beside the model (decision 0180)
  'setShowFindingsPanel'
]
/** No panel's toggle: the joint dialog is opened from a selected joint, and the outline of the finished piece is a
 *  switch of the step view (decision 0327), not a panel — as are the step view's numbers, ways and motion (decisions
 *  0350 and 0351) */
const NOT_A_TOGGLE = ['setShowJointDialog', 'setShowFinishedOutline', 'setShowStepNumbers', 'setShowStepWays', 'setShowStepMotion']

test.describe('Panels open without crashing', () => {
  test('cutting list opens and lists parts; the fastener summary stands in the order list', async ({ page }) => {
    await bootWithSample(page)
    const pageErrors: string[] = []
    page.on('pageerror', (e) => pageErrors.push(e.message))

    await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
    await expect(page.locator('table').first()).toBeVisible()
    expect(pageErrors).toEqual([])

    // A joint with fasteners must show up in the order list's summary (joints may span assemblies); the cut list lists
    // what is sawn and names no fastener (decision 0384)
    await page.evaluate(() => {
      const store = window.__projectStore.getState()
      const p = store.project
      const [a, b] = p.assemblies[0].boards
      store.loadProject({
        ...p,
        assemblies: p.assemblies.map((asm: any, i: number) => i !== 0 ? asm : {
          ...asm,
          joints: [{ id: 'jf', type: 'screw', boardA: a.id, boardB: b.id, position: { x: 0, y: 0, z: 0 },
                     fasteners: [{ id: 'f', type: 'wood_screw', diameter: 5, length: 80, quantity: 7 }, { id: 'g', type: 'angle_bracket', diameter: 60, length: 60, quantity: 2 }] }]
        })
      })
    })
    const cut = page.getByRole('dialog', { name: /Zuschnittliste|Cutting List/ })
    await expect(cut.getByTestId('cut-table')).toBeVisible()
    await expect(cut).not.toContainText(/Verbindungsmittel|Fasteners/)
    await expect(cut).not.toContainText('5 × 80')
    await page.evaluate(() => { window.__uiStore.getState().setShowCuttingList(false); window.__uiStore.getState().setShowOrderListPanel(true) })
    const fasteners = page.getByRole('dialog', { name: /Bestellliste|Order List/ }).getByTestId('order-section-fastener')
    await expect(fasteners).toContainText(/Verbindungsmittel|Fasteners/)
    await expect(fasteners).toContainText('5 × 80')
    await expect(fasteners).toContainText('60 × 60')
    expect(pageErrors).toEqual([])
  })

  test('every panel toggle opens and closes without a page error', async ({ page }) => {
    await bootWithSample(page)
    // the list names every panel setter the UI store has, and only setters it has (a new panel must be added)
    const setters = await page.evaluate(() => Object.keys(window.__uiStore.getState()).filter((k) => /^setShow|^setSettingsOpen$/.test(k)).sort())
    expect(setters.filter((s) => !NOT_A_TOGGLE.includes(s))).toEqual([...PANEL_SETTERS].sort())
    const pageErrors: string[] = []
    page.on('pageerror', (e) => pageErrors.push(e.message))
    for (const setter of PANEL_SETTERS) {
      await page.evaluate((s) => { const ui = window.__uiStore.getState(); if (typeof ui[s] === 'function') ui[s](true) }, setter)
      await page.waitForTimeout(120)
      const rootChildren = await page.evaluate(() => document.getElementById('root')?.children.length ?? 0)
      expect(rootChildren, `${setter} emptied the root`).toBeGreaterThan(0)
      await page.evaluate((s) => { const ui = window.__uiStore.getState(); if (typeof ui[s] === 'function') ui[s](false) }, setter)
    }
    expect(pageErrors).toEqual([])
  })

  test('cost panel lists project-defined hardware attached to a board', async ({ page }) => {
    await bootWithSample(page)
    await page.evaluate(() => {
      const store = window.__projectStore.getState()
      const p = store.project
      const first = p.assemblies[0].boards[0]
      store.loadProject({
        ...p,
        customHardware: [{ id: 'hw-x', name: 'Abfallsammler Test', nameEn: 'Waste bin test', category: 'slides', unitPrice: 99 }],
        assemblies: p.assemblies.map((a: any, i: number) => i !== 0 ? a : {
          ...a,
          boards: a.boards.map((b: any) => b.id !== first.id ? b : { ...b, hardware: [{ hardwareId: 'hw-x', quantity: 2 }] })
        })
      })
      window.__uiStore.getState().setShowCostPanel(true)
    })
    await expect(page.getByText(/Abfallsammler Test|Waste bin test/)).toBeVisible()
  })

  test('cutting list leaves hidden assemblies out and says so', async ({ page }) => {
    await bootWithSample(page)
    const { assemblyId, total } = await page.evaluate(() => {
      const a = window.__projectStore.getState().project.assemblies[0]
      return { assemblyId: a.id, total: a.boards.length }
    })
    await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
    const rows = page.locator('table').first().locator('tbody tr')
    await expect(rows).toHaveCount(total)
    await page.evaluate((id) => window.__projectStore.getState().toggleAssemblyVisibility(id), assemblyId)
    await expect(page.getByText(/1 ausgeblendete Baugruppe nicht enthalten|1 hidden assembly not included/)).toBeVisible()
    await expect(rows).toHaveCount(0)
    await page.evaluate((id) => window.__projectStore.getState().toggleAssemblyVisibility(id), assemblyId)
    await expect(rows).toHaveCount(total)
  })
})
