import type { Project } from '../types/furniture'
import type { Translate } from '../services/contactText'
import type { FindingAcceptance } from '../utils/findings'
import type { FindingsNow } from '../utils/findingStates'
import type { DesignEntriesRead } from '../utils/evaluation'
import { useDesignStore } from '../design/useDesignStore'
import { designCounts, designReport } from '../design/designChecks'
import { modelIndex } from '../design/designRefs'
import { designView, designViewTextWithin } from '../design/designView'
import { checkText, linkTitle, problemText, resultText, webSourceLine, type DesignWords } from '../design/designText'
import { readAttachmentsNow, tryInWindow, writeInWindowTold, type DesignPlan } from '../design/designSync'
import { inForce, isWebAddress, type DesignActionName, type DesignAttachment, type DesignEntry, type DesignFile } from '../design/designModel'
import { useUIStore } from '../store/useUIStore'
import { attachmentTypeOf } from '../../../shared/bundle'
import { designFindingsOf, findingAcceptancesOf } from '../components/findings/designFindingList'
import { TOOL_BUDGET } from './budget'
import { newProposalId, useProposals, type EntriesProposal, type EntryChange, type ProposalFile } from './proposals'
import { projectNow, words, type Words } from './window'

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
  // the entries shown, in the view's order, while they fit the budget; those left out are counted and named
  const lines = [designViewTextWithin(view, t, s.name ?? '', budget, 'Ask by part or by topic.').text]
  if (!findings) lines.push('The findings of the checks are not worked out for the model as it is: whether an entry\'s pointer at a finding still holds is not known here.')
  return { ok: true, text: lines.join('\n'), data: view }
}

/**
 * The entries in force that ask of a part what the model does not give: each with its criterion and the result on
 * that part, in the module's words. The list of findings names such an entry only once it reads "in the model" (a
 * contradiction, design/designChecks); a requirement that is decided and that the model does not meet yet is said
 * nowhere but at its entry. So a part explained names it (assistant/explain.ts, spec 11 part 6). Read, never rated:
 * the result is the module's own. No usable entries: none.
 */
export function unmetOn(partId: string, w: Words): string[] {
  const s = useDesignStore.getState()
  if (s.status !== 'loaded' || !s.design) return []
  const project = projectNow()
  const findings = s.findings?.project === project ? s.findings : null
  const dw = designWords(project, w, findings)
  return (designReport(s.design, project, findings).byPart.get(partId) ?? []).flatMap((r) => {
    const check = r.entry.check
    if (r.superseded || !check || !inForce(r.entry)) return []
    return r.results.filter((p) => p.partId === partId && p.result === 'notMet')
      .map((p) => `${r.entry.id} (${w.t(`design.kind.${r.entry.kind}`)} · ${w.t(`design.status.${r.entry.status}`)}): ${r.entry.statement.replace(/\s+/g, ' ').trim()} — ${checkText(check, dw)} → ${resultText(p, dw)}`)
  })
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
      points: (e.links ?? []).map((l) => linkTitle(l, dw)),
      ...(e.web ? { web: { line: webSourceLine(e.web, dw.t), ...(e.web.passage ? { passage: e.web.passage } : {}) } } : {}),
      ...(e.check ? { criterion: checkText(e.check, dw) } : {})
    })
  }
  return out
}

/**
 * Tries a list of actions on entries as the assistant, without writing: the proposal the person then accepts or
 * discards, or why not, in the module's own words. `create`: where the held project file has no entries file yet, the
 * proposal is tried against an empty one, and accepting it makes the file.
 */
export function tryEntries(title: string, actions: { action: string; args: unknown[] }[], w: Words, more: Pick<EntriesProposal, 'notes' | 'files'> = {}): { proposal: EntriesProposal } | { refused: string } {
  const project = projectNow()
  const tried = tryInWindow(planOf(actions), true, 'ai')
  if ('refused' in tried) return tried
  const entries = entryChanges(tried.before, tried.design, project, w)
  if (entries.length === 0 && JSON.stringify(tried.before) === JSON.stringify(tried.design)) return { refused: w.t('proposal.entriesNoChange') }
  const proposal: EntriesProposal = {
    kind: 'entries', id: newProposalId(), title, basis: project, at: Date.now(), actions, entriesHash: tried.hash, entries,
    ...(more.notes?.length ? { notes: more.notes } : {}), ...(more.files?.length ? { files: more.files } : {})
  }
  useProposals.getState().add(proposal)
  return { proposal }
}

/** The entries file the window holds now, as a proposal is bound to it: its hash, null while there is none */
const entriesHashNow = (): string | null => { const s = useDesignStore.getState(); return s.design ? s.hash : null }

/** The entries the window holds, as they are, for whoever only asks whether something is in them (./outcomes.ts); null: none */
export const useEntriesHeld = (): readonly unknown[] | null => useDesignStore((s) => s.design?.entries ?? null)
export const entriesHeld = (): readonly unknown[] | null => useDesignStore.getState().design?.entries ?? null

/** The same as a hook, for the card: a proposal of entries made for another version of the file says so */
export const useEntriesHash = (): string | null => useDesignStore((s) => (s.design ? s.hash : null))

/** Whether a proposal of entries was made for the entries and the model as they are now */
export const entriesStale = (p: EntriesProposal): boolean => projectNow() !== p.basis || entriesHashNow() !== p.entriesHash

/**
 * Writes an accepted proposal of entries through the window's own write path, as the assistant: all of it, or nothing.
 * The entries then read "entered by the assistant, not confirmed in the window". Refused or not written: why, in words.
 */
export async function writeEntries(p: EntriesProposal): Promise<{ written: true } | { written: false; why: string }> {
  const files = (p.files ?? []).filter((f) => f.add)
  if (!files.length) return writeInWindowTold(planOf(p.actions), true, 'ai')
  // a file the person adds is stored whole, first; then the entry names it, in the one write of the proposal — so no
  // entry ever names a file that is not there (decision 0355)
  const stored = await storeFiles(files)
  if ('why' in stored) return { written: false, why: stored.why }
  return writeInWindowTold((apply) => {
    planOf(p.actions)(apply)
    for (const s of stored.attached) apply('attach', [s.entryId, s.attachment])
  }, true, 'ai')
}

/** The bytes of a file as the conversation holds them (base64) */
function bytesOf(dataBase64: string): Uint8Array {
  const text = atob(dataBase64)
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
  return bytes
}

/** Stores files among the project's attachments through the window's bridge, and lists the folder again: what each
 *  entry may then name. A file that cannot be stored stops the write, with why */
async function storeFiles(files: readonly ProposalFile[]): Promise<{ attached: { entryId: string; attachment: DesignAttachment }[] } | { why: string }> {
  const w = words()
  const api = typeof window === 'undefined' ? undefined : window.electronAPI
  const ref = useUIStore.getState().projectFile
  if (!api?.attachmentAdd || !ref) return { why: w.t('design.refused.noProject') }
  const attached: { entryId: string; attachment: DesignAttachment }[] = []
  for (const f of files) {
    try {
      const added = await api.attachmentAdd(ref.target, f.name, bytesOf(f.dataBase64))
      attached.push({ entryId: f.entryId, attachment: { hash: added.hash, type: added.type, name: f.name } })
    } catch (err) {
      return { why: w.t('design.attachment.failed', { reason: err instanceof Error ? err.message : String(err) }) }
    }
  }
  await readAttachmentsNow()
  return { attached }
}

/** Whether a file of this name can be an attachment of an entry (src/shared/bundle.ts: a PDF, a picture, a text file) */
export const canAttach = (name: string): boolean => attachmentTypeOf(name) !== null

/** Whether a text is an address a result from the web may have: http or https */
export const isSourceAddress = (url: unknown): url is string => isWebAddress(url)

/**
 * A plan of entries tried as the assistant without writing and without making a proposal: what `build` applies, with
 * the id each new entry would take (`apply` returns it). For a tool that writes entries which name each other: it
 * learns the ids here and then proposes the same actions with those ids named (tryEntries).
 */
export function dryRunEntries(build: DesignPlan): { refused: string } | { ok: true } {
  const tried = tryInWindow(build, true, 'ai')
  return 'refused' in tried ? tried : { ok: true }
}

/** A decision or requirement in force that points at one of the parts named: what a change of those parts may go against */
export interface InForceAround {
  id: string
  kind: string
  statement: string
  partIds: string[]
}

/**
 * The entries in force — decided or in the model, never a superseded one (decision 0193) — that point at one of these
 * parts, in the order written. For a proposal that changes those parts: the assistant names them, and only the person
 * supersedes one. Empty without usable entries.
 */
export function inForceAround(partIds: readonly string[], w: Words): InForceAround[] {
  const s = useDesignStore.getState()
  if (s.status !== 'loaded' || !s.design || !partIds.length) return []
  const wanted = new Set(partIds)
  return s.design.entries.flatMap((e) => {
    if (!inForce(e)) return []
    const hit = (e.links ?? []).filter((l) => l.kind === 'part' && wanted.has(l.id)).map((l) => l.id)
    return hit.length ? [{ id: e.id, kind: w.t(`design.kind.${e.kind}`), statement: e.statement.replace(/\s+/g, ' ').trim(), partIds: [...new Set(hit)] }] : []
  })
}
