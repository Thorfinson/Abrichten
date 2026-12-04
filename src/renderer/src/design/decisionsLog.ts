import { decidedRecord, designReport, inModelRecord, type EntryReport } from './designChecks'
import { checkText, doorLineText, fieldWord, linkTitle, reasonText, viaWord, webSourceLine, type DesignWords } from './designText'
import { textLanguageOf, textWordOf, withoutProvenance, type DesignFile, type DesignStamp } from './designModel'
import { modelIndex, partTitleOf } from './designRefs'
import { findingKeyParts, findingKindOfKey } from '../utils/findings'
import { attachmentFileName } from '../../../shared/bundle'
import { typeWord } from './attachmentText'
import { entryPrint, holderLangs, quoteIn, quotePrint } from './entryTexts'
import { printText, UNREAD_MARK, type Lang } from '../utils/texts'
import { byWordSaid } from '../utils/byWord'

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
 *
 * The page is in one language, the words' (decision 0423): every text of an entry — statement, reason, variants, the
 * reason of a status, a mark "to check" — in that language as a print says it (utils/texts printText): where it has
 * none, the other language's with its tag ("[EN]"); where a script or the assistant wrote it and no person read it, with
 * "†"; and the door line says so. A quote — the wording, the source, a page's title and passage — stands as said, with
 * its translation into the page's language beside it where it was said in the other.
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
  return `${md(w.t('design.log.findingOf', { kind: word, parts: parts.map((id) => partTitleOf(w.index, id, w.lang)).join(', ') }))} (${code})`
}

/** What the page prints otherwise than in its language as it is: texts only in the other language (with their tag) and
 *  texts a script or the assistant translated and no person read (with "†"); counted as the page is built */
interface Tally {
  other: number
  unread: number
  /** what a person accepted on their word outside the window, by the word as said (decision 0444): entries, and translations in the page's language */
  words: Map<string, { entries: number; texts: number }>
}

/** What a person's word accepted of an entry, counted for the page's head line (decision 0444) */
function countWord(r: EntryReport, w: DesignWords, tally: Tally): void {
  const s = r.entry.acceptedByWord
  if (!s || r.superseded) return
  const texts = Object.keys(r.entry.translations?.[w.lang as Lang] ?? {}).filter((p) => textWordOf(r.entry, w.lang as Lang, p)).length
  const entries = r.door === 'byWord' ? 1 : 0
  if (!entries && !texts) return
  // the words as said, their translation beside them in the page's language (decision 0451)
  const word = byWordSaid(s, w.t as never, 'text', w.lang as Lang)
  const was = tally.words.get(word) ?? { entries: 0, texts: 0 }
  tally.words.set(word, { entries: was.entries + entries, texts: was.texts + texts })
}

/** One entry: its heading, its statement, what is recorded about it as a list, and its wording as a quote */
function entryBlocks(r: EntryReport, w: DesignWords, tally: Tally): string[] {
  const t = w.t
  const e = r.entry
  const items: string[] = []
  const item = (label: string, text: string): void => { if (text) items.push(`- ${label}: ${text}`) }
  // every text in the page's language as a print says it; a quote as said, with its translation beside it
  const tl = textLanguageOf(w.index.project)
  const text = (path: string): string => {
    const s = entryPrint(e, path, w.lang, tl)
    if (/ \[(DE|EN)\]$/.test(s)) tally.other++
    if (s.includes(UNREAD_MARK)) tally.unread++
    return s
  }
  const translationOf = (path: string): ReturnType<typeof quoteIn>['translation'] => {
    const tr = quoteIn(e, path, w.lang, tl).translation
    if (tr?.unread) tally.unread++
    return tr
  }
  const quote = (path: string): string => {
    translationOf(path)
    return quotePrint(e, path, w.lang, tl, t('texts.entries.quoteTranslation'))
  }

  if (r.superseded) {
    // what replaced it comes first: nobody reads the entry as valid
    const at = (e.history ?? []).map((h, i) => [h, i] as const).reverse().find(([h]) => h.status === 'superseded')
    const record = at?.[0]
    // text-ok: whether the record gives a reason; said through the log's resolver (`text`)
    const reason = at && record?.reason ? text(`history[${at[1]}].reason`) : ''
    items.push(`- ${[
      r.supersededBy.length ? t('design.log.supersededBy', { ids: r.supersededBy.map(md).join(', ') }) : t('design.log.supersededByNone'),
      reason ? `(${t('design.panel.reason', { reason: md(reason) })})` : ''
    ].filter(Boolean).join(' ')} – ${t('design.log.notValid')}`)
    item(t('design.log.superseded'), whoText(record, w))
  }
  const reason = text('reason')
  if (reason.trim()) items.push(`- ${t('design.panel.reason', { reason: md(reason) })}`)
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
      // text-ok: whether a source is given; said as a quote (`quote`)
      [p.sourceKind ? t(`design.sourceKind.${p.sourceKind}`) : '', p.source ? t('design.panel.source', { source: md(quote('provenance.source')) }) : '', p.version ? md(p.version) : ''].filter(Boolean).join(', ')
    ].filter(Boolean).join('; '))
  }
  // through which door it came, as it stands: never left blank, so "not known" does not read as "window"; and texts a
  // script or the assistant translated that no person has read
  if (!r.superseded) items.push(`- ${doorLineText(r.door, e, w)}`)
  countWord(r, w, tally)
  if (e.date) items.push(`- ${t('design.panel.date', { date: e.date })}`)
  if (e.known) items.push(`- ${t('design.panel.known', { known: t(`design.known.${e.known}`) })}`)
  item(t('design.panel.points'), r.links.map((l) => (l.link.kind === 'finding' ? findingText(l.link.id, w) : md(linkTitle(l.link, w))) + (l.link.field ? ` (${fieldWord(l.link.field, t)})` : '')).join('; '))
  // the files it rests on: the name each was added under, its kind, and where it lies in the project's folder
  item(t('design.attachment.label'), (e.attachments ?? []).map((a) => `${md(a.name ?? typeWord(a.type))} (${typeWord(a.type)}, attachments/${attachmentFileName(a.hash, a.type)})`).join('; '))
  // the result from the web it rests on: where it was read and when, and the passage, on one line each
  if (e.web) {
    const title = translationOf('web.title')
    item(t('design.web.label'), md(webSourceLine(e.web, t) + (title ? ` (${t('texts.entries.quoteTranslation')}: ${title.text}${title.unread ? UNREAD_MARK : ''})` : '')))
    // text-ok: whether a passage is given; said as a quote (`quote`)
    if (e.web.passage?.trim()) item(t('design.web.passage'), md(quote('web.passage')))
  }
  item(t('design.panel.variants'), (e.variants ?? []).map((v, i) =>
    // text-ok: whether a variant gives a reason; said through the log's resolver (`text`)
    `${md(text(`variants[${i}].text`))} (${t(v.rejected ? 'design.panel.rejected' : 'design.panel.considered')}${v.reason ? `; ${t('design.panel.reason', { reason: md(text(`variants[${i}].reason`)) })}` : ''})`).join('; '))
  const relations = e.relations ?? []
  item(t('design.log.supersedes'), relations.filter((x) => x.kind === 'supersedes').map((x) => md(x.to)).join(', '))
  item(t('design.panel.relations'), relations.filter((x) => x.kind !== 'supersedes').map((x) => `${t(`design.relation.${x.kind}`)} ${md(x.to)}`).join('; '))
  if (e.check) item(t('design.check.label'), md(checkText(e.check, w)))
  item(t('design.panel.groups'), (e.groups ?? []).map((g) => t(`design.group.${g}`)).join(', '))
  // the same marks as the window: what is not OK yet, in its four kinds (never for a superseded entry: it is not used);
  // a mark "to check" is the entry's text, printed by the same rule (and counted with the others)
  if (r.reasons.some((x) => x.code === 'marked')) text('toCheck')
  item(t('design.log.notOk'), r.reasons.map((x) => `${t(`design.notOk.${x.kind}`)}: ${md(reasonText(x, w))}`).join('; '))

  const head = `## ${md(e.id)} · ${t(`design.kind.${e.kind}`)} · ${t(`design.status.${e.status}`)}${r.superseded ? ` – ${t('design.log.notValid')}` : ''}`
  const statement = md(text('statement'))
  const blocks = [head, r.superseded ? `~~${statement}~~` : `**${statement}**`]
  if (items.length) blocks.push(items.join('\n'))
  const quoted = (s: string): string => s.trim().split(/\r?\n/).map((line) => (line.trim() ? `> ${md(line)}` : '>')).join('\n')
  // text-ok: the person's wording as said (decision 0423), its translation beside it below
  if (e.wording?.trim()) {
    // the person's words as said; said in the other language, their translation beside them
    // text-ok: as above
    blocks.push(`${t('design.panel.wording')}:`, quoted(e.wording))
    const translation = translationOf('wording')
    if (translation) blocks.push(`${t('texts.entries.log.wordingTranslation')}:`, quoted(`${translation.text.trimEnd()}${translation.unread ? UNREAD_MARK : ''}`))
  }
  return blocks
}

/**
 * The line that says in which language the page's texts are and what it prints otherwise (decision 0423): the count of
 * texts only in the other language, with their tag, and of those translated by a script or the assistant and read by
 * no person, with "†". Empty where no entry states the language of its texts: then every text reads as written.
 */
function languageLine(design: DesignFile, w: DesignWords, tally: Tally): string {
  const tl = textLanguageOf(w.index.project)
  if (![...design.entries, ...(design.bundles ?? [])].some((h) => holderLangs(h, tl))) return ''
  return [w.t('texts.entries.log.language', { language: w.t(`texts.entries.lang.${w.lang as Lang}`) }),
    tally.other ? w.t('texts.entries.log.other', { count: tally.other }) : '', tally.unread ? w.t('texts.entries.log.unread', { count: tally.unread, mark: UNREAD_MARK }) : '',
    // what a person accepted on their word outside the window, with the word (decision 0444)
    ...[...tally.words].map(([word, n]) => w.t('texts.byWord.log', { entries: n.entries, texts: n.texts, word }))].filter(Boolean).join(' ')
}

/** The decisions log of these entries against the model `given` reads (the parts' labels), as Markdown */
export function decisionsLogMarkdown(design: DesignFile, given: DesignWords, o: DecisionsLogOptions): string {
  const t = given.t
  // the model alone, whatever findings the caller's words came with: the page is the same from every caller
  const w: DesignWords = { ...given, index: modelIndex(given.index.project) }
  // without provenance: the same page, of the entries without it — one rule of what is left out
  const shown = o.provenance ? design : withoutProvenance(design)
  const report = designReport(shown, w.index.project)
  const superseded = report.entries.filter((r) => r.superseded).length
  const tally: Tally = { other: 0, unread: 0, words: new Map() }
  const body = report.entries.flatMap((r) => entryBlocks(r, w, tally))
  // the project's name, a text of the project file, by the same rule
  const project = w.index.project
  const name = printText('project', project, 'name', w.lang, textLanguageOf(project))
  if (/ \[(DE|EN)\]$/.test(name)) tally.other++
  if (name.includes(UNREAD_MARK)) tally.unread++
  const intro = [
    t('design.log.intro', { name: md(o.name) }),
    t('design.log.counts', { total: report.entries.length, superseded }),
    ...(o.provenance ? [] : [t('design.log.withoutProvenance')]),
    // the texts' language, and what the page prints otherwise: said only where the entries state a language
    languageLine(shown, w, tally)
  ].filter(Boolean).join(' ')
  const blocks = [`# ${t('design.log.title', { project: md(name) })}`, intro]
  if (!report.entries.length) blocks.push(t('design.log.none'))
  blocks.push(...body)
  return `${blocks.join('\n\n')}\n`
}
