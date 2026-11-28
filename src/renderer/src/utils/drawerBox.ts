import type { DrawerBoxRules, GrainDirection, Vec3 } from '../types/furniture'

/**
 * The drawer box: what a runner asks of it (CustomHardwareItem.drawerBox, DrawerBoxRules) and the parts it is
 * built from. The one place for both: the drawer calculator plans with planDrawerBox and builds with
 * drawerBoxParts (utils/geometry re-exports the builder for older callers). A rule the runner does not give is
 * not filled in: the plan names it (notGiven), and what cannot be worked out without it stays open (issues).
 */

/** Drawer sides, front and back when the runner names no side thickness */
export const DRAWER_WALL_MM = 16
/** Drawer bottom: 16 mm, set in between the four walls (glued and screwed, no groove) */
export const DRAWER_BOTTOM_MM = 16

export interface DrawerPart {
  key: 'sideLeft' | 'sideRight' | 'front' | 'back' | 'bottom'
  width: number
  height: number
  depth: number
  position: Vec3
  grainDirection: GrainDirection
}

/** How the box is built: wall thickness (sides, front and back) and how far the bottom sits above the
 *  lower edge of the walls. Missing: 16 mm walls and a bottom flush with their lower edges, as before. */
export interface DrawerBuild {
  wallMm?: number
  bottomRaiseMm?: number
}

/**
 * Parts of a drawer box with the outer size width × height × depth (mm) and its
 * min corner at `origin`: the sides run the full depth, back (low z, wall side) and
 * front (high z, towards the front view like every project) sit between them, the
 * bottom between all four walls, `bottomRaiseMm` above their lower edges (flush without one).
 * The parts touch but never overlap. Null when the box is too small for its walls and bottom.
 */
export function drawerBoxParts(width: number, height: number, depth: number, origin: Vec3, build: DrawerBuild = {}): DrawerPart[] | null {
  const t = build.wallMm ?? DRAWER_WALL_MM
  const raise = build.bottomRaiseMm ?? 0
  const innerWidth = width - 2 * t
  const innerDepth = depth - 2 * t
  if (!(t > 0 && raise >= 0 && innerWidth >= 1 && innerDepth >= 1 && height >= raise + DRAWER_BOTTOM_MM + 1)) return null
  const at = (x: number, y: number, z: number): Vec3 => ({ x: origin.x + x, y: origin.y + y, z: origin.z + z })
  return [
    { key: 'sideLeft', width: t, height, depth, position: at(0, 0, 0), grainDirection: 'depth' },
    { key: 'sideRight', width: t, height, depth, position: at(width - t, 0, 0), grainDirection: 'depth' },
    { key: 'front', width: innerWidth, height, depth: t, position: at(t, 0, depth - t), grainDirection: 'width' },
    { key: 'back', width: innerWidth, height, depth: t, position: at(t, 0, 0), grainDirection: 'width' },
    { key: 'bottom', width: innerWidth, height: DRAWER_BOTTOM_MM, depth: innerDepth, position: at(t, raise, t), grainDirection: 'width' }
  ]
}

/** The clear opening of the carcass the drawer runs in, mm. `depth` missing: not given (the box length is not
 *  checked against it). */
export interface DrawerOpening {
  width: number
  height: number
  depth?: number
}

/** What the plan reads of a runner: its nominal length and its box rules */
export interface DrawerRunner {
  nominalLengthMm?: number
  drawerBox?: DrawerBoxRules
}

/** Why there is no box, or why the box does not fit */
export type DrawerBoxIssue =
  /** the runner gives no deduction per side: the box width cannot be worked out */
  | { kind: 'noWidthRule' }
  /** no box length: the runner gives no nominal length (with a runner), no depth is given (without one) */
  | { kind: 'noLength' }
  /** no box height: none typed, and the runner gives no height deduction */
  | { kind: 'noHeight' }
  /** narrower than its two sides */
  | { kind: 'tooNarrow'; width: number; min: number }
  /** shorter than its front and back */
  | { kind: 'tooShort'; length: number; min: number }
  /** lower than its raised bottom */
  | { kind: 'tooLow'; height: number; min: number }
  /** higher than the opening allows (opening height − the runner's height deduction) */
  | { kind: 'tooHigh'; height: number; max: number }
  /** longer than the opening is deep (the push-to-open gap behind the front included) */
  | { kind: 'tooLong'; length: number; max: number }

/** A rule the runner does not give, and what the plan did without it */
export type DrawerBoxNotGiven =
  | 'sideThickness'    // walls DRAWER_WALL_MM thick
  | 'bottomRaise'      // the bottom flush with the lower edges
  | 'lengthDeduction'  // the box as long as the nominal length
  | 'heightDeduction'  // the box height checked against the opening height only
  | 'depth'            // the box length not checked against the opening

export interface DrawerBoxPlan {
  /** The box's outer size, mm; missing where it cannot be worked out (see issues) */
  width?: number
  height?: number
  length?: number
  wallMm: number
  bottomRaiseMm: number
  pushGapMm: number
  /** The highest box the opening takes, when known */
  maxHeight?: number
  issues: DrawerBoxIssue[]
  notGiven: DrawerBoxNotGiven[]
  /** A size for every side and no issue: drawerBoxParts builds it */
  fits: boolean
}

const EPS = 1e-6
const r1 = (v: number): number => Math.round(v * 10) / 10

/**
 * The drawer box for a clear opening. With a runner: width = opening − 2 × its deduction per side, length =
 * nominal length − its length deduction, walls of its side thickness, the bottom raised as it asks; the height
 * is `boxHeight`, else the opening height − its height deduction. Without a runner the box has the size of
 * the opening as given (today's generator). Every value the runner leaves out is named (notGiven), and what
 * does not fit is an issue: nothing is filled in to make a box appear.
 */
export function planDrawerBox(opening: DrawerOpening, boxHeight: number | null, runner?: DrawerRunner): DrawerBoxPlan {
  const rules = runner?.drawerBox ?? {}
  const notGiven: DrawerBoxNotGiven[] = []
  const issues: DrawerBoxIssue[] = []
  const wallMm = rules.sideThicknessMm ?? DRAWER_WALL_MM
  const bottomRaiseMm = rules.bottomRaiseMm ?? 0
  const pushGapMm = rules.pushGapMm ?? 0
  if (runner) {
    if (rules.sideThicknessMm === undefined) notGiven.push('sideThickness')
    if (rules.bottomRaiseMm === undefined) notGiven.push('bottomRaise')
  }

  // width
  let width: number | undefined
  if (!runner) width = opening.width
  else if (rules.sideDeductionMm !== undefined) width = r1(opening.width - 2 * rules.sideDeductionMm)
  else issues.push({ kind: 'noWidthRule' })

  // length
  let length: number | undefined
  if (!runner) {
    if (opening.depth !== undefined) length = opening.depth
    else issues.push({ kind: 'noLength' })
  } else if (runner.nominalLengthMm !== undefined) {
    if (rules.lengthDeductionMm === undefined) notGiven.push('lengthDeduction')
    length = r1(runner.nominalLengthMm - (rules.lengthDeductionMm ?? 0))
  } else issues.push({ kind: 'noLength' })

  // height: the highest box the opening takes, and the one asked for
  const maxHeight = !runner ? opening.height : rules.heightDeductionMm !== undefined ? r1(opening.height - rules.heightDeductionMm) : undefined
  if (runner && rules.heightDeductionMm === undefined) notGiven.push('heightDeduction')
  const height = boxHeight ?? maxHeight
  if (height === undefined) issues.push({ kind: 'noHeight' })

  // what does not fit
  if (width !== undefined && width - 2 * wallMm < 1 - EPS) issues.push({ kind: 'tooNarrow', width, min: 2 * wallMm + 1 })
  if (length !== undefined && length - 2 * wallMm < 1 - EPS) issues.push({ kind: 'tooShort', length, min: 2 * wallMm + 1 })
  if (height !== undefined) {
    const min = bottomRaiseMm + DRAWER_BOTTOM_MM + 1
    if (height < min - EPS) issues.push({ kind: 'tooLow', height, min })
    const max = maxHeight ?? opening.height
    if (height > max + EPS) issues.push({ kind: 'tooHigh', height, max })
  }
  if (length !== undefined) {
    if (opening.depth === undefined) { if (runner) notGiven.push('depth') }
    else if (length + pushGapMm > opening.depth + EPS) issues.push({ kind: 'tooLong', length, max: r1(opening.depth - pushGapMm) })
  }

  const fits = width !== undefined && height !== undefined && length !== undefined && issues.length === 0
  return { width, height, length, wallMm, bottomRaiseMm, pushGapMm, ...(maxHeight !== undefined ? { maxHeight } : {}), issues, notGiven, fits }
}

/** The parts of a planned box at `origin`, or null when it does not fit (planDrawerBox fits) */
export function plannedBoxParts(plan: DrawerBoxPlan, origin: Vec3): DrawerPart[] | null {
  if (!plan.fits || plan.width === undefined || plan.height === undefined || plan.length === undefined) return null
  return drawerBoxParts(plan.width, plan.height, plan.length, origin, { wallMm: plan.wallMm, bottomRaiseMm: plan.bottomRaiseMm })
}
