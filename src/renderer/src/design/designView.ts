import type { Project, Unit } from '../types/furniture'
import type { Translate } from '../services/contactText'
import type { FindingsNow } from '../utils/findingStates'
import { modelIndex, partTitleOf } from './designRefs'
import { designReport, type EntryReport } from './designChecks'
import { checkText, linkTitle, linkValueText, reasonText, resultText, webSourceLine, type DesignWords } from './designText'
import { textLanguageOf, type DesignFile, type RelationKind } from './designModel'
import { entryMatches, entryPrint } from './entryTexts'

/*
 * The entries as an AI assistant gets them (spec 09 part 6, decision 0073): an id and its neighbours, at the
 * smallest size that still answers the question — the entries around one or more parts, or about a topic, or,
 * without a question, those that are open or not OK yet. Every entry shown says why it is shown (its path from
 * the question); the view says what it leaves out. Values come from the model, live. Superseded entries are
 * named, never offered as valid.
 *
 * Whatever the question, the view also holds the decisions in force (decision 0193): every entry that is decided or
 * in the model and not superseded, in short — id, kind, status, statement, reason — in the order written, within a
 * stated budget. A decision about the whole piece points at no part, so no selection would ever bring it up; without
 * it the assistant changes the model against a decision it never saw. What the budget cuts is named by id.
 */

/** How much the decisions in force may take in the view, in characters of their lines; said in the view, and what
 *  does not fit is named by id (never cut silently) */
export const IN_FORCE_BUDGET = 8000

export interface DesignViewQuery {
  /** the parts asked about (the selection) */
  partIds?: string[]
  /** a word looked for in statements, reasons, wordings and groups */
  topic?: string
  /** the budget of the decisions in force, in characters; missing: IN_FORCE_BUDGET */
  inForceBudget?: number
  /** the findings of the checks as they are now, for the entries that point at one; missing: such a pointer is not known */
  findings?: FindingsNow | null
}

/** A decision in force, in short */
export interface DesignViewInForce {
  id: string
  kind: string
  status: string
  statement: string
  reason?: string
  /** why it does not read as a person's decision made in the window, when it does not: "von einer KI entschieden,
   *  nicht von einer Person", "per Skript eingetragen, im Fenster nicht bestätigt" */
  note?: string
}

export interface DesignViewEntry {
  id: string
  kind: string
  status: string
  statement: string
  /** why it is so, in words about the piece, when the entry gives one */
  reason?: string
  /** why it is in the view: "betrifft Regal 2 Boden", "hängt ab von E3" */
  path: string
  /** what it points at in the model, with the values it reads */
  points: string[]
  relations: string[]
  criterion?: string
  results: string[]
  notOk: string[]
  /** the result from the web it rests on: its line (title, address, day read), then the passage where it has one */
  web?: string[]
}

export interface DesignView {
  question: string
  entries: DesignViewEntry[]
  /** superseded entries in reach: named so they are not used */
  superseded: string[]
  /** entries the view names nowhere: superseded ones, and others neither shown nor listed as in force */
  leftOut: { superseded: number; others: number }
  /** the decisions in force, whatever the question: those listed, the budget in characters, and the ids it cut */
  inForce: { entries: DesignViewInForce[]; budget: number; cut: string[]; unknownDoor: number }
}

const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim()

/** A decision in force as one line of the view: "- E7 [Entscheidung, entschieden] Statement – Grund: …" */
function inForceLine(e: DesignViewInForce, t: Translate): string {
  return `- ${e.id} [${e.kind}, ${e.status}] ${e.statement}${e.reason ? ` – ${t('design.panel.reason', { reason: e.reason })}` : ''}${e.note ? ` (${e.note})` : ''}`
}

function wordsFor(project: Project, t: Translate, lang: 'de' | 'en', unit: Unit, findings?: FindingsNow | null): DesignWords {
  return { t, lang, unit, index: modelIndex(project, findings) }
}

/** The view for a question; without one, the entries that are open or not OK yet */
export function designView(design: DesignFile, project: Project, query: DesignViewQuery, t: Translate, lang: 'de' | 'en'): DesignView {
  const report = designReport(design, project, query.findings)
  const w = wordsFor(project, t, lang, project.displayUnit, query.findings)
  // every text of an entry in `lang`, as a print says it: tagged where it stands in the other language (decision 0423)
  const tl = textLanguageOf(project)
  const parts = (query.partIds ?? []).filter((id) => report.byPart.has(id) || w.index.boards.has(id))
  const topic = query.topic?.trim().toLowerCase() ?? ''
  const paths = new Map<string, string>()

  // the entries the question hits directly
  if (parts.length) {
    for (const id of parts) for (const r of report.byPart.get(id) ?? []) {
      if (!paths.has(r.entry.id)) paths.set(r.entry.id, t('design.ai.pathDirect', { object: partTitleOf(w.index, id, w.lang) }))
    }
  } else if (topic) {
    // in either language (decision 0423): a hit only in the other language says so
    for (const r of report.entries) {
      const marks = [...(r.entry.groups ?? []), r.entry.id].join(' ').toLowerCase()
      const hit = marks.includes(topic) ? 'own' : entryMatches(r.entry, topic, lang, tl)
      if (hit) paths.set(r.entry.id, t(hit === 'own' ? 'design.ai.pathTopic' : 'texts.entries.ai.pathTopicOther', { topic: query.topic!.trim() }))
    }
  } else {
    for (const r of report.entries) if (!r.superseded && (r.open || r.notOk.length)) paths.set(r.entry.id, t('design.ai.pathOpen'))
  }
  // their neighbours, one step along the relations, both ways
  if (parts.length || topic) {
    const direct = [...paths.keys()]
    for (const id of direct) {
      const r = report.byId.get(id)
      for (const rel of r?.entry.relations ?? []) {
        if (!paths.has(rel.to) && report.byId.has(rel.to)) paths.set(rel.to, t('design.ai.pathVia', { relation: t(`design.relation.${rel.kind}`), entry: id }))
      }
      for (const other of report.entries) {
        for (const rel of other.entry.relations ?? []) {
          if (rel.to === id && !paths.has(other.entry.id)) paths.set(other.entry.id, t('design.ai.pathVia', { relation: t(`design.relationIn.${rel.kind}`), entry: id }))
        }
      }
    }
  }

  const shown: DesignViewEntry[] = []
  const superseded: string[] = []
  for (const [id, path] of paths) {
    const r = report.byId.get(id)!
    if (r.superseded) {
      superseded.push(r.supersededBy.length ? t('design.ai.supersededBy', { id, by: r.supersededBy.join(', ') }) : id)
      continue
    }
    shown.push(viewEntry(r, path, w))
  }
  const question = parts.length ? t('design.ai.questionParts', { parts: parts.map((id) => partTitleOf(w.index, id, w.lang)).join(', ') })
    : topic ? t('design.ai.questionTopic', { topic: query.topic!.trim() }) : t('design.ai.questionOverview')
  // the decisions in force, in the order written, while they fit the budget; one that does not fit is named
  const budget = query.inForceBudget ?? IN_FORCE_BUDGET
  const inForce: DesignViewInForce[] = []
  const cut: string[] = []
  let used = 0
  // in force, but the file does not say through which door they came (written before it was recorded)
  let unknownDoor = 0
  for (const r of report.entries) {
    const e = r.entry
    if (r.superseded || (e.status !== 'decided' && e.status !== 'inModel')) continue
    // not a person's decision, or one a script entered and nobody confirmed in the window: said with it
    const notPersons = r.reasons.find((x) => x.code === 'decidedBy' || x.code === 'viaScript' || x.code === 'viaAssistant')
    if (r.door === 'unknown') unknownDoor++
    const reason = entryPrint(e, 'reason', lang, tl)
    const item: DesignViewInForce = {
      id: e.id, kind: t(`design.kind.${e.kind}`), status: t(`design.status.${e.status}`), statement: oneLine(entryPrint(e, 'statement', lang, tl)),
      ...(reason.trim() ? { reason: oneLine(reason) } : {}),
      ...(notPersons ? { note: reasonText(notPersons, w) } : {})
    }
    const size = inForceLine(item, t).length + 1
    if (used + size > budget) { cut.push(e.id); continue }
    used += size
    inForce.push(item)
  }
  const supersededAll = report.entries.filter((r) => r.superseded).length
  const named = new Set([...shown.map((e) => e.id), ...inForce.map((e) => e.id)])
  return {
    question,
    entries: shown,
    superseded,
    leftOut: { superseded: supersededAll - superseded.length, others: report.entries.length - supersededAll - named.size },
    inForce: { entries: inForce, budget, cut, unknownDoor }
  }
}

function viewEntry(r: EntryReport, path: string, w: DesignWords): DesignViewEntry {
  const t = w.t
  const e = r.entry
  const tl = textLanguageOf(w.index.project)
  const reason = entryPrint(e, 'reason', w.lang, tl)
  return {
    id: e.id,
    kind: t(`design.kind.${e.kind}`),
    status: t(`design.status.${e.status}`),
    statement: entryPrint(e, 'statement', w.lang, tl),
    ...(reason.trim() ? { reason: reason.trim() } : {}),
    path,
    points: r.links.map((l) => [linkTitle(l.link, w), linkValueText(l.link, w)].filter(Boolean).join(': ')),
    relations: (e.relations ?? []).map((rel) => `${t(`design.relation.${rel.kind as RelationKind}`)} ${rel.to}`),
    ...(e.check ? { criterion: checkText(e.check, w) } : {}),
    results: r.results.map((p) => resultText(p, w)),
    notOk: r.reasons.map((x) => `${t(`design.notOk.${x.kind}`)}: ${reasonText(x, w)}`),
    // text-ok: a quote, as it was read (decision 0418)
    ...(e.web ? { web: [webSourceLine(e.web, t), ...(e.web.passage?.trim() ? [oneLine(e.web.passage)] : [])] } : {})
  }
}

/** The view as text for the AI's system prompt: one block per entry, then what was left out and the limits */
export function designViewText(view: DesignView, t: Translate, fileName: string): string {
  const lines = [t('design.ai.head', { name: fileName }), t('design.ai.inForceHead', { budget: view.inForce.budget })]
  if (!view.inForce.entries.length && !view.inForce.cut.length) lines.push(t('design.ai.inForceNone'))
  for (const e of view.inForce.entries) lines.push(inForceLine(e, t))
  if (view.inForce.cut.length) lines.push(t('design.ai.inForceCut', { count: view.inForce.cut.length, ids: view.inForce.cut.join(', ') }))
  if (view.inForce.unknownDoor) lines.push(t('design.ai.inForceUnknownDoor', { count: view.inForce.unknownDoor }))
  lines.push(t('design.ai.question', { question: view.question }))
  if (!view.entries.length) lines.push(t('design.ai.noEntries'))
  for (const e of view.entries) {
    lines.push(`- ${e.id} [${e.kind}, ${e.status}] ${e.statement} (${t('design.ai.path', { path: e.path })})`)
    if (e.reason) lines.push(`  ${t('design.panel.reason', { reason: e.reason })}`)
    if (e.points.length) lines.push(`  ${t('design.ai.points')}: ${e.points.join('; ')}`)
    if (e.relations.length) lines.push(`  ${t('design.ai.relations')}: ${e.relations.join('; ')}`)
    if (e.criterion) lines.push(`  ${t('design.check.label')}: ${e.criterion}${e.results.length ? ` → ${e.results.join('; ')}` : ''}`)
    if (e.web) lines.push(`  ${t('design.web.label')}: ${e.web[0]}`, ...(e.web[1] ? [`  ${t('design.web.passage')}: ${e.web[1]}`] : []))
    for (const n of e.notOk) lines.push(`  ${n}`)
  }
  if (view.superseded.length) lines.push(t('design.ai.superseded', { ids: view.superseded.join('; ') }))
  lines.push(t('design.ai.leftOut', { superseded: view.leftOut.superseded, others: view.leftOut.others }))
  lines.push(t('design.panel.limits'))
  return lines.join('\n')
}

/**
 * The view as text with the entries shown held to a budget: the entries in the view's order while they fit — the
 * largest number of them whose text keeps to `budget` characters — and one line that counts and names those left
 * out, never cut silently. The decisions in force have their own budget (IN_FORCE_BUDGET) and are not counted here.
 * One rule for the assistant's standing context (designAi.ts) and its entries tool (assistant/entries.ts).
 */
export function designViewTextWithin(view: DesignView, t: Translate, fileName: string, budget: number, narrow: string): { text: string; shown: number } {
  const base = designViewText({ ...view, entries: [] }, t, fileName).length
  let n = view.entries.length
  while (n > 0 && designViewText({ ...view, entries: view.entries.slice(0, n) }, t, fileName).length - base > budget) n--
  const lines = [designViewText({ ...view, entries: view.entries.slice(0, n) }, t, fileName)]
  if (n < view.entries.length) {
    lines.push(`… ${view.entries.length - n} of ${view.entries.length} entries left out: this answer holds ${budget} characters of them (${view.entries.slice(n).map((e) => e.id).join(', ')}). ${narrow}`)
  }
  return { text: lines.join('\n'), shown: n }
}
