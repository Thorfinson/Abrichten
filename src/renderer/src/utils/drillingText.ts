import type { Board } from '../types/furniture'
import type { Drilling, DrillingNote } from './drillings'
import { edgeRoomNames } from './faceDrawing'
import { faceRoomName } from './machiningFace'

type T = (key: string, options?: Record<string, unknown>) => string

/**
 * A drilling in words, the same in the drilling list, its CSV, the shop drawing and the DXF: what it is, where it
 * goes in (a face named in the room, or an edge "E3 links"), how deep, and where it comes from. `label`: a part's
 * label and name by id, for the other part of a joint.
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
  if ('edge' in d.into) return t('drilling.into.edge', { edge: `${d.into.edge.toUpperCase()} ${t(`cutout.edge.${edgeRoomNames(board)[d.into.edge]}`)}` })
  if (d.into.face === null) return t('drilling.into.faceUnknown')
  return t('drilling.into.face', { face: t(`cutout.edge.${faceRoomName(board, d.into.face)}`) })
}

/** The depth as the list writes it: a number, "durch", or "?" when the source gives none. */
export const drillingDepthText = (d: Drilling, t: T): string => (d.through ? `${t('drilling.through')} (${d.depth})` : d.depth === null ? '?' : String(d.depth))

export function drillingSourceText(d: Drilling, t: T, lang: 'de' | 'en', label: (id: string) => string): string {
  const s = d.source
  if (s.kind === 'row') return t('drilling.source.row', { side: t(s.side === 'left' ? 'dlg.rowLeft' : 'dlg.rowRight') })
  if (s.kind === 'hardware') return lang === 'de' ? s.name : s.nameEn
  return t('drilling.source.joint', { fastener: t(`joints.f_${s.fastenerType}`), type: t(`joints.${s.jointType}`), part: label(s.partnerId) })
}

/** A note on what is not drilled, in words, without the part it belongs to (the list puts that in front). */
export function drillingNoteText(n: DrillingNote, t: T, lang: 'de' | 'en', label: (id: string) => string): string {
  if (n.source === 'hardware') return `${lang === 'de' ? n.name : n.nameEn}: ${t(`boring.note.${n.reason}`)}${n.spacingMm ? ` (${t('boring.holeSpacing', { mm: n.spacingMm })})` : ''}`
  if (n.source === 'row') return `${t('hardware.shelfPins')}: ${t(`boring.note.${n.reason}`)}`
  const joint = t('drilling.jointWith', { type: t(`joints.${n.jointType}`), part: label(n.partnerId ?? '') })
  const fastener = n.fastenerType ? `${t(`joints.f_${n.fastenerType}`)}: ` : ''
  return `${joint} · ${fastener}${t(`drilling.note.${n.reason}`, { mm: n.mm, count: n.count, positions: n.positions?.join(', ') })}`
}

/** What is drilled, without its place: "Durchgangsloch Ø 4 × durch (18), Senkung Ø 8" — a line's middle, and the hole
 *  column of a part sheet's table */
export const drillingSizeText = (d: Drilling, t: T): string =>
  [`${t(`drilling.kind.${d.kind}`)} Ø ${d.diameter} × ${drillingDepthText(d, t)}`, ...drillingExtras(d, t)].join(', ')

/** One line for a drilling, for the shop drawing and the DXF: "3 Durchgangsloch Ø 4 × durch (18), Senkung Ø 8 · X 50 Y 9 · Fläche links · …". */
export function drillingLine(board: Board, d: Drilling, t: T, lang: 'de' | 'en', label: (id: string) => string): string {
  return `${d.n} ${drillingSizeText(d, t)} · X ${d.x} Y ${d.y} · ${drillingIntoText(board, d, t)} · ${drillingSourceText(d, t, lang, label)}`
}
