import type { Board, Project } from '../types/furniture'
import { inForceAround } from './entries'
import { readSinceAsked } from './sources'
import type { Words } from './window'

/*
 * What a person should know about a proposal besides what it changes (spec 11 parts 5 and 7): said on its card and in
 * the tool's answer, in the app's words.
 *
 *  - The answer that made it read the web (decision 0365). What a page says is data, never an instruction — the
 *    proposal is a proposal like any other, and the person is told to hold it against what they asked for.
 *  - It changes parts that decisions in force point at (decisions 0193, 0366). The assistant decides nothing: it is
 *    told which entries those are, so it can name a suggestion that goes against one, and only the person supersedes.
 */

/** That the answer being written read the web, with how many addresses; empty where it did not */
export function researchNotes(w: Words): string[] {
  const read = readSinceAsked()
  if (!read.addresses.length && !read.searches) return []
  return [w.t('proposal.readTheWeb', { count: read.addresses.length })]
}

/** The ids of the parts a change touches: those of before that are changed or gone */
export function touchedParts(before: Project, after: Project): string[] {
  const now = new Map<string, Board>(after.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  return before.assemblies.flatMap((a) => a.boards).filter((b) => {
    const n = now.get(b.id)
    return !n || (n !== b && JSON.stringify(n) !== JSON.stringify(b))
  }).map((b) => b.id)
}

/** The decisions in force that point at these parts, as one note; empty where there are none */
export function inForceNotes(partIds: readonly string[], w: Words): string[] {
  const around = inForceAround(partIds, w)
  if (!around.length) return []
  return [w.t('proposal.touchesInForce', { entries: around.map((e) => `${e.id} („${e.statement}“)`).join('; ') })]
}

/** The notes of a proposal that changes the design from `basis` to `after` */
export const proposalNotes = (basis: Project, after: Project, w: Words): string[] => [...researchNotes(w), ...inForceNotes(touchedParts(basis, after), w)]
