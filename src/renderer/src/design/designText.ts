import type { Translate } from '../services/contactText'
import type { Lang, Unit } from '../types/furniture'
import { formatValue } from '../utils/units'
import { roleKey } from '../utils/boardRole'
import { getMaterialById } from '../data/materials'
import { partFieldValue, partTitleOf, resolveLink, type ModelIndex } from './designRefs'
import { enteredThrough, textLanguageOf, textWordOf, PART_FIELDS, type DesignCheck, type DesignEntry, type DesignLink, type DesignProblem, type DesignStamp, type DesignWebSource, type EntryDoor, type PartField } from './designModel'
import type { DesignReason, PartResult, UnknownWhy } from './designChecks'
import { entryPrint, unreadIn } from './entryTexts'
import { printText, TEXT_LANGS } from '../utils/texts'
import { byWordSaid, byWordText } from '../utils/byWord'

/*
 * The design module in words, the same for the window, the AI context and scripts/edit-design.mjs: the words
 * stay in the i18n files (design.*). Every value an entry shows is read here from the model, never from the
 * entry. No plural keys: the AI context and the script translate without the i18n runtime (translateFrom).
 */

export interface DesignWords {
  t: Translate
  lang: 'de' | 'en'
  unit: Unit
  index: ModelIndex
}

export const fieldWord = (field: string, t: Translate): string => t(`design.field.${field}`)

/** An aspect of a fingerprint in words: a part's field, or one of the aspects (designRefs PART_ASPECTS, 'self') */
export const aspectWord = (aspect: string, t: Translate): string =>
  (PART_FIELDS as readonly string[]).includes(aspect) ? fieldWord(aspect, t) : t(`design.aspect.${aspect}`)

/** A value of a part's field, as the model has it now */
export function valueText(field: PartField, value: number | string | null, w: DesignWords): string {
  if (typeof value === 'number') return formatValue(value, w.unit, w.lang)
  switch (field) {
    case 'material': {
      if (value === null) return '—'
      const m = getMaterialById(value, w.index.project.customMaterials)
      return m ? (w.lang === 'de' ? m.name : m.nameEn) : value
    }
    case 'role': return w.t(roleKey((value ?? undefined) as Parameters<typeof roleKey>[0]))
    case 'grain': return value ? w.t(`board.${value}`) : w.t('board.grainNone')
    default: return value ?? '—'
  }
}

/** What a link points at, in words: the part with its label, a joint with both parts, a cutout with its part,
 *  a room element by its name, a finding in its check's words; one that is gone with its kind and id; a finding that
 *  is not known as that */
export function linkTitle(link: Pick<DesignLink, 'kind' | 'id'>, w: DesignWords): string {
  const r = resolveLink(w.index, link)
  const kind = w.t(`design.linkKind.${link.kind}`)
  if (link.kind === 'finding') {
    if (r.finding) return w.t('design.link.finding', { text: r.finding.text })
    return w.t(r.unknown ? 'design.link.findingUnknown' : 'design.link.findingGone', { id: link.id })
  }
  if (r.ambiguous) return w.t('design.link.ambiguous', { kind, id: link.id })
  if (!r.exists) return w.t('design.link.missing', { kind, id: link.id })
  if (r.board) return partTitleOf(w.index, r.board.id, w.lang)
  if (r.joint) return w.t('design.link.joint', { type: w.t(`joints.${r.joint.type}`), a: partTitleOf(w.index, r.joint.boardA, w.lang), b: partTitleOf(w.index, r.joint.boardB, w.lang) })
  // the project's texts in the words' language, as a print says them (utils/texts printText, decision 0420)
  const tl = textLanguageOf(w.index.project)
  if (r.cutout) {
    // text-ok: whether the cut-out names a purpose; said through the resolver (printText), as written for a cut-out no path names (E55)
    const purpose = r.host && r.cutout.purpose ? printText('board', r.host, `cutouts[id:${r.cutout.id}].purpose`, w.lang, tl) : ''
    // text-ok: as above
    return w.t('design.link.cutout', { what: purpose || r.cutout.purpose || link.id, part: r.host ? partTitleOf(w.index, r.host.id, w.lang) : '?' })
  }
  if (r.step) return w.t('design.link.step', { n: (r.stepIndex ?? 0) + 1, title: printText('step', r.step, 'title', w.lang, tl) })
  return w.t('design.link.roomElement', { name: r.element ? printText('roomElement', r.element, 'name', w.lang, tl) || link.id : link.id })
}

/** "nach Schritt 3": where a result was checked, for one that names a step; '' for the finished piece */
export function atStepText(step: string | undefined, w: DesignWords): string {
  if (!step) return ''
  const s = w.index.steps.get(step)
  return s ? w.t('design.atStep', { n: s.index + 1 }) : w.t('design.atStepMissing', { id: step })
}

/** The value a link reads (a field of a part), live from the model: "Tiefe 300 mm"; null for a whole object */
export function linkValueText(link: DesignLink, w: DesignWords): string | null {
  if (!link.field) return null
  const board = w.index.boards.get(link.id)?.board
  if (!board) return null
  return `${fieldWord(link.field, w.t)} ${valueText(link.field, partFieldValue(board, link.field), w)}`
}

/** The day of a date or a full ISO time: its first ten characters */
export const dayOf = (at: string): string => at.slice(0, 10)

/**
 * A result from the web an entry rests on, in one line (decision 0363): its title, its address and the day it was
 * read — "„Einbau“ · https://… · gelesen am 2026-11-30". A result without a day says that it is not known.
 */
export function webSourceLine(web: DesignWebSource, t: Translate): string {
  // text-ok: a quote, as it was read (decision 0418): its translation stands beside it where the entry is shown (EntryQuote, decisionsLog)
  return [web.title?.trim() ? t('design.web.titled', { title: web.title.trim() }) : '', web.url, web.readAt ? t('design.web.readAt', { date: dayOf(web.readAt) }) : t('design.web.readAtUnknown')].filter(Boolean).join(' · ')
}

const mm = (v: number, w: DesignWords): string => formatValue(v, w.unit, w.lang)

/** A criterion in words: "Dicke 18 mm bis 22 mm", "Verbindung „Nut“ vorhanden" */
export function checkText(check: DesignCheck, w: DesignWords): string {
  const t = w.t
  switch (check.kind) {
    case 'dimension': {
      const range = check.min !== undefined && check.max !== undefined ? t('design.check.between', { min: mm(check.min, w), max: mm(check.max, w) })
        : check.min !== undefined ? t('design.check.atLeast', { v: mm(check.min, w) }) : t('design.check.atMost', { v: mm(check.max ?? 0, w) })
      return t('design.check.dimension', { field: fieldWord(check.field, t), range })
    }
    case 'jointType': return t('design.check.jointType', { type: t(`joints.${check.type}`) })
    case 'machining': {
      const where = [check.face ? t('design.check.onFace', { face: t(`design.face.${check.face}`) }) : '', check.edge ? t('design.check.atEdge', { edge: check.edge.toUpperCase() }) : ''].join('')
      return t('design.check.machining', { kind: t(`machining.kind.${check.machining}`), where })
    }
    case 'role': return t('design.check.role', { role: t(roleKey(check.role)) })
    case 'stands': return t('design.check.stands')
  }
}

export const whyText = (why: UnknownWhy, t: Translate): string => t(`design.why.${why}`)

/** A criterion's result on one part, with the value it read: "Regal 2 Boden: nicht erfüllt (16 mm)" */
export function resultText(r: PartResult, w: DesignWords): string {
  const part = (r.partId ? partTitleOf(w.index, r.partId, w.lang) : w.t('design.why.noPart')) + (r.step ? ` ${atStepText(r.step, w)}` : '')
  const result = w.t(`design.result.${r.result}`)
  const detail = [r.value !== undefined ? mm(r.value, w) : '', r.why && r.partId ? whyText(r.why, w.t) : ''].filter(Boolean).join(', ')
  return detail ? w.t('design.resultDetail', { part, result, detail }) : w.t('design.resultLine', { part, result })
}

/** Why an entry is not OK yet, in words */
export function reasonText(r: DesignReason, w: DesignWords): string {
  const t = w.t
  switch (r.code) {
    case 'neverChecked': case 'noCriterion': case 'isolated': case 'openQuestion': case 'cycle': case 'viaScript': case 'viaAssistant':
      return t(`design.reason.${r.code}`)
    case 'criterionUnknown': return t('design.reason.criterionUnknown', { part: (r.part ? partTitleOf(w.index, r.part, w.lang) : '—') + (r.step ? ` ${atStepText(r.step, w)}` : ''), why: whyText(r.why, t) })
    case 'known': return t(`design.reason.${r.known}`)
    case 'decidedBy': return t(r.agent === 'ai' ? 'design.reason.decidedByAi' : 'design.reason.decidedByTool')
    case 'restsOnProposal': case 'restsOnQuestion': case 'supersededSource': case 'supersedesLive':
      return t(`design.reason.${r.code}`, { entry: r.entry })
    case 'changed':
      // a finding that is no longer the one the entry was written on: an acceptance does not hold for it
      if (r.link.kind === 'finding') return t('design.reason.findingChanged', { finding: resolveLink(w.index, r.link).finding?.text ?? r.link.id })
      return t('design.reason.changed', { object: linkTitle(r.link, w), aspects: r.aspects.map((a) => aspectWord(a, t)).join(', ') })
    case 'missing':
      // a finding the checks no longer give: an entry that accepted it is no longer needed
      if (r.link.kind === 'finding') return t('design.reason.findingGone', { id: r.link.id })
      return t('design.reason.missing', { object: linkTitle(r.link, w) })
    case 'missingEntry': return t('design.reason.missingEntry', { relation: t(`design.relation.${r.relation}`), entry: r.entry })
    // the mark in the words' language, as a print says it (decision 0423)
    case 'marked': return t('design.reason.marked', { reason: r.of ? entryPrint(r.of, 'toCheck', w.lang, textLanguageOf(w.index.project)) || r.reason : r.reason })
    case 'notMetInModel': return t('design.reason.notMetInModel', { part: partTitleOf(w.index, r.part, w.lang) + (r.step ? ` ${atStepText(r.step, w)}` : '') })
  }
}

/** The door of one write, after who did it: "im Fenster", "per Skript"; '' where the stamp does not say (not known) */
export const viaWord = (s: Pick<DesignStamp, 'via'> | undefined, t: Translate): string => (s?.via ? t(`design.via.${s.via}`) : '')

/**
 * Through which door an entry came as it stands, in words (decision 0194), the same for the panel, the decisions log
 * and a script: "Per Skript eingetragen, im Fenster nicht bestätigt", "Per Skript eingetragen, im Fenster bestätigt
 * am 2026-03-05" (one a script entered keeps saying so), "Im Fenster bestätigt am 2026-03-05", "Im Fenster
 * eingetragen", "Nicht bekannt, ob im Fenster oder per Skript eingetragen"; and for what the assistant wrote (decision
 * 0342) "Vom Assistenten eingetragen, im Fenster nicht bestätigt", which keeps saying so once confirmed. `readIn`: the
 * language the line is read in, for the translation of a person's words beside them (decision 0451).
 */
export function doorText(door: EntryDoor, e: Pick<DesignEntry, 'confirmedInWindow' | 'entered' | 'acceptedByWord'>, t: Translate, readIn?: Lang): string {
  // a person's word given outside the window (decision 0444): who, the day and the words, never "confirmed"; the words
  // with their translation beside them in the language read in (decision 0451)
  if (door === 'byWord') return readIn && e.acceptedByWord ? byWordSaid(e.acceptedByWord, t, 'door', readIn) : byWordText(e.acceptedByWord ?? {}, t)
  if (door !== 'confirmed') return t(`design.door.${door}`)
  const through = enteredThrough(e)
  const said = t(through === 'script' ? 'design.door.confirmedScript' : through === 'assistant' ? 'design.door.confirmedAssistant' : 'design.door.confirmed')
  const at = e.confirmedInWindow?.at
  return at ? `${said} ${t('design.panel.at', { at })}` : said
}

/**
 * The door line of an entry in a language (decision 0423): through which door it came (doorText), and where texts of it
 * that stand in that language were translated by a script or the assistant and no person has read them since, that too —
 * "Im Fenster eingetragen; per Skript übersetzt, nicht gelesen". A translation moves no door: it is said beside it.
 */
export function doorLineText(door: EntryDoor, e: DesignEntry, w: Pick<DesignWords, 't' | 'lang' | 'index'>): string {
  const unread = unreadIn(e, w.lang, textLanguageOf(w.index.project))
  // translations a person's word accepted, where the entry's door does not say it already (decision 0444)
  const word = door === 'byWord' ? null : TEXT_LANGS.flatMap((l) => Object.keys(e.translations?.[l] ?? {}).map((p) => textWordOf(e, l, p))).find(Boolean)
  return [doorText(door, e, w.t, w.lang), ...unread.map((u) => w.t(`texts.entries.unread.${u}`)), ...(word ? [byWordSaid(word, w.t, 'text', w.lang)] : [])].join('; ')
}

/** A problem of an entries file, in words */
export function problemText(p: DesignProblem, t: Translate): string {
  const where = p.where === 'file' ? t('design.problem.file') : p.where
  return t(`design.problem.${p.code}`, { where, field: p.field ?? '', value: p.value ?? '' })
}

/** The refusals of the actions on the texts in the other language (decision 0423): their words are the block texts.entries */
const TEXT_REFUSALS = new Set(['translationsByAction', 'noText', 'textNotHeld', 'textLanguageUnstated', 'ownLanguage', 'noTextToMatch', 'confirmTranslationInWindowOnly', 'baseTaken'])

/** A refused action, in words (designModel DesignRefusal, or a refusal of the window or the script) */
export function refusalText(r: { code: string; params?: Record<string, string> }, t: Translate): string {
  const params = { ...(r.params ?? {}) }
  if (params.kind) params.kind = t(`design.linkKind.${params.kind}`)
  // a person's word given outside the window (decision 0444): its words are the block texts.byWord
  if (r.code.startsWith('byWord')) return t('texts.byWord.refused.' + r.code, params)
  return t(TEXT_REFUSALS.has(r.code) ? `texts.entries.refused.${r.code}` : `design.refused.${r.code}`, params)
}
