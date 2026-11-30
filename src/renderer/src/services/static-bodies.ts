/*
 * What stands and is held as one where the statics decides who carries whom of two joined parts (services/static-sim
 * applyJoints): a part alone, or the parts of one section together (services/static-composite, decisions 0305 and 0316).
 *
 * A section is computed as one member on the supports of all its parts. Who carries whom has to be decided for the same
 * body: two battens glued along their length, one held by a bracket at one end and the other standing on a post at the
 * other end, stand together on the bracket and the post, though neither stands alone. Decided part by part, each of
 * them hung on the board lying on the pair, and the pair read its own weight.
 */
import type { StaticBox } from './static-fe'

/** What a body reads of a part (services/static-sim Member) */
export interface BodyPart<S extends { by: number }> { index: number; box: StaticBox; supports: S[] }

/** The bodies of a model: per part, the body it stands and is held with */
export interface Bodies<M, S> {
  /** The parts of the body of part i, itself included: the parts of its section; alone, itself */
  parts(i: number): number[]
  /** Parts i and k are of one body */
  same(i: number, k: number): boolean
  /** Part i as its body: the part its section is computed with, in the box around all its parts; alone, itself */
  as(i: number): M
  /** What the body of part i rests on outside itself: the contacts of all its parts, as they were found */
  supports(i: number): S[]
}

/**
 * The bodies of `members` for the sections `groups` (static-composite planSections: each the indices of its parts, the
 * part it is computed with first). The supports are read as they are now, the contacts before a joint replaces them.
 */
export function bodiesOf<S extends { by: number }, M extends BodyPart<S>>(members: M[], groups: number[][]): Bodies<M, S> {
  const groupOf = new Map<number, number[]>()
  const whole = new Map<number[], { as: M; supports: S[] }>()
  for (const g of groups) {
    const inside = new Set(g), boxes = g.map((i) => members[i].box)
    const box: StaticBox = {
      x0: Math.min(...boxes.map((b) => b.x0)), y0: Math.min(...boxes.map((b) => b.y0)), z0: Math.min(...boxes.map((b) => b.z0)),
      x1: Math.max(...boxes.map((b) => b.x1)), y1: Math.max(...boxes.map((b) => b.y1)), z1: Math.max(...boxes.map((b) => b.z1))
    }
    whole.set(g, { as: { ...members[g[0]], box }, supports: g.flatMap((i) => members[i].supports.filter((s) => !inside.has(s.by))) })
    for (const i of g) groupOf.set(i, g)
  }
  const alone = members.map((m) => m.supports.slice())
  const wholeOf = (i: number): { as: M; supports: S[] } | undefined => { const g = groupOf.get(i); return g ? whole.get(g) : undefined }
  return {
    parts: (i) => groupOf.get(i) ?? [i],
    same: (i, k) => i === k || (groupOf.has(i) && groupOf.get(i) === groupOf.get(k)),
    as: (i) => wholeOf(i)?.as ?? members[i],
    supports: (i) => wholeOf(i)?.supports ?? alone[i]
  }
}
