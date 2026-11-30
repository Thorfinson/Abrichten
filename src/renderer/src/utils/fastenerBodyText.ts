import type { Board } from '../types/furniture'
import { seatEnd } from './fastenerSeat'
import type { BodyProblem, SeatRef } from './fastenerBodyCheck'

type T = (key: string, values?: Record<string, unknown>) => string

/**
 * Where a bracket or plate sits and what the check of its body found (utils/fastenerBodyCheck), in the words a builder
 * uses: "under A3 Riegel", "above …", "left of …" — the side named as the part's own sides are named, from where its
 * front faces (utils/partFront, decision 0131). One place for the joint dialog and the list of findings.
 */

/** "under A3 Riegel" for an angle, "on top" for a plate. `boards`: the parts as the outputs read them (with their
 *  assembly's front); `part`: a part's label and name by id */
export function seatWhereText(ref: SeatRef, boards: ReadonlyMap<string, Board>, t: T, part: (id: string) => string, facing?: Board): string {
  if (ref.kind === 'corner' && ref.partId) return t(`fastenerBody.at.${seatEnd(ref.side, boards.get(ref.partId))}`, { part: part(ref.partId) })
  return t(`fastenerBody.on.${seatEnd(ref.side, facing)}`)
}

/** One problem of a body as a sentence, with its joint named by its two parts and its kind */
export function bodyProblemText(p: BodyProblem, boards: ReadonlyMap<string, Board>, t: T, part: (id: string) => string): string {
  const facing = boards.get(p.boardA)
  const fastener = t(`joints.f_${p.fastenerType}`)
  const where = p.at ? seatWhereText(p.at, boards, t, part, facing) : ''
  const lead = where ? `${fastener} ${where}` : fastener
  const joint = (a: string, b: string, type: string): string => t('fastenerBody.joint', { a: part(a), b: part(b), type: t(`joints.${type}`) })
  const values = {
    part: p.partId ? part(p.partId) : '', face: p.faceMm, body: p.bodyMm, over: p.overMm, count: p.count,
    other: p.other ? joint(p.other.boardA, p.other.boardB, p.other.jointType) : '',
    stated: p.stated ? t(`cutout.edge.${seatEnd(p.stated, facing)}`) : ''
  }
  let said: string
  if (p.reason === 'through') {
    const free = p.free ? t('fastenerBody.reason.throughFree', { free: seatWhereText(p.free, boards, t, part, facing) }) : t(`fastenerBody.reason.throughNone.${p.body}`)
    said = `${t('fastenerBody.reason.through', values)} – ${free}`
  } else if (p.reason === 'legLong') said = t(`fastenerBody.reason.legLong.${p.body}`, values)
  else if (p.reason === 'statedGone') said = t(`fastenerBody.reason.statedGone.${p.statedWhy ?? 'noCorner'}`, values)
  else said = t(`fastenerBody.reason.${p.reason}`, values)
  return `${joint(p.boardA, p.boardB, p.jointType)}: ${lead} – ${said}`
}
