import { PART_FRONTS, type Assembly, type Board, type PartFront } from '../types/furniture'

/**
 * Where a part's front faces (decision 0131), and so what its sides are called. Every part used to be taken with
 * its front toward +z: a run along the left wall then had its front edge called "right". A part may say where its
 * front faces (Board.front), or its assembly may (Assembly.front, inherited down the tree); without either it is +z,
 * as before. The names of a part's edges and faces, the way its drawing is laid out and the front edge a runner is
 * measured from all read the names here (utils/cutoutPlace faceAxesInRoom, utils/faceDrawing, utils/machiningFace,
 * services/boring-calc). Left and right are as seen from in front of the part.
 */

/** The names a room axis's two ends can have */
type EndName = 'left' | 'right' | 'bottom' | 'top' | 'back' | 'front'
type Axis = 'x' | 'y' | 'z'

const ENDS: Record<PartFront, Record<Axis, [EndName, EndName]>> = {
  '+z': { x: ['left', 'right'], y: ['bottom', 'top'], z: ['back', 'front'] },
  '-z': { x: ['right', 'left'], y: ['bottom', 'top'], z: ['front', 'back'] },
  // the front toward +x: seen from there, +z is on the left
  '+x': { x: ['back', 'front'], y: ['bottom', 'top'], z: ['right', 'left'] },
  '-x': { x: ['front', 'back'], y: ['bottom', 'top'], z: ['left', 'right'] }
}

export const isPartFront = (v: unknown): v is PartFront => PART_FRONTS.includes(v as PartFront)

/** The part's front: its own, else +z (an assembly's front reaches the part through withFronts) */
export const partFront = (b: Pick<Board, 'front'>): PartFront => b.front ?? '+z'

/** The names of the two ends (min, max) of each room axis for a part whose front faces `front` */
export const roomEnds = (front: PartFront = '+z'): Record<Axis, [EndName, EndName]> => ENDS[front] ?? ENDS['+z']

/** The low end's names: the drawing puts these on its left (left, back) and at its bottom */
export const isLowEnd = (n: EndName): boolean => n === 'left' || n === 'back' || n === 'bottom'

/** The front an assembly gives its parts: its own, else its parent's, up the tree */
function assemblyFront(byId: Map<string, Assembly>, a: Assembly): PartFront | undefined {
  const seen = new Set<string>()
  for (let at: Assembly | undefined = a; at && !seen.has(at.id); at = at.parentId ? byId.get(at.parentId) : undefined) {
    seen.add(at.id)
    if (at.front) return at.front
  }
  return undefined
}

const resolved = new WeakMap<Assembly[], Assembly[]>()

/**
 * The assemblies with every part that states no front of its own given its assembly's (up the tree). The same
 * array when no assembly states one (every older file), and the same result for the same array, so the parts keep
 * their identity between calls. utils/activeParts activeAssemblies hands the outputs these.
 */
export function withFronts(assemblies: Assembly[]): Assembly[] {
  if (!assemblies.some((a) => a.front)) return assemblies
  const known = resolved.get(assemblies)
  if (known) return known
  const byId = new Map(assemblies.map((a) => [a.id, a]))
  const out = assemblies.map((a) => {
    const front = assemblyFront(byId, a)
    if (!front || a.boards.every((b) => b.front)) return a
    return { ...a, boards: a.boards.map((b) => (b.front ? b : { ...b, front })) }
  })
  resolved.set(assemblies, out)
  return out
}

/** One part as the outputs see it: with its assembly's front when it states none (the properties card, the editors) */
export function boardWithFront(assemblies: Assembly[], board: Board): Board {
  if (board.front) return board
  const owner = assemblies.find((a) => a.boards.some((b) => b.id === board.id))
  if (!owner) return board
  const front = assemblyFront(new Map(assemblies.map((a) => [a.id, a])), owner)
  return front ? { ...board, front } : board
}
