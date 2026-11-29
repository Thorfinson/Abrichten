import type { Board, BoardRole } from '../types/furniture'
import type { StaticSimulation } from '../services/static-sim'
import { boardFace } from './boardFace'

/**
 * Parts that carry nothing but themselves (Board.carriesNothing, decision 0220): a plinth facing, a cladding strip, a
 * cover. The statics reads the mark where it looks for supports (services/static-sim findSupports, applyJoints): such a
 * part is never a support, gets no payload and is no standing ground against tipping; its own weight still needs its way
 * to the floor and is checked as any part's. Here: what the statics then says about the parts that lie on one, and the
 * guess where an unmarked part looks like a facing that something rests on. Nothing here changes a part.
 */

/** A part that lies on parts that carry nothing: on which, and whether something else carries it */
export interface IdleNote {
  partId: string
  /** The parts under it that carry nothing */
  on: string[]
  /** Something else carries it (its result is not "unsupported"); false: nothing does, and the statics says so */
  carried: boolean
}

/** Every part that lies on a part marked as carrying nothing, by its id */
export function idleNotes(sim: Pick<StaticSimulation, 'results'>): IdleNote[] {
  return [...sim.results.values()].flatMap((r): IdleNote[] => (r.onIdle?.length
    ? [{ partId: r.boardId, on: [...new Set(r.onIdle.map((x) => x.by))], carried: r.status !== 'unsupported' }]
    : [])).sort((a, b) => (a.partId < b.partId ? -1 : a.partId > b.partId ? 1 : 0))
}

/** The roles a facing has (a plinth facing, a cover or filler strip). A back is left out: it braces, and whether a top
 *  rests on its edge is the carcass's business */
const FACING_ROLES: readonly BoardRole[] = ['plinth', 'visible']
/** Up to this thickness (mm) a part of such a role is taken for a facing rather than a carrying panel */
export const FACING_MAX_THICKNESS_MM = 12

/** A part not marked either way that looks like a facing (role and thickness) and that the statics counts as a support */
export interface FacingGuess {
  partId: string
  /** The parts that hand their load to it */
  carries: string[]
}

/**
 * The guess (never applied): a part of a facing's role, at most FACING_MAX_THICKNESS_MM thick, that says neither that it
 * carries nor that it does not (Board.carriesNothing missing), and that other parts hand load to in the statics. The
 * person answers by setting the mark, yes or no; either answer ends the question.
 */
export function facingGuesses(boards: Board[], sim: Pick<StaticSimulation, 'results'>): FacingGuess[] {
  const carriedBy = new Map<string, Set<string>>()
  for (const r of sim.results.values()) {
    for (const x of r.reactions) {
      if (x.to === null || x.F <= 0) continue
      carriedBy.set(x.to, (carriedBy.get(x.to) ?? new Set()).add(r.boardId))
    }
  }
  return boards.flatMap((b): FacingGuess[] => {
    if (b.carriesNothing !== undefined || !b.role || !FACING_ROLES.includes(b.role)) return []
    if (boardFace(b).thickness > FACING_MAX_THICKNESS_MM + 1e-6) return []
    const carries = [...(carriedBy.get(b.id) ?? [])].sort()
    return carries.length ? [{ partId: b.id, carries }] : []
  })
}

type T = (key: string, values?: Record<string, unknown>) => string

/** "liegt auf Sockel 3 auf, das nichts trägt: nicht als Auflager gezählt" (and that nothing else carries it) */
export function idleNoteText(n: IdleNote, t: T, label: (id: string) => string): string {
  return t(n.carried ? 'modelling.idle.restsOn' : 'modelling.idle.restsOnOnly', { part: label(n.partId), on: n.on.map(label).join(', ') })
}

/** "Sockel 3 (8 mm) trägt Boden 1: trägt es wirklich?" */
export function facingGuessText(g: FacingGuess, t: T, label: (id: string) => string): string {
  return t('modelling.idle.guess', { part: label(g.partId), carries: g.carries.map(label).join(', ') })
}
