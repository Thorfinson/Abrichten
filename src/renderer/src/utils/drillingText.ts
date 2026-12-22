import type { Board } from '../types/furniture'
import type { Drilling, DrillingNote } from './drillings'
import { edgeRoomNames } from './faceDrawing'
import { faceRoomName } from './machiningFace'
import { pairText, type TextPair, type Texts } from './texts'
import { plainShown } from './textMarks'
import { isPrintTexts } from './saidText'

type T = (key: string, options?: Record<string, unknown>) => string

/** How a hardware item's name is said: its two names in a language (a print's resolver: `tx.printPair`, which counts
 *  a name it says in the other language) */
export type PairSay = (item: TextPair) => string

/** A hardware item's name in a language as its two names hold it, with its tag where it has none in that language */
const pairIn = (lang: 'de' | 'en'): PairSay => (item) => plainShown(pairText(item, lang))

/** How an output says a fitting's name through its resolver: a print's by its two names (`tx.printPair`), each fitting
 *  counted once in its head line however many holes or lines name it (one object per pair of names); the window's in
 *  its language with its tag where it has none there */
export function pairSayOf(tx: Texts): PairSay {
  if (!isPrintTexts(tx)) return (item) => plainShown(tx.pair(item))
  const one = new Map<string, TextPair>()
  return (item) => {
    const key = `${item.name}\u0000${item.nameEn ?? ''}`
    if (!one.has(key)) one.set(key, { name: item.name, nameEn: item.nameEn })
    return tx.printPair(one.get(key)!)
  }
}

/**
 * A drilling in words, the same in the drilling list, its CSV, the shop drawing and the DXF: what it is, where it
 * goes in (a face named in the room, or an edge "E3 links"), how deep, and where it comes from. `label`: a part's
 * label and name by id, for the other part of a joint. `pair`: how a fitting's name is said (spec 13; missing: in
 * `lang`, as its two names hold it).
 */
export function drillingKindText(d: Drilling, t: T): string {
  return [t(`drilling.kind.${d.kind}`), ...drillingExtras(d, t)].join(', ')
}

/** What a drilling has besides its diameter and depth: a countersink, a slot's length. */
export const drillingExtras = (d: Drilling, t: T): string[] => [
  ...(d.countersink ? [t('drilling.countersink', { mm: d.countersink })] : []),
  ...(d.slotLength ? [t('drilling.slot', { mm: d.slotLength })] : [])
]

export function drillingIntoText(board: Board, d: Drilling, t: T): string {
  if ('edge' in d.into) {
    const edge = `${d.into.edge.toUpperCase()} ${t(`cutout.edge.${edgeRoomNames(board)[d.into.edge]}`)}`
    // where across the thickness: the measure to mark on the edge, from a face named in the room (decision 0468)
    return d.across ? t(d.across.middle ? 'drilling.into.edgeMiddle' : 'drilling.into.edgeAt', { edge, mm: d.across.mm, face: t(`cutout.edge.${faceRoomName(board, d.across.from)}`) })
      : t('drilling.into.edge', { edge })
  }
  if (d.into.face === null) return t('drilling.into.faceUnknown')
  return t('drilling.into.face', { face: t(`cutout.edge.${faceRoomName(board, d.into.face)}`) })
}

/** The depth as the list writes it: a number, "durch", or "?" when the source gives none. */
export const drillingDepthText = (d: Drilling, t: T): string => (d.through ? `${t('drilling.through')} (${d.depth})` : d.depth === null ? '?' : String(d.depth))

export function drillingSourceText(d: Drilling, t: T, lang: 'de' | 'en', label: (id: string) => string, pair: PairSay = pairIn(lang)): string {
  const s = d.source
  if (s.kind === 'row') return t('drilling.source.row', { side: t(s.side === 'left' ? 'dlg.rowLeft' : 'dlg.rowRight') })
  if (s.kind === 'hardware') return pair(s)
  return t('drilling.source.joint', { fastener: t(`joints.f_${s.fastenerType}`), type: t(`joints.${s.jointType}`), part: label(s.partnerId) })
}

/** A note on what is not drilled, in words, without the part it belongs to (the list puts that in front). */
export function drillingNoteText(n: DrillingNote, t: T, lang: 'de' | 'en', label: (id: string) => string, pair: PairSay = pairIn(lang)): string {
  if (n.source === 'hardware') return `${n.count ? `${n.count} × ` : ''}${pair({ name: n.name ?? '', nameEn: n.nameEn })}: ${t(`boring.note.${n.reason}`, { positions: n.positions?.join(' / ') })}${n.spacingMm ? ` (${t('boring.holeSpacing', { mm: n.spacingMm })})` : ''}`
  if (n.source === 'row') return `${t('hardware.shelfPins')}: ${t(`boring.note.${n.reason}`)}`
  const joint = t('drilling.jointWith', { type: t(`joints.${n.jointType}`), part: label(n.partnerId ?? '') })
  const fastener = n.fastenerType ? `${t(`joints.f_${n.fastenerType}`)}: ` : ''
  const other = n.other && { other: t(`joints.f_${n.other.fastenerType}`), parts: `${label(n.other.boardA)} – ${label(n.other.boardB)}` }
  // two rows of one joint in each other's way: there is no other joint to name
  const own = n.other && n.other.jointId === n.jointId ? 'Own' : ''
  return `${joint} · ${fastener}${t(`drilling.note.${n.reason}${own}`, { mm: n.mm, count: n.count, positions: n.positions?.join(', '), ...other })}`
}

/** What is drilled, without its place: "Durchgangsloch Ø 4 × durch (18), Senkung Ø 8" — a line's middle, and the hole
 *  column of a part sheet's table */
export const drillingSizeText = (d: Drilling, t: T): string =>
  [`${t(`drilling.kind.${d.kind}`)} Ø ${d.diameter} × ${drillingDepthText(d, t)}`, ...drillingExtras(d, t)].join(', ')

/** One line for a drilling, for the shop drawing and the DXF: "3 Durchgangsloch Ø 4 × durch (18), Senkung Ø 8 · X 50 Y 9 · Fläche links · …". */
export function drillingLine(board: Board, d: Drilling, t: T, lang: 'de' | 'en', label: (id: string) => string, pair: PairSay = pairIn(lang)): string {
  return `${d.n} ${drillingSizeText(d, t)} · X ${d.x} Y ${d.y} · ${drillingIntoText(board, d, t)} · ${drillingSourceText(d, t, lang, label, pair)}`
}
