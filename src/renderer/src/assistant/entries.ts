import type { Project } from '../types/furniture'
import type { Translate } from '../services/contactText'
import type { FindingAcceptance } from '../utils/findings'
import type { FindingsNow } from '../utils/findingStates'
import type { DesignEntriesRead } from '../utils/evaluation'
import { useDesignStore } from '../design/useDesignStore'
import { designCounts, designReport } from '../design/designChecks'
import { modelIndex } from '../design/designRefs'
import { designView, designViewText } from '../design/designView'
import { linkTitle, problemText, type DesignWords } from '../design/designText'
import { tryInWindow, writeInWindowTold, type DesignPlan } from '../design/designSync'
import type { DesignActionName, DesignEntry, DesignFile } from '../design/designModel'
import { designFindingsOf, findingAcceptancesOf } from '../components/findings/designFindingList'
import { TOOL_BUDGET } from './budget'
import { newProposalId, useProposals, type EntriesProposal, type EntryChange } from './proposals'
import { projectNow, type Words } from './window'

/*
 * The assistant and the design module's entries (spec 11 parts 2, 3 and 6): the one place where the assistant's tools
 * read the entries and where a proposal of entries is tried and, once the person accepts it, written. All of it goes
 * through the module's own readers and its own write path (design/designSync), so the rules are the module's: what the
 * window may write and where it writes nothing (the web page; the assembly and the manufacturing workspace), what the
 * assistant may write (design/designModel proposesOnly), and that its entries read "entered by the assistant, not
 * confirmed in the window" until a person confirms them there (decision 0342).
 */

const designWords = (project: Project, w: Words, findings?: FindingsNow | null): DesignWords =>
  ({ t: w.t as unknown as Translate, lang: w.lang, unit: project.displayUnit, index: modelIndex(project, findings) })

const withoutCheck = ({ check: _check, ...e }: DesignEntry): DesignEntry => e

export interface EntriesRead {
  /** the entries not OK yet, as the list of findings reads them; and whether entries are there that cannot be used */
  read: DesignEntriesRead
  /** the entries that accept a finding; null without entries */
  acceptances: FindingAcceptance[] | null
  /** entries in use whose criterion asks whether a part stands */
  stands: number
}

/**
 * The entries the window holds, read against `project` and the findings of the other checks as they are for it
 * (`now`), as the list of findings takes them. `withoutStands`: an entry's criterion "stands" is left out — it reads
 * the finished piece's statics, which the window works out in the background for its own model only; for the model a
 * proposal would make it is not worked out, and that is said where the effect is shown.
 */
export function entriesRead(project: Project, now: FindingsNow | null, w: Words, withoutStands = false): EntriesRead {
  const s = useDesignStore.getState()
  if (s.status === 'invalid' || s.status === 'unavailable') return { read: { findings: null, unread: true }, acceptances: null, stands: 0 }
  if (s.status !== 'loaded' || !s.design) return { read: { findings: null, unread: false }, acceptances: null, stands: 0 }
  const stands = s.design.entries.filter((e) => e.check?.kind === 'stands' && e.status !== 'superseded').length
  const design: DesignFile = withoutStands && stands ? { ...s.design, entries: s.design.entries.map((e) => (e.check?.kind === 'stands' ? withoutCheck(e) : e)) } : s.design
  const report = designReport(design, project, now)
  return { read: { findings: designFindingsOf(report, designWords(project, w, now)), unread: false }, acceptances: findingAcceptancesOf(report), stands }
}

/** What the window holds of the entries, in one word: none, loaded, or there and not usable */
export function entriesStatus(): { status: 'none' | 'loaded' | 'unusable'; name: string | null; count: number } {
  const s = useDesignStore.getState()
  if (s.status === 'loaded' && s.design) return { status: 'loaded', name: s.name, count: s.design.entries.length }
  return { status: s.status === 'invalid' || s.status === 'unavailable' ? 'unusable' : 'none', name: s.name, count: 0 }
}

/** What the entries light of the status row counts; null without usable entries */
export function entriesCounts(project: Project): { notOk: number; toCheck: number; open: number; total: number } | null {
  const s = useDesignStore.getState()
  if (s.status !== 'loaded' || !s.design) return null
  return designCounts(designReport(s.design, project, s.findings?.project === project ? s.findings : null))
}

export interface EntriesAnswer {
  ok: boolean
  text: string
  /** the view the answer was made from (design/designView), before the budget; null without usable entries */
  data: unknown
}

/**
 * The entries as an AI assistant gets them (design/designView, decision 0073): always the decisions in force, within
 * their own stated budget, then the entries around the parts named, or about a topic, or without a question those open
 * or not OK yet — each with why it is shown, what it points at with the values read from the model, its criterion's
 * result and why it is not OK yet. Within `budget` characters for the entries shown; what does not fit is counted.
 */
export function entriesAnswer(q: { partIds?: string[]; topic?: string }, w: Words, budget = TOOL_BUDGET): EntriesAnswer {
  const s = useDesignStore.getState()
  const project = projectNow()
  const t = w.t as unknown as Translate
  if (s.status === 'invalid' || s.status === 'unavailable') {
    const why = s.status === 'invalid' ? s.problems.map((p) => problemText(p, t)) : [s.reason ?? '']
    return { ok: false, text: [`entries: the entries file ${s.name ?? ''} is there and cannot be used; nothing of it was read (this is not "no entries")`, ...why].join('\n'), data: null }
  }
  if (s.status !== 'loaded' || !s.design) return { ok: true, text: 'entries: none (no entries file beside the project file)', data: null }
  const findings = s.findings?.project === project ? s.findings : null
  const view = designView(s.design, project, { partIds: q.partIds, topic: q.topic, findings }, t, w.lang)
  const name = s.name ?? ''
  const base = designViewText({ ...view, entries: [] }, t, name).length
  // the entries shown, in the view's order, while they fit: the largest number of them whose text keeps to the budget
  let n = view.entries.length
  while (n > 0 && designViewText({ ...view, entries: view.entries.slice(0, n) }, t, name).length - base > budget) n--
  const lines = [designViewText({ ...view, entries: view.entries.slice(0, n) }, t, name)]
  if (n < view.entries.length) {
    lines.push(`… ${view.entries.length - n} of ${view.entries.length} entries left out: this answer holds ${budget} characters of them (${view.entries.slice(n).map((e) => e.id).join(', ')}). Ask by part or by topic.`)
  }
  if (!findings) lines.push('The findings of the checks are not worked out for the model as it is: whether an entry\'s pointer at a finding still holds is not known here.')
  return { ok: true, text: lines.join('\n'), data: view }
}

// ── A proposal of entries ───────────────────────────────────────────────────

const planOf = (actions: readonly { action: string; args: unknown[] }[]): DesignPlan => (apply) => {
  for (const a of actions) apply(a.action as DesignActionName, a.args)
}

/** The entries a plan would add or change, in short and in the app's words */
function entryChanges(before: DesignFile, after: DesignFile, project: Project, w: Words): EntryChange[] {
  const was = new Map(before.entries.map((e) => [e.id, e]))
  const dw = designWords(project, w, useDesignStore.getState().findings)
  const out: EntryChange[] = []
  for (const e of after.entries) {
    const old = was.get(e.id)
    if (old === e || (old && JSON.stringify(old) === JSON.stringify(e))) continue
    out.push({
      what: old ? 'changed' : 'added', id: e.id, kind: w.t(`design.kind.${e.kind}`), status: w.t(`design.status.${e.status}`), statement: e.statement,
      points: (e.links ?? []).map((l) => linkTitle(l, dw))
    })
  }
  return out
}

/**
 * Tries a list of actions on entries as the assistant, without writing: the proposal the person then accepts or
 * discards, or why not, in the module's own words. `create`: where the held project file has no entries file yet, the
 * proposal is tried against an empty one, and accepting it makes the file.
 */
export function tryEntries(title: string, actions: { action: string; args: unknown[] }[], w: Words): { proposal: EntriesProposal } | { refused: string } {
  const project = projectNow()
  const tried = tryInWindow(planOf(actions), true, 'ai')
  if ('refused' in tried) return tried
  const entries = entryChanges(tried.before, tried.design, project, w)
  if (entries.length === 0 && JSON.stringify(tried.before) === JSON.stringify(tried.design)) return { refused: w.t('proposal.entriesNoChange') }
  const proposal: EntriesProposal = { kind: 'entries', id: newProposalId(), title, basis: project, at: Date.now(), actions, entriesHash: tried.hash, entries }
  useProposals.getState().add(proposal)
  return { proposal }
}

/** The entries file the window holds now, as a proposal is bound to it: its hash, null while there is none */
const entriesHashNow = (): string | null => { const s = useDesignStore.getState(); return s.design ? s.hash : null }

/** The same as a hook, for the card: a proposal of entries made for another version of the file says so */
export const useEntriesHash = (): string | null => useDesignStore((s) => (s.design ? s.hash : null))

/** Whether a proposal of entries was made for the entries and the model as they are now */
export const entriesStale = (p: EntriesProposal): boolean => projectNow() !== p.basis || entriesHashNow() !== p.entriesHash

/**
 * Writes an accepted proposal of entries through the window's own write path, as the assistant: all of it, or nothing.
 * The entries then read "entered by the assistant, not confirmed in the window". Refused or not written: why, in words.
 */
export async function writeEntries(p: EntriesProposal): Promise<{ written: true } | { written: false; why: string }> {
  return writeInWindowTold(planOf(p.actions), true, 'ai')
}
