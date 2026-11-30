import { PATH_SEP } from './assemblyTree'

/*
 * The frame of the assembly workspace around the step panel (components/panels/AssemblyWorkspace.tsx): how a step's name
 * is cut where a row is narrow, and which pills of the step timeline carry their number (decision 0291).
 */

/** Where a step's name may be cut, the end first: the last segment of an assembly path ("Küche › Gestell"), what follows
 *  a kind ("Korpus: Regal"), what follows a comma ("Gestell, Feld 1") */
const SEPARATORS = [PATH_SEP, ': ', ', '] as const

/**
 * A step's name in two parts for a narrow row: the head, which gives way first and is cut with "…", and the tail, which
 * tells the steps apart and stays — what follows the last separator ("Unterkonstruktion: Musterregal › Gestell, Feld 1 (3)":
 * head "Unterkonstruktion: Musterregal › Gestell,", tail "Feld 1 (3)"). A name without a separator is all tail and is cut at
 * its end, as before. The two parts together are the name (with the space between them).
 */
export function stepNameParts(title: string): { head: string; tail: string } {
  let cut = -1
  for (const sep of SEPARATORS) {
    const at = title.lastIndexOf(sep)
    if (at > 0) cut = Math.max(cut, at + sep.length)
  }
  if (cut <= 0 || !title.slice(cut).trim()) return { head: '', tail: title }
  return { head: title.slice(0, cut).trimEnd(), tail: title.slice(cut).trimStart() }
}

/** Up to this many steps every pill of the timeline carries its number */
export const TIMELINE_ALL_NUMBERED = 24
/** Up to this many steps every fifth pill carries its number; beyond, every tenth */
export const TIMELINE_EVERY_FIFTH = 60

/** Every how many steps a pill of the timeline carries its number: every one while they fit, else every fifth or tenth */
export function timelineLabelEvery(total: number): number {
  return total <= TIMELINE_ALL_NUMBERED ? 1 : total <= TIMELINE_EVERY_FIFTH ? 5 : 10
}

/** Whether the pill of step `i` (0-based) carries its number: the first, the last, the shown one and every n-th */
export function timelineNumbered(i: number, total: number, shown: number): boolean {
  const every = timelineLabelEvery(total)
  return i === 0 || i === total - 1 || i === shown || (i + 1) % every === 0
}
