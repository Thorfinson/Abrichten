import * as THREE from 'three'
import type { AssemblyStep, Board } from '../types/furniture'
import { buildBoardGeometry } from './boardGeometry'
import { stepIndexOf, stepIsEmpty } from './assemblySteps'

/*
 * The outline of the finished piece in the step view (components/views3d/StepOutline3D.tsx, decision 0327): the parts
 * the shown step does not show yet — those of later steps and those in no step — as their edges only, so an early
 * step is seen where in the piece it works. Built so that stepping costs nothing: every part's edges are made once,
 * all of them lie in one buffer in the order in which the parts go in, and a step only says from where on to draw.
 */

/** A part's edges as it stands in the model: the two ends of each edge, x y z each — made once per part */
const edgesOf = new WeakMap<Board, Float32Array>()

/**
 * The edges of a board as the 3D view draws them (utils/boardGeometry, also around holes and notches), in the model's
 * frame: at the board's place, turned as the board is turned. The same board gives the same array.
 */
export function boardEdges(board: Board): Float32Array {
  let edges = edgesOf.get(board)
  if (!edges) {
    const body = buildBoardGeometry(board)
    const lines = new THREE.EdgesGeometry(body)
    // the board's mesh in the 3D view: centred on the board, turned by its angles in degrees (views3d/Board3D)
    const rad = (deg: number): number => (deg * Math.PI) / 180
    const place = new THREE.Matrix4().compose(
      new THREE.Vector3(board.position.x + board.width / 2, board.position.y + board.height / 2, board.position.z + board.depth / 2),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(board.rotation.x), rad(board.rotation.y), rad(board.rotation.z))),
      new THREE.Vector3(1, 1, 1)
    )
    lines.applyMatrix4(place)
    edges = new Float32Array(lines.getAttribute('position').array)
    body.dispose()
    lines.dispose()
    edgesOf.set(board, edges)
  }
  return edges
}

export interface StepOutline {
  /** The edges of every part, in the order in which the parts go in: the parts of step 1, of step 2 … and, last, the
   *  parts in no step */
  positions: Float32Array
  /** `starts[k]`: the first vertex of the parts of step k (0-based); `starts[steps]`: the first vertex of the parts in
   *  no step; `starts[steps + 1]`: the number of vertices */
  starts: number[]
}

/** The edges of all `boards` in one buffer, in step order (a board counts in its first step, utils/assemblySteps) */
export function buildStepOutline(boards: readonly Board[], steps: AssemblyStep[] | undefined): StepOutline {
  const count = steps?.length ?? 0
  const at = stepIndexOf(steps)
  // the parts by their step; those in no step after the last one
  const groups: Float32Array[][] = Array.from({ length: count + 1 }, () => [])
  for (const board of boards) groups[at.get(board.id) ?? count].push(boardEdges(board))
  const starts: number[] = []
  let floats = 0
  for (const group of groups) {
    starts.push(floats / 3)
    for (const edges of group) floats += edges.length
  }
  starts.push(floats / 3)
  const positions = new Float32Array(floats)
  let offset = 0
  for (const group of groups) for (const edges of group) { positions.set(edges, offset); offset += edges.length }
  return { positions, starts }
}

/**
 * What of the outline step `current` draws: from which vertex, how many. The parts of the steps after it and the parts
 * in no step — but not those while the shown step holds no part: then the view shows them itself, faint, to be picked
 * (decision 0186). Nothing without steps or outside them (no step view).
 */
export function outlineRange(outline: StepOutline, steps: AssemblyStep[] | undefined, current: number): { start: number; count: number } {
  const count = steps?.length ?? 0
  if (!count || !Number.isInteger(current) || current < 0 || current >= count || outline.starts.length !== count + 2) return { start: 0, count: 0 }
  const start = outline.starts[current + 1]
  const end = stepIsEmpty(steps, current) ? outline.starts[count] : outline.starts[count + 1]
  return { start, count: Math.max(0, end - start) }
}
