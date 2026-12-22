import type { Board, Lang, Project } from '../types/furniture'
import { projectFileContent } from '../../../shared/projectFile'
import { isDesignLocked, lockedNoticeText } from '../store/designLock'
import { setClock } from '../store/idSource'
import { ActionRefusal, checkActionCalls, editOutcome, estimatedAfterRun, orderAfterRun, runActions, type ActionCall, type TranslationsAfterRun } from '../store/projectActions'
import { statedLanguage } from '../store/textActions'
import { inOneUndoStep } from '../store/undoStep'
import { scratchProjectStore, useProjectStore } from '../store/useProjectStore'
import { assemblyCounts } from '../utils/activeParts'
import { evaluate, verdictHead, withEntries, type EvaluatedFinding } from '../utils/evaluation'
import { keyDimensionChecks, keyDimensionLine, keyDimName } from '../utils/keyDims'
import { partRefs } from '../utils/partRef'
import { baseOf, isLang, ownerTextRows, textAt, textOwners, textsOf, translationOf } from '../utils/texts'
import { TOOL_BUDGET, withinBudget } from './budget'
import { withModelBoards } from './newBoards'
import { entriesRead, entriesStale, tryEntries, writeEntries } from './entries'
import { newProposalId, useProposals, type CheckEffect, type DesignProposal, type EffectFinding, type EntryChange, type PartChange, type Proposal } from './proposals'
import { proposalNotes, researchNotes } from './proposalNotes'
import { partTitles, toldTexts } from './toldTexts'
import type { AssistantToolResult } from './toolTypes'
import { payloadNow, projectNow, staticsOf, words, type Words } from './window'

/*
 * A change by the assistant is a proposal the person accepts (spec 11 part 3, decision 0341). The assistant never
 * changes the model: its actions are run on a store beside the window's (store/useProjectStore scratchProjectStore),
 * through the door a script has (store/projectActions.ts) — the same list, the same checks, what only a person may do
 * refused in the script's sentence. What that run made is kept as the proposal: what would change, by id and in words,
 * and what it would do to the checks. The window's model is the very object it was.
 *
 * Accepting runs the same actions through the window's store, with the ids the proposal showed, as one undo step.
 * Discarding takes the proposal away and nothing else. A proposal is bound to the model it was made for, the very
 * object: for another one it is not applied and says so, and it is made again. In the assembly and the manufacturing
 * workspace the design is read only: no proposal is made or accepted there (store/designLock.ts).
 */

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** What the lock says where the assistant would change the design in a workspace that reads it */
const lockedText = (w: Words): string => w.t('proposal.locked', { why: lockedNoticeText(w.t as never, 'change') })

const GEOMETRY = ['width', 'height', 'depth'] as const
const sameVec = (a: Board['position'] | undefined, b: Board['position'] | undefined): boolean => (a?.x ?? 0) === (b?.x ?? 0) && (a?.y ?? 0) === (b?.y ?? 0) && (a?.z ?? 0) === (b?.z ?? 0)
/** A part's place, turn or size differs */
const moved = (a: Board, b: Board): boolean => !sameVec(a.position, b.position) || !sameVec(a.rotation, b.rotation) || GEOMETRY.some((k) => a[k] !== b[k])

/** The parts a change would add, change and remove, by id; each titled as the window names it in `lang` (utils/partRef:
 *  label and name in that language, the name's tag and "†" where it has them) — the card is the window's */
export function partChanges(before: Project, after: Project, lang: Lang = words().lang): PartChange[] {
  const index = (p: Project): Map<string, { board: Board; assemblyId: string; counts: boolean; title: string }> => {
    const refs = partRefs(p.assemblies, textsOf(p, lang))
    return new Map(p.assemblies.flatMap((a) => a.boards.map((b) => [b.id, { board: b, assemblyId: a.id, counts: assemblyCounts(a), title: refs.get(b.id)!.title }])))
  }
  const was = index(before), now = index(after)
  const out: PartChange[] = []
  for (const [id, n] of now) {
    const o = was.get(id)
    if (!o) out.push({ what: 'added', id, title: n.title, assemblyId: n.assemblyId, counts: n.counts, after: n.board })
    else if (o.assemblyId !== n.assemblyId || o.counts !== n.counts || (o.board !== n.board && JSON.stringify(o.board) !== JSON.stringify(n.board))) {
      out.push({ what: 'changed', id, title: n.title, assemblyId: n.assemblyId, counts: n.counts || o.counts, before: o.board, after: n.board, moved: moved(o.board, n.board) })
    }
  }
  for (const [id, o] of was) if (!now.has(id)) out.push({ what: 'removed', id, title: o.title, assemblyId: o.assemblyId, counts: o.counts, before: o.board })
  return out
}

const asEffect = (f: EvaluatedFinding): EffectFinding => ({ key: f.key, severity: f.severity, text: f.text })

/**
 * What a change would do to the checks: both models read through the reading interface with the same checks worked out
 * for each — the statics as the window shows them, the checks the list of findings runs from the model, the entries
 * read against them — and compared by the findings' keys; the key dimensions by what each measures and whether it
 * holds. The checks this did not work out (the assembly steps, the drilling list, the cross-checks of the outputs)
 * are named, never read as "no effect".
 */
export async function checkEffect(before: Project, after: Project, w: Words): Promise<CheckEffect> {
  const payloadKg = payloadNow()
  const [simBefore, simAfter] = [await staticsOf(before), await staticsOf(after)]
  // the texts the findings name, in the window's language as the assistant is told them (./toldTexts)
  const txBefore = toldTexts(before, w.lang), txAfter = toldTexts(after, w.lang)
  const evBefore = evaluate(before, simBefore, { ...w, tx: txBefore, payloadKg }), evAfter = evaluate(after, simAfter, { ...w, tx: txAfter, payloadKg })
  // the entries without the criterion "stands": it reads a run the window makes for its own model only
  const entriesBefore = entriesRead(before, evBefore.now, w, true), entriesAfter = entriesRead(after, evAfter.now, w, true)
  const listBefore = withEntries(evBefore, entriesBefore.read).findings, listAfter = withEntries(evAfter, entriesAfter.read).findings
  const was = new Map(listBefore.list.map((f) => [f.key, f])), now = new Map(listAfter.list.map((f) => [f.key, f]))
  const gone = listBefore.list.filter((f) => !now.has(f.key)).map(asEffect)
  const come = listAfter.list.filter((f) => !was.has(f.key)).map(asEffect)
  const changed = listAfter.list.flatMap((f) => {
    const o = was.get(f.key)
    return o && (o.severity !== f.severity || o.text !== f.text) ? [{ key: f.key, before: asEffect(o), after: asEffect(f) }] : []
  })
  const titleBefore = partTitles(before.assemblies, txBefore), titleAfter = partTitles(after.assemblies, txAfter)
  const dimsBefore = new Map(keyDimensionChecks(before).map((c) => [c.dim.id, c])), dimsAfter = new Map(keyDimensionChecks(after).map((c) => [c.dim.id, c]))
  const keyDimensions: CheckEffect['keyDimensions'] = []
  for (const id of new Set([...dimsBefore.keys(), ...dimsAfter.keys()])) {
    const b = dimsBefore.get(id), a = dimsAfter.get(id)
    const lineBefore = b ? keyDimensionLine(b, w.t, txBefore, titleBefore) : null, lineAfter = a ? keyDimensionLine(a, w.t, txAfter, titleAfter) : null
    if (lineBefore === lineAfter) continue
    keyDimensions.push({ id, name: a ? keyDimName(a, txAfter) : keyDimName(b!, txBefore), before: lineBefore, after: lineAfter, stateBefore: b?.state ?? null, stateAfter: a?.state ?? null })
  }
  return {
    gone, come, changed, keyDimensions,
    statics: { before: evBefore.statics.verdict, after: evAfter.statics.verdict },
    notWorkedOut: [...new Set([...listBefore.pending, ...listAfter.pending, ...listBefore.absent, ...listAfter.absent])],
    standsNotWorkedOut: entriesAfter.stands
  }
}

/** The effect in lines, for the assistant's answer */
export function effectLines(e: CheckEffect, w: Words): string[] {
  const f = (x: EffectFinding): string => `  - [${x.severity}] ${x.text.replace(/\s+/g, ' ').trim()} {${x.key}}`
  return [
    `effect on the checks (payload ${payloadNow()} kg per shelf), the model as it is against the model as proposed:`,
    `- statics: ${e.statics.before} → ${verdictHead(e.statics.after)}`,
    `- findings that would go (${e.gone.length}):`, ...e.gone.map(f),
    `- findings that would come (${e.come.length}):`, ...e.come.map(f),
    `- findings that would change (${e.changed.length}):`, ...e.changed.flatMap((c) => [f(c.before).replace('  - ', '  - was '), f(c.after).replace('  - ', '    now ')]),
    `- key dimensions that would move (${e.keyDimensions.length}):`, ...e.keyDimensions.flatMap((k) => [`  - was ${k.before ?? '(not there)'}`, `    now ${k.after ?? '(removed)'}`]),
    ...(e.notWorkedOut.length ? [`- not worked out for this comparison (no effect is known there): ${e.notWorkedOut.map((k) => w.t(`findings.kind.${k}`)).join(', ')}`] : []),
    ...(e.standsNotWorkedOut ? [`- ${e.standsNotWorkedOut} entries ask whether a part stands: not worked out for a proposal`] : [])
  ]
}

/** The parts of a change, as the assistant is told them: `title` names a part in the told language (./toldTexts) */
const partList = (parts: PartChange[], what: PartChange['what'], title: (id: string) => string): string => {
  const of = parts.filter((p) => p.what === what)
  return `${of.length} ${what}${of.length ? ` (${of.map((p) => `${title(p.id)} [id ${p.id}]${p.counts ? '' : ', in an unticked assembly'}`).join('; ')})` : ''}`
}

const refusedText = (err: ActionRefusal): string => [err.message, ...err.details.map((d) => `  ${d}`)].join('\n')

// ── The language of what the assistant writes (spec 13, decision 0440) ──────

/** The actions that name the language of the text they write: what they write lands where its language says */
const TEXT_ACTIONS: ReadonlySet<string> = new Set(['setTexts', 'setTextBase', 'setTextLanguage', 'takeTextTable', 'markTextsUnread', 'confirmTexts'])

/** Every string a value holds, as a field of one line keeps it (spaces joined, trimmed) */
export function stringsIn(v: unknown, out: Set<string> = new Set()): Set<string> {
  if (typeof v === 'string') { const s = v.replace(/\s+/g, ' ').trim(); if (s) out.add(s) }
  else if (Array.isArray(v)) for (const x of v) stringsIn(x, out)
  else if (v !== null && typeof v === 'object') for (const x of Object.values(v)) stringsIn(x, out)
  return out
}

/**
 * The texts an action wrote, of those the assistant gave (`given`), into the field of an object that was there before
 * it and whose texts are written in another language than `lang`, the language the assistant writes in: one line each,
 * "kind id: path "text"". Such a text would stand in the wrong language in that field; setTexts in `lang` writes it as
 * the translation beside it. A new object's texts are in `lang` (the run's writtenIn, store/textSource); a quote stays in
 * the language it was said in; a project that states no language for its texts has none in another.
 */
export function strayTexts(before: Project, after: Project, given: ReadonlySet<string>, lang: Lang): string[] {
  const tl = statedLanguage(before)
  if (!tl || before === after || !given.size) return []
  const was = new Map(textOwners(before).map((o) => [`${o.kind}:${o.id ?? ''}`, o.owner]))
  const out: string[] = []
  for (const o of textOwners(after)) {
    const old = was.get(`${o.kind}:${o.id ?? ''}`)
    if (!old || old === o.owner || baseOf(old, tl) === lang) continue
    for (const row of ownerTextRows(o.kind, o.owner, o.id, tl)) {
      const text = row.original.replace(/\s+/g, ' ').trim()
      if (row.quote || !text || !given.has(text) || textAt(old, row.path).text === row.original) continue
      out.push(`${o.kind}${o.id ? ` ${o.id}` : ''}: ${row.path} "${text}"`)
    }
  }
  return out
}

/** One time for every stamp of one run (the time of the change, a value's history): the same in a dry run and in itself */
function atOneTime<R>(at: string, run: () => R): R {
  setClock(() => at)
  try {
    return run()
  } finally {
    setClock(null)
  }
}

/** What a tool that builds a proposal of its own hands over besides the actions (assistant/build.ts, research.ts) */
export interface DesignProposalOptions {
  /**
   * The model the checks are compared for, made from the model as proposed. For a variant, which counts in no check:
   * the model with the variant counting in place of what it copies, so the card shows what the checks would say of it.
   * Missing: the model as proposed.
   */
  compared?: (after: Project) => Project
  /** said with the proposal on its card and in the answer, before the door's own notes */
  notes?: string[]
  /**
   * The texts the model gave the tool, as strings (stringsIn): those it wrote itself, which are in the language it
   * writes in. Missing: every string of the actions (propose_changes, whose actions are the model's own). A text the
   * tool makes of the app's words is written in the language of the object it lands in, and is none of these.
   */
  given?: ReadonlySet<string>
}

/**
 * A text a tool makes of the app's words for an object that is there (a measured value's source, the source of values
 * taken from a page): the app's words are written in both languages (spec 13, the owner's word) — in the language the
 * object's texts are written in as its field, and in the other beside it, through setTexts like any translation of the
 * assistant's (it reads "not read by a person" until confirmed). `make` says it in a language; `target` and `path` name
 * it for setTexts. Where the project states no language for its texts: in the window's, alone.
 */
export function appTextInBoth(project: Project, owner: { translations?: unknown } & object, target: Record<string, string>, path: string, make: (lang: Lang) => string, w: Words): { text: string; actions: ActionCall[] } {
  const tl = statedLanguage(project)
  const base = tl ? baseOf(owner as never, tl) : undefined
  if (!base) return { text: make(w.lang), actions: [] }
  const other = base === 'de' ? 'en' : 'de'
  const own = make(base), there = make(other)
  // as it stands already: no action (an action that changes nothing refuses the whole proposal)
  const held = translationOf(owner as never, path, other)
  if (textAt(owner, path).text === own && (there === own ? held?.same : held?.text === there)) return { text: own, actions: [] }
  return { text: own, actions: [{ action: 'setTexts', args: [target, other, { [path]: there === own ? { same: true } : there }] }] }
}

/** The language a proposal's texts are written in: its request's "written_in", else the window's (spec 13) */
export const writtenInOf = (q: Record<string, unknown>, w: Words): Lang => (isLang(q.written_in) ? q.written_in : w.lang)

/**
 * Proposes a change to the design: `input.actions` is a list of actions of the shared list, as a script's request
 * holds them. They are run on a store beside the window's; the window's model is not touched. The answer says what
 * would change and what it would do to the checks, and names the proposal the person now sees at the card.
 */
export const proposeChanges = (input: unknown): Promise<AssistantToolResult> => makeDesignProposal(input)

/** proposeChanges, for a tool that built the actions itself: with what it compares and what it says besides */
export async function makeDesignProposal(input: unknown, o: DesignProposalOptions = {}): Promise<AssistantToolResult> {
  const w = words()
  // the design lock: where the design is read only, no change to it is proposed
  if (isDesignLocked()) return { ok: false, text: lockedText(w) }
  const q = isObj(input) ? input : {}
  const title = typeof q.title === 'string' && q.title.trim() ? q.title.trim().replace(/\s+/g, ' ').slice(0, 200) : w.t('proposal.untitled')
  const basis = projectNow()
  // the language its texts are written in: what it adds says so where that is not the project's (store/textSource)
  const writtenIn = writtenInOf(q, w)
  let proposal: DesignProposal
  try {
    checkActionCalls(q.actions, 'assistant')
    // a new part a model made up is held to what a part may be before the store is asked (./newBoards.ts)
    const actions = withModelBoards(q.actions as ActionCall[], basis)
    const given = o.given ?? stringsIn(q.actions)
    const scratch = scratchProjectStore(basis)
    const at = new Date().toISOString()
    // the actions, and after them the door's rules: a confirmed assembly order that they changed is a suggestion again
    // (decision 0338), and a value the assistant filled in is estimated until a person confirms it (decision 0364); a
    // translation it wrote reads "not read by a person" (decision 0422, in the run itself)
    let texts: TranslationsAfterRun | null = null
    const { runs, order, estimated } = atOneTime(at, () => {
      // a text the model gave, written by an action into the field of an object whose texts are in the other language,
      // would stand there in the wrong language: the proposal is refused, with setTexts named (decision 0440)
      let prev = basis
      const stray: string[] = []
      const ran = runActions(scratch, actions, {
        t: w.t, lang: w.lang, door: 'assistant', writtenIn,
        onRun: (run) => {
          const now = scratch.getState().project
          if (!TEXT_ACTIONS.has(run.action)) stray.push(...strayTexts(prev, now, given, writtenIn))
          prev = now
        },
        onTexts: (made) => { texts = made }
      })
      if (stray.length) throw new ActionRefusal('rule', w.t('texts.assistant.stray', { lang: w.t(`texts.entries.lang.${writtenIn}`) }), stray)
      return { runs: ran, order: orderAfterRun(scratch, basis, w.t, 'assistant'), estimated: estimatedAfterRun(scratch, basis, w.t) }
    })
    const after = scratch.getState().project
    const outcome = editOutcome(basis, after, w.t, w.lang)
    const made = texts as TranslationsAfterRun | null
    const notes = [...(o.notes ?? []), ...(order ? [order.text] : []), ...(estimated ? [estimated.text] : []), ...(made ? [made.text] : []), ...proposalNotes(basis, after, w)]
    proposal = { kind: 'design', id: newProposalId(), title, basis, at: Date.parse(at), actions, runs, after, ...(statedLanguage(basis) ? { writtenIn } : {}),
      changes: outcome.changes.map((c) => c.text), notes, parts: partChanges(basis, after, w.lang), effect: null }
  } catch (err) {
    if (err instanceof ActionRefusal) return { ok: false, text: `${w.t('proposal.refused')}\n${refusedText(err)}` }
    throw err
  }
  // the person sees it at once; what it would do to the checks follows when it is worked out
  useProposals.getState().add(proposal)
  let effect: CheckEffect | null = null
  let failed: string | undefined
  try {
    effect = await checkEffect(basis, o.compared ? o.compared(proposal.after) : proposal.after, w)
    useProposals.getState().update(proposal.id, { effect })
  } catch (err) {
    failed = err instanceof Error ? err.message : String(err)
    useProposals.getState().update(proposal.id, { effectFailed: failed })
  }
  const toldAfter = partTitles(proposal.after.assemblies, toldTexts(proposal.after, w.lang)), toldBefore = partTitles(basis.assemblies, toldTexts(basis, w.lang))
  const head = [
    `proposal ${proposal.id} ("${title}") is made and NOT applied: the person accepts or discards it at the card over the canvas. Nothing in the model has changed.`,
    `actions (${proposal.actions.length}): ${proposal.runs.map((r) => (r.returned !== undefined && typeof r.returned !== 'object' ? `${r.action} → ${String(r.returned)}` : r.action)).join(', ')}`,
    `parts: ${partList(proposal.parts, 'added', toldAfter)}, ${partList(proposal.parts, 'changed', toldAfter)}, ${partList(proposal.parts, 'removed', toldBefore)}`,
    ...proposal.notes,
    `what would change (${proposal.changes.length}):`
  ]
  const tail = effect ? effectLines(effect, w) : [`effect on the checks: not worked out (${failed ?? ''}). This is not "no effect".`]
  return {
    ok: true, proposalId: proposal.id,
    text: withinBudget(head, proposal.changes.map((c) => `- ${c}`), { what: 'changes', narrow: 'The card over the canvas lists them all.', budget: TOOL_BUDGET / 2, tail }).text
  }
}

/**
 * Proposes entries of the design module: `input.actions` is a list of the module's own actions. Tried as the assistant
 * through the window's write path, without writing: where the window writes no entries (the web page; a workspace that
 * reads the design), and for what only a person may do, the answer is that rule's sentence.
 */
export async function proposeEntries(input: unknown): Promise<AssistantToolResult> {
  const w = words()
  const q = isObj(input) ? input : {}
  const title = typeof q.title === 'string' && q.title.trim() ? q.title.trim().replace(/\s+/g, ' ').slice(0, 200) : w.t('proposal.untitledEntries')
  if (!Array.isArray(q.actions) || q.actions.length === 0) return { ok: false, text: 'The request needs a non-empty list of actions.' }
  const actions: { action: string; args: unknown[] }[] = []
  for (const [i, a] of q.actions.entries()) {
    if (!isObj(a) || typeof a.action !== 'string' || (a.args !== undefined && !Array.isArray(a.args))) return { ok: false, text: `Action ${i + 1}: { "action": name, "args": [...] } expected.` }
    actions.push({ action: a.action, args: (a.args as unknown[] | undefined) ?? [] })
  }
  // a result from the web is taken over by the tool that holds it against what the conversation read (decision 0363)
  if (actions.some((a) => (a.action === 'addEntry' || a.action === 'updateEntry') && a.args.some((x) => isObj(x) && x.web !== undefined))) {
    return { ok: false, text: 'An entry\'s "web" (address, title, day read, passage) is written by propose_source, which takes it from what this conversation read. Nothing was proposed.' }
  }
  const tried = tryEntries(title, actions, w, { notes: researchNotes(w) })
  if ('refused' in tried) return { ok: false, text: `${w.t('proposal.refusedEntries')}\n${tried.refused}` }
  const p = tried.proposal
  const head = [
    `proposal ${p.id} ("${title}") is made and NOT written: the person accepts or discards it at the card over the canvas. Accepted, an entry is proposed, by an AI, and reads "${w.t('design.door.assistant')}" until the person confirms it in the entries panel; it decides nothing.`,
    // a translation is no part of what an entry says (decision 0423): it reads as the assistant's until a person reads it
    ...(p.entries.some((e) => e.translations?.length) ? [`Accepted, a translation reads "${w.t('texts.entries.unread.assistant')}" until the person confirms it in the window (only the person can).`] : []),
    `entries (${p.entries.length}):`
  ]
  return { ok: true, proposalId: p.id, text: withinBudget(head, entryLines(p), { what: 'entries', narrow: 'The card over the canvas lists them all.', tail: p.notes ?? [] }).text }
}

/** What a proposal writes of an entry in a language beside its own (translateEntry), for the assistant's answer */
const translationLine = (x: NonNullable<EntryChange['translations']>[number]): string =>
  `${x.lang.toUpperCase()} ${x.path}${x.quote ? ' (translation of a quote)' : ''}: ${x.text === null ? 'the same in both languages' : `"${x.text.replace(/\s+/g, ' ').trim()}"`}`

/** The entries of a proposal, one line each, for the assistant's answer: the statement in the window's language as the
 *  assistant is told it, and the translations it writes */
export const entryLines = (p: Pick<Extract<Proposal, { kind: 'entries' }>, 'entries'>): string[] =>
  p.entries.map((e) => `- ${e.what} ${e.id} [${e.kind}, ${e.status}] ${e.statement.replace(/\s+/g, ' ').trim()}${e.points.length ? ` → ${e.points.join('; ')}` : ''}${e.criterion ? ` · criterion: ${e.criterion}` : ''}${e.web ? ` · from the web: ${e.web.line}` : ''}${e.translations?.length ? ` · translations it writes: ${e.translations.map(translationLine).join('; ')}` : ''}`)

/** How accepting or discarding a proposal came out. `stale`: it was made for another state and must be made again */
export interface ProposalResult {
  ok: boolean
  text: string
  stale?: boolean
}

/** Whether a proposal was made for the model (and, for entries, the entries file) as they are now */
export const isStale = (p: Proposal): boolean => (p.kind === 'design' ? projectNow() !== p.basis : entriesStale(p))

/**
 * Accepts a proposal: a change to the design runs through the window's store — its own actions and rules — as one undo
 * step and makes the parts the proposal showed; entries are written through the design module's own write path, as the
 * assistant. Never for a model that changed since the proposal was made, and never where the design is read only.
 */
export async function acceptProposal(id: string): Promise<ProposalResult> {
  const w = words()
  const p = useProposals.getState().pending.find((x) => x.id === id)
  if (!p) return { ok: false, text: w.t('proposal.noSuch', { id }) }
  if (isStale(p)) return { ok: false, stale: true, text: w.t(p.kind === 'design' ? 'proposal.stale' : 'proposal.staleEntries') }
  if (p.kind === 'entries') {
    const written = await writeEntries(p)
    if (!written.written) return { ok: false, text: w.t('proposal.notApplied', { why: written.why }) }
    useProposals.getState().settle(id, 'accepted')
    return { ok: true, text: w.t('proposal.acceptedEntries', { count: p.entries.length }) }
  }
  if (isDesignLocked()) return { ok: false, text: lockedText(w) }
  try {
    const at = new Date().toISOString()
    inOneUndoStep(() => atOneTime(at, () => {
      // in the language the proposal wrote its texts in, as the dry run did (spec 13)
      runActions(useProjectStore, p.actions, { t: w.t, lang: w.lang, door: 'assistant', ids: p.runs.map((r) => r.ids), ...(p.writtenIn ? { writtenIn: p.writtenIn } : {}) })
      // a confirmed assembly order that the proposal changed is a suggestion again, as the proposal said (decision 0338)
      orderAfterRun(useProjectStore, p.basis, w.t, 'assistant')
      // and what the assistant filled in is estimated, as the proposal showed it (decision 0364)
      estimatedAfterRun(useProjectStore, p.basis, w.t)
      // what was applied is what was shown: the same file content but for the time of the change
      const shown = projectFileContent(p.after).split(new Date(p.at).toISOString()).join(at)
      if (projectFileContent(projectNow()) !== shown) throw new ActionRefusal('internal', w.t('proposal.notAsShown'))
    }))
  } catch (err) {
    if (err instanceof ActionRefusal) return { ok: false, text: w.t('proposal.notApplied', { why: refusedText(err) }) }
    throw err
  }
  useProposals.getState().settle(id, 'accepted')
  return { ok: true, text: w.t('proposal.accepted') }
}

/** Discards a proposal: it goes, and nothing else changes — the model was never touched */
export function discardProposal(id: string): ProposalResult {
  const w = words()
  const p = useProposals.getState().pending.find((x) => x.id === id)
  if (!p) return { ok: false, text: w.t('proposal.noSuch', { id }) }
  useProposals.getState().settle(id, 'discarded')
  return { ok: true, text: w.t('proposal.discarded') }
}
