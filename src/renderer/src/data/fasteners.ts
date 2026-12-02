import type { Fastener, FastenerType } from '../types/furniture'

/**
 * What each kind of fastener needs drilled (spec 05): the holes in the part it goes through first and in the
 * second, from the fastener's size and how the parts lie at the joint, and how fasteners are spread along a
 * joint. The one table for the drilling list, the drilling diagrams, the DXF and the assembly check
 * (utils/drillings.ts). The values are guide values for chipboard, MDF, plywood and softwood, as the trade
 * uses them; they carry that as their source (`source`), and a maker's sheet goes before them.
 */

export type HoleKind = 'clearance' | 'pilot' | 'dowel' | 'camHousing' | 'camBolt' | 'camEdge' | 'slot'

export interface HoleSpec {
  kind: HoleKind
  diameter: number
  /** mm into the part; 'through': through the part along the fastener (a clearance hole) */
  depth: number | 'through'
  /** the countersink's diameter at the entry, for a countersunk head */
  countersink?: number
  /** a slot (biscuit): its length along the joint */
  slotLength?: number
}

/** How a part lies at the fastener: drilled into its face or into its edge, how far it reaches along the
 *  fastener (a face part: its thickness; an edge part: its length that way), and its sheet thickness. */
export interface PartAt {
  edge: boolean
  along: number
  sheet: number
}

/** Why a fastener cannot be drilled as entered; said in the drilling list, never left out silently. */
export type FastenerProblem =
  | 'tooShort'      // a screw that does not reach through the first part into the second
  | 'comesThrough'  // a screw or pilot hole that would come out of the second part's other face
  | 'tooLong'       // a dowel longer than the two holes the parts can take
  | 'camNeedsEdge'  // a cam connector joins a face to an edge
  | 'noSize'        // diameter or length not above 0: nothing to drill from

export interface FastenerRule {
  /** drilled: holes in the parts; none: fixed without drilling (a nail, a bracket or plate with its own
   *  screws); jig: drilled with a jig (pocket holes), so only the positions are listed */
  drilling: 'drilled' | 'none' | 'jig'
  /** driven from one part into the other (a screw): needs to know which part it goes through first, and a
   *  free path for the tool at assembly (utils/drillingReach); a dowel or biscuit is set into both */
  driven: boolean
  /** spacing along the joint (mm): from each end of the contact to the outer fastener, and the most between two */
  endMm: number
  maxPitchMm: number
  /** a body the 3D view shows (an angle bracket, a flat plate) */
  body?: 'bracket' | 'plate'
  /** where the values come from: the drilling list says it */
  source: 'guide'
  holes?: (f: Fastener, first: PartAt, second: PartAt) => { first: HoleSpec[]; second: HoleSpec[]; problem?: FastenerProblem }
  /** A driven fastener fixed into one part only, from outside the joint (Fastener.fastenFrom 'each': the screws of an
   *  angle bracket or a plate): the hole in that part. Missing: the kind cannot be fixed so (a cam, a pocket screw). */
  intoEach?: (f: Fastener, part: PartAt) => { holes: HoleSpec[]; problem?: FastenerProblem }
}

/** Half millimetres: drills come in 0.5 mm steps. */
const half = (mm: number): number => Math.round(mm * 2) / 2
const sized = (f: Fastener): boolean => f.diameter > 0 && f.length > 0

/**
 * What is left of a fastener of `length` mm for the part after the `firstAlong` mm it goes in through, in the half
 * millimetres drills come in: 0 or less, it does not reach into that part ('tooShort'). The one rule of the drilling list
 * and the statics (utils/drillings fastenerReaches, utils/fastenerPath pathReached; decision 0406).
 */
export function reachRest(length: number, firstAlong: number): number {
  return half(length - firstAlong)
}

/** A screw: a clearance hole through the first part (its diameter), a pilot hole in the second for the rest of its
 *  length (0.6 × its diameter, guide value for chipboard and softwood), and a countersink for a countersunk head. */
const screw = (pilotOf: (d: number) => number, countersinkOf: (d: number) => number) =>
  (f: Fastener, first: PartAt, second: PartAt): ReturnType<NonNullable<FastenerRule['holes']>> => {
    const rest = reachRest(f.length, first.along)
    const clearance: HoleSpec = { kind: 'clearance', diameter: half(f.diameter), depth: 'through', ...(f.headType === 'countersunk' ? { countersink: half(countersinkOf(f.diameter)) } : {}) }
    if (rest <= 0) return { first: [clearance], second: [], problem: 'tooShort' }
    const pilot: HoleSpec = { kind: 'pilot', diameter: Math.max(1, half(pilotOf(f.diameter))), depth: rest }
    return { first: [clearance], second: [pilot], problem: !second.edge && rest >= second.along ? 'comesThrough' : undefined }
  }

/** A screw fixed into one part from outside the joint (a bracket's screw): a pilot hole as long as the screw (the
 *  bracket's sheet metal is thin), which comes out of the part's other face when the screw is as long as the part is
 *  thick there. Into an edge it has the part's length to go. */
const screwEach = (pilotOf: (d: number) => number) =>
  (f: Fastener, part: PartAt): { holes: HoleSpec[]; problem?: FastenerProblem } => ({
    holes: [{ kind: 'pilot', diameter: Math.max(1, half(pilotOf(f.diameter))), depth: half(f.length) }],
    problem: !part.edge && f.length >= part.along ? 'comesThrough' : undefined
  })

/** Biscuit sizes by length (No. 0, 10, 20): the biscuit's width, half of which goes into each part. */
const biscuitWidth = (length: number): number => (length <= 47 ? 15 : length <= 53 ? 19 : 23)

export const FASTENER_RULES: Record<FastenerType, FastenerRule> = {
  wood_screw: { drilling: 'drilled', driven: true, endMm: 50, maxPitchMm: 200, source: 'guide', holes: screw((d) => 0.6 * d, (d) => 2 * d), intoEach: screwEach((d) => 0.6 * d) },
  // a Confirmat: stepped drill, Ø 7 through the face part with a Ø 10 countersink, Ø 5 into the other
  confirmat: { drilling: 'drilled', driven: true, endMm: 50, maxPitchMm: 250, source: 'guide', holes: screw((d) => d - 2, () => 10), intoEach: screwEach((d) => d - 2) },
  pocket_screw: { drilling: 'jig', driven: true, endMm: 50, maxPitchMm: 200, source: 'guide' },
  nail: { drilling: 'none', driven: true, endMm: 30, maxPitchMm: 150, source: 'guide' },
  dowel_pin: {
    drilling: 'drilled', driven: false, endMm: 32, maxPitchMm: 160, source: 'guide',
    // into a face at most 2/3 of its thickness, the rest (and 1 mm for glue) into the edge
    holes: (f, a, b) => {
      const faceCap = (p: PartAt): number => half(Math.min(f.length / 2, (p.sheet * 2) / 3))
      const [da, db] = a.edge && b.edge ? [half(f.length / 2 + 1), half(f.length / 2 + 1)]
        : !a.edge && !b.edge ? [faceCap(a), faceCap(b)]
        : a.edge ? [half(f.length - faceCap(b) + 1), faceCap(b)] : [faceCap(a), half(f.length - faceCap(a) + 1)]
      const hole = (depth: number): HoleSpec => ({ kind: 'dowel', diameter: half(f.diameter), depth })
      return { first: [hole(da)], second: [hole(db)], problem: da + db < f.length ? 'tooLong' : undefined }
    }
  },
  biscuit: {
    drilling: 'drilled', driven: false, endMm: 50, maxPitchMm: 200, source: 'guide',
    // a slot as thick as the biscuit, a little longer, half the biscuit's width deep (and 1 mm) in each part
    holes: (f) => {
      const slot: HoleSpec = { kind: 'slot', diameter: half(f.diameter), depth: half(biscuitWidth(f.length) / 2 + 1), slotLength: half(f.length + 4) }
      return { first: [slot], second: [{ ...slot }] }
    }
  },
  cam_lock: {
    drilling: 'drilled', driven: true, endMm: 50, maxPitchMm: 300, source: 'guide',
    // the face part takes the bolt (Ø 5 × 11.5); the edge part a Ø 8 bore from its edge to the housing, and the
    // housing itself (its diameter) in its face, `length` from the edge, 13.5 deep (12.5 in parts under 18 mm)
    holes: (f, face, edge) => {
      if (face.edge || !edge.edge) return { first: [], second: [], problem: 'camNeedsEdge' }
      return {
        first: [{ kind: 'camBolt', diameter: 5, depth: 11.5 }],
        second: [{ kind: 'camEdge', diameter: 8, depth: half(f.length + 10) }, { kind: 'camHousing', diameter: half(f.diameter), depth: edge.sheet >= 18 ? 13.5 : 12.5 }]
      }
    }
  },
  angle_bracket: { drilling: 'none', driven: false, endMm: 50, maxPitchMm: 400, body: 'bracket', source: 'guide' },
  joist_hanger: { drilling: 'none', driven: false, endMm: 50, maxPitchMm: 600, body: 'bracket', source: 'guide' },
  flat_connector: { drilling: 'none', driven: false, endMm: 50, maxPitchMm: 400, body: 'plate', source: 'guide' }
}

/** The rule for a fastener's kind, or undefined for a kind the table does not know (a newer file's). */
export function fastenerRule(f: Pick<Fastener, 'type'>): FastenerRule | undefined {
  return Object.hasOwn(FASTENER_RULES, f.type) ? FASTENER_RULES[f.type] : undefined
}

/** A fastener has a size to drill from: diameter and length above 0 (the file check lets 0 pass). */
export const fastenerSized = (f: Fastener): boolean => sized(f)

/** Joint types that need a fastener to be made (and to be drilled): without one, the drilling list says so. */
export const NEEDS_FASTENER: ReadonlySet<string> = new Set(['screw', 'pocket_screw', 'dowel', 'biscuit'])
