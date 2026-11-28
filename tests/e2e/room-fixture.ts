/**
 * An invented room for the room specs (65–68, spec 07): a back wall and a left wall meeting in an inside
 * corner, a floor, and a socket on the back wall that stands out 12 mm with 60 mm to keep free in front of
 * it. The finished surfaces lie at z = 0 (back wall), x = 0 (left wall) and y = 0 (floor), decision 0040.
 * The parts are a shelf unit "Musterregal": a side panel 10 mm from the left wall, and a back panel 20 mm in
 * front of the back wall — in the zone in front of the socket.
 */
export const m = (value: number, status = 'measured', source?: string) => ({ value, status, ...(source ? { source } : {}) })
const box = (x: number, y: number, z: number, w: number, h: number, d: number) =>
  ({ position: { x: m(x), y: m(y), z: m(z) }, width: m(w), height: m(h), depth: m(d) })

export const WALLS = [
  { id: 'wall-back', kind: 'wall', name: 'Wand hinten', ...box(-100, 0, -100, 3200, 2500, 100), facing: '+z' },
  { id: 'wall-left', kind: 'wall', name: 'Wand links', ...box(-100, 0, -100, 100, 2500, 2100), facing: '+x' },
  { id: 'floor', kind: 'floor', name: 'Boden', ...box(-100, -100, -100, 3200, 100, 2100) }
]
export const SOCKET = {
  id: 'socket', kind: 'socket', name: 'Steckdose', ...box(400, 300, 0, 80, 80, 12),
  position: { x: m(400, 'photo', 'Foto 1'), y: m(300), z: m(0) }, depth: m(12, 'estimated'), facing: '+z', keepFree: { depth: m(60) }
}

const board = (id: string, name: string, [x, y, z]: number[], [w, h, d]: number[], extra: Record<string, unknown> = {}) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra
})

export function roomProject(opts: { boards?: unknown[]; elements?: unknown[] } = {}) {
  return {
    id: 'musterregal-raum', name: 'Musterregal', displayUnit: 'mm', language: 'de',
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: opts.boards ?? [
      board('side', 'Seite links', [10, 0, 0], [18, 700, 300]),
      board('back', 'Rückwand', [28, 0, 20], [564, 700, 8])
    ] }],
    room: { elements: opts.elements ?? [...WALLS, SOCKET] }
  }
}

/** The back panel 40 mm in front of the wall with a hole for the socket, and a post between them */
export function cutoutProject(withPost = true) {
  const socket = { ...SOCKET, keepFree: undefined }
  return roomProject({
    elements: [...WALLS, socket],
    boards: [
      board('back', 'Rückwand', [10, 0, 40], [600, 700, 8], { cutouts: [{ id: 'c1', x: 380, z: 290, width: 100, depth: 100 }] }),
      ...(withPost ? [board('post', 'Pfosten', [420, 0, 12], [40, 700, 28])] : [])
    ]
  })
}
