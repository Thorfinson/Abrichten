import type { AssemblyStep, StepView, Vec3 } from '../types/furniture'

/**
 * A step's own picture view (decision 0184): where the picture of the step in the printed instruction and the workshop
 * binder looks from, and what it frames. Without one a step has the instruction's fixed view: from the front right, a
 * little from above, framed on the whole model, so the pages read as one sequence. A step whose fixed view hides what
 * matters (a part put in from behind, a fixing below) chooses its own. Read by utils/assemblySnapshots (the 3D pictures)
 * and utils/assemblyLinePictures (the line pictures without WebGL).
 */

/** The fixed view of the instruction: from the front right, a little from above */
export const FIXED_FROM: Vec3 = { x: 1, y: 0.8, z: 1.35 }

/** The views the step panel offers; a script may write any direction */
export const STEP_VIEW_PRESETS = {
  frontRight: { x: 1, y: 0.8, z: 1.35 },
  frontLeft: { x: -1, y: 0.8, z: 1.35 },
  backRight: { x: 1, y: 0.8, z: -1.35 },
  backLeft: { x: -1, y: 0.8, z: -1.35 },
  front: { x: 0, y: 0.25, z: 1 },
  back: { x: 0, y: 0.25, z: -1 },
  left: { x: -1, y: 0.25, z: 0 },
  right: { x: 1, y: 0.25, z: 0 },
  above: { x: 0.3, y: 1, z: 0.45 },
  below: { x: 0.6, y: -0.8, z: 1 }
} as const satisfies Record<string, Vec3>
export type StepViewPreset = keyof typeof STEP_VIEW_PRESETS
export const STEP_VIEW_FRAMES = ['model', 'step'] as const

/** A direction's largest component, so a script cannot write a number the file check would refuse elsewhere */
const MAX_COMPONENT = 1000

const len = (v: Vec3): number => Math.hypot(v.x, v.y, v.z)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** A step view as the file and the store keep it: a direction that is not zero, and a framing it knows; else undefined */
export function cleanStepView(raw: unknown): StepView | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined
  const r = raw as Record<string, unknown>
  const from = r.from as Record<string, unknown> | undefined
  if (typeof from !== 'object' || from === null) return undefined
  const v = { x: from.x, y: from.y, z: from.z }
  if (![v.x, v.y, v.z].every((c) => isNum(c) && Math.abs(c) <= MAX_COMPONENT)) return undefined
  const dir = v as Vec3
  if (len(dir) < 1e-6) return undefined
  const frame = r.frame === 'model' || r.frame === 'step' ? r.frame : undefined
  const { from: _from, frame: _frame, ...rest } = r   // fields it does not know are kept, as everywhere in the file
  return { ...rest, from: { x: dir.x, y: dir.y, z: dir.z }, ...(frame ? { frame } : {}) } as StepView
}

/** The direction a step's picture looks from, as a unit vector [x, y, z] */
export function stepViewDirection(view: Pick<StepView, 'from'> | undefined): [number, number, number] {
  const v = view?.from ?? FIXED_FROM
  const l = len(v) || 1
  return [v.x / l, v.y / l, v.z / l]
}

/** The preset a view is, or 'custom' (a direction a script wrote); missing: the fixed view */
export function stepViewPreset(view: StepView | undefined): StepViewPreset | 'fixed' | 'custom' {
  if (!view) return 'fixed'
  const d = stepViewDirection(view)
  for (const [name, p] of Object.entries(STEP_VIEW_PRESETS)) {
    const q = stepViewDirection({ from: p })
    if (Math.abs(d[0] - q[0]) < 1e-6 && Math.abs(d[1] - q[1]) < 1e-6 && Math.abs(d[2] - q[2]) < 1e-6) return name as StepViewPreset
  }
  return 'custom'
}

/** Whether any step has a view of its own (else every picture is drawn as before, byte for byte) */
export const hasStepViews = (steps: AssemblyStep[] | undefined): boolean => !!steps?.some((s) => s.view)
