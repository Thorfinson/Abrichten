import type { Page } from '@playwright/test'
import { execFile } from 'node:child_process'

/**
 * The assistant's door in the browser (spec 11 parts 2 and 3): the tools are run by name through the window's test
 * handle (`window.__assistant`, src/renderer/src/assistant/run.ts), as a conversation runs them; no provider, no key.
 * Invented data: a shelf unit "Musterregal" — two sides, a bottom that nothing holds, a rail that lies 8 mm deep in the
 * left side (a collision), an unticked assembly, one key dimension between the sides.
 */
/** The repository: the tests run from it (playwright.config.ts) */
export const ROOT = process.cwd()

const board = (id: string, name: string, w: number, h: number, d: number, x: number, y: number, z: number, extra: Record<string, unknown> = {}) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#d2b48c', ...extra
})

export const musterregal = () => ({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'r', name: 'Regal', visible: true, joints: [], boards: [
      board('links', 'Seite links', 18, 720, 300, 0, 0, 0, { grainDirection: 'height' }), board('rechts', 'Seite rechts', 18, 720, 300, 582, 0, 0, { grainDirection: 'height' }),
      board('boden', 'Boden', 564, 18, 300, 18, 340, 0, { grainDirection: 'width' }),
      board('leiste', 'Leiste', 200, 40, 20, 10, 100, 280),
      board('strebe', 'Strebe', 300, 18, 60, 900, 0, 0, { grainDirection: 'width', rotation: { x: 0, y: 0, z: 20 } })
    ] },
    { id: 'z', name: 'Zusatz', visible: false, joints: [], boards: [board('extra', 'Brett', 400, 18, 300, 1500, 500, 0)] }
  ],
  keyDimensions: [{ id: 'kd-licht', name: 'Lichte Breite', a: { boardId: 'links', face: '+x' }, b: { boardId: 'rechts', face: '-x' }, target: 564, minus: 1, plus: 1 }]
})

/** One change of four actions: the rail out of the side, the right side 10 mm further out, a new shelf with a named id,
 *  the bottom removed */
export const CHANGE = [
  { action: 'updateBoard', args: ['r', 'leiste', { position: { x: 18, y: 100, z: 280 } }] },
  { action: 'updateBoard', args: ['r', 'rechts', { position: { x: 592, y: 0, z: 0 } }] },
  { action: 'addBoard', args: ['r', { id: 'fach', name: 'Fachboden', width: 574, height: 18, depth: 280, position: { x: 18, y: 500, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#d2b48c' }] },
  { action: 'removeBoard', args: ['r', 'boden'] }
]

/** Starts the app without the welcome dialog and waits for the stores and the assistant's handle */
export async function boot(page: Page): Promise<void> {
  await page.addInitScript(() => { try { localStorage.setItem('abrichten-welcomed', '1') } catch { /* */ } })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => (window as any).__projectStore && (window as any).__assistant)
}

/** Starts the app with the invented shelf unit loaded */
export async function start(page: Page): Promise<void> {
  await boot(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), musterregal())
}

export interface Told { ok: boolean; text: string; proposalId?: string; stale?: boolean }

/** Runs a tool by name, as the conversation does: what the model is handed */
export const tool = (page: Page, name: string, input: unknown = {}): Promise<Told> =>
  page.evaluate(([n, i]) => (window as any).__assistant.runTool(n, i), [name, input] as const)

/** A reading with what its text was made from */
export const read = (page: Page, name: string, input: unknown = {}): Promise<{ ok: boolean; text: string; data: any }> =>
  page.evaluate(([n, i]) => (window as any).__assistant.read(n, i), [name, input] as const)

export const accept = (page: Page, id: string): Promise<Told> => page.evaluate((x) => (window as any).__assistant.accept(x), id)
export const discard = (page: Page, id: string): Promise<Told> => page.evaluate((x) => (window as any).__assistant.discard(x), id)

/** The project the window holds, as data */
export const projectOf = (page: Page): Promise<any> => page.evaluate(() => JSON.parse(JSON.stringify(window.__projectStore.getState().project)))

/** Whether the window's project is the very object `mark` named earlier (window.__marked) */
export const markProject = (page: Page): Promise<void> => page.evaluate(() => { (window as any).__marked = window.__projectStore.getState().project })
export const isMarked = (page: Page): Promise<boolean> => page.evaluate(() => (window as any).__marked === window.__projectStore.getState().project)

/** A script of the repository as a child process without a window: its stdout, whatever its exit code */
export function script(args: string[]): Promise<{ stdout: string; code: number }> {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, args, { cwd: ROOT, windowsHide: true, maxBuffer: 64 * 1024 * 1024 }, (err, stdout) => {
      if (err && typeof (err as { code?: unknown }).code !== 'number') reject(err)
      else resolve({ stdout, code: err ? (err as unknown as { code: number }).code : 0 })
    })
  })
}

/** Where a named object of the 3D scene is (its world position), or null when the scene has none of that name */
export const sceneObject = (page: Page, name: string): Promise<{ x: number; y: number; z: number; visible: boolean } | null> =>
  page.evaluate((n) => {
    const o = (window as any).__r3f.scene.getObjectByName(n)
    if (!o) return null
    const p = new (window as any).__r3f.THREE.Vector3()
    o.getWorldPosition(p)
    return { x: p.x, y: p.y, z: p.z, visible: o.visible }
  }, name)
