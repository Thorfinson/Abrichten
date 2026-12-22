import type { Board, Compensation, Project } from '../types/furniture'
import { getMaterialById } from '../data/materials'
import { accessoryName, fastenerLines, hardwareLines, lineNote, partLines, partsAtStep, type AssemblyPlan, type FastenerLine, type HardwareLine, type PartLine } from './assemblySteps'
import { roleKey } from './boardRole'
import { joinLabels, partLabelsIn, partTitle } from './partLabel'
import { plainShown, printTextsFoot, printTextsLine, printTextsOf, type PrintTexts } from './textMarks'
import { pairText, type Texts } from './texts'
import { pairSayOf, type PairSay } from './drillingText'
import { shortPartName } from './partRef'
import { escapeHtml } from './textSafety'
import { STATE_COLORS } from './stateColors'
import { assemblyOrderLine, assemblyOrderStateOf } from './assemblyOrderState'
import { formatNumber } from './units'
import { fastenerPieces, fastenerRowText, fastenerSummary, roundedText } from './usage'
import { REACH_LIMITS, type ReachProblem } from './drillingReach'
import { plannedLoadHtml, type PlannedLoad } from './plannedLoad'
import { TWO_PERSON_KG, TWO_PERSON_LENGTH_MM, buildStates, crewParts, stepChecks, type BuildState, type CheckItem, type StepChecks } from './buildStates'
import { compensationText } from './compensation'
import { keyDimensionChecks, keyDimensionLine, keyDimensionsAtStep, keyDimName, type KeyDimCheck, type KeyDimWords } from './keyDims'
import { INSERT_WAYS, insertionPaths, WAY_ROOM_MM, wayIn, type InsertWay, type PartInsertion } from './insertionPaths'

/**
 * The printable assembly instruction (IKEA style): a cover page with the whole
 * model, all parts (with their labels, "Regal 2", utils/partLabel) and all fixings,
 * then one page per step with its picture, its parts and the fixings it needs. Every
 * text is escaped; pictures are accepted only as PNG/JPEG data URLs, so the
 * document needs nothing from outside (utils/printHtml). A step's page is built from the same lines as the step panel
 * (StepLine, decision 0322): a part in a line is named by its number and a short name, at most six, then the numbers
 * of the rest (the cover lists every part with its number and whole name); a line that asks for attention prints its
 * lead in its state's colour of the one palette (utils/stateColors, decisions 0181, 0323), the sentence in black; what
 * the checks cover stands once, on the cover. A step's own note is a grey box, not a state.
 */

export type Translate = (key: string, options?: Record<string, unknown>) => string

export interface InstructionImages {
  /** The finished model */
  overview?: string
  /** One per step: the state after the step, its parts highlighted */
  steps: (string | undefined)[]
  /** Set when the pictures are the line pictures the app draws from the model's geometry (utils/assemblyLinePictures,
   *  SVG data URLs, accepted only then): the words that say so, written under each picture */
  lines?: string
}

const SAFE_IMAGE = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+=*$/
const LINE_IMAGE = /^data:image\/svg\+xml;base64,[A-Za-z0-9+/]+=*$/

/** A picture of the instruction or the binder: a PNG or JPEG data URL, or one of the app's own line pictures where the
 *  images say they are those (with the words that say so below it); anything else is left out. */
export function instructionPicture(src: string | undefined, alt: string, images?: Pick<InstructionImages, 'lines'>): string {
  if (!src) return ''
  if (SAFE_IMAGE.test(src)) return `<img src="${src}" alt="${escapeHtml(alt)}">`
  if (images?.lines && LINE_IMAGE.test(src)) return `<img src="${src}" alt="${escapeHtml(alt)}" data-picture="lines"><p class="muted" data-picture-note>${escapeHtml(images.lines)}</p>`
  return ''
}
const SCREW_TYPES = new Set(['wood_screw', 'confirmat', 'pocket_screw'])

/** "Holzschraube Senkkopf 4 × 40", "Holzdübel 8 × 35", "Verleimt" — without count and note. */
export function fastenerLabel(l: FastenerLine, t: Translate, lang: 'de' | 'en'): string {
  if (l.kind === 'joint') return t(`joints.${l.jointType}`)
  const n = (v: number): string => v.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: 1, useGrouping: false })
  const head = SCREW_TYPES.has(l.type) ? ` ${t(`montage.head_${l.headType}`)}` : ''
  return `${t(`joints.f_${l.type}`)}${head} ${n(l.diameter)} × ${n(l.length)}`
}

/** "Musterschiene 450 (Art.-Nr. MS-450)", "griff-x (fehlt)" — without count and accessories. The item's name by its two
 *  names in `lang` (with its tag where it has none there); `pair`: as an output says it (utils/drillingText pairSayOf,
 *  a print's counted once) */
export function hardwareLabel(l: HardwareLine, t: Translate, lang: 'de' | 'en', pair: PairSay = (item) => plainShown(pairText(item, lang))): string {
  const name = pair(l)
  return `${name}${l.articleNo ? ` (${t('montage.articleNo', { no: l.articleNo })})` : ''}${l.missing ? ` (${t('montage.hardwareMissing')})` : ''}`
}

// ── A line of a step: structure first, its words from it (decision 0322) ─────────

/** The state a line carries as its marker (utils/stateColors); a line without one informs and asks for nothing */
export type LineState = 'critical' | 'warning' | 'unknown' | 'notChecked'

/** A piece of a line's sentence: words, or the parts that stand there (by id, never by name) */
export type LineSeg = string | { parts: string[] }

/** What a line is about: an item of the check list (utils/buildStates CheckItem), who does the step, what stands after
 *  it, how its parts come in, the reach of the tool, a key dimension, a wall fixing, a line of the hold point, or a
 *  line of the optional design module */
export type StepLineKind = CheckItem['kind'] | 'crew' | 'weightUnknown'
  | 'needSupport' | 'pathBroken' | 'tips' | 'restsOnMissing' | 'held' | 'notChecked' | 'stands'
  | 'blocked' | 'unknownWay' | 'bench' | 'order' | 'way' | 'reach' | 'keyDim' | 'wallFixing' | 'hold' | 'design'

/**
 * One line of a step, as structure: what it is about, the state it asks attention with, a short lead ("Two people",
 * "Level", "Do not load yet"), and the rest of its sentence as words and parts. The parts are ids: the window shows
 * them as chips (components/ui/PartRef), the print by number and short name, and `lineText` writes the whole sentence
 * with their names — one sentence for the print, the list of findings and the tests. A line never holds a part's name.
 */
export interface StepLine {
  kind?: StepLineKind
  /** missing: the line informs and asks for nothing */
  state?: LineState
  lead?: string
  body: LineSeg[]
  /** Its parts are many and only information ("not checked at this step"): the words of their count ("98 parts"),
   *  which the window shows in place of the list until it is unfolded */
  fold?: string
  /** A print names its parts by their numbers alone: the line is about the numbers */
  numbers?: true
}

// A list of parts as a value of a sentence's words: three characters of the private use area mark where it stands, so
// the words of each language decide where the parts are in the sentence; `segments` cuts the sentence there again.
const OPEN = '', NEXT = '', CLOSE = ''
const MARK = /([^]*)/g

/** These parts as a value of a sentence's words (`t(key, { parts: partsMark(ids) })`); `segments` finds them again */
export const partsMark = (ids: readonly string[]): string => `${OPEN}${ids.join(NEXT)}${CLOSE}`

/** A sentence with marked parts (partsMark) as the pieces of a line */
export function segments(text: string): LineSeg[] {
  const out: LineSeg[] = []
  let at = 0
  for (const m of text.matchAll(MARK)) {
    if (m.index > at) out.push(text.slice(at, m.index))
    out.push({ parts: m[1] ? m[1].split(NEXT) : [] })
    at = m.index + m[0].length
  }
  if (at < text.length) out.push(text.slice(at))
  return out
}

/** A line from its words; `text` may hold marked parts */
export function stepLine(kind: StepLineKind | undefined, state: LineState | undefined, lead: string | undefined, text: string, fold?: string): StepLine {
  return { ...(kind ? { kind } : {}), ...(state ? { state } : {}), ...(lead ? { lead } : {}), body: segments(text), ...(fold ? { fold } : {}) }
}

/** Every part a line names, each once, in the order of the sentence */
export const lineParts = (l: Pick<StepLine, 'body'>): string[] => [...new Set(l.body.flatMap((s) => (typeof s === 'string' ? [] : s.parts)))]

/** Does the line ask for attention: critical, a warning, or not known? What is only not checked informs. */
export const lineWarns = (l: Pick<StepLine, 'state'>): boolean => l.state === 'critical' || l.state === 'warning' || l.state === 'unknown'

/** The ids in the order of their names, as every list of parts in a sentence stands ("Regal 2" before "Regal 10") */
export function sortedParts(ids: readonly string[], nameOf: (id: string) => string): string[] {
  return ids.map((id) => ({ id, key: nameOf(id) })).sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true })).map((x) => x.id)
}

/**
 * A line's whole sentence, its parts by `nameOf` in the order of their names: "Level: Regal 3 Boden, Regal 4 Deckel –
 * a spirit level along and across". The one function that turns a line into a sentence. `list` writes a list of parts
 * another way (the print's short names with "+N more": linePrintText).
 */
export function lineText(l: StepLine, nameOf: (id: string) => string, list: (ids: string[], line: StepLine) => string = (ids) => ids.map(nameOf).join(', ')): string {
  const body = l.body.map((s) => (typeof s === 'string' ? s : list(sortedParts(s.parts, nameOf), l))).join('')
  return l.lead ? (body ? `${l.lead}: ${body}` : l.lead) : body
}

/** A print names at most this many parts of a line by number and short name; the rest by their numbers */
export const PRINT_PARTS_MAX = 6
/** The longest short name in print, characters */
export const PRINT_NAME_MAX = 40

/** How a print names a part in a line (`name`: its number and short name, printPartName) and by number alone (`label`) */
export interface PrintNames { name: (id: string) => string; label: (id: string) => string }

/** "Regal 3 Musterboden": a part's number and its name in short (utils/partRef shortPartName), as a print's lines name it */
export const printPartName = (label: string | undefined, name: string): string => partTitle(label, shortPartName(name, PRINT_NAME_MAX))

/**
 * A list of parts as a print writes it: up to PRINT_PARTS_MAX by number and short name, then "+N more" with the numbers
 * of the rest alone ("Regal 7–9, 12", utils/partLabel joinLabels); a list that is folded in the window (StepLine.fold)
 * as its count with the numbers, and one that is about the numbers (StepLine.numbers) as those. One more than the limit
 * is written out: "+1 more" saves nothing. Names with a comma in them are set apart by semicolons.
 */
export function printPartsList(ids: readonly string[], line: Pick<StepLine, 'fold' | 'numbers'>, names: PrintNames, t: Translate): string {
  const numbers = (list: readonly string[]): string => joinLabels(list.map(names.label))
  if (line.fold) return `${line.fold} (${numbers(ids)})`
  if (line.numbers) return numbers(ids)
  const all = ids.length <= PRINT_PARTS_MAX + 1
  const said = (all ? ids : ids.slice(0, PRINT_PARTS_MAX)).map(names.name)
  const sep = said.some((n) => n.includes(',')) ? '; ' : ', '
  return said.join(sep) + (all ? '' : `${sep}${t('montage.moreParts', { count: ids.length - PRINT_PARTS_MAX, labels: numbers(ids.slice(PRINT_PARTS_MAX)) })}`)
}

/** A line's sentence as a print writes it: the same sentence as lineText, its lists of parts by printPartsList */
export const linePrintText = (l: StepLine, names: PrintNames, t: Translate): string => lineText(l, names.name, (ids, line) => printPartsList(ids, line, names, t))

/**
 * A line as HTML for a print (decision 0323): a line with a state prints its lead in the state's print colour, bold —
 * or, without a lead, a dot in that colour — and its sentence in black; a line without a state is plain text. `box`:
 * a box to tick before it. Every text escaped.
 */
export function linePrintHtml(l: StepLine, names: PrintNames, t: Translate, box = false): string {
  const e = escapeHtml
  const tick = box ? '☐ ' : ''
  if (!l.state) return `<li>${tick}${e(linePrintText(l, names, t))}</li>`
  const colour = STATE_COLORS[l.state].print
  const body = e(linePrintText({ ...l, lead: undefined }, names, t))
  const head = l.lead ? `<b style="color:${colour}">${e(l.lead)}${body ? ':' : ''}</b>` : `<b style="color:${colour}">●</b>`
  return `<li data-state="${l.state}">${tick}${head}${body ? ` ${body}` : ''}</li>`
}

/**
 * Where the plan's order comes from, once for a whole document (decision 0338): one line on the instruction's cover
 * and at the head of the binder's assembly pages, in the window's words (utils/assemblyOrderState assemblyOrderLine).
 * Plain text: it is information about the plan, no state. Empty for a plan that says nothing about its order.
 */
export function orderStateHtml(project: Pick<Project, 'assemblySteps' | 'assemblyOrderState'>, t: Translate): string {
  const line = assemblyOrderLine(project, t)
  return line ? `<p data-order-state="${assemblyOrderStateOf(project)}">${escapeHtml(line)}</p>` : ''
}

/**
 * What the checks of the steps cover and what they do not, once for a whole document: how a part is put in, the reach
 * of the tool, the build state — the sentences the step panel keeps behind "What is checked" in each section — and,
 * with pictures, what an arrow and a "!" in a step's picture say. Stands on the instruction's cover and at the head of
 * the binder's assembly pages, not under every section of every step (decision 0322).
 */
export function checksCoverHtml(t: Translate, pictures = false): string {
  const e = escapeHtml
  const items = [
    t('montage.insert.limits', { room: WAY_ROOM_MM }), t('montage.reachLimits', REACH_LIMITS), t('montage.state.limits'),
    ...(pictures ? [t('montage.pictureLegend')] : [])
  ]
  return `<h3 data-checks-cover>${e(t('montage.methodTitle'))}</h3><ul class="fx">${items.map((x) => `<li>${e(x)}</li>`).join('')}</ul>`
}

/** A line in short, for a list of many steps: its lead (`lead` where it has none) and the parts it is about first,
 *  without its sentence. Its state and what it is about stay. */
export function lineSummary(l: StepLine, lead?: string): StepLine {
  const first = l.body.find((s): s is { parts: string[] } => typeof s !== 'string')
  const head = l.lead ?? lead
  return { ...(l.kind ? { kind: l.kind } : {}), ...(l.state ? { state: l.state } : {}), ...(head ? { lead: head } : {}), body: first ? [first] : [] }
}

/**
 * Lines in short, for a list of many steps: each as its summary (lineSummary), and those that then say the same — the
 * same kind, state and lead — as one line with their parts together. A step with four fasteners out of reach behind
 * four parts says "Cannot be reached" once, with what it is about.
 */
export function lineSummaries(lines: readonly StepLine[], lead?: string): StepLine[] {
  const out: StepLine[] = []
  for (const l of lines.map((x) => lineSummary(x, lead))) {
    const same = out.find((x) => x.kind === l.kind && x.state === l.state && x.lead === l.lead)
    if (!same) { out.push(l); continue }
    const parts = [...new Set([...lineParts(same), ...lineParts(l)])]
    same.body = parts.length ? [{ parts }] : []
  }
  return out
}

/** Groups, in the order their key first comes up */
function groupsOf<T>(list: readonly T[], key: (x: T) => string): T[][] {
  const by = new Map<string, T[]>()
  for (const x of list) by.set(key(x), [...(by.get(key(x)) ?? []), x])
  return [...by.values()]
}
const unique = <T>(list: readonly T[]): T[] => [...new Set(list)]

// ── What stands after a step (utils/buildStates BuildState) ───────────────────────

/** Parts without support now that the finished piece carries, until step `until` (0-based; missing: not known) */
export const needSupportLine = (ids: readonly string[], until: number | undefined, t: Translate): StepLine =>
  stepLine('needSupport', 'warning', t('montage.lead.needSupport'), t('montage.state.needSupport', { parts: partsMark(ids) }) + (until !== undefined ? t('montage.state.until', { step: until + 1 }) : ''))
/** Parts whose load does not reach the floor yet */
export const pathBrokenLine = (ids: readonly string[], t: Translate): StepLine =>
  stepLine('pathBroken', 'warning', t('montage.lead.needSupport'), t('montage.state.pathBroken', { parts: partsMark(ids) }))
/** Parts laid on parts that are not installed yet (decision 0339), with the step that brings the last of those: one line per set of missing parts */
export const restsOnMissingLine = (ids: readonly string[], on: readonly string[], until: number | undefined, t: Translate): StepLine =>
  stepLine('restsOnMissing', 'warning', t('montage.lead.restsOnMissing'), t('montage.state.restsOnMissing', { parts: partsMark(ids), on: partsMark(on) }) + (until !== undefined ? t('montage.state.until', { step: until + 1 }) : ''))
/** A piece that tips on its own, with the directions */
export const tipsLine = (ids: readonly string[], dirs: readonly string[], t: Translate): StepLine =>
  stepLine('tips', 'warning', t('montage.lead.tips'), t('montage.state.tips', { parts: partsMark(ids), dirs: dirs.map((d) => t(`sim.stability.dir.${d}`)).join(', ') }))
/** A piece only a wall fixing of unknown capacity keeps from tipping: not known, never ok */
export const heldLine = (ids: readonly string[], t: Translate): StepLine =>
  stepLine('held', 'unknown', t('montage.lead.held'), partsMark(ids))
/** Parts the check cannot rate at this step: information, with their count, which the window shows folded */
export const notCheckedLine = (ids: readonly string[], t: Translate): StepLine =>
  stepLine('notChecked', 'notChecked', t('montage.lead.notChecked'), partsMark(ids), t('montage.level.partsCount', { count: ids.length }))

/** A step's build state (utils/buildStates) as lines, the same in the window and the print. Parts that need a
 *  temporary support until the same step are one line. */
export function buildStateLines(s: BuildState, t: Translate): StepLine[] {
  const out: StepLine[] = []
  for (const g of groupsOf(s.needSupport, (n) => String(n.until))) out.push(needSupportLine(g.map((n) => n.id), g[0].until, t))
  if (s.pathBroken.length) out.push(pathBrokenLine(s.pathBroken, t))
  for (const x of s.tips) out.push(tipsLine(x.ids, x.dirs, t))
  // what rests on a part that is not there yet, those that miss the same parts in one line (a state from before the
  // field existed has none)
  for (const g of groupsOf(s.restsOnMissing ?? [], (r) => r.on.join('|'))) out.push(restsOnMissingLine(g.map((r) => r.id), g[0].on, g[0].until, t))
  for (const ids of s.held) out.push(heldLine(ids, t))
  if (s.notChecked.length) out.push(notCheckedLine(s.notChecked, t))
  // a step with nothing installed yet (one that only glues) leaves nothing standing to say something about
  if (!out.length && s.installed.length) out.push(stepLine('stands', undefined, undefined, t('montage.state.stands')))
  return out
}

// ── The check list and the crew (utils/buildStates StepChecks) ────────────────────

/** How a step's lines say a part's texts: the resolver of the window or of a print, and the part by its id */
export interface PartTexts { tx: Texts; board: (id: string) => Board | undefined }

/** A project's parts by id, for PartTexts */
export function boardIn(project: Pick<Project, 'assemblies'>): (id: string) => Board | undefined {
  const byId = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  return (id) => byId.get(id)
}

/** Compensating parts by what they take up (utils/compensation compensationText): those with the same kind, axis,
 *  range and note together — grouped by the note as the file holds it, so the groups are the same in both languages
 *  (decision 0425), and said with the first part's note in the language of `say` (spec 13); without it as written */
export function compensationGroups(parts: readonly { id: string; compensation: Compensation }[], t: Translate, lang: string, say?: PartTexts): { ids: string[]; text: string }[] {
  const said = (p: { id: string; compensation: Compensation }): string => {
    const board = say?.board(p.id)
    return compensationText(p.compensation, t, lang, say && board ? { tx: say.tx, board } : undefined)
  }
  // text-ok: the group key, the note as the file holds it (the same groups in both languages)
  return groupsOf(parts.map((p) => ({ p, key: compensationText(p.compensation, t, lang) })), (x) => x.key).map((g) => ({ ids: g.map((x) => x.p.id), text: said(g[0].p) }))
}

/** The compensating parts of a step, those that take up the same in one line: "Set the compensation here: A, B (shim,
 *  height −7 / +7 mm)", where there was one sentence per part */
export function compensationLines(parts: readonly { id: string; compensation: Compensation }[], t: Translate, lang: string, say?: PartTexts): StepLine[] {
  return compensationGroups(parts, t, lang, say).map((g) => stepLine('adjust', undefined, t('montage.lead.adjust'), `${partsMark(g.ids)} (${g.text})`))
}

/** What to check at the joints of a step: every fastener in, the joints closed — but not those the plan leaves open —,
 *  and that the plan names no screws for a joint it calls screwed */
function jointsText(i: Extract<CheckItem, { kind: 'joints' }>, t: Translate): string {
  const open = i.open ?? 0, closed = i.joints - open
  const said = !open ? [t(i.fasteners ? 'montage.check.joints' : 'montage.check.jointsOnly')] : [
    ...(i.fasteners ? [t('montage.check.allIn')] : []),
    ...(closed ? [t('montage.check.closed', { count: closed }), t('montage.check.open', { count: open })] : [t('montage.check.openAll')])
  ]
  return [...said, ...(i.screwless ? [t('montage.check.screwless', { count: i.screwless })] : [])].join('; ')
}

/** A step's check list and crew (utils/buildStates stepChecks) as lines, the same in the window and the print; a
 *  compensating part's note in the language of `say` (spec 13), without it as written */
export function checkLines(c: StepChecks, t: Translate, lang: 'de' | 'en', say?: PartTexts): StepLine[] {
  const n = (v: number): string => v.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: 1 })
  const lead = (kind: string): string => t(`montage.lead.${kind}`)
  const until = (step: number | undefined): string => (step !== undefined ? t('montage.state.until', { step: step + 1 }) : '')
  const out: StepLine[] = []
  if (c.twoPeople) {
    const parts = partsMark(crewParts(c)), together = crewParts(c).length > 1 ? 'Together' : ''
    out.push(stepLine('crew', 'warning', lead('twoPeople'), c.twoPeople.reason === 'weight'
      ? t(`montage.twoPeople${together}`, { parts, kg: n(c.twoPeople.kg), max: TWO_PERSON_KG })
      : c.twoPeople.reason === 'size' ? t(`montage.twoPeopleSize${together}`, { parts, mm: n(c.twoPeople.mm), max: TWO_PERSON_LENGTH_MM })
        : t('montage.twoPeopleNote')))
    // "one person" only where every weight of the step is known: the part whose weight is not may be the heavy one
  } else if (c.heaviestKg > 0 && !c.weightUnknown.length) out.push(stepLine('crew', undefined, lead('onePerson'), t('montage.onePerson', { kg: n(c.heaviestKg) })))
  if (c.weightUnknown.length) out.push(stepLine('weightUnknown', 'unknown', lead('weightUnknown'), t('montage.weightUnknown', { parts: partsMark(c.weightUnknown) })))
  for (const i of c.items) {
    switch (i.kind) {
      // counts as each language counts them (plural keys): "48 joints, no fasteners"
      case 'joints': out.push(stepLine('joints', undefined,
        `${t('montage.lead.joints', { count: i.joints })}, ${i.fasteners ? t('montage.level.fastenersCount', { count: i.fasteners }) : t('montage.lead.noFasteners')}`,
        jointsText(i, t))); break
      case 'glue': out.push(stepLine('glue', 'warning', t('montage.lead.glue', { count: i.joints }), t('montage.check.glue'))); break
      case 'plumb': out.push(stepLine('plumb', undefined, lead('plumb'), t('montage.check.plumb', { parts: partsMark(i.ids) }))); break
      case 'level': out.push(stepLine('level', undefined, lead('level'), t('montage.check.level', { parts: partsMark(i.ids) }))); break
      case 'square': out.push(stepLine('square', undefined, lead('square'), t('montage.check.square', { parts: partsMark(i.ids), w: n(i.widthMm), h: n(i.heightMm), d: n(i.diagonalMm) }))); break
      // a capacity that is not entered is not known, never ok
      case 'wall': out.push(stepLine('wall', i.unknownCapacity > 0 ? 'unknown' : undefined, lead('wall'),
        t('montage.check.wall', { count: i.pieces }) + (i.unknownCapacity ? t('montage.check.wallUnknown', { count: i.unknownCapacity }) : ''))); break
      case 'support': out.push(stepLine('support', 'warning', lead(i.tips ? 'supportTips' : 'support'), partsMark(i.ids) + until(i.until))); break
      case 'noLoad': out.push(stepLine('noLoad', 'warning', lead('noLoad'),
        t('montage.check.noLoad', { parts: partsMark(i.ids) }) + (i.until !== undefined ? t('montage.check.noLoadUntil', { step: i.until + 1 }) : ''))); break
      case 'later': out.push(stepLine('later', undefined, lead('later'), t('montage.check.later', { steps: i.steps.map((s) => s + 1).join(', ') }))); break
      case 'earlier': out.push(stepLine('earlier', undefined, lead('earlier'), t('montage.check.earlier', { steps: i.steps.map((s) => s + 1).join(', ') }))); break
      case 'placed': out.push(stepLine('placed', 'warning', lead('placed'), t('montage.check.placed', { parts: partsMark(i.ids), step: i.at + 1 }))); break
      case 'propFree': out.push(stepLine('propFree', undefined, lead('propFree'), t('montage.check.propFree', { parts: partsMark(i.ids) }))); break
      case 'brittle': out.push(stepLine('brittle', 'warning', lead('brittle'), t('montage.check.brittle', { parts: partsMark(i.ids) }))); break
      case 'toMeasure': out.push(stepLine('toMeasure', 'warning', lead('toMeasure'), t('montage.check.toMeasure', { parts: partsMark(i.ids) }))); break
      case 'play': out.push(stepLine('play', undefined, lead('play'), t('montage.check.play', { parts: partsMark(i.ids) }))); break
      case 'adjust': out.push(...compensationLines(i.parts, t, lang, say)); break
    }
  }
  return out
}

// ── The fixed form of a step: before, do, check, after (decision 0215) ──────────

export const STEP_PHASES = ['before', 'do', 'check', 'after'] as const
export type StepPhase = (typeof STEP_PHASES)[number]

/** Where each line of the check list stands in the form, and in which order */
const PHASE_KINDS: Record<StepPhase, readonly StepLineKind[]> = {
  before: ['earlier', 'crew', 'weightUnknown', 'toMeasure', 'support'],
  do: ['glue', 'brittle'],
  check: ['joints', 'plumb', 'level', 'square', 'wall', 'play', 'adjust'],
  after: ['noLoad', 'placed', 'propFree', 'later']
}

/** The lines of the check list that belong to a phase, in the form's order */
export function phaseLines(lines: readonly StepLine[], phase: StepPhase): StepLine[] {
  return PHASE_KINDS[phase].flatMap((kind) => lines.filter((l) => l.kind === kind))
}

/**
 * The hold point of a step that cannot be undone (utils/assemblyLevels IRREVERSIBLE: it glues, it sets down stone,
 * ceramic or glass, it installs a part cut to measure on site), as lines, the same in the window and the print: why, what to
 * do before, who, what to check, and what if it does not fit. Null for a step that can be undone. What the step's own
 * lines say with their parts — who lifts, the support, the parts cut to measure under "Before", what is level and plumb
 * under "Check" — the hold point names by its lead and does not list again (decision 0322). `items`: what to do and
 * check before, to tick off; `ifNot`: what if it does not fit — the print has both in one list, the window keeps the
 * second a click away.
 * In the order of the work: measure and cut, glue, set down the stone. What is level, plumb and square is a tick here only
 * where it glues, while the glue is still open: before a cut and before a slab is set down there is nothing to check
 * it on yet, and the step says it under "Check" anyway (decision 0472).
 */
export interface HoldPointText { reasons: ('glue' | 'brittle' | 'toMeasure')[]; title: string; intro: StepLine[]; items: StepLine[]; ifNot: StepLine[] }

export function holdPoint(c: StepChecks, t: Translate): HoldPointText | null {
  const item = <K extends CheckItem['kind']>(kind: K): Extract<CheckItem, { kind: K }> | undefined => c.items.find((i): i is Extract<CheckItem, { kind: K }> => i.kind === kind)
  const glue = item('glue'), brittle = item('brittle'), toMeasure = item('toMeasure')
  const reasons = [...(toMeasure ? ['toMeasure' as const] : []), ...(glue ? ['glue' as const] : []), ...(brittle ? ['brittle' as const] : [])]
  if (!reasons.length) return null
  const hold = (text: string): StepLine => stepLine('hold', undefined, undefined, text)
  const toCheck = glue ? (['square', 'plumb', 'level'] as const).filter((k) => item(k)).map((k) => t(`montage.lead.${k}`)) : []
  return {
    reasons,
    title: t('montage.hold.title'),
    intro: [
      ...(toMeasure ? [hold(t('montage.hold.introMeasure'))] : []),
      ...(glue ? [hold(t('montage.hold.intro'))] : []),
      ...(brittle ? [hold(t('montage.hold.introBrittle', { parts: partsMark(brittle.ids) }))] : [])
    ],
    items: [
      ...(toMeasure ? [hold(t('montage.hold.measure'))] : []),
      ...(glue ? [hold(t('montage.hold.dry'))] : []),
      ...(brittle ? [hold(t('montage.hold.bearing'))] : []),
      ...(c.twoPeople ? [hold(t('montage.hold.twoPeople'))] : []),
      ...(item('support') ? [hold(t('montage.hold.support'))] : []),
      ...(toCheck.length ? [hold(t('montage.hold.check', { what: toCheck.join(', ') }))] : [])
    ],
    ifNot: [
      ...(toMeasure ? [hold(t('montage.hold.ifNotMeasure'))] : []),
      ...(glue ? [hold(t('montage.hold.ifNot'))] : []),
      ...(brittle ? [hold(t('montage.hold.ifNotBrittle'))] : [])
    ]
  }
}

/** One block of a step's form: lines under a label of their own, or the phase's plain lines (no label) */
export interface StepBlock {
  id: 'lines' | 'hold' | 'glue' | 'insert' | 'wall' | 'keyDims' | 'state'
  label?: string
  lines: StepLine[]
  /** lines to tick off (a box before each) */
  box?: boolean
  /** the lines above them (a hold point: why) */
  intro?: StepLine[]
}

/**
 * A step's page in its fixed form (decision 0215): what must hold before, what to do, what to check, and the state
 * after. One place for the step panel, the printed instruction and the workshop binder, so all three say the same in
 * the same order. Built from the checks the step has (missing ones leave their lines out):
 *  before  the earlier steps it builds on, who does it, parts cut to measure, the temporary support to have at hand,
 *          and the hold point of a step that cannot be undone
 *  do      how its parts come in (what is wrong first, then the order within the step, then each way), what cannot be
 *          undone, the wall fixings
 *  check   the joints, plumb, level, square, the wall, where there is play, and the key dimensions to measure here
 *  after   the build state (does it stand on its own), what must not be loaded yet, what is only placed, the support
 *          that can go, the later steps that depend on it
 * The parts, fasteners and hardware of the step are lists of their own on its page (what is needed), above the form;
 * what the optional design module says at the step is its own block below it.
 */
export function stepForm(
  input: { state?: BuildState; list?: StepChecks; insertion?: PartInsertion[]; step: number; glued?: StepLine[]; keys?: StepLine[]; fixings?: StepLine[]; say?: PartTexts },
  t: Translate, lang: 'de' | 'en'
): Record<StepPhase, StepBlock[]> {
  const lines = input.list ? checkLines(input.list, t, lang, input.say) : []
  const hold = input.list ? holdPoint(input.list, t) : null
  const insert = input.insertion ? [...insertionLines(input.insertion, input.step, t), ...insertionWayLines(input.insertion, input.step, t)] : []
  const plain = (phase: StepPhase): StepBlock[] => { const l = phaseLines(lines, phase); return l.length ? [{ id: 'lines', lines: l }] : [] }
  const block = (id: StepBlock['id'], label: string, list: StepLine[], box = false): StepBlock[] => (list.length ? [{ id, label, lines: list, ...(box ? { box } : {}) }] : [])
  return {
    before: [...plain('before'), ...(hold ? [{ id: 'hold' as const, label: hold.title, intro: hold.intro, lines: [...hold.items, ...hold.ifNot], box: true }] : [])],
    do: [...block('glue', t('montage.glue.title'), input.glued ?? []), ...block('insert', t('montage.insert.title'), insert), ...plain('do'), ...block('wall', t('montage.wallFixings'), input.fixings ?? [])],
    check: [...plain('check'), ...block('keyDims', t('keyDims.stepChecks'), input.keys ?? [], true)],
    after: [...(input.state ? [{ id: 'state' as const, lines: buildStateLines(input.state, t) }] : []), ...plain('after')]
  }
}

/** The wall fixings made with these parts: "Regal 2 Seite: 2 × Schrankaufhänger, hinten, hält je 40 kg"; parts with
 *  the same fixings share a line — the same lines in both languages, grouped by the notes as the file holds them; a
 *  note said in the language of `tx` as running text says it (a print's: with its tag and "†", counted), without
 *  `tx` as the file holds it */
export function wallFixingLines(boards: Board[], t: Translate, lang: 'de' | 'en', tx?: Texts): StepLine[] {
  const all = boards.flatMap((b) => (b.wallFixings ?? []).map((f) => {
    const words = t('montage.wallFixingLine', {
      count: f.quantity, kind: t(`wallFixing.kinds.${f.kind}`), side: t(`wallFixing.sides.${f.side ?? 'back'}`),
      cap: f.capacityKg !== undefined ? t('montage.wallCap', { kg: f.capacityKg.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US') }) : t('montage.wallCapUnknown')
    })
    // text-ok: the group key and, without a resolver, the note as the file holds it
    const stored = f.note ?? ''
    const note = tx && stored ? tx.print('board', b, `wallFixings[id:${f.id}].note`) || stored : stored
    return { id: b.id, key: `${words}|${stored}`, text: `${words}${note ? `, ${note}` : ''}` }
  }))
  return groupsOf(all, (x) => x.key).map((g) => stepLine('wallFixing', undefined, undefined, `${partsMark(unique(g.map((x) => x.id)))}: ${g[0].text}`))
}

/**
 * What a step's page says besides its parts and fasteners, per step by index: its build state and check list
 * (utils/buildStates, decision 0093), the project's key dimensions, of which each step lists those checked at it
 * (utils/keyDims, decision 0102), and how its parts can be put in (utils/insertionPaths, decision 0141). The step
 * panel's print and the workshop binder take the same (instructionChecks), so both say the same. `design`: what the
 * optional design module says at each step (by index), as lines; only the step panel's print has it.
 */
export interface InstructionChecks {
  states?: BuildState[]
  lists?: StepChecks[]
  keyDims?: KeyDimCheck[]
  insertion?: PartInsertion[]
  design?: StepLine[][]
}

/** The checks of every step of the plan, as the step panel shows them: the one computation for every printed page.
 *  `states`: every step's build state (buildStates), when already worked out (the window's background run). */
export function instructionChecks(project: Project, plan: AssemblyPlan, states: BuildState[] = buildStates(project)): Required<Omit<InstructionChecks, 'design'>> {
  return {
    states,
    lists: plan.steps.map((_, i) => stepChecks(project, plan, i, states.find((x) => x.step === i), states.find((x) => x.step === i - 1))),
    keyDims: keyDimensionChecks(project),
    insertion: insertionPaths(project)
  }
}

// ── How the parts of a step come in (utils/insertionPaths) ────────────────────────

/**
 * What is wrong with putting in the parts of step `step`: parts no straight way leads in for any more, in one line, with
 * the step before which there still was one and the parts that close it there — for each part its own, those that share
 * both together, so the line says the same as the findings and as the part's own page —, and that tilting is not checked
 * (decision 0472); and parts whose way may be blocked by a part turned at an angle (not known, never free), those with
 * the same parts in their way in one line.
 */
export function insertionProblemLines(list: PartInsertion[], step: number, t: Translate): StepLine[] {
  // a plate of a bought piece is named by the main plate, unless it is asked alone (its hand move)
  const here = list.filter((p) => p.step === step && !(p.plateOf && list.some((x) => x.id === p.plateOf)))
  const shut = here.filter((p) => p.state === 'blocked')
  const closedBy = (p: PartInsertion): string[] => unique(p.closedBy ?? []).sort()
  // those the same step shuts in with the same parts, in the order of the steps
  const closed = groupsOf(shut, (p) => `${p.closedAt ?? p.step}|${closedBy(p).join('|')}`)
    .map((g) => ({ parts: partsMark(g.map((p) => p.id)), step: (g[0].closedAt ?? g[0].step) + 1, by: partsMark(closedBy(g[0])) })).sort((a, b) => a.step - b.step)
  const maybe = (p: PartInsertion): string[] => unique(INSERT_WAYS.flatMap((w) => (p.ways[w].state === 'unknown' ? p.ways[w].by.map((b) => b.id) : []))).sort()
  return [
    ...(shut.length ? [stepLine('blocked', 'critical', t('montage.lead.blocked'),
      closed.length === 1 ? t('montage.insert.blocked', closed[0])
        : t('montage.insert.blockedEach', { parts: partsMark(shut.map((p) => p.id)), each: closed.map((c) => t('montage.insert.blockedAt', c)).join('; ') }))] : []),
    ...groupsOf(here.filter((p) => p.state === 'unknown'), (p) => maybe(p).join('|')).map((g) => stepLine('unknownWay', 'unknown', t('montage.lead.unknownWay'),
      t('montage.insert.unknown', { parts: partsMark(g.map((p) => p.id)), by: partsMark(maybe(g[0])) })))
  ]
}

/** The parts of its own step a part must go in before: those its way in passes (utils/insertionPaths wayIn, the way
 *  its line and the arrow in the picture show). Empty where the order within the step does not matter for it. */
export function goesInBefore(p: PartInsertion): string[] {
  const way = p.orderInStep ? wayIn(p) : undefined
  return way ? unique(p.ways[way].sameStep) : []
}

/**
 * The order within step `step`, where it matters: the parts that must go in before others of the same step
 * (goesInBefore), in groups — those nothing waits for first, then those that wait only for the groups before. One line
 * per group, where each part had a sentence that named every part after it. Parts that wait for each other in a
 * circle (no order can be given) are the last group together.
 */
export function insertionOrderLines(list: PartInsertion[], step: number, t: Translate): StepLine[] {
  const first = list.filter((p) => p.step === step && !p.plateOf && goesInBefore(p).length > 0)
  const before = new Map(first.map((p) => [p.id, new Set(goesInBefore(p))]))
  const groups: string[][] = []
  for (let left = first.map((p) => p.id); left.length;) {
    const waiting = left.filter((id) => left.some((other) => other !== id && before.get(other)!.has(id)))
    const group = waiting.length < left.length ? left.filter((id) => !waiting.includes(id)) : left
    groups.push(group)
    left = left.filter((id) => !group.includes(id))
  }
  return groups.map((ids, i) => stepLine('order', undefined, t(i === 0 ? 'montage.lead.first' : 'montage.lead.then'), i === 0 ? t('montage.insert.first', { parts: partsMark(ids) }) : partsMark(ids)))
}

/** One part's place in the order within its step: the parts of the same step it goes in before (a hand move) */
export function goesInBeforeLine(p: PartInsertion, t: Translate): StepLine | null {
  const ids = goesInBefore(p)
  return ids.length ? stepLine('order', undefined, t('montage.lead.before'), t('montage.insert.before', { parts: partsMark(ids) })) : null
}

/**
 * What of step `step` is one piece before it goes in (utils/stepPieces, decisions 0455, 0457), one line per piece: put
 * together on the bench, or glued before — at the step of the plan that glues it, where it has one. The plates of one
 * bought piece are nothing to put together: one line says which numbers are one part, the other lines name it by its
 * main plate (decision 0472).
 */
export function pieceLines(list: PartInsertion[], step: number, t: Translate): StepLine[] {
  const here = list.filter((p) => p.step === step)
  const plates = new Set(here.filter((p) => p.plateOf).map((p) => p.id))
  // the parts of a piece share one list of it
  const pieces = new Map(here.filter((p) => p.piece).map((p) => [p.piece!, p]))
  const lines = [...pieces].flatMap(([ids, p]) => {
    const parts = ids.filter((id) => !plates.has(id))
    const head = p.bench ? t('montage.lead.bench') : p.gluedIn !== undefined ? t('montage.lead.gluedIn', { step: p.gluedIn + 1 }) : t('montage.lead.glued')
    return parts.length > 1 ? [stepLine('bench', undefined, head, t('montage.insert.piece', { parts: partsMark(parts) }))] : []
  })
  const one = groupsOf(here.filter((p) => p.plateOf), (p) => p.plateOf!).map((g) => [g[0].plateOf!, ...g.map((p) => p.id)])
  return [...lines, ...(one.length ? [{ ...stepLine('bench', undefined, t('montage.lead.onePiece', { count: one.length }), one.map(partsMark).join(' · ')), numbers: true as const }] : [])]
}

/**
 * The pieces step `step` glues for later ones (utils/assemblySteps gluedAt, decision 0466), one line per piece: its
 * parts and the step it goes in at.
 */
export function glueLines(plan: AssemblyPlan, step: number, t: Translate): StepLine[] {
  return (plan.steps[step]?.glued ?? []).map((piece) => stepLine('bench', undefined, undefined, t('montage.glue.piece', {
    parts: partsMark(piece.map((p) => p.board.id)), step: plan.steps.findIndex((s) => s.boards.some((p) => p.board.id === piece[0].board.id)) + 1
  })))
}

/**
 * How the parts of step `step` can be put in (utils/insertionPaths), as lines, the same in the window and the print:
 * what is wrong first (insertionProblemLines), then what is put together before (pieceLines) and the order within the
 * step (insertionOrderLines).
 */
export function insertionLines(list: PartInsertion[], step: number, t: Translate): StepLine[] {
  return [...insertionProblemLines(list, step, t), ...pieceLines(list, step, t), ...insertionOrderLines(list, step, t)]
}

/**
 * The way each part of step `step` comes in (utils/insertionPaths wayIn: a free way that passes no part of its own
 * step where there is one), the same in the window and the print: the parts that share a way in one line, in the order
 * of the ways ("From above: Regal 3 Boden, Regal 4 Deckel"). The arrow in the step's picture shows the same way. Parts
 * without a free way are not named here: insertionProblemLines says what is wrong with them.
 */
export function insertionWayLines(list: PartInsertion[], step: number, t: Translate): StepLine[] {
  const by = new Map<InsertWay, string[]>()
  for (const p of list) {
    const way = p.step === step && !p.plateOf ? wayIn(p) : undefined
    if (way) by.set(way, [...(by.get(way) ?? []), p.id])
  }
  return INSERT_WAYS.filter((w) => by.has(w)).map((w) => stepLine('way', undefined, t(`montage.insert.from.${w}`), partsMark(by.get(w)!)))
}

/** The state of a key dimension's line: out of its limits is critical, to mark a warning, not known not known */
const KEY_DIM_STATE: Record<KeyDimCheck['state'], LineState | undefined> = { ok: undefined, out: 'critical', mark: 'warning', unknown: 'unknown' }

/** The key dimensions to check at a step (its id) as lines, the same in the window and the print: "K1 name" the lead,
 *  the parts of its two ends as parts. `by`: the resolver of the language they are said in (utils/keyDims keyDimName),
 *  or only the language. */
export function keyDimensionStepLines(checks: KeyDimCheck[], stepId: string, t: Translate, by: KeyDimWords): StepLine[] {
  return keyDimensionsAtStep(checks, stepId).map((c) => {
    const head = `K${c.n} ${keyDimName(c, by)}`
    const text = keyDimensionLine(c, t, by, (id) => partsMark([id]))
    return text.startsWith(`${head}: `) ? stepLine('keyDim', KEY_DIM_STATE[c.state], head, text.slice(head.length + 2)) : stepLine('keyDim', KEY_DIM_STATE[c.state], undefined, text)
  })
}

/**
 * The fasteners of step `step` the tool cannot reach (utils/drillingReach): a part installed before is in its path
 * (critical), or a part of the same step if it goes in first (a warning: the order within the step decides). The
 * through-parts a fastener type shares with one part in the way are one line, their pieces summed.
 */
export function reachLines(reach: readonly ReachProblem[], step: number, t: Translate): StepLine[] {
  return groupsOf(reach.filter((r) => r.step === step), (r) => `${r.fastenerType}|${r.blockerId}|${r.blockerStep}|${r.sameStep}`).map((g) =>
    stepLine('reach', g[0].sameStep ? 'warning' : 'critical', undefined, t(g[0].sameStep ? 'montage.reachSameStep' : 'montage.reachBlocked', {
      fastener: t(`joints.f_${g[0].fastenerType}`), part: partsMark(unique(g.map((r) => r.throughId))), blocker: partsMark([g[0].blockerId]),
      step: g[0].blockerStep + 1, count: g.reduce((n, r) => n + r.count, 0)
    })))
}

/**
 * A step's page in its fixed form — before, do, check, after (stepForm) — as HTML (h3, ul.fx): the one block the
 * printed instruction and the workshop binder put on a step's page, under its parts and fasteners. A block with a
 * label of its own (how the parts come in, the hold point, the key dimensions) carries it as a small heading that
 * brings its own style, so it reads the same in both documents; so does a line's lead in its state's colour
 * (linePrintHtml). `nameOf`: a part as the lines name it (printPartName); `labelOf`: its number alone, for the rest
 * of a long list. `tx`: the print's texts (utils/textMarks printTextsOf: in its language, with tags and "†", counted for
 * its head line); without it the page's own. Every text escaped.
 */
export function stepChecksHtml(
  project: Project, plan: AssemblyPlan, i: number, checks: InstructionChecks, t: Translate, lang: 'de' | 'en', nameOf: (id: string) => string, labelOf: (id: string) => string = nameOf,
  tx: Texts = printTextsOf(project, lang)
): string {
  const e = (v: string | number): string => escapeHtml(String(v))
  const step = plan.steps[i]
  if (!step) return ''
  const form = stepForm({
    state: checks.states?.find((x) => x.step === i),
    list: checks.lists?.[i],
    insertion: checks.insertion,
    step: i,
    glued: glueLines(plan, i, t),
    keys: checks.keyDims ? keyDimensionStepLines(checks.keyDims, step.step.id, t, tx) : [],
    fixings: wallFixingLines(step.boards.map((p) => p.board), t, lang, tx),
    say: { tx, board: boardIn(project) }
  }, t, lang)
  const design = checks.design?.[i] ?? []
  const names: PrintNames = { name: nameOf, label: labelOf }
  const SUB = 'font-size:9px;font-weight:bold;margin:6px 0 2px'
  const blockHtml = (b: StepBlock): string =>
    (b.label ? `<h4 style="${SUB}${b.id === 'hold' ? `;color:${STATE_COLORS.warning.print}` : ''}" data-block="${b.id}">${e(b.label)}</h4>` : '')
    + (b.intro ?? []).map((x) => `<p>${e(linePrintText(x, names, t))}</p>`).join('')
    + `<ul class="fx"${b.id === 'keyDims' ? ' data-step-checks' : b.id === 'hold' ? ' data-hold-point' : ''}>${b.lines.map((l) => linePrintHtml(l, names, t, b.box)).join('')}</ul>`
  return STEP_PHASES.map((phase) => (form[phase].length ? `<h3 data-phase="${phase}">${e(t(`montage.phase.${phase}`))}</h3>${form[phase].map(blockHtml).join('')}` : '')).join('')
    + (design.length ? `<h3>${e(t('design.step.title'))}</h3><ul class="fx">${design.map((l) => linePrintHtml(l, names, t)).join('')}</ul>` : '')
}

/**
 * The column of a printed parts table that says what is written on the cut pieces (Board.writtenMark, decision 0467), the
 * same in the instruction and in the binder's pages of it: the head's cell and each row's, both empty where no part of
 * the table has a mark. Parts of one size are one row, though a hole or an angled end may tell them apart: there each
 * mark stands with its part's number, in the order of the numbers ("Regal 1: 3b, Regal 2: 1a").
 */
export function writtenMarksColumn(project: Pick<Project, 'assemblies'>, lines: readonly PartLine[], labels: ReadonlyMap<string, string>, t: Translate): { head: string; cell: (line: PartLine) => string } {
  const written = new Map(project.assemblies.flatMap((a) => a.boards).flatMap((b) => (b.writtenMark ? [[b.id, b.writtenMark] as const] : [])))
  if (!lines.some((p) => p.boardIds.some((id) => written.has(id)))) return { head: '', cell: () => '' }
  const textOf = (p: PartLine): string => p.boardIds.flatMap((id) => (written.has(id) ? [{ label: labels.get(id) ?? '', mark: written.get(id)! }] : []))
    .sort((x, y) => x.label.localeCompare(y.label, undefined, { numeric: true }))
    .map(({ label, mark }) => (p.boardIds.length > 1 && label ? `${label}: ${mark}` : mark)).join(', ')
  return { head: `<th>${escapeHtml(t('montage.writtenMark'))}</th>`, cell: (p) => `<td data-written-mark><b>${escapeHtml(textOf(p))}</b></td>` }
}

/**
 * Builds the whole HTML document for printHtml, in one language: `lang`, its words `t`, and every text of the project in
 * it by the print rule (spec 13; decisions 0420, 0431: utils/textMarks printTextsOf) — a text with no text in `lang`
 * the other language's with its tag (" [DE]"), the newer side of an older one with its tag, one no person read with
 * "†". The cover's head line says the language of the texts and how many it printed so; the foot note says what "†"
 * means (a project that states no language for its texts prints them as written, without either). Lists are the same
 * lists in both languages: grouped and sorted by the texts as the file holds them. `reach`: fasteners a part installed
 * before is in the way of (utils/drillingReach), said on the page of their step.
 */
export function assemblyInstructionHtml(
  project: Project,
  plan: AssemblyPlan,
  images: InstructionImages,
  t: Translate,
  lang: 'de' | 'en',
  reach: ReachProblem[] = [],
  /** Per step (by index): its build state, its check list and the key dimensions to check (instructionChecks), printed on its page when given */
  checks: InstructionChecks = {},
  /** The project's texts as this print says them, counted for its head line: a set's document hands its own
   *  (utils/documentSet countedTexts), so the set counts what the instruction printed */
  tx: PrintTexts = printTextsOf(project, lang),
  /** The loads the block about the piece's strength is worked out for (utils/plannedLoad); missing: the statics view's own
   *  start. The block stands on every instruction: who builds from paper has nothing else that says it */
  load?: PlannedLoad
): string {
  const unit = project.displayUnit
  const e = (v: string | number): string => escapeHtml(String(v))
  const pair = pairSayOf(tx)
  const dims = (p: PartLine): string => `${formatNumber(p.length, unit, lang)} × ${formatNumber(p.width, unit, lang)} × ${formatNumber(p.thickness, unit, lang)}`
  const material = (id: string): string => {
    const m = getMaterialById(id, project.customMaterials)
    return m ? tx.printPair(m) : id
  }
  const picture = (src: string | undefined, alt: string): string => instructionPicture(src, alt, images)

  // Part labels ("Regal 2", utils/partLabel): the same as in the cutting list and on the parts, the word in the print's
  // language (decision 0431)
  const boardsOf = (list: { board: Board }[]): Board[] => list.map((p) => p.board)
  const allParts = partLines([...plan.steps.flatMap((s) => boardsOf(s.boards)), ...boardsOf(plan.unplanned)], tx)
  const labels = partLabelsIn(project.assemblies, tx)
  const labelOf = (p: PartLine): string => joinLabels(p.boardIds.map((id) => labels.get(id) ?? ''))
  const projectName = tx('project', project, 'name')

  const dimHeader = `${t('dlg.length')} × ${t('dlg.width')} × ${t('dlg.thickness')} (${unit})`
  const partsTable = (lines: PartLine[], full: boolean): string => {
    const written = writtenMarksColumn(project, lines, labels, t)
    return `<table><thead><tr>
<th>${e(t('montage.nr'))}</th>${written.head}<th class="r">${e(t('cutting.qty'))}</th><th>${e(t('board.name'))}</th><th>${e(dimHeader)}</th>${full ? `<th>${e(t('board.material'))}</th><th>${e(t('role.label'))}</th>` : ''}
</tr></thead><tbody>${lines.map((p) => `<tr><td class="nr">${e(labelOf(p))}</td>${written.cell(p)}<td class="r"><b>${p.qty} ×</b></td><td>${e(p.name)}</td><td>${e(dims(p))}</td>${
    full ? `<td>${e(material(p.materialId))}</td><td>${p.role ? e(t(roleKey(p.role))) : ''}</td>` : ''}</tr>`).join('')}</tbody></table>`
  }
  const fastenerList = (lines: FastenerLine[], empty: string): string => lines.length === 0
    ? `<p class="muted">${e(empty)}</p>`
    : `<ul class="fx">${lines.map((l) => { const note = lineNote(l, tx); return `<li><b>${l.qty} ×</b> ${e(fastenerLabel(l, t, lang))}${note ? `<span class="note">, ${e(note)}</span>` : ''}</li>` }).join('')}</ul>`

  // every fastener of the plan, counted as the order list counts it (decision 0392): summed by the one rule (utils/usage
  // fastenerSummary) per kind, head, size and material, so steel and stainless screws of one size are two lines, as
  // they are bought; in whole pieces, the exact need said where it was no whole number; without the box they are
  // bought in. Below them the joints without a fastener (glued, a groove) by their kind, as the steps' lists count them
  const allJoints = [...plan.steps.flatMap((s) => s.joints), ...plan.unplannedJoints]
  const allFasteners = (): string => {
    const bought = fastenerSummary(allJoints).map((f) => {
      const pieces = fastenerPieces(f)
      return `<li data-fastener><b>${pieces.qty} ×</b> ${e(fastenerRowText(f, t, lang))}${pieces.exactQty !== undefined ? ` (${e(roundedText(pieces.exactQty, t, lang))})` : ''}</li>`
    })
    const unfastened = fastenerLines(allJoints, false).flatMap((l) => (l.kind === 'joint' ? [`<li><b>${l.qty} ×</b> ${e(fastenerLabel(l, t, lang))}</li>`] : []))
    const lines = [...bought, ...unfastened]
    return lines.length === 0 ? `<p class="muted">${e(t('montage.noFasteners'))}</p>` : `<ul class="fx" data-fasteners-all>${lines.join('')}</ul>`
  }

  // the hardware on the parts, with what is bought with it (utils/assemblySteps hardwareLines)
  const hardwareList = (lines: HardwareLine[], empty: string): string => lines.length === 0
    ? (empty ? `<p class="muted">${e(empty)}</p>` : '')
    : `<ul class="fx">${lines.map((l) => `<li><b>${l.qty} ×</b> ${e(hardwareLabel(l, t, lang, pair))}${l.accessories.map((a, i) =>
      `<br><span class="note">+ ${e(a.qty.toLocaleString(lang))} × ${e(accessoryName(l, i, tx))}${a.articleNo ? ` (${e(t('montage.articleNo', { no: a.articleNo }))})` : ''}</span>`).join('')}</li>`).join('')}</ul>`

  const total = plan.steps.length
  // a part in a line of a step: its number and its name in short (the cover and the step's own table have the whole name)
  const boardById = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  const names: PrintNames = {
    name: (id) => { const b = boardById.get(id); return b ? printPartName(labels.get(id), tx('board', b, 'name')) : id },
    label: (id) => labels.get(id) ?? id
  }
  const reachList = (i: number): string => {
    const list = reach.filter((r) => r.step === i)
    if (!list.length) return ''
    // what the reach check covers stands once, on the cover (checksCoverHtml)
    return `<h3 style="color:${STATE_COLORS.critical.print}">${e(t('montage.reachTitle'))}</h3><ul class="fx">${reachLines(reach, i, t).map((l) => linePrintHtml(l, names, t)).join('')}</ul>`
  }
  // the build state, the check list, the key dimensions and the wall fixings of a step: the block the binder prints too
  const stateOf = (i: number): string => stepChecksHtml(project, plan, i, checks, t, lang, names.name, names.label, tx)
  const coverBody = `<h2>${e(t('montage.instruction'))}</h2>
${orderStateHtml(project, t)}
${plannedLoadHtml(project, t, lang, load, tx)}
${picture(images.overview, projectName)}
<h3>${e(t('montage.partsAll'))}</h3>
${partsTable(allParts, true)}
<h3>${e(t('montage.fastenersAll'))}</h3>
${allFasteners()}
<h3>${e(t('montage.hardwareAll'))}</h3>
${hardwareList(hardwareLines([...plan.steps.flatMap((s) => boardsOf(s.boards)), ...boardsOf(plan.unplanned)], project.customHardware), t('montage.noHardwareAll'))}
${plan.unplanned.length ? `<p class="warn">${e(t('montage.unplannedCount', { count: plan.unplanned.length }))}</p>` : ''}
${plan.steps.length ? checksCoverHtml(t, images.steps.some(Boolean)) : ''}`

  const steps = plan.steps.map((s, i) => {
    const title = tx('step', s.step, 'title'), note = tx('step', s.step, 'note')
    return `<section class="step">
<h2><span class="n">${i + 1}</span>${e(title)}<small>${e(t('montage.stepOf', { n: i + 1, total }))}</small></h2>
${note ? `<p class="note">${e(note)}</p>` : ''}
${picture(images.steps[i], title)}
<div class="cols">
<div><h3>${e(t('montage.parts'))}</h3>${partsAtStep(s).length ? partsTable(partLines(boardsOf(partsAtStep(s)), tx), false) : `<p class="muted">${e(t('montage.noParts'))}</p>`}</div>
<div><h3>${e(t('montage.fasteners'))}</h3>${fastenerList(fastenerLines(s.joints), t('montage.noFasteners'))}${reachList(i)}
<h3>${e(t('montage.hardware'))}</h3>${hardwareList(hardwareLines(boardsOf(s.boards), project.customHardware), t('montage.noHardware'))}</div>
</div>
${stateOf(i)}
</section>`
  })

  const unplanned = plan.unplanned.length ? `<section class="step">
<h2>${e(t('montage.unplanned'))}</h2>
${partsTable(partLines(boardsOf(plan.unplanned), tx), false)}
${plan.unplannedJoints.length ? `<h3>${e(t('montage.unplannedJoints', { count: plan.unplannedJoints.length }))}</h3>${fastenerList(fastenerLines(plan.unplannedJoints), '')}` : ''}
</section>` : ''

  // what the print said of its texts, once every text is said: the language and the count of tags and "†" on the
  // cover, what "†" means at the end
  const tally = tx.tally()
  const textsLine = printTextsLine(tally, t)
  const textsFoot = printTextsFoot(tally, t)
  const cover = `<section class="cover">
<h1>${e(projectName)}</h1>
${textsLine ? `<p class="texts" data-texts-line data-lang="${lang}">${e(textsLine)}</p>` : ''}
${coverBody}
</section>`
  // the foot note closes the last page
  const sections = [cover, ...steps, unplanned].filter(Boolean)
  if (textsFoot) sections[sections.length - 1] = sections[sections.length - 1].replace(/<\/section>$/, `<p class="texts" data-texts-foot>${e(textsFoot)}</p>\n</section>`)

  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${e(projectName)} - ${e(t('montage.instruction'))}</title>
<style>
@page{size:A4;margin:12mm}
body{font:11px/1.4 sans-serif;color:#111;margin:0}
section{break-after:page;page-break-after:always}
section:last-child{break-after:auto;page-break-after:auto}
h1{font-size:22px;margin:0}
h2{font-size:16px;margin:0 0 8px;display:flex;align-items:center;gap:8px}
h2 small{margin-left:auto;font-size:10px;font-weight:normal;color:#666}
h3{font-size:10px;margin:12px 0 4px;text-transform:uppercase;letter-spacing:.06em;color:#555}
.n{display:inline-block;min-width:30px;height:30px;border-radius:50%;background:#111;color:#fff;text-align:center;line-height:30px;font-size:15px}
img{display:block;width:100%;max-height:125mm;object-fit:contain;border:1px solid #ddd;margin:6px 0}
table{border-collapse:collapse;width:100%}
th,td{border:1px solid #ccc;padding:3px 5px;text-align:left;vertical-align:top}
th{background:#f0f0f0}
.r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.nr{white-space:nowrap;font-weight:bold}
.cols{display:grid;grid-template-columns:3fr 2fr;gap:12px}
ul.fx{list-style:none;padding:0;margin:0}
ul.fx li{padding:3px 0;border-bottom:1px solid #eee}
.note{color:#555}
p.note{background:#f3f4f6;border-left:3px solid #6b7280;padding:4px 8px;color:#111;white-space:pre-line}
.muted{color:#888;font-style:italic}
.warn{color:${STATE_COLORS.warning.print};font-weight:bold}
p.texts{font-size:10px;color:#555;margin:2px 0 6px}
</style></head>
<body>${sections.join('')}</body></html>`
}
