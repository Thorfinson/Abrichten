import type { Project, Unit } from '../types/furniture'
import type { StaticSimulation } from '../services/static-sim'
import { notCheckedText, pieceName } from '../services/contactText'
import { problemPlaces } from './staticLevels'
import { shownPercent } from '../services/static-calc'
import { overlapDepth, projectCollisionUnknowns, projectCollisions } from './collision'
import { isCutoutProblem, isCutoutUnknown, roomReport } from './roomChecks'
import { cutoutCheckText, roomFindingText } from './roomText'
import { drillingNoteText, pairSayOf } from './drillingText'
import type { DrillingPlan, DrillingNote } from './drillings'
import { describeMachining, jointMachining, machiningRefs } from './machining'
import { cutoutWarnings } from './geometry'
import { glueProblemText, glueProblems, isOpenEdgeWarning, openCutEdges, openCutEdgesText } from './surfaceFinish'
import { heldLine, insertionProblemLines, lineText, needSupportLine, notCheckedLine, pathBrokenLine, restsOnMissingLine, tipsLine } from './assemblyInstructions'
import { INSERT_WAYS, type PartInsertion } from './insertionPaths'
import type { ReachProblem } from './drillingReach'
import type { BuildState } from './buildStates'
import { keyDimensionChecks, keyDimensionLine, keyDimName } from './keyDims'
import { installationChecks, unjoinedFixings, type InstallationCheck } from './installation'
import { installationEstimatedText } from './installationText'
import { ESTIMATED_SOURCE, estimatedValues } from './estimatedValues'
import { hardwareById } from '../data/hardware'
import { compensationNoteText, compensationNotes, isCompensationWarning } from './compensation'
import { chainText, isChainProblem, toleranceChains } from './toleranceChains'
import { openFindings, sameMaterialFindings, sameMaterialText } from './sameMaterial'
import { facingGuessText, facingGuesses, idleNoteText, idleNotes } from './carriesNothing'
import { pieceProblemTexts, pieces } from './pieces'
import { getMaterialById } from '../data/materials'
import { releaseMarkOf } from './releaseText'
import { activeAssemblies } from './activeParts'
import { formatValue } from './units'
import { STATE_COLORS, type UiState } from './stateColors'
import { escapeHtml } from './textSafety'
import { groupFindings } from './findingGroups'
import { BODY_SEVERITY, bodyProblemKey, fastenerBodyCheck } from './fastenerBodyCheck'
import { bodyProblemText } from './fastenerBodyText'
import { textsOf, type TextHolder, type TextOwner, type Texts } from './texts'
import type { SaidText } from './cutListDocument'
import { isPrintTexts, saidPair, saidText } from './saidText'
import { printTextsFoot, printTextsLine } from './textMarks'
import { zoneName, type InstallationTexts } from './installationText'
import { partLabels, partTitle } from './partLabel'
import { sortedPartIds } from './partRef'

/**
 * One list of what every check of the app finds (decision 0180): the statics and the stability, collisions and the
 * overlaps not judged, the room, the drilling list's notes, the bodies of brackets and plates, machining and cut-outs that are not built, glue on a face
 * that takes none, the assembly steps (putting a part in, reach, the build state), key dimensions and the parts that
 * compensate them, an appliance's installation requirements, same function same material, the design entries not OK
 * yet, the release, and the cross-checks of the outputs
 * (utils/outputCrossCheck). It reads the results the checks already give, in their own words (the same sentences as
 * their views), and adds nothing of its own: a check it does not run here says so (`pending`), never "nothing found".
 *
 * Each finding has a severity (the states of utils/stateColors), the parts it is about, a short reason and where its
 * detail is: the view of its check. The views of the checks stay as they are; this only gathers them.
 *
 * Where the person stands with a finding — open, seen, accepted — is not worked out here: utils/findingStates
 * applyStates lays it over the list (decision 0233), from the entries that accept a finding (handed in as this list's
 * own type, FindingAcceptance) and from the window's marks, and fills `state`.
 *
 * Every text a person wrote that a finding names — a part's name, a key dimension's, a cut-out's purpose, a zone's,
 * where a value comes from — is said in the list's language through the resolver handed in (FindingWords.tx; spec 13,
 * decision 0434): in the window with its tag and "†" where it has them, on paper as the print says it. What tells a
 * finding from another one does not read a text: its key, its mark (utils/findingStates), the checks' groups and the
 * list's order are the same in both languages, so a finding seen or accepted in one language is seen or accepted in the
 * other.
 */

export const FINDING_KINDS = ['statics', 'stability', 'collision', 'room', 'drilling', 'fastenerBody', 'machining', 'cutout', 'glue', 'insertion',
  'reach', 'buildState', 'keyDimension', 'compensation', 'installation', 'sameMaterial', 'design', 'release', 'crossCheck'] as const
export type FindingKind = (typeof FINDING_KINDS)[number]

/** How bad: the states of the palette (utils/stateColors), and info for the record (a draft, a dimension to mark) */
export const SEVERITIES = ['critical', 'warning', 'unknown', 'notChecked', 'info'] as const
export type Severity = (typeof SEVERITIES)[number]
/** What needs attention: everything but info. The list and the light show these by default. */
export const ATTENTION: readonly Severity[] = ['critical', 'warning', 'unknown', 'notChecked']
/** The colour of a severity: its state (info is calm, like ok) */
export const SEVERITY_STATE: Record<Severity, UiState> = { critical: 'critical', warning: 'warning', unknown: 'unknown', notChecked: 'notChecked', info: 'ok' }

/**
 * How sure a finding is, kept apart from how bad it is (decision 0216):
 *  decided  the check decided it from the model;
 *  unsure   the check gives a result and says itself that its numbers are in doubt (the statics marks the part as
 *           unsure, a piece's stability rests on a part it cannot rate), or it rests on a guide value (the reach of an
 *           assumed tool): the severity is the result's, the doubt is said beside it;
 *  open     the check could not decide (a value is missing, a part is turned at an angle, a check is not made).
 * A finding of the severity "unknown" or "not checked" is open unless its check says it is unsure; every other is
 * decided unless its check says otherwise.
 */
export const CERTAINTIES = ['decided', 'unsure', 'open'] as const
export type Certainty = (typeof CERTAINTIES)[number]

/** Where a finding's detail is: the view of its check */
export type FindingDetail =
  | { view: 'statics'; boardId: string }
  | { view: 'stability' }
  | { view: 'collision' }
  | { view: 'room' }
  | { view: 'drillings' }
  | { view: 'joint'; jointId: string }
  | { view: 'card' }
  | { view: 'step'; step: number }
  | { view: 'keyDimensions' }
  | { view: 'sameMaterial' }
  | { view: 'design'; entryId: string }
  | { view: 'release' }
  | { view: 'crossChecks' }

/** Where the person stands with a finding (utils/findingStates): open, seen (looked at, still to do: a mark of the
 *  window, kept nowhere in the project), accepted (an entry in force of the design module points at it, with its reason) */
export type FindingState = 'open' | 'seen' | 'accepted'

/**
 * An entry of the design module that accepts a finding, as the design module gives it (components/findings/
 * designFindings): this list's own type, so the list never reads the module (decision 0070). The entry is a decision in
 * force that gives its reason and points at the finding by its key (decision 0233).
 */
export interface FindingAcceptance {
  /** The finding's key */
  key: string
  entryId: string
  /** Why the finding is left as it is, in the entry's words */
  reason: string
  /** The finding's mark (utils/findingStates findingMark) when the entry was written or last checked against the
   *  model. The acceptance holds while the finding still has it; missing: never taken, it does not hold */
  mark?: string
}

export interface Finding {
  /** Stable while the finding is the same: its check and what it is about by id — a part, a joint, a cut-out, a
   *  machining step, an assembly step — never a place in a list or a name. Two findings of one check about the same
   *  things are told apart by a count at the end ("#2"): those are told apart by their place, and no entry can point at
   *  one of them (utils/findingStates) */
  key: string
  kind: FindingKind
  severity: Severity
  /** How sure it is, apart from how bad (Certainty) */
  certainty: Certainty
  /** The parts it is about (may be none: the whole model, the release) */
  partIds: string[]
  /** The short reason, in the words of its check */
  text: string
  /** The number the finding is about, where it has one: the utilisation in percent, the depth of an overlap in mm, the
   *  pieces out of reach. Part of what tells the finding from another one (utils/findingStates findingBasis) */
  value?: number
  /** The assembly step it belongs to (0-based), for findings of a step */
  step?: number
  /** Another finding of the list has the same key but for the count at its end: the two are told apart by their place
   *  only. Such a key can come to mean the other finding, so no entry points at it (utils/findingStates FindingsNow) */
  byPlace?: boolean
  detail: FindingDetail
  /** Where the person stands with it, once that is laid over the list (utils/findingStates applyStates) */
  state?: FindingState
  /** The entry that accepts it (state accepted) */
  acceptance?: FindingAcceptance
  /** An entry accepted it as it was, and it is no longer that finding: it is open again, and this says which entry */
  changed?: FindingAcceptance
}

/** A design entry that is not OK yet, as the design module gives it (components/findings/designFindings): its own type,
 *  so this list never reads the module (decision 0070) */
export interface DesignFinding {
  entryId: string
  /** The kinds of "not OK yet" (design/designChecks NotOkKind): unchecked, uncertain, outdated, contradictory */
  kinds: string[]
  partIds: string[]
  text: string
  /** The texts a person wrote that `text` says (the entry's statement): what a print of the finding counts (E86) */
  said?: SaidText[]
}

/** A cross-check of the outputs (utils/outputCrossCheck), as components/findings/crossCheckSource reads it: a check that
 *  agrees (ok), one difference between two outputs (differs), or a check that could not be made (unknown) */
export interface CrossCheckFinding {
  key: string
  state: 'ok' | 'differs' | 'unknown'
  partIds: string[]
  text: string
  /** The texts a person wrote that `text` says (utils/outputCrossCheck CrossDifference.said): what a print counts (E86) */
  said?: SaidText[]
}

/** What the assembly checks give, for every step (utils/buildStates, utils/insertionPaths, utils/drillingReach) */
export interface StepResults {
  states: BuildState[]
  insertion: PartInsertion[]
  reach: ReachProblem[]
}

export type T = (key: string, values?: Record<string, unknown>) => string

export interface FindingWords {
  t: T
  lang: 'de' | 'en'
  unit: Unit
  /** A part as the app names it: its label and name in the list's language (utils/partRef partRefs `title`; on paper
   *  as the print says it, utils/findingsDocument findingWords) */
  part: (id: string) => string
  /**
   * The project's texts in the list's language, through which every text a person wrote is said (utils/saidText): the
   * window's resolver (hooks/useTexts), or a print's (utils/textMarks printTextsOf), which says them as the print does
   * and counts them for its head line. Missing: the resolver of `lang` (utils/texts textsOf).
   */
  tx?: Texts
  /**
   * What each finding said, for a print of some of them (the findings panel's print with its filters, decision 0446):
   * `take` hands the texts said through `tx` since it was last called (a recording resolver, utils/cutListDocument
   * recordingTexts), and the list notes them under the finding's key in `by`; the print says those of the findings it
   * prints again through its own resolver, so its head line counts what it printed. Missing: nothing noted.
   */
  heard?: { take: () => SaidText[]; by: Map<string, SaidText[]> }
}

/**
 * The results a caller has worked out (they cost a run): missing (undefined) means not worked out yet, and the list
 * names the kinds as pending; null means not there at all (no entries file; cross-checks the caller does not make).
 */
export interface FindingSources {
  statics?: StaticSimulation | null
  steps?: StepResults | null
  drillings?: DrillingPlan | null
  design?: DesignFinding[] | null
  crossChecks?: CrossCheckFinding[] | null
  /** Without planned steps: the parts that cannot be put in along the suggested order, or whose way is not known
   *  (utils/insertionSuggested). Missing: not asked yet — without planned steps the check is then pending, never read
   *  as "every part goes in". Null: not there (steps are planned, and `steps` holds the plan's own check; or no order
   *  can be suggested), and nothing is said. */
  suggested?: PartInsertion[] | null
}

export interface FindingList {
  findings: Finding[]
  /** The kinds whose check was not worked out (yet): never read as "nothing found" */
  pending: FindingKind[]
  /** The kinds whose check is not there (no design entries, no cross-checks) */
  absent: FindingKind[]
}

const RANK: Record<Severity, number> = { critical: 0, warning: 1, unknown: 2, notChecked: 3, info: 4 }

/**
 * The check a key belongs to, by the key's first word (the keys are made in collectFindings, below): what tells, for a
 * key the list does not hold, whether its finding is gone or only not known because its check was not worked out
 * (utils/findingStates findingsNow). A key's first word that is not here belongs to no check of this list.
 */
const KEY_KINDS: Readonly<Record<string, FindingKind>> = {
  statics: 'statics', piece: 'statics', stability: 'stability', racking: 'stability', collision: 'collision', 'collision?': 'collision',
  room: 'room', 'room-cutout': 'room', drilling: 'drilling', fastenerBody: 'fastenerBody', machining: 'machining', openEdges: 'machining', cutout: 'cutout', glue: 'glue',
  insertion: 'insertion', reach: 'reach', build: 'buildState', keyDimension: 'keyDimension', chain: 'keyDimension', compensation: 'compensation',
  installation: 'installation', 'installation?': 'installation', sameMaterial: 'sameMaterial', design: 'design', release: 'release', crossCheck: 'crossCheck'
}
/** The check a finding's key belongs to (its first word); undefined for a key no check of this list makes */
export function findingKindOfKey(key: string): FindingKind | undefined {
  const head = key.split(':', 1)[0]
  return Object.hasOwn(KEY_KINDS, head) ? KEY_KINDS[head] : undefined
}

/**
 * The parts a finding's key names, read from the key alone: of its segments after the first word (split at ":" and at
 * ",", without the "#n" of a finding counted by its place), those that are ids of parts (`isPart`), each once, in the
 * key's order. The keys made below hold a part's id as a whole segment; the other segments (a joint, a key dimension, a
 * step, a kind of contact) are no part and are left out. For a page that names a finding without its check worked out.
 */
export function findingKeyParts(key: string, isPart: (id: string) => boolean): string[] {
  const segments = key.replace(/#\d+$/, '').split(':').slice(1).flatMap((s) => s.split(','))
  return [...new Set(segments.filter((s) => s !== '' && isPart(s)))]
}

const kindAt = new Map<FindingKind, number>(FINDING_KINDS.map((k, i) => [k, i]))
/** Worst first, then by check and step */
const byRank = (a: Finding, b: Finding): number =>
  RANK[a.severity] - RANK[b.severity] || kindAt.get(a.kind)! - kindAt.get(b.kind)! || (a.step ?? -1) - (b.step ?? -1)
/** Two sort keys, numbers as numbers ("Regal 2" before "Regal 10", "E2" before "E12") */
const byWords = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true })
/** Two lists of sort keys, key by key; the shorter first where one begins the other */
function byOrder(a: readonly string[], b: readonly string[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = byWords(a[i], b[i]); if (c) return c }
  return a.length - b.length
}
/** Sorts after every name: an id that is no part */
const LAST = String.fromCharCode(0xffff)

/**
 * A list worked out without the design module's entries (FindingSources.design null), with them added: the entries not
 * OK yet as findings, in the list's order (among themselves by the entry's id), and "design" no longer among the checks
 * that are not there. Null: the list as it is. The window reads the entries after the other checks, because an entry
 * may point at a finding of theirs (components/findings/useFindings); collectFindings with `design` handed in gives the
 * same list. The other findings keep their order (the sort keeps the order of equal ones).
 */
export function withDesignFindings(list: FindingList, design: DesignFinding[] | null | undefined, w?: Pick<FindingWords, 'tx' | 'heard'>): FindingList {
  if (!design) return list
  return withEntryFindings(list, design.map((d): Finding => {
    const severity = designSeverity(d.kinds)
    const certainty: Certainty = d.kinds.includes('uncertain') ? 'unsure' : severity === 'unknown' ? 'open' : 'decided'
    const key = `design:${d.entryId}`
    // the texts its sentence says, said again through the list's resolver: a print counts them, and notes them for the
    // finding (FindingWords.heard) where it prints some findings only (E86)
    if (w?.tx && d.said?.length) { sayEach(w.tx, d.said); const said = w.heard?.take(); if (said) w.heard!.by.set(key, said) }
    return { key, kind: 'design', severity, certainty, partIds: d.partIds, text: d.text, detail: { view: 'design', entryId: d.entryId } }
  }))
}

/** Texts another builder said, said again through a list's resolver (a print's counts them; the window's says them) */
function sayEach(tx: Texts, said: readonly SaidText[]): void {
  for (const s of said) {
    if ('pair' in s) saidPair(tx, s.pair)
    else saidText(tx, s.kind, s.owner, s.path)
  }
}

/**
 * A list with the findings of the design module's entries as they were made (withDesignFindings makes them; a print
 * takes those of the window's list as they stand, components/findings/useFindings findingsIn): in the list's order,
 * among themselves by the entry's id, and "design" no longer among the checks that are not there.
 */
export function withEntryFindings(list: FindingList, entries: readonly Finding[]): FindingList {
  const added = entries.filter((f) => f.kind === 'design').sort((a, b) => byWords(a.key, b.key))
  return { findings: [...list.findings.filter((f) => f.kind !== 'design'), ...added].sort(byRank), pending: list.pending, absent: list.absent.filter((k) => k !== 'design') }
}

/** Notes of the drilling list that are for the record, not a problem: drilled with a jig, nothing to drill, placed by a rule */
const RECORD_NOTES = new Set(['jig', 'noDrilling', 'eachOdd', 'eachGuidePlace', 'eachBridged', 'handleNotPlaced', 'camLockNotPlaced'])
/** Notes that say a fastener does not work as entered: it does not reach, comes out, does not fit or meets another */
const BROKEN_NOTES = new Set(['tooShort', 'comesThrough', 'tooLong', 'eachComesThrough', 'fastenersMeet'])

/** How much a note of the drilling list asks for: the one rule, read by the list of findings and by the drilling list's own rows */
export const drillingSeverity = (n: DrillingNote): Severity => (RECORD_NOTES.has(n.reason) ? 'info' : BROKEN_NOTES.has(n.reason) ? 'critical' : 'warning')

/** What an appliance's installation requirements are not met by, and what is not known, in the card's words (a zone by
 *  its name in the list's language: `from`, utils/installationText) */
function installationLines(c: InstallationCheck, w: FindingWords, from: InstallationTexts | undefined): { out: string[]; unknown: string[] } {
  const { t } = w
  const side = (s: string): string => t(`install.side.${s}`)
  const out: string[] = [], unknown: string[] = []
  if (c.turned) unknown.push(t('install.turned'))
  // the niche sizes are key dimensions the appliance states (decision 0222): listed there, once
  for (const g of c.gaps) if (g.state === 'out' && g.gap !== null) out.push(t('install.gapOut', { side: side(g.side), need: g.need, mm: g.gap, part: w.part(g.partId!) }))
  c.connections.forEach((z, i) => { if (z.state === 'out') out.push(t('install.zoneOut', { name: zoneName(c, i, from), parts: z.parts.map(w.part).join(', ') })) })
  for (const f of c.fixings) if (f.state === 'out') out.push(t('install.fixingOut', { side: side(f.side) }))
  return { out, unknown }
}

/** The kinds of "not OK yet" of a design entry, as a severity: contradictory is critical, outdated a warning, the rest not known */
function designSeverity(kinds: string[]): Severity {
  if (kinds.includes('contradictory')) return 'critical'
  if (kinds.includes('outdated')) return 'warning'
  return 'unknown'
}

/** Every finding of the project, worst first; see FindingSources for what the caller hands over */
export function collectFindings(project: Project, w: FindingWords, sources: FindingSources = {}): FindingList {
  const { t, lang } = w
  const out: Finding[] = []
  const pending: FindingKind[] = []
  const absent: FindingKind[] = []
  // a key names what the finding is about by id, never its place in a list (an entry points at a finding by it,
  // utils/findingStates); a second finding with the same key gets a count
  const boardOf = new Map(project.assemblies.flatMap((a) => a.boards.map((b) => [b.id, b] as const)))
  // a cut-out by its own id: its number in the part's list moves when one before it goes
  const cutoutRef = (boardId: string, n: number): string => boardOf.get(boardId)?.cutouts?.[n - 1]?.id || String(n)
  const joined = (ids: readonly string[]): string => [...ids].sort().join(',')
  const keys = new Map<string, number>()
  const firstOf = new Map<string, Finding>()
  // the texts a person wrote, in the list's language (spec 13): said inside a sentence with their tag and "†"
  const tx = w.tx ?? textsOf(project, lang)
  const say = (kind: TextOwner, owner: TextHolder & object, path: string): string => saidText(tx, kind, owner, path)
  // what orders a finding among those of its severity, check and step: the parts it is about by their labels and names
  // as the file holds them (else by its key), a key dimension by its number — never its words, so the list is in the
  // same order in both languages (spec 13)
  // text-ok: the labels of a sort key, as the file holds them
  const labels = partLabels(project.assemblies)
  // text-ok: a sort key, from the fields as written: the same order in both languages (an id that is no part last)
  const storedTitle = (id: string): string => { const b = boardOf.get(id); return b ? partTitle(labels.get(id), b.name) : `${LAST}${id}` }
  const orderOf = new Map<Finding, readonly string[]>()
  // how sure: as the check says (`certainty`), else open for what it could not decide and decided for the rest
  const add = (g: Omit<Finding, 'certainty'> & { certainty?: Certainty }, order: readonly string[] = g.partIds.map(storedTitle)): void => {
    const f: Finding = { ...g, certainty: g.certainty ?? (g.severity === 'unknown' || g.severity === 'notChecked' ? 'open' : 'decided') }
    const n = (keys.get(f.key) ?? 0) + 1
    keys.set(f.key, n)
    // the texts said for this finding since the one before (FindingWords.heard)
    const said = w.heard?.take()
    if (n === 1) { firstOf.set(f.key, f); out.push(f); orderOf.set(f, order); if (said) w.heard!.by.set(f.key, said); return }
    // told apart by a count: both are findings by their place in the check's list
    firstOf.get(f.key)!.byPlace = true
    const counted: Finding = { ...f, key: `${f.key}#${n}`, byPlace: true }
    if (said) w.heard!.by.set(counted.key, said)
    out.push(counted)
    orderOf.set(counted, order)
  }
  /** A key dimension's place in the order: its number ("K2" before "K10") */
  const dimOrder = (n: number): string[] => [`K${n}`]

  // the statics and the stability (one simulation: store/useStaticStore staticSimulation)
  const sim = sources.statics
  if (sim === undefined) pending.push('statics', 'stability')
  else if (sim) {
    const placed = new Set<string>()
    for (const p of problemPlaces(sim)) {
      const r = sim.results.get(p.id)
      placed.add(p.id)
      const severity: Severity = p.kind === 'critical' || p.kind === 'unsupported' || p.kind === 'pathBroken' ? 'critical'
        : p.kind === 'jointAir' || p.kind === 'contact' ? 'warning' : p.kind === 'notChecked' ? 'notChecked' : 'unknown'
      const word = t(`sim.level.place.${p.kind}`)
      const more = p.kind === 'critical' && r ? ` · ${t('findings.text.utilisation', { u: shownPercent(r.uMax, r.gammaM) })}`
        : p.kind === 'notChecked' && r ? ` · ${notCheckedText(r, t)}` : ''
      // a result the statics itself doubts (BoardStatic.unsure) keeps its severity and says the doubt beside it
      const certainty: Certainty = p.kind === 'notChecked' ? 'open' : p.kind === 'unsure' || r?.unsure?.length ? 'unsure' : 'decided'
      add({ key: `statics:${p.id}`, kind: 'statics', severity, certainty, partIds: [p.id], text: `${w.part(p.id)}: ${word}${more}`, ...(p.kind === 'critical' && r ? { value: shownPercent(r.uMax, r.gammaM) } : {}), detail: { view: 'statics', boardId: p.id } })
    }
    for (const r of sim.results.values()) {
      if (r.status !== 'warning' || placed.has(r.boardId)) continue
      add({ key: `statics:${r.boardId}`, kind: 'statics', severity: 'warning', certainty: r.unsure?.length ? 'unsure' : 'decided', partIds: [r.boardId],
        text: `${w.part(r.boardId)}: ${t('findings.text.warningRated', { u: shownPercent(r.uMax, r.gammaM) })}`, value: shownPercent(r.uMax, r.gammaM), detail: { view: 'statics', boardId: r.boardId } })
    }
    // parts that carry nothing (decision 0220): what lies on one, for the record or — carried by nothing else — beside its
    // "unsupported"; and the guess where an unmarked facing is counted as a support
    for (const n of idleNotes(sim)) add({ key: `statics:onIdle:${n.partId}`, kind: 'statics', severity: n.carried ? 'info' : 'warning', partIds: [n.partId, ...n.on], text: idleNoteText(n, t, w.part), detail: { view: 'statics', boardId: n.partId } })
    for (const g of facingGuesses(activeAssemblies(project).flatMap((a) => a.boards), sim)) add({ key: `statics:facing:${g.partId}`, kind: 'statics', severity: 'unknown', partIds: [g.partId, ...g.carries], text: facingGuessText(g, t, w.part), detail: { view: 'card' } })
    const lostKg = (sim.balance.droppedN + sim.balance.stuckN) / 9.81
    if (lostKg > 0.5) {
      add({ key: 'statics:balance', kind: 'statics', severity: 'unknown', certainty: 'unsure', partIds: [],
        text: t('sim.balanceShort', { lost: lostKg.toLocaleString(lang, { maximumFractionDigits: 1 }), total: (sim.balance.inN / 9.81).toLocaleString(lang, { maximumFractionDigits: 0 }) }),
        detail: { view: 'stability' } })
    }
    for (const piece of sim.stability.pieces) {
      const name = pieceName(piece.ids, w.part)
      const dirs = (status: string): string => piece.directions.filter((d) => d.status === status).map((d) => t(`sim.stability.dir.${d.dir}`)).join(', ')
      const key = `stability:${piece.ids.join(',')}`
      // a piece with parts the check cannot rate: what it says about tipping is in doubt
      const certainty: Certainty = piece.uncertain.length ? 'unsure' : 'decided'
      if (piece.alone === 'tips' || piece.directions.some((d) => d.status === 'tips')) {
        add({ key, kind: 'stability', severity: 'critical', certainty, partIds: piece.ids, text: t('findings.text.tips', { piece: name, dirs: dirs('tips') || t('findings.text.alone') }), detail: { view: 'stability' } })
      } else if (piece.directions.some((d) => d.status === 'marginal')) {
        add({ key, kind: 'stability', severity: 'warning', certainty, partIds: piece.ids, text: t('findings.text.marginal', { piece: name, dirs: dirs('marginal') }), detail: { view: 'stability' } })
      } else if (piece.alone === 'held' || piece.directions.some((d) => d.status === 'held' || d.status === 'uncertain') || piece.uncertain.length) {
        add({ key, kind: 'stability', severity: 'unknown', partIds: piece.ids, text: t('findings.text.stabilityUnknown', { piece: name }), detail: { view: 'stability' } })
      }
      const open = piece.racking.filter((r) => r.status === 'notChecked')
      if (open.length) {
        add({ key: `racking:${piece.ids.join(',')}`, kind: 'stability', severity: 'notChecked', partIds: piece.ids,
          text: t('findings.text.racking', { piece: name, planes: open.map((r) => t(`sim.stability.racking.${r.plane}`)).join(', ') }), detail: { view: 'stability' } })
      }
    }
  }

  // collisions, and the overlaps whose groove is not known: neither a collision nor clear (decision 0100)
  for (const c of projectCollisions(project)) {
    add({ key: `collision:${[c.boardIdA, c.boardIdB].sort().join(':')}`, kind: 'collision', severity: 'critical', partIds: [c.boardIdA, c.boardIdB],
      text: t('layout.hud.collisionPair', { a: w.part(c.boardIdA), b: w.part(c.boardIdB), depth: formatValue(overlapDepth(c.overlapAABB), w.unit, lang) }),
      value: Math.round(overlapDepth(c.overlapAABB) * 10) / 10, detail: { view: 'collision' } })
  }
  for (const u of projectCollisionUnknowns(project)) {
    const other = u.hostId === u.boardIdA ? u.boardIdB : u.boardIdA
    add({ key: `collision?:${u.jointId}`, kind: 'collision', severity: 'unknown', partIds: [u.hostId, other],
      text: t(`layout.hud.unknown_${u.reason}`, { a: w.part(u.hostId), b: w.part(other) }), detail: { view: 'collision' } })
  }

  // the room (spec 07): reference geometry, checked against the parts that count. The report is the model's, the same
  // in both languages: a further zone's name and a cut-out's purpose are said here from the element and the part
  if (project.room) {
    const report = roomReport(project)
    // the room's words with the list's texts and the parts that hold them: an element's and a further zone's name, a
    // cut-out's purpose said by the one rule of the room's words (utils/roomText), in the list's language
    const words = { t, unit: w.unit, lang, part: w.part, room: project.room, tx, board: (id: string) => boardOf.get(id) }
    for (const f of report.findings) {
      const severity: Severity = f.state === 'conflict' ? 'critical' : f.state === 'tolerance' ? 'warning' : 'unknown'
      add({ key: `room:${f.boardId}:${f.elementId}:${f.kind}:${f.zone ?? ''}`, kind: 'room', severity, partIds: [f.boardId], text: roomFindingText(f, words), detail: { view: 'room' } })
    }
    for (const c of report.purposes) {
      const severity: Severity | null = isCutoutUnknown(c) ? 'unknown' : !isCutoutProblem(c) ? null : c.state === 'blocked' ? 'critical' : 'warning'
      if (!severity) continue
      add({ key: `room-cutout:${c.boardId}:${cutoutRef(c.boardId, c.n)}`, kind: 'room', severity, partIds: [c.boardId], text: cutoutCheckText(c, words), detail: { view: 'room' } })
    }
  }

  // the drilling list's notes: what is not drilled, and why (utils/drillings collectDrillings)
  const drillings = sources.drillings
  if (drillings === undefined) pending.push('drilling')
  else if (drillings) {
    // a fitting's name in the list's language, counted once (utils/drillingText pairSayOf)
    const pair = pairSayOf(tx)
    for (const n of drillings.notes) {
      add({ key: `drilling:${n.boardId}:${n.jointId ?? n.hardwareId ?? n.source}:${n.reason}${n.other ? `:${n.other.jointId}` : ''}`, kind: 'drilling', severity: drillingSeverity(n),
        partIds: n.partnerId ? [n.boardId, n.partnerId] : [n.boardId], text: `${w.part(n.boardId)}: ${drillingNoteText(n, t, lang, w.part, pair)}`, detail: { view: 'drillings' } })
    }
  }

  // the bodies of brackets and plates (decision 0377): wider than its face, through another part, on another joint's
  // bracket, or a place the rule cannot read. Its detail is the joint, where the side it sits on is stated
  const partOf = new Map(activeAssemblies(project).flatMap((a) => a.boards.map((b) => [b.id, b] as const)))
  for (const p of fastenerBodyCheck(project).problems) {
    const partIds = [...new Set([p.boardA, p.boardB, ...(p.reason === 'through' || p.reason === 'throughUnknown' ? [p.partId!] : []), ...(p.other ? [p.other.boardA, p.other.boardB] : [])])]
    add({ key: bodyProblemKey(p), kind: 'fastenerBody', severity: BODY_SEVERITY[p.reason], partIds, text: bodyProblemText(p, partOf, t, w.part),
      ...(p.overMm !== undefined ? { value: p.overMm } : {}), detail: { view: 'joint', jointId: p.jointId } })
  }

  // machining and cut-outs that are not built as entered, glue on a face that takes none
  const joints = jointMachining(project)
  for (const board of activeAssemblies(project).flatMap((a) => a.boards)) {
    // a step by its own id (a joint's groove by its joint): its number moves when a step before it goes
    const refs = machiningRefs(board, joints)
    for (const [i, m] of describeMachining(board, joints, t, w.part).entries()) {
      if (m.warn) add({ key: `machining:${board.id}:${refs[i] || m.n}`, kind: 'machining', severity: 'warning', partIds: [board.id], text: `${w.part(board.id)}: M${m.n} ${m.text}`, detail: { view: 'card' } })
    }
    for (const c of cutoutWarnings(board)) {
      const key = c.problem === 'splits' && c.other ? 'splitsWith' : c.problem
      add({ key: `cutout:${board.id}:${cutoutRef(board.id, c.n)}:${c.problem}`, kind: 'cutout', severity: 'warning', partIds: [board.id],
        text: `${w.part(board.id)}: ${t('findings.text.cutout', { n: c.n })} ${t(`cutout.problem.${key}`, { n: c.other })}`, detail: { view: 'card' } })
    }
  }
  for (const g of glueProblems(project)) {
    add({ key: `glue:${g.jointId}:${g.boardId}`, kind: 'glue', severity: 'critical', partIds: [g.boardId, g.partnerId], text: glueProblemText(g, t, w.part), detail: { view: 'card' } })
  }

  // the cut edges of a board that came coated, neither banded nor sealed (decision 0228): a film face's is to look at
  for (const o of openCutEdges(project)) {
    add({ key: `openEdges:${o.boardId}`, kind: 'machining', severity: isOpenEdgeWarning(o) ? 'warning' : 'info', partIds: [o.boardId], text: `${w.part(o.boardId)}: ${openCutEdgesText(o, t)}`, detail: { view: 'card' } })
  }

  // the assembly steps: putting a part in, the reach of a fastener, the build state (each step as built)
  const hasSteps = (project.assemblySteps?.length ?? 0) > 0
  // without planned steps the insertion paths have no order to judge by: the suggested order was asked instead
  // (utils/insertionSuggested). What cannot go in along it is a warning, not a verdict on a plan: there is none yet
  if (!hasSteps) {
    // a caller that did not ask (the first stage of the window's list, a script that runs part of the checks)
    if (sources.suggested === undefined) pending.push('insertion')
    for (const p of sources.suggested ?? []) {
      if (p.state === 'free') continue
      // in the order of their labels and names as the file holds them: the same sentence in both languages
      const by = sortedPartIds(project.assemblies, [...new Set(p.state === 'blocked' ? p.closedBy ?? [] : INSERT_WAYS.flatMap((way) => (p.ways[way].state === 'unknown' ? p.ways[way].by.map((b) => b.id) : [])))])
        .map(w.part).join(', ')
      // blocked along an order the app assumed, not one that was planned: the check says itself that it is a hint (decision 0216)
      add({ key: `insertion:suggested:${p.id}`, kind: 'insertion', severity: p.state === 'blocked' ? 'warning' : 'unknown', ...(p.state === 'blocked' ? { certainty: 'unsure' as const } : {}), partIds: [p.id],
        text: t(p.state === 'blocked' ? 'findings.insertSuggestedBlocked' : 'findings.insertSuggestedUnknown', { part: w.part(p.id), by }), detail: { view: 'card' } })
    }
  }
  const steps = sources.steps
  if (hasSteps && steps === undefined) pending.push('insertion', 'reach', 'buildState')
  else if (hasSteps && steps) {
    for (const p of steps.insertion) {
      if (p.state === 'free') continue
      for (const line of insertionProblemLines([p], p.step, t)) {
        add({ key: `insertion:${p.id}`, kind: 'insertion', severity: p.state === 'blocked' ? 'critical' : 'unknown', partIds: [p.id], text: lineText(line, w.part), step: p.step, detail: { view: 'step', step: p.step } })
      }
    }
    for (const r of steps.reach) {
      // judged for an assumed tool (utils/toolPath: guide values, no rule of a maker): unsure, whatever its severity
      add({ key: `reach:${r.jointId}:${r.fastenerType}:${r.throughId}:${r.blockerId}`, kind: 'reach', severity: r.sameStep ? 'warning' : 'critical', certainty: 'unsure', partIds: [r.throughId, r.blockerId],
        text: t(r.sameStep ? 'montage.reachSameStep' : 'montage.reachBlocked', { fastener: t(`joints.f_${r.fastenerType}`), part: w.part(r.throughId), blocker: w.part(r.blockerId), step: r.blockerStep + 1, count: r.count }),
        value: r.count, step: r.step, detail: { view: 'step', step: r.step } })
    }
    for (const s of steps.states) {
      const at = { step: s.step, detail: { view: 'step' as const, step: s.step } }
      // the step by its id: its place in the order moves when a step is put in before it
      const sid = project.assemblySteps?.[s.step]?.id || String(s.step)
      for (const n of s.needSupport) {
        add({ key: `build:${sid}:support:${n.id}`, kind: 'buildState', severity: 'warning', partIds: [n.id], ...at,
          text: lineText(needSupportLine([n.id], n.until, t), w.part) })
      }
      if (s.pathBroken.length) add({ key: `build:${sid}:path`, kind: 'buildState', severity: 'warning', partIds: s.pathBroken, ...at, text: lineText(pathBrokenLine(s.pathBroken, t), w.part) })
      s.tips.forEach((x) => add({ key: `build:${sid}:tips:${joined(x.ids)}`, kind: 'buildState', severity: 'warning', partIds: x.ids, ...at,
        text: lineText(tipsLine(x.ids, x.dirs, t), w.part) }))
      // a part laid on a part that is not installed yet (decision 0339): the step list marks its step, so the list says it
      for (const r of s.restsOnMissing ?? []) {
        add({ key: `build:${sid}:restsOn:${r.id}`, kind: 'buildState', severity: 'warning', partIds: [r.id, ...r.on], ...at, text: lineText(restsOnMissingLine([r.id], r.on, r.until, t), w.part) })
      }
      s.held.forEach((ids) => add({ key: `build:${sid}:held:${joined(ids)}`, kind: 'buildState', severity: 'unknown', partIds: ids, ...at, text: lineText(heldLine(ids, t), w.part) }))
      if (s.notChecked.length) add({ key: `build:${sid}:notChecked`, kind: 'buildState', severity: 'notChecked', partIds: s.notChecked, ...at, text: lineText(notCheckedLine(s.notChecked, t), w.part) })
    }
  }

  // key dimensions (decision 0102): out of its limits, not checked (with the reason), to mark
  const keyChecks = keyDimensionChecks(project)
  for (const c of keyChecks) {
    const severity: Severity | null = c.state === 'out' ? 'critical' : c.state === 'unknown' ? 'unknown' : c.state === 'mark' ? 'info' : null
    if (severity) add({ key: `keyDimension:${c.dim.id}`, kind: 'keyDimension', severity, partIds: [c.dim.a.boardId, c.dim.b.boardId], text: keyDimensionLine(c, t, tx, w.part), detail: { view: 'keyDimensions' } }, dimOrder(c.n))
  }

  // compensation (decision 0153): a key dimension whose compensating part is missing, does not count, is not marked,
  // takes up another direction or less than the model is off is to look at; one that takes the deviation up is for the
  // record, beside the key dimension that is out of its limits
  for (const n of compensationNotes(project, keyChecks)) {
    const severity: Severity | null = isCompensationWarning(n) ? 'warning' : n.state === 'within' ? 'info' : null
    if (severity) add({ key: `compensation:${n.check.dim.id}`, kind: 'compensation', severity, partIds: [n.partId], text: compensationNoteText(n, t, lang, w.part, tx), detail: { view: 'keyDimensions' } }, dimOrder(n.check.n))
  }

  // tolerance chains (decision 0226): a key dimension whose chain, worst case, lies outside its limits with nothing to
  // take it up is to look at; one the measured sizes put outside its limits is out, as the key dimension itself would be
  for (const c of toleranceChains(project, keyChecks)) {
    if (!isChainProblem(c)) continue
    add({ key: `chain:${c.check.dim.id}`, kind: c.state === 'forecastOut' ? 'keyDimension' : 'compensation', severity: c.state === 'forecastOut' ? 'critical' : 'warning', partIds: c.parts,
      text: `K${c.check.n} ${keyDimName(c.check, tx)}: ${chainText(c, t, lang, w.part)}`, detail: { view: 'keyDimensions' } }, dimOrder(c.check.n))
  }

  // a piece of several plates (decision 0223): a leg whose main plate is not usable, plates apart, turned or of two materials
  pieceProblemTexts(pieces(activeAssemblies(project).flatMap((a) => a.boards)), t, w.part).forEach((x) =>
    add({ key: `piece:${joined(x.partIds)}`, kind: 'statics', severity: 'warning', partIds: x.partIds, text: x.text, detail: { view: 'card' } }))

  // values of the model that are estimated (decision 0364): the assistant filled them in and no person has confirmed
  // them. The check that reads one says so — here the statics, for a weight and for the gap a hardware item bridges;
  // the installation check says it of its requirements, below
  for (const v of estimatedValues(project)) {
    if (!v.counts || v.kind === 'installation') continue
    // where the value comes from, as its part or hardware item holds it (a citation: a quote, said as the resolver says
    // one), at the place the one table names (utils/estimatedValues ESTIMATED_SOURCE)
    const board = v.kind === 'weight' ? boardOf.get(v.id) : undefined
    const item = v.kind === 'hardware' ? hardwareById(v.id, project.customHardware) : undefined
    const at = ESTIMATED_SOURCE[v.kind]
    const source = board ? say('board', board, at.path) : item ? say('hardware', item, at.path) : ''
    const from = source ? t('findings.text.estimatedFrom', { source }) : t('findings.text.estimatedNoSource')
    if (v.kind === 'weight') {
      add({ key: `statics:weightEstimated:${v.id}`, kind: 'statics', severity: 'warning', certainty: 'unsure', partIds: [v.id],
        text: `${w.part(v.id)}: ${t('findings.text.weightEstimated', { kg: board?.weightKg ?? '?' })} ${from}`, detail: { view: 'card' } })
    } else if (v.bridges) {
      const carriers = activeAssemblies(project).flatMap((a) => a.boards).filter((b) => b.hardware?.some((h) => h.hardwareId === v.id)).map((b) => b.id)
      add({ key: `statics:hardwareEstimated:${v.id}`, kind: 'statics', severity: 'warning', certainty: 'unsure', partIds: carriers,
        text: `${t('findings.text.hardwareEstimated', { name: item ? saidPair(tx, item) : v.id })} ${from}`, detail: carriers.length ? { view: 'statics', boardId: carriers[0] } : { view: 'stability' } })
    }
  }

  // an appliance's installation requirements against the furniture around it (decision 0137)
  for (const c of installationChecks(project)) {
    // the requirements' source and the zones' names are texts of the appliance's part, said in the list's language
    const appliance = boardOf.get(c.boardId)
    const from = appliance ? { tx, board: appliance } : undefined
    // requirements that are estimated: every result below is a result against values nobody has confirmed (decision 0364)
    const estimated = installationEstimatedText(c, t, from)
    if (estimated) add({ key: `installation:estimated:${c.boardId}`, kind: 'installation', severity: 'warning', certainty: 'unsure', partIds: [c.boardId], text: `${w.part(c.boardId)}: ${estimated}`, detail: { view: 'card' } })
    const { out: notMet, unknown } = installationLines(c, w, from)
    if (notMet.length) add({ key: `installation:${c.boardId}`, kind: 'installation', severity: 'critical', partIds: [c.boardId], text: `${w.part(c.boardId)}: ${notMet.join('; ')}`, detail: { view: 'card' } })
    if (unknown.length) add({ key: `installation?:${c.boardId}`, kind: 'installation', severity: 'unknown', partIds: [c.boardId], text: `${w.part(c.boardId)}: ${unknown.join('; ')}`, detail: { view: 'card' } })
    // a fixing side with a part to fix into and no joint (decision 0229): the fixing is in no list, step or drilling yet
    const open = unjoinedFixings(c)
    if (open.length) add({ key: `installation:joint:${c.boardId}`, kind: 'installation', severity: 'warning', partIds: [c.boardId, ...open.map((f) => f.partId!)],
      text: `${w.part(c.boardId)}: ${open.map((f) => t('install.fixingNoJoint', { side: t(`install.side.${f.side}`), part: w.part(f.partId!) })).join('; ')}`, detail: { view: 'card' } })
  }

  // same function, same material (decision 0152): a group whose parts differ without a reason is to look at; a group
  // whose differing parts all give their reason is accepted and no finding. Parts without a role are not compared: said
  const same = sameMaterialFindings(project)
  const materialName = (id: string): string => { const m = getMaterialById(id, project.customMaterials); return m ? saidPair(tx, m) : id }
  for (const f of openFindings(same)) {
    add({ key: `sameMaterial:${f.kind}:${f.role}:${[...f.group].sort().join(',')}`, kind: 'sameMaterial', severity: 'warning', partIds: f.differ.map((d) => d.id),
      text: sameMaterialText(f, t, w.part, materialName), detail: { view: 'sameMaterial' } })
  }
  if (same.noRole > 0) add({ key: 'sameMaterial:noRole', kind: 'sameMaterial', severity: 'info', partIds: [], text: t('modelling.same.noRole', { count: same.noRole }), detail: { view: 'sameMaterial' } })

  // the design entries not OK yet (only with an entries file beside the project): added last (withDesignFindings)
  absent.push('design')

  // the release for cutting (decision 0080): a draft is for the record, a release that no longer holds a warning
  const mark = releaseMarkOf(project, t, lang)
  if (mark.state === 'draft') add({ key: 'release', kind: 'release', severity: 'info', partIds: [], text: mark.title, detail: { view: 'release' } })
  else if (mark.state === 'void') add({ key: 'release', kind: 'release', severity: 'warning', partIds: [], text: mark.line, detail: { view: 'release' } })

  // the cross-checks of the outputs (utils/outputCrossCheck, read by components/findings/crossCheckSource): a difference
  // between two outputs is critical, because one of them is wrong
  if (sources.crossChecks === undefined) pending.push('crossCheck')
  else if (sources.crossChecks === null) absent.push('crossCheck')
  else {
    for (const c of sources.crossChecks) {
      if (c.state === 'ok') continue
      // the texts its sentence names, said again through the list's resolver so that a print counts them (E86)
      if (c.said?.length) sayEach(tx, c.said)
      add({ key: `crossCheck:${c.key}`, kind: 'crossCheck', severity: c.state === 'differs' ? 'critical' : 'unknown', partIds: c.partIds, text: c.text, detail: { view: 'crossChecks' } })
    }
  }

  out.sort((a, b) => byRank(a, b) || byOrder(orderOf.get(a) ?? [], orderOf.get(b) ?? []) || byWords(a.key, b.key))
  return withDesignFindings({ findings: out, pending, absent }, sources.design, w)
}

/** How many of each severity */
export function findingCounts(list: readonly Finding[]): Record<Severity, number> {
  const counts = Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as Record<Severity, number>
  for (const f of list) counts[f.severity]++
  return counts
}

export interface FindingFilter {
  /** Only findings this sure */
  certainties?: readonly Certainty[]
  kinds?: readonly FindingKind[]
  severities?: readonly Severity[]
  /** Only findings the person stands so with (a finding without a state is open) */
  states?: readonly FindingState[]
  /** Only findings about this part */
  partId?: string | null
}

/** The findings a filter lets through; an empty or missing list of kinds, severities or states lets all through */
export function filterFindings(list: readonly Finding[], f: FindingFilter): Finding[] {
  const kinds = f.kinds?.length ? new Set(f.kinds) : null
  const severities = f.severities?.length ? new Set(f.severities) : null
  const states = f.states?.length ? new Set(f.states) : null
  const certainties = f.certainties?.length ? new Set(f.certainties) : null
  return list.filter((x) => (!certainties || certainties.has(x.certainty)) && (!kinds || kinds.has(x.kind)) && (!severities || severities.has(x.severity)) && (!states || states.has(x.state ?? 'open')) && (!f.partId || x.partIds.includes(f.partId)))
}

/**
 * The number a finding is about, as it is said beside the part (decision 0216): the utilisation in percent, the depth
 * of an overlap in the project's unit, the pieces out of reach, the millimetres a bracket is larger than its face. Undefined for a finding without a number.
 */
export function findingValueText(f: Pick<Finding, 'kind' | 'value'>, w: Pick<FindingWords, 't' | 'lang' | 'unit'>): string | undefined {
  if (f.value === undefined) return undefined
  if (f.kind === 'statics') return w.t('findings.value.utilisation', { u: f.value })
  if (f.kind === 'collision') return w.t('findings.value.overlap', { depth: formatValue(f.value, w.unit, w.lang) })
  if (f.kind === 'reach') return w.t('findings.value.pieces', { count: f.value })
  if (f.kind === 'fastenerBody') return w.t('findings.value.over', { mm: f.value.toLocaleString(w.lang, { maximumFractionDigits: 1 }) })
  return undefined
}

/** The findings about one part (the properties card's way back to the list) */
export const findingsOf = (list: readonly Finding[], partId: string): Finding[] => list.filter((f) => f.partIds.includes(partId))

/**
 * The list as a page to print, grouped as the window's list is (utils/findingGroups, decision 0334) with every check
 * and every part unfolded: a heading per check with how many findings of each severity it has, a heading per part that
 * has several findings of the check, and each finding with its severity in the print colour of its state
 * (utils/stateColors), its parts by number and name, its step and its whole sentence; what was not worked out or is
 * not there; the limits. A check that has findings and is not worked out says so in its heading; one without a finding
 * has no heading that could read as a result, and is named at the foot. Every text escaped.
 */
export function findingsPrintHtml(projectName: string, list: FindingList, shown: readonly Finding[], w: FindingWords): string {
  const { t } = w
  const e = (v: string): string => escapeHtml(v)
  // where the person stands with it, for a list handed in with that laid over it: accepted by an entry, with the
  // entry and its reason, or no longer the finding an entry accepted. The workshop document hands its findings in
  // without it (utils/findingsDocument findingsHtml)
  const noteHtml = (f: Finding): string => {
    const by = f.acceptance ?? f.changed
    if (!by) return ''
    const word = f.acceptance ? t('findings.accept.by', { entry: by.entryId }) : t('findings.accept.changed', { entry: by.entryId })
    return `<br><i data-state="${f.state ?? 'open'}">${e(word)}: ${e(by.reason)}</i>`
  }
  // how sure, where the check says it is unsure: beside how bad, never in its place
  const unsure = (f: Finding): string => (f.certainty === 'unsure' ? ` <span data-certainty="unsure" style="font-weight:normal;color:#444">(${e(t('findings.certainty.unsure'))})</span>` : '')
  const row = (f: Finding): string => `<tr data-severity="${f.severity}"><td style="color:${STATE_COLORS[SEVERITY_STATE[f.severity]].print};font-weight:bold">${e(t(`findings.severity.${f.severity}`))}${unsure(f)}</td>`
    + `<td>${e(f.partIds.length ? f.partIds.map(w.part).join(', ') : t('findings.wholeModel'))}</td>`
    + `<td>${f.step !== undefined ? e(t('findings.step', { n: f.step + 1 })) : ''}</td><td>${e(f.text)}${noteHtml(f)}</td></tr>`
  const counted = (counts: Record<Severity, number>): string => SEVERITIES.filter((s) => counts[s] > 0).map((s) => `${counts[s]} ${t(`findings.severity.${s}`)}`).join(', ')
  // by check, worst check first; a part with several findings of a check under a heading of its own (no id in the page)
  const rows = groupFindings(shown, list.pending).filter((g) => g.findings.length > 0).map((g) =>
    `<tr data-check="${g.kind}"><th colspan="4">${e(`${t(`findings.kind.${g.kind}`)} – ${counted(g.counts)}${g.pending ? ` – ${t('findings.group.pending')}` : ''}`)}</th></tr>`
    + g.children.map((c) => (c.type === 'finding' ? row(c.finding)
      : `<tr data-part-group><th colspan="4" class="part">${e(`${w.part(c.partId)} – ${t('findings.count', { count: c.findings.length })}`)}</th></tr>${c.findings.map(row).join('')}`)).join('')).join('')
  const notes = [
    ...(list.pending.length ? [t('findings.pending', { kinds: list.pending.map((k) => t(`findings.kind.${k}`)).join(', ') })] : []),
    ...(list.absent.length ? [t('findings.absent', { kinds: list.absent.map((k) => t(`findings.kind.${k}`)).join(', ') })] : []),
    t('findings.limits')
  ]
  // a print's resolver (utils/textMarks printTextsOf) said the texts of its findings and its parts: the language they
  // are in and what it printed in the other language or with "†", under the title; what "†" means, at the foot. Read
  // after the rows, which say the last of them
  const tally = w.tx && isPrintTexts(w.tx) ? w.tx.tally() : null
  const head = tally ? printTextsLine(tally, t) : null
  const foot = tally ? printTextsFoot(tally, t) : null
  return `<!doctype html><html><head><meta charset="utf-8"><title>${e(t('findings.printTitle', { project: projectName }))}</title>
<style>body{font:11px sans-serif;color:#111;margin:16mm}h1{font-size:16px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ccc;padding:3px 5px;text-align:left;vertical-align:top}th{background:#f3f4f6}tr[data-check] th{background:#e5e7eb;font-size:12px;padding-top:7px}th.part{background:#fafafa;padding-left:14px}tr{break-inside:avoid}p{color:#444}</style>
</head><body><h1>${e(t('findings.printTitle', { project: projectName }))}</h1>
${head ? `<p data-texts="${tally!.lang}">${e(head)}</p>\n` : ''}<p>${e(t('findings.shownOf', { shown: shown.length, total: list.findings.length }))}</p>
<table><thead><tr><th>${e(t('findings.severityLabel'))}</th><th></th><th></th><th></th></tr></thead><tbody>${rows}</tbody></table>
${notes.map((n) => `<p>${e(n)}</p>`).join('')}${foot ? `\n<p data-texts-foot>${e(foot)}</p>` : ''}
</body></html>`
}
