import { jointAir, type BoardStatic, type ContactClass, type UnsureReason } from '../services/static-sim'
import { sagDigits, shownPercent } from '../services/static-calc'
import { notCheckedShort, notCheckedText, type Translate } from '../services/contactText'

/**
 * What the statics overlay says on the model, and how loud (decisions 0082, 0285). One mark per part at most: a label
 * for what fails — it breaks or bends too far, it has no support, a shelf pin or a wall fixing carries more than it
 * holds, its load does not reach the floor, a joint crosses air, a contact is a real problem — and for the part
 * selected or on the load path the statics view shows; a small marker in its state's colour for what is said quietly
 * (a warning, a doubt in the numbers, a contact whose class is not known, that moves or whose strength is not proven),
 * with its text on hover and in the lists. Nothing is hidden: a label that finds no room gives way to a marker too.
 */

export type StaticResultMode = 'stress' | 'deflection'

/** A shelf pin over what it carries (services/static-sim BoardStatic.pinLoad) */
export const pinsOver = (r: BoardStatic): boolean => !!r.pinLoad && r.pinLoad.kg > r.pinLoad.capacityKg
/** Its wall fixings carry more than they hold (services/static-sim BoardStatic.wallLoad, decision 0091) */
export const wallOver = (r: BoardStatic): boolean => r.wallLoad?.capacityKg !== undefined && r.wallLoad.kg > r.wallLoad.capacityKg
/** Critical by its deflection, not its stress, its pins or its wall fixing: the deflection is what to point at. */
export const sagGoverns = (r: BoardStatic): boolean => r.status === 'critical' && r.uMax < 1 && !pinsOver(r) && !wallOver(r)

/** The board's contact classes that need a look (services/static-sim StaticContact, contactText needsLook) */
export function contactClasses(r: Pick<BoardStatic, 'unproven'>): Set<ContactClass> {
  return new Set((r.unproven ?? []).map((u) => u.class ?? 'unknown').filter((c) => c !== 'harmless'))
}

/** Which unsure reason a label names first: what most likely changes the result */
const UNSURE_ORDER: UnsureReason[] = ['verloren', 'kreis', 'wahl', 'folge', 'gewicht', 'anteil', 'teilung', 'druck', 'zug', 'eingespannt', 'einspannung', 'wand', 'schiene', 'spalt', 'konsolmoment', 'konsole', 'kippen', 'bett', 'schief']

const fmt = (v: number, lang: string, digits = 1): string => v.toLocaleString(lang, { maximumFractionDigits: digits })

/**
 * The text of a board's mark, or null when it gets none (ok, not selected, nothing to point at). After the rating, the
 * most serious note only, in plain words, and how many more there are (the summary lists them all): a joint across
 * air (a mistake to fix), a load path that does not reach the floor, a contact that is a problem or not proven, a
 * reason to doubt the numbers, a contact whose class is not known or that moves. Said also of a board rated ok.
 * `quietAsCount`: the label of a part that fails names only what fails and counts the quiet notes in "(+N)" — their
 * words are on hover, in the statics view and in the list of findings (decision 0285).
 * `short`: why a part is not checked in a few words, not its whole sentence with what to do: a label is one line, and the
 * sentence ran out of the view under the tool bar and the card; it is on hover, in the statics view and in the list too.
 */
export function staticLabel(r: BoardStatic, selected: boolean, mode: StaticResultMode, t: Translate, lang: string, { quietAsCount = false, short = false } = {}): string | null {
  const text = ratingLabel(r, selected, mode, t, lang, short)
  const contacts = contactClasses(r)
  const contactNote = (c: ContactClass): string => t('sim.unprovenShort', { class: t(`sim.contact.class.${c}`) })
  const air = jointAir(r)
  const unsure = UNSURE_ORDER.find((x) => (r.unsure ?? []).some((u) => u.reason === x))
  const loudNotes = [
    air ? t('sim.jointAirShort', { type: t(`joints.${air.jointType}`), mm: fmt(air.mm, lang) }) : null,
    r.loadPath ? t('sim.loadPathShort') : null,
    contacts.has('problem') ? contactNote('problem') : null
  ].filter((x): x is string => x !== null)
  const quietNotes = [
    contacts.has('unproven') ? contactNote('unproven') : null,
    unsure ? t('sim.unsureShort', { why: t(`sim.unsureWhy.${unsure}`) }) : null,
    contacts.has('unknown') ? contactNote('unknown') : null,
    contacts.has('movable') ? contactNote('movable') : null
  ].filter((x): x is string => x !== null)
  // the label of what fails says what fails; what is quiet about the same part is counted, its words on hover (0285)
  const notes = quietAsCount ? loudNotes : [...loudNotes, ...quietNotes]
  const more = notes.length - 1 + (quietAsCount ? quietNotes.length : 0)
  if (!notes.length) return quietAsCount && quietNotes.length && text !== null ? `${text} ${t('sim.moreNotes', { count: quietNotes.length })}` : text
  const note = more > 0 ? `${notes[0]} ${t('sim.moreNotes', { count: more })}` : notes[0]
  return text !== null ? `${text} · ${note}` : note
}

function ratingLabel(r: BoardStatic, selected: boolean, mode: StaticResultMode, t: Translate, lang: string, short: boolean): string | null {
  // what fails is said on the model (decision 0285): the labels give way to each other, so they no longer pile up
  if (r.status === 'unsupported') return t('sim.unsupported')
  if (r.status === 'notChecked') {
    if (!selected) return null
    const why = short ? notCheckedShort(r, t) : null
    return why ? t('sim.notCheckedShort', { why }) : notCheckedText(r, t, (v) => fmt(v, lang))
  }
  if (r.status !== 'warning' && r.status !== 'critical' && !selected) return null
  // a shelf pin over what it carries: the shelf comes down, whatever the plate says
  if (r.pinLoad && pinsOver(r)) return t('sim.pinLoadShort', { kg: fmt(r.pinLoad.kg, lang), cap: fmt(r.pinLoad.capacityKg, lang) })
  if (r.wallLoad && wallOver(r)) return t('sim.wallLoadShort', { kg: fmt(r.wallLoad.kg, lang), cap: fmt(r.wallLoad.capacityKg!, lang) })
  const u = shownPercent(r.uMax, r.gammaM)
  const sagAt = sagDigits(r.deflectionMm, r.allowableDeflectionMm)
  const sag = { d: fmt(r.deflectionMm, lang, sagAt), allow: fmt(r.allowableDeflectionMm, lang, sagAt) }
  if (mode === 'deflection') return r.allowableDeflectionMm > 0 ? t('sim.labelSag', sag) : t('sim.labelMax', { u: Math.round(r.sagMax * 100) })
  if (r.uMax >= 1) return r.governing === 'buckling' ? t('sim.labelBuckling', { u }) : t('sim.labelBreak', { u })
  if (sagGoverns(r)) return t('sim.labelSag', sag)
  return r.status === 'warning' && r.sagMax > r.uMax ? t('sim.labelMaxSag', { u, ...sag }) : t('sim.labelMax', { u })
}

/**
 * Whether the part breaks, in the map of the stress: its label and its hot spot are red then. Only a part rated so: one that
 * is not checked may carry a number over 100 % (a post whose top nothing holds, decision 0471), and is not red for it.
 */
export const breaksAt = (r: Pick<BoardStatic, 'status' | 'uMax'>, mode: StaticResultMode): boolean =>
  mode === 'stress' && r.status === 'critical' && r.uMax >= 1

/**
 * Loud: what fails — it breaks or bends too far, it has no support, a shelf pin or a wall fixing is overloaded, its
 * load does not reach the floor, a joint crosses air, a contact is a real problem (decision 0082). Everything else a
 * part has to say is quiet.
 */
export function isLoudLabel(r: BoardStatic): boolean {
  return r.status === 'critical' || r.status === 'unsupported' || pinsOver(r) || wallOver(r) || !!r.loadPath || jointAir(r) !== null || contactClasses(r).has('problem')
}

/** The state colour of a quiet marker (utils/stateColors, decision 0181): a warning (near its limit) amber, every
 *  doubt — unsure numbers, a contact whose class or strength is not known, one that moves — the unknown violet */
export function quietState(r: BoardStatic): 'warning' | 'unknown' {
  return r.status === 'warning' ? 'warning' : 'unknown'
}

/**
 * What the view draws for a part (decision 0285): a label for what is loud, for the part selected and for one on the
 * load path the statics view shows; a marker for what is quiet; nothing for a part with nothing to say.
 */
export function markKind(r: BoardStatic, text: string | null, { selected = false, onPath = false } = {}): 'label' | 'marker' | null {
  if (text === null) return null
  return selected || onPath || isLoudLabel(r) ? 'label' : 'marker'
}

/**
 * The order in which the labels take their places (layoutRules placeLabels: the first has the right of way): the
 * selected part, the parts on the load path, then what fails — what breaks first, the higher utilisation first —, no
 * support, the load path broken, a joint across air or a problem contact; the id decides between equals, so the same
 * view places the same way every time.
 */
export function labelRank(a: { r: BoardStatic; selected?: boolean; onPath?: boolean }, b: { r: BoardStatic; selected?: boolean; onPath?: boolean }): number {
  const tier = (x: typeof a): number => x.selected ? 0 : x.onPath ? 1 : x.r.status === 'critical' ? 2 : x.r.status === 'unsupported' ? 3
    : x.r.loadPath ? 4 : pinsOver(x.r) || wallOver(x.r) ? 5 : 6
  return tier(a) - tier(b) || b.r.uMax - a.r.uMax || (a.r.boardId < b.r.boardId ? -1 : a.r.boardId > b.r.boardId ? 1 : 0)
}
