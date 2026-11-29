import type { BoardRole, FastenerType } from '../types/furniture'

/**
 * Workshop help from experience knowledge (decision 0185): a framework, not a body of knowledge. A tip belongs to a kind
 * of step (one that glues, closes a frame, needs two people) or to what a part is (its role, the fasteners that go into
 * it). Each tip carries a statement, the reason for it, its source and the kind of source, and is shown in three tiers:
 * a short line where the step or part is shown, a hint when the step it belongs to comes up, and the whole tip unfolded.
 *
 * Only tips whose source is public and named are shipped, a handful; the words are in the i18n files under
 * `tips.items.<id>` (short, hint, statement, reason), the source here, by its own title. Advice without a source is not
 * a tip and is not added (tests/unit/workshop-tips.test.mjs).
 */

/** What a step does that a tip can belong to (utils/assemblyLevels stepTraits) */
export const STEP_TRAITS = ['glue', 'square', 'twoPeopleWeight', 'twoPeopleSize', 'support', 'screws', 'brittle', 'toMeasure'] as const
export type StepTrait = (typeof STEP_TRAITS)[number]

export const TIP_SOURCE_KINDS = ['handbook', 'standard', 'guidance', 'geometry'] as const
export type TipSourceKind = (typeof TIP_SOURCE_KINDS)[number]

export interface TipSource {
  /** The source's own title, as it names itself */
  title: string
  /** Who publishes it */
  publisher: string
  /** Its number or part, where it has one */
  ref?: string
  year?: number
  kind: TipSourceKind
}

export interface WorkshopTip {
  id: string
  /** Where it shows: a step with one of these traits, a part with one of these roles or fasteners */
  when: { step?: readonly StepTrait[]; role?: readonly BoardRole[]; fastener?: readonly FastenerType[] }
  source: TipSource
}

const WOOD_HANDBOOK = 'Wood Handbook – Wood as an Engineering Material'
const FPL = 'Forest Products Laboratory, USDA Forest Service'

export const WORKSHOP_TIPS: readonly WorkshopTip[] = [
  {
    id: 'glueAssemblyTime',
    when: { step: ['glue'] },
    source: { title: `${WOOD_HANDBOOK}, chapter 10: Adhesives with Wood Materials – Bond Formation and Performance`, publisher: FPL, ref: 'General Technical Report FPL-GTR-282', year: 2021, kind: 'handbook' }
  },
  {
    id: 'glueWaterClass',
    when: { step: ['glue'] },
    source: { title: 'EN 204: Classification of thermoplastic wood adhesives for non-structural applications', publisher: 'CEN, European Committee for Standardization', kind: 'standard' }
  },
  {
    id: 'screwLeadHole',
    when: { step: ['screws'], fastener: ['wood_screw'] },
    source: { title: `${WOOD_HANDBOOK}, chapter 8: Fastening`, publisher: FPL, ref: 'General Technical Report FPL-GTR-282', year: 2021, kind: 'handbook' }
  },
  {
    id: 'frameSquare',
    when: { step: ['square'] },
    source: { title: 'Plane geometry: a parallelogram whose diagonals are equal is a rectangle', publisher: 'Euclidean geometry (a theorem)', kind: 'geometry' }
  },
  {
    id: 'liftTwo',
    when: { step: ['twoPeopleWeight'] },
    source: { title: 'Manual handling at work: a brief guide', publisher: 'Health and Safety Executive (HSE), United Kingdom', ref: 'INDG143', kind: 'guidance' }
  }
]

/** What a step or a part is, for the tips that belong to it */
export interface TipContext {
  traits?: readonly StepTrait[]
  roles?: readonly (BoardRole | undefined)[]
  fasteners?: readonly FastenerType[]
}

/** The tips that belong to a step or a part, in the order of the list; each once */
export function tipsFor(ctx: TipContext): WorkshopTip[] {
  const traits = new Set(ctx.traits ?? [])
  const roles = new Set((ctx.roles ?? []).filter((r): r is BoardRole => !!r))
  const fasteners = new Set(ctx.fasteners ?? [])
  return WORKSHOP_TIPS.filter((tip) =>
    (tip.when.step ?? []).some((s) => traits.has(s)) ||
    (tip.when.role ?? []).some((r) => roles.has(r)) ||
    (tip.when.fastener ?? []).some((f) => fasteners.has(f)))
}

/** A source in one line: its title, who publishes it, its number and year */
export function sourceLine(s: TipSource): string {
  return [s.title, s.publisher, s.ref, s.year ? String(s.year) : undefined].filter(Boolean).join(' · ')
}
