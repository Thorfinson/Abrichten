import type { Page } from '@playwright/test'

/**
 * For the specs on where a bracket sits and on the check of its body (311, 312): the invented frame "Mustergestell" —
 * a post 60 × 60, a rail 40 high butting on its right face at 400 mm, and a block that stands in the corner under the
 * rail — and the brackets' boxes as the 3D view holds them.
 */

const part = (id: string, name: string, x: number, y: number, z: number, width: number, height: number, depth: number) =>
  ({ id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#d2b48c' })

/** The post, the rail, the block: "Gestell 1", "Gestell 2", "Gestell 3" */
export const FRAME = [part('pfosten', 'Pfosten', 0, 0, 0, 60, 800, 60), part('riegel', 'Riegel', 60, 400, 0, 500, 40, 60), part('klotz', 'Klotz', 60, 300, 0, 60, 100, 60)]

/** The frame with a joint of the rail to the post: one angle (its seat as given, its width 40 mm unless given) and its two screws */
export async function loadFrame(page: Page, angle: { seat?: string; width?: number } = {}, parts = FRAME): Promise<void> {
  await page.evaluate(({ parts, angle }) => {
    window.__projectStore.getState().loadProject({
      id: 'p-gestell', name: 'Mustergestell', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'a', name: 'Gestell', visible: true, boards: parts, joints: [{ id: 'j', type: 'butt', boardA: 'riegel', boardB: 'pfosten', position: { x: 0, y: 0, z: 0 },
        fasteners: [
          { id: 'w', type: 'angle_bracket', diameter: angle.width ?? 40, length: 40, quantity: 1, headType: 'countersunk', material: 'steel', ...(angle.seat ? { seat: angle.seat } : {}) },
          { id: 's', type: 'wood_screw', diameter: 4, length: 16, quantity: 2, headType: 'countersunk', material: 'steel', fastenFrom: 'each' }
        ] }] }]
    })
  }, { parts, angle })
}

export interface DrawnBody { x: number; y: number; state: string; side: string | null; color: string }

/** The boxes of the brackets as the 3D view holds them, left to right: where each is, and what it is marked with */
export const bodies = (page: Page): Promise<DrawnBody[]> =>
  page.evaluate(() => {
    const out: { x: number; y: number; state: string; side: string | null; color: string }[] = []
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    window.__r3f.scene.traverse((o: any) => {
      if (o.name !== 'fastener-body' || !o.isMesh) return
      o.updateWorldMatrix(true, false)
      const e = o.matrixWorld.elements
      out.push({ x: Math.round(e[12]), y: Math.round(e[13]), state: o.userData.state, side: o.userData.side, color: `#${o.material.color.getHexString()}` })
    })
    return out.sort((p, q) => p.x - q.x)
  })

/** The seat the file's data holds for the angle (undefined: nothing stated) */
export const seatOf = (page: Page): Promise<string | undefined> =>
  page.evaluate(() => window.__projectStore.getState().project.assemblies[0].joints[0].fasteners[0].seat)
