import { PATH_SEP } from './assemblyTree'

/*
 * The names of the steps in the step list (components/panels/AssemblyWorkspace.tsx, decision 0326): a step's title is
 * free text, and neighbouring steps often begin alike ("Unterbau: Musterschrank › …"). Steps that follow each other
 * and share a leading part form a run: the list says that part once, in the run's header, and each row says only what
 * differs, so a name is never cut where it differs. Works on plain text and does nothing where nothing is shared.
 * Pure, so unit tests can import it.
 */

/** Where a leading part may end: after a kind ("Korpus: …") and after a segment of an assembly path ("… › …"). Not
 *  after a comma or a dash: what follows them is the step's own name ("Rahmen, Abschnitt 2", "Korpus – verschrauben"). */
export const LEAD_SEPARATORS: readonly string[] = [': ', PATH_SEP]

/** Steps that follow each other; with a `lead` they are a run, without one the step stands on its own */
export interface StepRun {
  /** The first step (0-based) */
  from: number
  /** The last step, inclusive */
  to: number
  /** The leading part every title of the run begins with, its closing separator included ("Unterbau: Musterschrank › ");
   *  '' for a step on its own */
  lead: string
}

/** Every place a leading part of `title` may end (the index after a separator), ascending */
function leadEnds(title: string): number[] {
  const ends: number[] = []
  for (const sep of LEAD_SEPARATORS) {
    for (let at = title.indexOf(sep); at >= 0; at = title.indexOf(sep, at + 1)) if (at > 0) ends.push(at + sep.length)
  }
  return ends.sort((a, b) => a - b)
}

/** Whether `title` begins with `lead` and goes on after it: a row of the run has something of its own to say */
function follows(title: string, lead: string): boolean {
  return title.startsWith(lead) && title.slice(lead.length).trim() !== ''
}

/**
 * The longest leading part two titles share: up to and including a separator, and leaving each of them something of its
 * own. '' where they share none ("Sockel" and "Sockel (2)" share letters, not a part).
 */
export function sharedLead(a: string, b: string): string {
  const ends = leadEnds(a)
  for (let i = ends.length - 1; i >= 0; i--) {
    const lead = a.slice(0, ends[i])
    if (follows(a, lead) && follows(b, lead)) return lead
  }
  return ''
}

/**
 * The steps as runs, in their order; every step is in exactly one. A run starts where two neighbours share a leading
 * part: it takes the longest they share and goes on while the next title begins with it. A step that shares none with
 * the step after it stands on its own (`lead` '').
 */
export function stepRuns(titles: readonly string[]): StepRun[] {
  const runs: StepRun[] = []
  for (let from = 0; from < titles.length;) {
    const lead = from + 1 < titles.length ? sharedLead(titles[from], titles[from + 1]) : ''
    let to = from
    if (lead) for (to = from + 1; to + 1 < titles.length && follows(titles[to + 1], lead); to++);
    runs.push({ from, to, lead })
    from = to + 1
  }
  return runs
}

/** What a row of a run says: the title without the run's leading part */
export function rowName(title: string, lead: string): string {
  return lead && title.startsWith(lead) ? title.slice(lead.length) : title
}

/** A run's leading part as its header says it: without the closing separator ("Unterbau: Musterschrank") */
export function leadLabel(lead: string): string {
  const sep = LEAD_SEPARATORS.find((s) => lead.endsWith(s))
  return (sep ? lead.slice(0, -sep.length) : lead).trimEnd()
}

/**
 * A title's kind — what stands before its first ": ", colon included ("Korpus:") — and the rest: the list shows the
 * kind in the muted colour. A title without one is all rest.
 */
export function titleKind(title: string): { kind: string; rest: string } {
  const at = title.indexOf(': ')
  if (at <= 0 || !title.slice(at + 2).trim()) return { kind: '', rest: title }
  return { kind: title.slice(0, at + 1), rest: title.slice(at + 2) }
}

/** The run that holds step `index`; undefined out of range */
export function runOf(runs: readonly StepRun[], index: number): StepRun | undefined {
  return runs.find((r) => index >= r.from && index <= r.to)
}
