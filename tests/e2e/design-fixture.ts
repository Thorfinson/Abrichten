import type { Page } from '@playwright/test'

/**
 * The design module in the browser (specs 06 and 09): the main process is stood in for by a small fake that
 * holds one entries file beside one project file (src/main/designFile.ts does it for real, tested in
 * tests/unit/design-headless.test.mjs). Hash = content, as in 36-changed-file.spec.ts. Invented data: a shelf
 * unit "Musterregal".
 */
export const PROJECT_PATH = '/Werkstatt/Projekte/Musterregal.abrichten.json'
export const ENTRIES_NAME = 'Musterregal.abrichten.entwurf.json'

const board = (id: string, name: string, [x, y, z]: number[], [w, h, d]: number[]) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: 'carcass'
})

export const musterregal = () => ({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de',
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('sl', 'Seite links', [0, 0, 0], [18, 700, 300]),
    board('sr', 'Seite rechts', [582, 0, 0], [18, 700, 300]),
    board('fb', 'Fachboden', [18, 350, 0], [564, 16, 280])
  ] }]
})

/** Entries as a person or a script might write them: no fingerprints yet (never checked against the model) */
export const entries = (extra: Record<string, unknown>[] = []) => ({
  format: 'abrichten-entwurf', version: 1, project: { id: 'musterregal' }, lastEntryNo: 5,
  entries: [
    { id: 'E1', kind: 'decision', statement: 'Seiten aus 18 mm Multiplex', status: 'proposed', wording: 'Beide Seiten aus Multiplex.',
      date: '2026-03-01', variants: [{ text: 'Spanplatte', rejected: true, reason: 'Kanten sichtbar' }],
      provenance: { agent: 'ai', at: '2026-03-01' },
      links: [{ kind: 'part', id: 'sl', field: 'thickness' }, { kind: 'part', id: 'sr' }] },
    { id: 'E2', kind: 'requirement', statement: 'Fachboden mindestens 18 mm', status: 'decided',
      check: { kind: 'dimension', field: 'thickness', min: 18 }, links: [{ kind: 'part', id: 'fb' }],
      history: [{ status: 'decided', agent: 'person', at: '2026-03-01' }] },
    { id: 'E3', kind: 'finding', statement: 'Altes Mittelteil wackelt', status: 'decided', links: [{ kind: 'part', id: 'weg' }],
      history: [{ status: 'decided', agent: 'person' }] },
    { id: 'E4', kind: 'decision', statement: 'Fachboden 16 mm', status: 'superseded', links: [{ kind: 'part', id: 'fb' }] },
    { id: 'E5', kind: 'decision', statement: 'Fachboden 19 mm', status: 'proposed', links: [{ kind: 'part', id: 'fb' }],
      relations: [{ kind: 'supersedes', to: 'E4' }, { kind: 'dependsOn', to: 'E2' }] },
    ...extra
  ]
})

/** The fake main process: designRead / designWrite for the one entries file; `content` null: there is none */
export async function fakeDesignMain(page: Page, content: string | null): Promise<void> {
  await page.addInitScript(({ content, path, name }) => {
    try { localStorage.setItem('abrichten-welcomed', '1') } catch { /* */ }
    const w = window as any
    // lagging: the file changed and the window has not looked yet — reads still answer "same" until a write
    // finds out (a timer of the window could otherwise look in between)
    const f = w.__designFake = { content: content as string | null, reads: 0, lagging: false, writes: [] as { expected: string | null; content: string }[] }
    w.electronAPI = {
      designRead: async (target: string, known?: string | null) => {
        f.reads++
        if (target !== path) return { kind: 'noProject' }
        if (f.content === null) return { kind: 'none', name }
        if (known && (known === f.content || f.lagging)) return { kind: 'same', name, hash: known }
        return { kind: 'file', name, hash: f.content, content: f.content }
      },
      designWrite: async (target: string, next: string, expected: string | null) => {
        if (target !== path) throw new Error('abrichten:design-no-project')
        if (expected !== f.content) {
          f.lagging = false
          throw new Error(`Error invoking remote method 'design:write': ProjectFileConflict: abrichten:project-file-changed /Werkstatt/Projekte/${name}`)
        }
        f.writes.push({ expected, content: next })
        f.content = next
        return { name, hash: next }
      }
    }
  }, { content, path: PROJECT_PATH, name: ENTRIES_NAME })
}

/** Start, load the shelf unit and let the window hold its project file (as after opening it) */
export async function startWithEntries(page: Page, content: string | null): Promise<void> {
  await fakeDesignMain(page, content)
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => (window as any).__projectStore && (window as any).__designStore)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), musterregal())
  await page.evaluate((path) => window.__uiStore.setState({ projectFile: { path, target: path, hash: 'h' } }), PROJECT_PATH)
  await page.waitForFunction(() => (window as any).__designFake.reads > 0)
}

export const designFile = (page: Page) => page.evaluate(() => JSON.parse((window as any).__designFake.content))
