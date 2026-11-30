import type { Page } from '@playwright/test'
import { PROJECT_PATH, fakeDesignMain } from './design-fixture'

/**
 * Research and build in the browser tests (spec 11 parts 5 and 7): the window of the desktop app with the main process
 * stood in for — the entries file beside one project file (./design-fixture) and the files of attachments/ — and an
 * invented tall unit "Musterschrank" with an oven between two sides. No test asks a real provider: the answers come
 * from the stand-in (./assistant-fixture).
 */

/** A result of the (stand-in) web: a maker's page that does not exist */
export const SOURCE = { url: 'https://hersteller.example/musterofen/einbau', title: 'Musterofen – Einbau', passage: 'Nischenbreite 560 bis 568 mm. Über dem Gerät bleiben 5 mm frei.' }

/** Today as the window says a day: YYYY-MM-DD of the time it was read (UTC, as an ISO time starts) */
export const today = (): string => new Date().toISOString().slice(0, 10)

const part = (id: string, name: string, x: number, y: number, z: number, width: number, height: number, depth: number, extra: Record<string, unknown> = {}) =>
  ({ id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#d2b48c', ...extra })

export const musterschrank = () => ({
  id: 'p-tall', name: 'Musterschrank', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'a', name: 'Hochschrank', visible: true, boards: [
    part('links', 'Seite links', 0, 0, 0, 18, 2000, 580), part('rechts', 'Seite rechts', 578, 0, 0, 18, 2000, 580),
    part('unten', 'Boden', 18, 400, 8, 560, 18, 572), part('oben', 'Fachboden', 18, 1018, 8, 560, 18, 572), part('rueck', 'Rückwand', 18, 0, 0, 560, 2000, 8),
    part('ofen', 'Musterofen', 19, 418, 10, 558, 595, 550, { role: 'appliance', materialId: 'stahl' })
  ], joints: [] }]
})

/**
 * Starts the app as the desktop app's window with a held project file: the unit loaded, the entries file as `entries`
 * (null: none yet — the first accepted proposal of entries makes it), and attachments/ empty.
 */
export async function startResearch(page: Page, entries: string | null = null, project: unknown = musterschrank()): Promise<void> {
  await fakeDesignMain(page, entries)
  await page.addInitScript(({ path }) => {
    const w = window as any
    const fake = w.__attachFake = { files: {} as Record<string, number[]>, added: [] as string[] }
    const sha256 = async (bytes: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>)), (b) => b.toString(16).padStart(2, '0')).join('')
    Object.assign(w.electronAPI, {
      attachmentList: async (target: string) => (target !== path ? [] : Promise.all(Object.keys(fake.files).sort().map(async (name) => ({ name, size: fake.files[name].length, hash: await sha256(new Uint8Array(fake.files[name])) })))),
      attachmentAdd: async (_target: string, name: string, bytes: Uint8Array) => {
        const hash = await sha256(bytes)
        fake.files[`${hash}.pdf`] = Array.from(bytes)
        fake.added.push(name)
        return { hash, type: 'application/pdf', file: `${hash}.pdf`, size: bytes.length }
      }
    })
    // each test starts its own conversation
    try { localStorage.removeItem('abrichten-chat-history'); localStorage.removeItem('abrichten-settings') } catch { /* */ }
  }, { path: PROJECT_PATH })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => (window as any).__projectStore && (window as any).__designStore && (window as any).__assistant && typeof (window as any).__assistantStandIn === 'function')
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), project)
  await page.evaluate((path) => window.__uiStore.setState({ projectFile: { path, target: path, hash: 'h' } }), PROJECT_PATH)
  await page.waitForFunction(() => (window as any).__designFake.reads > 0)
  await page.waitForFunction(() => (window as any).__designStore.getState().attachments !== null)
}

/** The part `id` of the window's project, as data */
export const partOf = (page: Page, id: string): Promise<any> =>
  page.evaluate((x) => JSON.parse(JSON.stringify(window.__projectStore.getState().project.assemblies.flatMap((a: any) => a.boards).find((b: any) => b.id === x) ?? null)), id)

/** The entries file as the fake main process holds it; null while there is none */
export const entriesFile = (page: Page): Promise<any> => page.evaluate(() => { const c = (window as any).__designFake.content; return c === null ? null : JSON.parse(c) })

/** What the fake holds of attachments/: the files' names, and the names files were added under */
export const attachments = (page: Page): Promise<{ files: string[]; added: string[] }> =>
  page.evaluate(() => { const f = (window as any).__attachFake; return { files: Object.keys(f.files).sort(), added: f.added } })
