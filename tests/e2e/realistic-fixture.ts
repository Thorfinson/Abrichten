import { m } from './room-fixture'

/**
 * An invented kitchen run "Musterküche" for the specs of the realistic look (306–309, spec 12): a carcass of birch
 * plywood on a spruce plinth, oak doors and a drawer front, an oven as an appliance, a granite worktop with a slate
 * upstand, a painted MDF door, a melamine shelf, an oak wall shelf on steel brackets, a glass shelf, a beech board and
 * a marble slab lying on the worktop — standing in the corner of a room with a back wall, a left wall with a window
 * opening, a floor, a socket, a valve, a pipe and a skirting board. The finished surfaces lie at z = 0 (back wall),
 * x = 0 (left wall) and y = 0 (floor). Nothing of it is a real kitchen.
 */
const board = (id: string, name: string, [x, y, z]: number[], [w, h, d]: number[], materialId: string, extra: Record<string, unknown> = {}) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId, color: '#d2b48c', ...extra
})
const box = (x: number, y: number, z: number, w: number, h: number, d: number) =>
  ({ position: { x: m(x), y: m(y), z: m(z) }, width: m(w), height: m(h), depth: m(d) })

const LACQUER = { kind: 'lacquered' }
const OIL = { kind: 'oiled' }

export const KITCHEN_BOARDS = [
  board('plinth', 'Sockelblende', [300, 0, 500], [2400, 100, 18], 'fichte', { role: 'plinth', grainDirection: 'width' }),
  // the carcass: birch plywood, lacquered, its front edges sawn (the plies show)
  board('side-1', 'Seite links', [300, 100, 20], [18, 760, 560], 'multiplex-birke', { role: 'carcass', grainDirection: 'height', finish: LACQUER }),
  board('side-2', 'Mittelseite 1', [1100, 100, 20], [18, 760, 560], 'multiplex-birke', { role: 'carcass', grainDirection: 'height', finish: LACQUER }),
  board('side-3', 'Mittelseite 2', [1700, 100, 20], [18, 760, 560], 'multiplex-birke', { role: 'carcass', grainDirection: 'height', finish: LACQUER }),
  board('side-4', 'Seite rechts', [2682, 100, 20], [18, 760, 560], 'multiplex-birke', { role: 'carcass', grainDirection: 'height', finish: LACQUER }),
  board('bottom-1', 'Boden links', [318, 100, 20], [782, 18, 560], 'multiplex-birke', { role: 'carcass', grainDirection: 'width', finish: LACQUER }),
  board('bottom-2', 'Boden Mitte', [1118, 100, 20], [582, 18, 560], 'multiplex-birke', { role: 'carcass', grainDirection: 'width', finish: LACQUER }),
  board('bottom-3', 'Boden rechts', [1718, 100, 20], [964, 18, 560], 'multiplex-birke', { role: 'carcass', grainDirection: 'width', finish: LACQUER }),
  board('back-3', 'Rückwand rechts', [1718, 118, 20], [964, 742, 6], 'hdf', { role: 'back' }),
  // a melamine shelf with a banded front edge (E2 of a lying part is its front edge)
  board('shelf', 'Fachboden', [1718, 470, 30], [482, 19, 530], 'spanplatte', { role: 'carcass', color: '#f1f0ec', finish: { kind: 'melamine' }, edgeBanding: { e2: true, thickness: 1 } }),
  // the fronts: solid oak, oiled, the grain upright
  board('door-1', 'Tür links', [302, 102, 580], [401, 756, 20], 'eiche', { role: 'visible', grainDirection: 'height', finish: OIL }),
  board('door-2', 'Tür rechts', [706, 102, 580], [401, 756, 20], 'eiche', { role: 'visible', grainDirection: 'height', finish: OIL }),
  board('drawer-front', 'Schubkastenfront', [1111, 102, 580], [596, 156, 20], 'eiche', { role: 'visible', grainDirection: 'width', finish: OIL }),
  board('oven', 'Backofen', [1120, 262, 30], [578, 595, 568], 'spanplatte', { role: 'appliance' }),
  // a painted MDF door: the paint goes round its edges
  board('door-3', 'Tür lackiert', [2204, 102, 580], [494, 756, 19], 'mdf', { role: 'visible', color: '#5f7d8c', finish: { kind: 'painted', sealedEdges: true } }),
  // stone: the worktop and its upstand, and a marble slab lying on it
  board('worktop', 'Arbeitsplatte', [280, 860, 0], [2440, 30, 620], 'granit', { role: 'worktop' }),
  board('upstand', 'Wandabschluss', [280, 890, 0], [2440, 60, 12], 'schiefer', { role: 'worktop' }),
  board('slab', 'Marmorplatte', [520, 890, 180], [420, 20, 300], 'marmor', { role: 'bought' }),
  board('chopping', 'Schneidbrett', [1880, 890, 200], [420, 32, 280], 'buche', { role: 'bought', grainDirection: 'width', finish: OIL }),
  // above: an oak shelf on steel brackets, and a glass shelf
  board('wall-shelf', 'Wandbord', [300, 1450, 0], [1300, 30, 250], 'eiche', { role: 'visible', grainDirection: 'width', finish: OIL }),
  board('bracket-1', 'Konsole links', [420, 1444, 0], [40, 6, 235], 'stahl', { role: 'bought' }),
  board('bracket-1-leg', 'Konsole links Schenkel', [420, 1250, 0], [40, 194, 6], 'stahl', { role: 'bought' }),
  board('bracket-2', 'Konsole rechts', [1440, 1444, 0], [40, 6, 235], 'stahl', { role: 'bought' }),
  board('bracket-2-leg', 'Konsole rechts Schenkel', [1440, 1250, 0], [40, 194, 6], 'stahl', { role: 'bought' }),
  board('glass-shelf', 'Glasboden', [1750, 1380, 0], [900, 8, 200], 'esg', { role: 'bought' })
]

export const KITCHEN_ROOM = [
  { id: 'wall-back', kind: 'wall', name: 'Wand hinten', ...box(-100, 0, -100, 3700, 2500, 100), facing: '+z' },
  { id: 'wall-left', kind: 'wall', name: 'Wand links', ...box(-100, 0, 0, 100, 2500, 2600), facing: '+x' },
  { id: 'floor', kind: 'floor', name: 'Boden', ...box(-100, -60, -100, 3700, 60, 2700) },
  { id: 'window', kind: 'opening', name: 'Fenster', ...box(-100, 1000, 900, 100, 1100, 1000), facing: '+x' },
  { id: 'socket', kind: 'socket', name: 'Steckdose', ...box(1500, 1060, 0, 80, 80, 10), facing: '+z' },
  { id: 'valve', kind: 'valve', name: 'Eckventil', ...box(2880, 480, 0, 40, 40, 70), facing: '+z' },
  { id: 'pipe', kind: 'pipe', name: 'Fallrohr', ...box(3050, 0, 0, 60, 2500, 60) },
  { id: 'skirting', kind: 'skirting', name: 'Sockelleiste', ...box(2720, 0, 0, 880, 70, 14), facing: '+z' }
]

export function kitchenProject(opts: { boards?: unknown[]; room?: unknown[] | null; customMaterials?: unknown[]; name?: string } = {}) {
  return {
    id: 'musterkueche', name: opts.name ?? 'Musterküche', displayUnit: 'mm', language: 'de',
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    ...(opts.customMaterials ? { customMaterials: opts.customMaterials } : {}),
    assemblies: [{ id: 'zeile', name: 'Zeile', visible: true, joints: [], boards: opts.boards ?? KITCHEN_BOARDS }],
    ...(opts.room === null ? {} : { room: { elements: opts.room ?? KITCHEN_ROOM } })
  }
}
