import type { BoardCutout, Room, RoomValueRecord, Unit } from '../types/furniture'
import type { CutoutCheck, RoomFinding, WallGap } from './roomChecks'
import { largestTolerance, roomElementsById } from './roomModel'
import { formatValue } from './units'

/**
 * The words for the room (spec 07), the same in the HUD, the properties card, the room list and the outputs:
 * a value with how it is known ("1.200 mm (gemessen)", an open one "offen", never 0), a finding with both
 * names (the part with its label, the element by its name), a cutout's answer, a gap.
 */
export type T = (key: string, values?: Record<string, unknown>) => string

export interface RoomWords {
  t: T
  unit: Unit
  lang: string
  /** The part as the app names it: label and name (utils/partLabel partTitle) */
  part: (boardId: string) => string
  room: Room | undefined
}

const FIELD_KEY: Record<string, string> = {
  'position.x': 'x', 'position.y': 'y', 'position.z': 'z', width: 'width', height: 'height', depth: 'depth',
  'keepFree.depth': 'keepDepth', 'keepFree.margin': 'keepMargin', facing: 'facing'
}

/** The name of a room value ("Lage x", "Tiefe"); a further zone's ("Freiraum 2: Tiefe", "Freiraum 2: Reichweite −y") */
export const roomFieldWord = (field: string, t: T): string => {
  if (FIELD_KEY[field]) return t(`room.field.${FIELD_KEY[field]}`)
  const zone = field.match(/^keepFreeZones\[(\d+)\]\.(depth|margin|sides\.([+-][xyz]))$/)
  if (!zone) return field
  const what = zone[3] ? t('room.field.zoneSide', { side: zone[3] }) : t(`room.field.${zone[2] === 'depth' ? 'keepDepth' : 'keepMargin'}`)
  return `${t('room.zone', { n: Number(zone[1]) + 2 })}: ${what}`
}

const AXIS_ENDS: Record<string, [string, string]> = { 'position.x': ['left', 'right'], 'position.y': ['bottom', 'top'], 'position.z': ['back', 'front'] }

/** A room value with how it is known, the side a position gives ("300 mm, Mitte (gemessen)") and its life
 *  ("zu prüfen"); an open value is "offen", never a number. `field`: the value's name in the file. */
export function roomValueText(v: RoomValueRecord, w: Pick<RoomWords, 't' | 'unit' | 'lang'>, field?: string): string {
  const life = v.life && v.life !== 'valid' ? `, ${w.t(`room.life.${v.life}`)}` : ''
  if (v.status === 'open' || typeof v.value !== 'number') return `${w.t('room.status.open')}${life}`
  const ends = field ? AXIS_ENDS[field] : undefined
  const at = ends && v.at && v.at !== 'min'
    ? `, ${v.at === 'middle' ? w.t('room.at.middle') : w.t(`cutout.edge.${ends[1]}`)}`
    : ''
  return `${formatValue(v.value, w.unit, w.lang)}${at} (${w.t(`room.status.${v.status}`)})${life}`
}

/** An element by its name, or the id when the room does not have it */
export function elementName(room: Room | undefined, id: string): string {
  return roomElementsById(room).get(id)?.name ?? id
}

const openList = (open: string[] | undefined, t: T): string => (open ?? []).map((f) => roomFieldWord(f, t)).join(', ')

/** One finding, naming both the part and the element */
export function roomFindingText(f: RoomFinding, w: RoomWords): string {
  const mm = (n: number | undefined): string => formatValue(n ?? 0, w.unit, w.lang)
  // a further zone is named after the element ("Steckdose · Kabel", decision 0133)
  const zone = f.zone === undefined ? '' : ` · ${f.zoneName ?? w.t('room.zone', { n: f.zone + 2 })}`
  const element = elementName(w.room, f.elementId) + zone
  // the tolerance on the side the part is on, else the element's largest
  const found = roomElementsById(w.room).get(f.elementId)
  const tol = f.tol ?? (found ? largestTolerance(found) : 0)
  const suffix = f.state === 'conflict' ? '' : f.state === 'tolerance' ? 'Tolerance' : 'Unknown'
  return w.t(`room.finding.${f.kind}${suffix}`, { part: w.part(f.boardId), element, depth: mm(f.depth), gap: mm(f.gap), tol: mm(tol), open: openList(f.open, w.t) })
}

/** A cutout by its number, with its purpose when it has one */
export function cutoutName(c: Pick<CutoutCheck, 'n' | 'purpose'>, t: T): string {
  return c.purpose ? t('room.cutout.nameFor', { n: c.n, purpose: c.purpose }) : t('room.cutout.name', { n: c.n })
}

/** One cutout's answer: the element it frees and the parts directly behind it */
export function cutoutCheckText(c: CutoutCheck, w: RoomWords): string {
  const parts = c.behind.length
    ? c.behind.map((b) => w.t('room.cutout.behind', { part: w.part(b.boardId), distance: formatValue(b.distance, w.unit, w.lang) })).join(', ')
    : w.t('room.cutout.nothing')
  const owner = c.elementId ? roomElementsById(w.room).get(c.elementId) : undefined
  const tol = owner ? largestTolerance(owner) : 0
  const key = c.rotated ? 'rotated' : c.state
  return w.t(`room.cutout.${key}`, {
    cutout: `${w.part(c.boardId)}, ${cutoutName(c, w.t)}`,
    element: c.elementId ? elementName(w.room, c.elementId) : '',
    id: c.elementId ?? '', parts, open: openList(c.open, w.t), tol: formatValue(tol, w.unit, w.lang)
  })
}

/** One gap of the selected part to a wall surface */
export function wallGapText(g: WallGap, w: RoomWords): string {
  const side = g.side ? w.t(`cutout.edge.${g.side}`) : w.t('room.gap.noSide')
  const element = elementName(w.room, g.elementId)
  const mm = (n: number): string => formatValue(n, w.unit, w.lang)
  if (g.gap === null) return w.t('room.gap.unknown', { side, element, open: openList(g.open, w.t) })
  if (g.state === 'conflict') return w.t('room.gap.conflict', { side, element, depth: mm(-g.gap) })
  const text = g.tolerance > 0 ? w.t('room.gap.withTolerance', { side, element, gap: mm(g.gap), tol: mm(g.tolerance) }) : w.t('room.gap.value', { side, element, gap: mm(g.gap) })
  return g.state === 'tolerance' ? `${text} – ${w.t('room.gap.near')}` : text
}

/**
 * What a cutout is for, as the cut list and the DXF print it: its purpose and the room element it frees
 * ("für Steckdose (Steckdose links)"); undefined when it names neither.
 */
export function cutoutPurposeText(c: Pick<BoardCutout, 'purpose' | 'roomElementId'>, room: Room | undefined, t: T): string | undefined {
  const element = c.roomElementId ? elementName(room, c.roomElementId) : undefined
  const what = c.purpose && element && element !== c.purpose ? `${c.purpose} (${element})` : c.purpose || element
  return what ? t('room.purpose.print', { what }) : undefined
}
