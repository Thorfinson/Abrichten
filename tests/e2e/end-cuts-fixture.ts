import type { Page } from '@playwright/test'

/**
 * For the specs on a part's end cuts (313, 314, decision 0379): the invented frame "Mustergestell" — two posts, a top
 * and a bottom rail of battens 60 × 40, and a strut between them, turned 55° about z. Its head sits in the corner of
 * the right post (its inner face at x = 700) and the top rail (its underside at y = 740); its foot stands on the bottom
 * rail (its top at y = 60). Cut as it must be, the head has a plumb and a level cut that meet in a ridge and the foot a
 * level cut; with square ends the corners of its box reach into the post and both rails.
 */

const part = (id: string, name: string, x: number, y: number, z: number, width: number, height: number, depth: number, extra: Record<string, unknown> = {}) =>
  ({ id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#d2b48c', role: 'substructure', ...extra })

export const ANGLE = 55
const W = 60, T = 40, RIDGE = 30
const rad = (deg: number): number => (deg * Math.PI) / 180

/** The strut's cuts as they must be: the head a plumb cut against the post and a level one under the rail, the foot level */
export const STRUT_CUTS = [
  { end: 'min', across: 'width', cuts: [{ angle: 35, long: 'max' }] },
  { end: 'max', across: 'width', cuts: [{ angle: 55, long: 'max' }, { angle: 35, long: 'min' }], ridge: RIDGE }
]

/** The strut: its ridge in the corner (700, 740), the long point of its foot on the bottom rail; `shift` moves it */
export function strut(cuts?: unknown, shift = { x: 0, y: 0 }) {
  const d = [Math.cos(rad(ANGLE)), Math.sin(rad(ANGLE))], n = [-d[1], d[0]]
  // from the long point of the level foot up to the ridge, along the strut: to a tenth of a millimetre
  const L = Math.round((((740 - 60) + (W - RIDGE) * d[0]) / d[1]) * 10) / 10
  const o = [700 - L * d[0] - RIDGE * n[0], 740 - L * d[1] - RIDGE * n[1]]
  const c = [o[0] + (L / 2) * d[0] + (W / 2) * n[0], o[1] + (L / 2) * d[1] + (W / 2) * n[1]]
  return part('strebe', 'Strebe', c[0] - L / 2 + shift.x, c[1] - W / 2 + shift.y, 0, L, W, T, { rotation: { x: 0, y: 0, z: ANGLE }, ...(cuts ? { endCuts: cuts } : {}) })
}

/** The posts and rails: "Gestell 1" to "Gestell 4"; the strut is "Gestell 5" */
export const FRAME = [
  part('pl', 'Pfosten links', 0, 0, 0, 60, 800, T), part('pr', 'Pfosten rechts', 700, 0, 0, 60, 800, T),
  part('ro', 'Riegel oben', 60, 740, 0, 640, 60, T), part('ru', 'Riegel unten', 60, 0, 0, 640, 60, T)
]

export async function loadFrame(page: Page, strutPart: unknown, more: unknown[] = []): Promise<void> {
  await page.evaluate((boards) => {
    window.__projectStore.getState().loadProject({
      id: 'p-gestell', name: 'Mustergestell', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'a', name: 'Gestell', visible: true, boards, joints: [] }]
    })
  }, [...FRAME, strutPart, ...more])
}

export interface Drawn {
  /** the box of the room's axes around what is drawn of the part, mm */
  min: number[]
  max: number[]
  triangles: number
  /** the same around the lines of its outline (its edges), and how many lines */
  outline: { min: number[]; max: number[]; lines: number; color: string } | null
  realistic: boolean
}

/** A part as the 3D view holds it: the room box around its drawn mesh and around its outline, rounded to 0.1 mm */
export const drawn = (page: Page, id: string): Promise<Drawn | null> =>
  page.evaluate((id) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let mesh: any = null
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    window.__r3f.scene.traverse((o: any) => { if (!mesh && o.isMesh && o.name === id) mesh = o })
    if (!mesh) return null
    mesh.updateWorldMatrix(true, false)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const v = new (window.__r3f.THREE as any).Vector3()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const box = (geometry: any) => {
      const pos = geometry.getAttribute('position')
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
        ;[v.x, v.y, v.z].forEach((c, k) => { min[k] = Math.min(min[k], c); max[k] = Math.max(max[k], c) })
      }
      const r = (c: number): number => Math.round(c * 10) / 10 + 0
      return { min: min.map(r), max: max.map(r), count: pos.count }
    }
    const body = box(mesh.geometry)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const lines = mesh.children.find((c: any) => c.isLineSegments)
    const edge = lines ? box(lines.geometry) : null
    return {
      min: body.min, max: body.max, triangles: (mesh.geometry.index ? mesh.geometry.index.count : body.count) / 3,
      outline: lines && edge ? { min: edge.min, max: edge.max, lines: edge.count / 2, color: `#${lines.material.color.getHexString()}` } : null,
      realistic: !!mesh.userData.realistic
    }
  }, id)

/** The end cuts the file's data holds for a part (undefined: nothing stated) */
export const cutsOf = (page: Page, id: string): Promise<unknown> =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  page.evaluate((id) => window.__projectStore.getState().project.assemblies[0].boards.find((b: any) => b.id === id)?.endCuts, id)
