import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * The assembly step that fits a drawer lists its hardware (spec 04): the runner on the drawer's parts with its
 * article number and the accessories bought with it, in the step panel of the assembly workspace. Invented "Musterregal".
 */
test('the step that fits the drawer lists its runner and the couplings', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => {
    const board = (id: string, extra = {}) => ({ id, name: id, width: 500, height: 18, depth: 400, position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', ...extra })
    window.__projectStore.getState().loadProject({
      id: 'steps', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      customHardware: [{ id: 'ms', name: 'Musterschiene', nameEn: 'Sample runner', category: 'slides', unitPrice: 20, articleNo: 'MS-450',
        accessories: [{ name: 'Kupplung', articleNo: 'K-2', quantity: 2 }] }],
      assemblies: [
        { id: 'c', name: 'Musterregal', visible: true, joints: [], boards: [board('Seite', { width: 18, height: 720 })] },
        { id: 'd', name: 'Schubkasten', visible: true, joints: [], boards: [board('Kastenboden', { position: { x: 30, y: 100, z: 0 }, role: 'drawer', hardware: [{ hardwareId: 'ms', quantity: 1 }] })] }
      ],
      assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['Seite'] }, { id: 's2', title: 'Schubkasten einsetzen', boardIds: ['Kastenboden'] }]
    })
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyStep(0)
  })
  const panel = page.getByTestId('assembly-panel')
  await expect(panel).toContainText('Keine Beschläge an den Teilen dieses Schritts.')
  await panel.getByRole('button', { name: /Nächster|Next/ }).click()
  const hardware = panel.getByTestId('assembly-step-hardware')
  await expect(hardware).toContainText('1 × Musterschiene (Art.-Nr. MS-450)')
  await expect(hardware).toContainText('+ 2 × Kupplung (Art.-Nr. K-2)')
})
