import type { Board, Material, Project } from '../types/furniture'
import { activeAssemblies, staticInputs } from './activeParts'
import { simulateStatics, takesPayload, type StaticSimulation } from '../services/static-sim'
import { DEFAULT_PAYLOAD_KG } from '../services/static-calc'
import { notCheckedShort, type Translate } from '../services/contactText'
import { getMaterialById } from '../data/materials'
import type { OutsideLoad, PieceStability } from './stability'
import { asSentence, notCheckedOfPiece, problemPlaces, staticAnswer, doubtList, type ProblemPlace } from './staticLevels'
import { partLabelsIn, partTitle } from './partLabel'
import { printTextsOf, type PrintTexts } from './textMarks'
import { escapeHtml } from './textSafety'

/**
 * What the papers say of the piece's strength, in a few lines (decision 0471): for which load it is computed, by part where
 * one has a load of its own; what fails or tips under it now; which parts are not checked, and what is checked of none
 * (utils/staticLevels NOT_CHECKED_OF_PIECE); and that a competent person's look or a load test is still owed (docs/intent.md:
 * a planning aid, not a certificate). Who builds from paper has no statics view beside it: parts are named with their
 * numbers, never counted alone. One block for the binder's first page (utils/binder) and the head of the assembly instruction
 * (utils/assemblyInstructions), in the same words. It reads one run of the statics and rates nothing itself.
 */

/** The loads a paper's block is worked out for: the statics view's in the window, the set's settings in a script */
export interface PlannedLoad {
  /** kg on every part that takes a payload and has no load of its own */
  payloadKg: number
  /** Someone leaning on the piece; missing: utils/stability DEFAULT_OUTSIDE_LOAD */
  outsideLoad?: OutsideLoad
}

export interface PlannedLine { kind: 'load' | 'fails' | 'noFail' | 'freeTop' | 'open' | 'tips' | 'noTip' | 'doubt' | 'notChecked' | 'owed'; text: string }

/** Names in one line before the rest is counted: the block is read, not searched */
const NAMED = 4

/** A part computed with another load than the payload every shelf gets: its own Payload field, or loads placed on it */
export interface OwnLoad {
  id: string
  /** Spread over it, kg, as computed (the payload of the shelves where only a load is placed on it) */
  kg: number
  /** Placed on it, kg together, and at how many places */
  placedKg: number
  places: number
}

/**
 * The parts whose load the shelves' payload does not say, the heaviest load first: a load entered on the part, or placed on it.
 * One with nothing on it (0 kg entered) is named only where it would have the payload otherwise: a shelf, not a side.
 */
export function ownLoadsOf(sim: StaticSimulation, boards: readonly Board[], materialOf: (b: Board) => Material | undefined): OwnLoad[] {
  return boards.flatMap((b): OwnLoad[] => {
    const r = sim.results.get(b.id)
    if (!r || (typeof b.loadKg !== 'number' && !(r.placedKg > 0))) return []
    if (!(r.payloadKg + r.placedKg > 0) && !(r.field.axes[1] === 'z' && takesPayload(b, materialOf(b)))) return []
    return [{ id: b.id, kg: r.payloadKg, placedKg: r.placedKg, places: r.placedKg > 0 ? (b.loads ?? []).filter((l) => l.kg > 0).length : 0 }]
  }).sort((p, q) => q.kg + q.placedKg - p.kg - p.placedKg || (p.id < q.id ? -1 : 1))
}

/** The lines of the block, read from one run of the statics for `payloadKg`. `own`: the parts with another load (ownLoadsOf) */
export function plannedLines(sim: StaticSimulation, payloadKg: number, own: readonly OwnLoad[], t: Translate, lang: string, titleOf: (id: string) => string): PlannedLine[] {
  const num = (v: number): string => v.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: 1 })
  const some = (names: (() => string)[]): string => {
    const shown = names.slice(0, NAMED).map((n) => n()).join('; ')
    return names.length > NAMED ? t('sim.planned.more', { names: shown, count: names.length - NAMED }) : shown
  }
  const out: PlannedLine[] = []
  const say = (kind: PlannedLine['kind'], text: string): void => { out.push({ kind, text }) }
  const { pieces, onWall, outsideLoad: o } = sim.stability
  // a free-standing piece: the whole of it where there is no other, else its first part and how many more it has
  const pieceOf = (p: PieceStability): string => pieces.length + onWall.length === 1 ? t('sim.planned.whole')
    : p.ids.length > 1 ? t('sim.planned.piece', { name: titleOf(p.ids[0]), count: p.ids.length - 1 }) : titleOf(p.ids[0])

  const answer = staticAnswer(sim)
  if (answer.verdict === 'none') say('noFail', t('sim.level.answer.none'))
  else {
    // each with its load: who builds from the paper has no app to look it up in
    const loaded = own.filter((o) => o.kg + o.placedKg > 0), empty = own.filter((o) => !(o.kg + o.placedKg > 0))
    const loadOf = (o: OwnLoad): string => [
      ...(o.kg > 0 ? [`${num(o.kg)} kg`] : []), ...(o.placedKg > 0 ? [t('sim.planned.placed', { kg: num(o.placedKg), count: o.places })] : [])
    ].join(' + ')
    say('load', [
      t('sim.planned.load', { kg: num(payloadKg) }),
      ...(loaded.length ? [t('sim.planned.ownLoads', { parts: some(loaded.map((o) => () => `${titleOf(o.id)}: ${loadOf(o)}`)) })] : []),
      ...(empty.length ? [t('sim.planned.noLoad', { parts: some(empty.map((o) => () => titleOf(o.id))) })] : []),
      ...(pieces.length ? [t('sim.planned.lean', { v: num(o.verticalKg), h: num(o.horizontalKg) })] : [])
    ].join(' '))
    const places = problemPlaces(sim)
    const failing = (kinds: ProblemPlace['kind'][]): (() => string)[] => places.filter((p) => kinds.includes(p.kind)).map((p) => () => titleOf(p.id))
    const weak = failing(['critical']), loose = failing(['unsupported', 'pathBroken'])
    if (weak.length) say('fails', t('sim.planned.weak', { parts: some(weak) }))
    if (loose.length) say('fails', t('sim.planned.loose', { parts: some(loose) }))
    // what is not checked is named with its reason, and never counted among the parts that are not too weak
    const all = [...sim.results.values()]
    const open = all.filter((r) => r.status === 'notChecked').sort((p, q) => q.uMax - p.uMax || (p.boardId < q.boardId ? -1 : 1))
    const free = open.filter((r) => r.notChecked?.reason === 'freeTop'), other = open.filter((r) => r.notChecked?.reason !== 'freeTop')
    if (!weak.length && !loose.length && open.length < all.length) say('noFail', t(open.length ? 'sim.planned.noFailOfChecked' : 'sim.planned.noFail'))
    if (free.length) say('freeTop', t('sim.planned.freeTop', { parts: some(free.map((r) => () => titleOf(r.boardId))) }))
    if (other.length) say('open', t('sim.planned.notCheckedParts', { parts: some(other.map((r) => () => `${titleOf(r.boardId)} (${notCheckedShort(r, t) ?? t('sim.notChecked')})`)) }))

    const alone = pieces.filter((p) => p.alone === 'tips')
    const leaning = pieces.filter((p) => p.alone !== 'tips' && p.directions.some((d) => d.status === 'tips'))
    const close = pieces.filter((p) => !alone.includes(p) && !leaning.includes(p) && (p.alone === 'held' || p.directions.some((d) => d.status !== 'ok')))
    const named = (list: PieceStability[], ways: (p: PieceStability) => string[] = () => []): string => some(list.map((p) => () => {
      const dirs = ways(p)
      return `${pieceOf(p)}${dirs.length ? ` (${dirs.join(', ')})` : ''}`
    }))
    const toWhere = (of: (d: PieceStability['directions'][number]) => boolean) => (p: PieceStability): string[] => p.directions.filter(of).map((d) => t(`sim.stability.dir.${d.dir}`))
    if (alone.length) say('tips', t('sim.planned.tipsAlone', { pieces: named(alone) }))
    if (leaning.length) say('tips', t('sim.planned.tips', { pieces: named(leaning, toWhere((d) => d.status === 'tips')) }))
    if (close.length) say('doubt', t('sim.planned.tipsClose', { pieces: named(close, toWhere((d) => d.status !== 'ok')) }))
    if (!pieces.length) say('noTip', t('sim.stability.none'))
    else if (!alone.length && !leaning.length && !close.length) say('noTip', t('sim.planned.noTip'))

    // the parts not checked are named above
    const doubts = doubtList({ ...answer, doubts: answer.doubts.filter((d) => d.kind !== 'notChecked') }, t, lang)
    if (doubts.length) say('doubt', t('sim.planned.doubt', { list: doubts.join(', ') }))
  }
  say('notChecked', asSentence(notCheckedOfPiece(t)))
  say('owed', t('sim.planned.owed'))
  return out
}

/**
 * The block as HTML, for a paper of the project as it is: the statics run here for `load` (missing: the loads the statics
 * view starts with), the parts and texts as the paper says them (`tx`). Every text escaped.
 */
export function plannedLoadHtml(project: Project, t: Translate, lang: 'de' | 'en', load: PlannedLoad = { payloadKg: DEFAULT_PAYLOAD_KG }, tx: PrintTexts = printTextsOf(project, lang)): string {
  const { boards, options } = staticInputs(project)
  const sim = simulateStatics(boards, { payloadKg: load.payloadKg, ...options, ...(load.outsideLoad ? { outsideLoad: load.outsideLoad } : {}) })
  const labels = partLabelsIn(project.assemblies, tx)
  const byId = new Map(activeAssemblies(project).flatMap((a) => a.boards).map((b) => [b.id, b]))
  const titleOf = (id: string): string => { const b = byId.get(id); return b ? partTitle(labels.get(id), tx('board', b, 'name')) : id }
  const own = ownLoadsOf(sim, boards, (b) => getMaterialById(b.materialId, options.customMaterials))
  const lines = plannedLines(sim, load.payloadKg, own, t, lang, titleOf)
  const strong: PlannedLine['kind'][] = ['fails', 'freeTop', 'tips']
  return `<div data-planned-load><h3>${escapeHtml(t('sim.planned.title'))}</h3><ul class="fx">${lines.map((l) => {
    const text = escapeHtml(l.text)
    return `<li data-planned="${l.kind}">${strong.includes(l.kind) ? `<b>${text}</b>` : text}</li>`
  }).join('')}</ul></div>`
}
