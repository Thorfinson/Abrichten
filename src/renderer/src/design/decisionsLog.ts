import { decidedRecord, designReport, inModelRecord, type EntryReport } from './designChecks'
import { checkText, doorText, fieldWord, linkTitle, reasonText, viaWord, webSourceLine, type DesignWords } from './designText'
import { withoutProvenance, type DesignFile, type DesignStamp } from './designModel'
import { modelIndex, partTitleOf } from './designRefs'
import { findingKeyParts, findingKindOfKey } from '../utils/findings'
import { attachmentFileName } from '../../../shared/bundle'
import { typeWord } from './attachmentText'

/*
 * A project's decisions log as a page to read (decisions 0190, 0191): every entry of the entries file in the order
 * written, with its id, kind, status, statement and reason, who decided it and when, who entered it and from which source,
 * how it is known, what it points at in the model (by the parts' labels, no values), the variants considered, what it
 * supersedes and what superseded it, through which door it came (the window, a script, confirmed in the window, or
 * not known), the files it rests on (by the name each was added under, with its file in attachments/; left out
 * without provenance, as the files are), and what is not OK yet about it. A superseded entry stays in the log, marked and
 * struck through, and never reads as valid. One builder for the window (DesignPanel) and scripts/export-documents.mjs,
 * so both write the same bytes; no time of the run is in it. Markdown, named DECISIONS_LOG_FILE (src/shared/designFile).
 * "Without provenance" is the same page of the entries without it (designModel.ts withoutProvenance, the one rule of
 * what provenance is). The page is generated: it is never the place a decision is kept or changed.
 *
 * The page names what an entry points at without a value, and it is a function of the two files alone. So it is built
 * without the findings of the checks (they depend on what was worked out, and for which payload): a pointer at a
 * finding is named from its key alone, by the kind of check in the words of the list of findings and the parts the key
 * names, with the key at the end; and whether that finding changed or is gone is said in the window's lists, not here.
 */

export interface DecisionsLogOptions {
  /** false: the page of the entries without their provenance (who, when, source, wording), for a log that may be published */
  provenance: boolean
  /** the entries file's name, said in the page's first lines */
  name: string
}

/** A text of an entry inside a line of Markdown: one line, and no character that would read as markup */
const md = (s: string): string => s.replace(/\s+/g, ' ').trim().replace(/[\\`*_[\]<>#|~]/g, '\\$&')

/** Who and when of a stamp, and the door it came through: "von Planerin (Person) am 2026-03-02, per Skript", without a
 *  name "Person am 2026-03-02"; '' when it says none of it */
function whoText(s: DesignStamp | undefined, w: DesignWords): string {
  if (!s) return ''
  const agent = s.agent ? w.t(`design.agent.${s.agent}`) : ''
  const who = s.by ? `${w.t('design.panel.by', { by: md(s.by) })}${agent ? ` (${agent})` : ''}` : agent
  return [[who, s.at ? w.t('design.panel.at', { at: s.at }) : ''].filter(Boolean).join(' '), viaWord(s, w.t)].filter(Boolean).join(', ')
}

/**
 * A finding an entry points at, from its key alone: "Befund „Gleiches Material“ zu Regal 3 Fachboden, Regal 1 Seite links
 * (`sameMaterial:size:carcass:fb,sl`)", the kind of check in the words the list of findings uses for it and the parts
 * the key names by their labels, the key at the end in code form. A key that cannot be read back so (an old key, a kind
 * without words, no part of the model in it) is named as before: "Befund sameMaterial:…"
 */
function findingText(key: string, w: DesignWords): string {
  const kind = findingKindOfKey(key)
  const word = kind ? w.t(`findings.kind.${kind}`) : ''
  const parts = findingKeyParts(key, (id) => w.index.boards.has(id))
  if (!kind || !word || word === `findings.kind.${kind}` || !parts.length) return md(w.t('design.log.finding', { id: key }))
  const code = key.includes('`') ? md(key) : `\`${key}\``
  return `${md(w.t('design.log.findingOf', { kind: word, parts: parts.map((id) => partTitleOf(w.index, id)).join(', ') }))} (${code})`
}

/** One entry: its heading, its statement, what is recorded about it as a list, and its wording as a quote */
function entryBlocks(r: EntryReport, w: DesignWords): string[] {
  const t = w.t
  const e = r.entry
  const items: string[] = []
  const item = (label: string, text: string): void => { if (text) items.push(`- ${label}: ${text}`) }

  if (r.superseded) {
    // what replaced it comes first: nobody reads the entry as valid
    const record = [...(e.history ?? [])].reverse().find((h) => h.status === 'superseded')
    items.push(`- ${[
      r.supersededBy.length ? t('design.log.supersededBy', { ids: r.supersededBy.map(md).join(', ') }) : t('design.log.supersededByNone'),
      record?.reason ? `(${t('design.panel.reason', { reason: md(record.reason) })})` : ''
    ].filter(Boolean).join(' ')} – ${t('design.log.notValid')}`)
    item(t('design.log.superseded'), whoText(record, w))
  }
  if (e.reason?.trim()) items.push(`- ${t('design.panel.reason', { reason: md(e.reason) })}`)
  // who decided: the record that set it to decided, else who wrote it, by name and kind only (when and through which door
  // it was written is not when or how it was decided); never who put it into the model, which is a line of its own
  // (decision 0245)
  const decided = decidedRecord(e)
  const inModel = inModelRecord(e)
  const p = e.provenance
  if (decided || inModel || e.status === 'decided' || e.status === 'inModel') {
    item(t('design.log.decided'), whoText(decided ?? (p ? { by: p.by, agent: p.agent } : undefined), w) || t('design.log.decidedUnknown'))
  }
  if (inModel && (e.status === 'inModel' || e.status === 'superseded')) item(t('design.log.inModel'), whoText(inModel, w) || t('design.log.decidedUnknown'))
  if (p) {
    item(t('design.log.entered'), [
      whoText(p, w),
      [p.sourceKind ? t(`design.sourceKind.${p.sourceKind}`) : '', p.source ? t('design.panel.source', { source: md(p.source) }) : '', p.version ? md(p.version) : ''].filter(Boolean).join(', ')
    ].filter(Boolean).join('; '))
  }
  // through which door it came, as it stands: never left blank, so "not known" does not read as "window"
  if (!r.superseded) items.push(`- ${doorText(r.door, e, t)}`)
  if (e.date) items.push(`- ${t('design.panel.date', { date: e.date })}`)
  if (e.known) items.push(`- ${t('design.panel.known', { known: t(`design.known.${e.known}`) })}`)
  item(t('design.panel.points'), r.links.map((l) => (l.link.kind === 'finding' ? findingText(l.link.id, w) : md(linkTitle(l.link, w))) + (l.link.field ? ` (${fieldWord(l.link.field, t)})` : '')).join('; '))
  // the files it rests on: the name each was added under, its kind, and where it lies in the project's folder
  item(t('design.attachment.label'), (e.attachments ?? []).map((a) => `${md(a.name ?? typeWord(a.type))} (${typeWord(a.type)}, attachments/${attachmentFileName(a.hash, a.type)})`).join('; '))
  // the result from the web it rests on: where it was read and when, and the passage, on one line each
  if (e.web) {
    item(t('design.web.label'), md(webSourceLine(e.web, t)))
    if (e.web.passage?.trim()) item(t('design.web.passage'), md(e.web.passage))
  }
  item(t('design.panel.variants'), (e.variants ?? []).map((v) =>
    `${md(v.text)} (${t(v.rejected ? 'design.panel.rejected' : 'design.panel.considered')}${v.reason ? `; ${t('design.panel.reason', { reason: md(v.reason) })}` : ''})`).join('; '))
  const relations = e.relations ?? []
  item(t('design.log.supersedes'), relations.filter((x) => x.kind === 'supersedes').map((x) => md(x.to)).join(', '))
  item(t('design.panel.relations'), relations.filter((x) => x.kind !== 'supersedes').map((x) => `${t(`design.relation.${x.kind}`)} ${md(x.to)}`).join('; '))
  if (e.check) item(t('design.check.label'), md(checkText(e.check, w)))
  item(t('design.panel.groups'), (e.groups ?? []).map((g) => t(`design.group.${g}`)).join(', '))
  // the same marks as the window: what is not OK yet, in its four kinds (never for a superseded entry: it is not used)
  item(t('design.log.notOk'), r.reasons.map((x) => `${t(`design.notOk.${x.kind}`)}: ${md(reasonText(x, w))}`).join('; '))

  const head = `## ${md(e.id)} · ${t(`design.kind.${e.kind}`)} · ${t(`design.status.${e.status}`)}${r.superseded ? ` – ${t('design.log.notValid')}` : ''}`
  const blocks = [head, r.superseded ? `~~${md(e.statement)}~~` : `**${md(e.statement)}**`]
  if (items.length) blocks.push(items.join('\n'))
  if (e.wording?.trim()) {
    blocks.push(`${t('design.panel.wording')}:`, e.wording.trim().split(/\r?\n/).map((line) => (line.trim() ? `> ${md(line)}` : '>')).join('\n'))
  }
  return blocks
}

/** The decisions log of these entries against the model `given` reads (the parts' labels), as Markdown */
export function decisionsLogMarkdown(design: DesignFile, given: DesignWords, o: DecisionsLogOptions): string {
  const t = given.t
  // the model alone, whatever findings the caller's words came with: the page is the same from every caller
  const w: DesignWords = { ...given, index: modelIndex(given.index.project) }
  // without provenance: the same page, of the entries without it — one rule of what is left out
  const report = designReport(o.provenance ? design : withoutProvenance(design), w.index.project)
  const superseded = report.entries.filter((r) => r.superseded).length
  const intro = [
    t('design.log.intro', { name: md(o.name) }),
    t('design.log.counts', { total: report.entries.length, superseded }),
    ...(o.provenance ? [] : [t('design.log.withoutProvenance')])
  ].join(' ')
  const blocks = [`# ${t('design.log.title', { project: md(w.index.project.name) })}`, intro]
  if (!report.entries.length) blocks.push(t('design.log.none'))
  for (const r of report.entries) blocks.push(...entryBlocks(r, w))
  return `${blocks.join('\n\n')}\n`
}
