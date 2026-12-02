import { BOARD_ROLES, MACHINING_KINDS, type BoardRole, type JointType, type MachiningKind, type Project, type Translations } from '../types/furniture'
import { checkTranslations, type TextOwner } from '../utils/texts'
import { DESIGN_FORMAT, DESIGN_VERSION } from '../../../shared/designFile'
import { attachmentFileName, isAttachmentHash, isAttachmentType } from '../../../shared/bundle'
import type { FindingsNow } from '../utils/findingStates'
import { modelIndex, resolveLink, fingerprint, fingerprints } from './designRefs'

/*
 * The design module's entries (specs 06 and 09; decisions 0070, 0071): decisions, requirements, open
 * questions, findings, measurements and sources, kept beside the project file in their own file
 * (src/shared/designFile.ts). An entry points into the model by id — a part, a joint, a cutout, a room
 * element, a field of a part, and a finding of the checks by its key — and copies no values: what it shows of the
 * model it reads from the model.
 * What it keeps of the model is a fingerprint per aspect (designRefs.ts), which tells that something changed
 * but holds no number. This file: the types, the check of a file, and the actions the window and
 * scripts/edit-design.mjs apply, one rule each. Nothing here uses React, the DOM or Node.
 */

export const ENTRY_KINDS = ['decision', 'requirement', 'question', 'finding', 'measurement', 'source'] as const
export type EntryKind = (typeof ENTRY_KINDS)[number]
/** The decision status, apart from the check result and the evidence (spec 06): proposed, decided, entered in
 *  the model, superseded. A superseded entry stays in the file and in view, and is never used. */
export const ENTRY_STATUSES = ['proposed', 'decided', 'inModel', 'superseded'] as const
export type EntryStatus = (typeof ENTRY_STATUSES)[number]
/** How what an entry says is known (spec 09), apart from its status */
export const HOW_KNOWN = ['measured', 'readOff', 'computed', 'assumed', 'decided', 'open'] as const
export type HowKnown = (typeof HOW_KNOWN)[number]
/** Who said or did it: a person, an AI, or a tool. An AI's view is never a person's. */
export const AGENTS = ['person', 'ai', 'tool'] as const
export type Agent = (typeof AGENTS)[number]
/** Through which door a write came: the window, or a script (scripts/edit-design.mjs). Set by the code path that
 *  writes, never by the caller (decision 0194); missing in a file written before: not known, never "window" */
export const VIAS = ['window', 'script'] as const
export type Via = (typeof VIAS)[number]
export const SOURCE_KINDS = ['model', 'decisionLog', 'review', 'expert', 'manufacturer', 'site', 'other'] as const
export type SourceKind = (typeof SOURCE_KINDS)[number]
/** What in the model an entry can point at, by its id; a step (Project.assemblySteps) makes its criterion be checked as
 *  built after that step (designChecks.ts); a finding is one of the list of findings, by its key (utils/findings
 *  Finding.key): a decision in force that gives its reason and points at a finding accepts it (acceptedFindings) */
export const LINK_KINDS = ['part', 'joint', 'cutout', 'roomElement', 'step', 'finding'] as const
export type LinkKind = (typeof LINK_KINDS)[number]
/** A field of a part an entry reads (designRefs.ts linkValue); x, y, z: its position */
export const PART_FIELDS = ['width', 'height', 'depth', 'thickness', 'material', 'role', 'grain', 'x', 'y', 'z'] as const
export type PartField = (typeof PART_FIELDS)[number]
/** Typed relations between entries; 'supersedes' only through the action supersede */
export const RELATION_KINDS = ['concerns', 'reads', 'dependsOn', 'raises', 'supersedes'] as const
export type RelationKind = (typeof RELATION_KINDS)[number]
/** The criteria the app can evaluate against the model (designChecks.ts evaluateCheck); `stands`: the part is carried
 *  without a temporary support, in the finished piece or, with a step, as built after that step (utils/buildStates) */
export const CHECK_KINDS = ['dimension', 'jointType', 'machining', 'role', 'stands'] as const
export type CheckKind = (typeof CHECK_KINDS)[number]
export const DIMENSION_FIELDS = ['width', 'height', 'depth', 'thickness'] as const
export type DimensionField = (typeof DIMENSION_FIELDS)[number]
/** The competence groups whose view a check or finding asks for (spec 09 part 5) */
export const COMPETENCE_GROUPS = ['geometry', 'carpentry', 'statics', 'installation', 'manufacturer', 'design', 'use', 'ordering'] as const
export type CompetenceGroup = (typeof COMPETENCE_GROUPS)[number]
/** The edges a machining criterion can name */
export const EDGES = ['e1', 'e2', 'e3', 'e4'] as const
/** Every joint type of the model; a Record, so the typecheck names one that is missing */
const JOINT_TYPE_SET: Record<JointType, true> = {
  butt: true, miter: true, dado: true, rabbet: true, dowel: true, biscuit: true, screw: true, pocket_screw: true,
  dovetail: true, lap: true, glued: true, bed: true, loose: true
}
/** The joint types a criterion "joint of this type" can name */
export const JOINT_TYPES = Object.keys(JOINT_TYPE_SET) as JointType[]

export interface DesignProvenance {
  /** Where it comes from or is recorded, one line (a measuring sheet, a maker's data sheet, a conversation, the note
   *  that holds the person's wording) */
  source?: string
  sourceKind?: SourceKind
  /** The state it was read from: a file's hash, a document's version, a date */
  version?: string
  by?: string
  agent?: Agent
  /** YYYY-MM-DD, or a full ISO time */
  at?: string
  /** the door the entry was written through, set by the app */
  via?: Via
}

export interface DesignVariant {
  text: string
  rejected?: boolean
  reason?: string
}

/**
 * A pointer into the model by id. With `field` (a part only) the entry reads that value, live; without it the
 * entry concerns the whole object. `seen`: a fingerprint per aspect of the object as it was when the entry was
 * written or last checked — no values (designRefs.ts). A link whose object is gone stays, and is reported.
 * For a finding, `id` is its key and `seen.self` its mark (utils/findingStates findingMark): the finding as it was.
 */
export interface DesignLink {
  kind: LinkKind
  id: string
  field?: PartField
  seen?: Record<string, string>
}

export interface DesignRelation {
  kind: RelationKind
  /** The id of another entry */
  to: string
}

/** A criterion the app evaluates on every part the entry points at: met, not met or unknown */
export type DesignCheck =
  | { kind: 'dimension'; field: DimensionField; min?: number; max?: number }
  | { kind: 'jointType'; type: JointType }
  | { kind: 'machining'; machining: MachiningKind; face?: 'min' | 'max'; edge?: (typeof EDGES)[number] }
  | { kind: 'role'; role: BoardRole }
  | { kind: 'stands' }

/**
 * A file the entry rests on (decision 0355): a data sheet, a photo. The entry names it by the SHA-256 of its bytes and
 * its media type; the file itself is attachments/<hash>.<ext> in the project's folder and in its bundle
 * (src/shared/bundle.ts attachmentFileName). No value of the model, and nothing of the file but what tells it.
 */
export interface DesignAttachment {
  /** sha256 (hex) of the file's bytes */
  hash: string
  /** its media type, one of src/shared/bundle.ts ATTACHMENT_TYPES */
  type: string
  /** the name it was added under, to show it and to save it again */
  name?: string
}

/**
 * A result read from the web that the entry rests on (spec 11 part 5, decision 0363): its address, its title, the day
 * it was read and the passage. The page itself is never stored: only this. Written by the assistant's tool for a
 * source it was shown in the conversation (assistant/sources.ts), or by a script; the window shows it and changes
 * nothing of it.
 */
export interface DesignWebSource {
  /** the address, http or https */
  url: string
  title?: string
  /** when it was read: YYYY-MM-DD, or a full ISO time */
  readAt?: string
  /** the passage the entry rests on, as it was read */
  passage?: string
}

export interface DesignStamp {
  at?: string
  by?: string
  agent?: Agent
  /** the door the write came through, set by the app */
  via?: Via
}

/** A stamp bound to what the entry said and how it stood then: `seen` is entryStanding's fingerprint, no value */
export interface DesignDoorStamp extends DesignStamp {
  seen?: string
}

export interface DesignHistoryRecord extends DesignStamp {
  status: EntryStatus
  reason?: string
}

export interface DesignEntry {
  /** Fixed and never used again for another entry ("E7"; lastEntryNo keeps the highest number given, freeEntryNos the
   *  numbers below it that never were) */
  id: string
  kind: EntryKind
  statement: string
  /** Why it is so, in words about the piece (decision 0192): apart from what it says, and from who said it */
  reason?: string
  /** The person's own words. Where they are recorded is the provenance's `source`, not part of the wording */
  wording?: string
  /** The date of the wording or decision, YYYY-MM-DD */
  date?: string
  status: EntryStatus
  known?: HowKnown
  variants?: DesignVariant[]
  provenance?: DesignProvenance
  links?: DesignLink[]
  relations?: DesignRelation[]
  check?: DesignCheck
  /** Last confirmed against the model (the action confirm): when, by whom */
  checked?: DesignStamp
  /** Through which door the entry came as it stands (decision 0194): the last write that changed what it says or how it
   *  stands. Set by the app; it holds only while the entry still is what `seen` names */
  entered?: DesignDoorStamp
  /** A person confirmed the entry in the window as it stood (the action confirmInWindow); it holds only while the
   *  entry still is what `seen` names. Not "checked against the model": that is `checked` */
  confirmedInWindow?: DesignDoorStamp
  /** Marked to be looked at again, with the reason (a person or a script) */
  toCheck?: string
  groups?: CompetenceGroup[]
  /** The files it rests on (the actions attach and detach): named here, kept in the project's folder */
  attachments?: DesignAttachment[]
  /** The result from the web it rests on: address, title, day read and passage, never the page (decision 0363) */
  web?: DesignWebSource
  /** Every status it had, oldest first */
  history?: DesignHistoryRecord[]
  /** Its texts in the other language (types Translations, decision 0418; utils/texts TEXT_PATHS.entry): not part of what
   *  it says (entryStanding does not read them); the entries' actions for them are the design module's */
  translations?: Translations
}

/** A set of entries released together (spec 09 part 7) */
export interface DesignBundle {
  id: string
  title: string
  entries: string[]
  released?: DesignStamp
  /** Its title in the other language (types Translations, decision 0418) */
  translations?: Translations
}

export interface DesignFile {
  format: typeof DESIGN_FORMAT
  version: number
  /** The project the entries were written for (copies share it: a hint, not an identity) */
  project?: { id: string }
  /** The highest entry number given ("E7" → 7): a new entry takes the next one */
  lastEntryNo?: number
  /**
   * The numbers below lastEntryNo that were never given: passed over when an entry was written with a higher number of
   * its own (a log brought in with its numbers). Ranges [from, to], both ends in, ascending. An entry may take one of
   * them by naming it (decision 0235). Missing: none — every number up to lastEntryNo counts as given, also one no
   * entry of the file has any more.
   */
  freeEntryNos?: [number, number][]
  entries: DesignEntry[]
  bundles?: DesignBundle[]
}

export function emptyDesign(projectId: string): DesignFile {
  return { format: DESIGN_FORMAT, version: DESIGN_VERSION, project: { id: projectId }, entries: [] }
}

// ── Reading a file ──────────────────────────────────────────────────────────────

/** Why a file cannot be used as it is; said in words by designText.ts problemText. Nothing is repaired. */
export interface DesignProblem {
  code: 'notJson' | 'notObject' | 'format' | 'version' | 'list' | 'missing' | 'value' | 'duplicate' | 'empty' | 'range'
  /** Where: "Datei", "E3", "E3.links[1]" */
  where: string
  field?: string
  value?: string
}

export interface DesignReading {
  /** The file as it is, when it has no problem (unknown fields kept); else null */
  design: DesignFile | null
  problems: DesignProblem[]
  /** Fields this build does not know: kept and written back, named once ("E3.colour") */
  unknown: string[]
  /** Written by a newer build (a higher version): shown if it reads, never written */
  newer: boolean
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v: unknown): v is string => typeof v === 'string'
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const ISO = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/
/** A date as YYYY-MM-DD or a full ISO time, and a real one */
export const isDateText = (v: unknown): v is string => isText(v) && ISO.test(v) && !Number.isNaN(Date.parse(v.length === 10 ? `${v}T00:00:00Z` : v))
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v)
const show = (v: unknown): string => {
  const s = typeof v === 'string' ? v : JSON.stringify(v) ?? String(v)
  return s.length > 60 ? `${s.slice(0, 57)}…` : s
}

class Checker {
  problems: DesignProblem[] = []
  unknown: string[] = []
  problem(code: DesignProblem['code'], where: string, field?: string, value?: unknown): void {
    this.problems.push({ code, where, ...(field ? { field } : {}), ...(value !== undefined ? { value: show(value) } : {}) })
  }
  fields(o: Record<string, unknown>, known: readonly string[], where: string): void {
    for (const k of Object.keys(o)) if (!known.includes(k)) this.unknown.push(`${where}.${k}`)
  }
  text(o: Record<string, unknown>, k: string, where: string, required = false): void {
    if (o[k] === undefined) { if (required) this.problem('missing', where, k); return }
    if (!isText(o[k])) this.problem('value', where, k, o[k])
    else if (required && !(o[k] as string).trim()) this.problem('empty', where, k)
  }
  word<T extends string>(o: Record<string, unknown>, k: string, list: readonly T[], where: string, required = false): void {
    if (o[k] === undefined) { if (required) this.problem('missing', where, k); return }
    if (!oneOf(list, o[k])) this.problem('value', where, k, o[k])
  }
  date(o: Record<string, unknown>, k: string, where: string): void {
    if (o[k] !== undefined && !isDateText(o[k])) this.problem('value', where, k, o[k])
  }
  stamp(v: unknown, where: string, door = false): void {
    if (!isObj(v)) { this.problem('value', where, undefined, v); return }
    this.fields(v, door ? ['at', 'by', 'agent', 'via', 'seen'] : ['at', 'by', 'agent', 'via'], where)
    this.date(v, 'at', where)
    this.text(v, 'by', where)
    this.word(v, 'agent', AGENTS, where)
    this.word(v, 'via', VIAS, where)
    if (door) this.text(v, 'seen', where)
  }
  /** The translations of an entry's or a bundle's texts (decision 0418, utils/texts checkTranslations): a record that does
   *  not read is a problem; a language or a path this build does not know, or whose text is gone, is kept and named */
  translations(o: Record<string, unknown>, kind: TextOwner, where: string): void {
    if (o.translations === undefined) return
    const { bad, unknown } = checkTranslations(o.translations, kind, o)
    for (const b of bad) this.problem('value', `${where}.translations`, b.field || undefined, b.value)
    for (const u of unknown) this.unknown.push(`${where}.translations.${u}`)
  }
}

function checkCriterion(c: Checker, v: unknown, where: string): void {
  if (!isObj(v)) { c.problem('value', where, undefined, v); return }
  if (!oneOf(CHECK_KINDS, v.kind)) { c.problem(v.kind === undefined ? 'missing' : 'value', where, 'kind', v.kind); return }
  if (v.kind === 'dimension') {
    c.fields(v, ['kind', 'field', 'min', 'max'], where)
    c.word(v, 'field', DIMENSION_FIELDS, where, true)
    for (const k of ['min', 'max']) if (v[k] !== undefined && !(isNum(v[k]) && (v[k] as number) >= 0)) c.problem('value', where, k, v[k])
    if (v.min === undefined && v.max === undefined) c.problem('missing', where, 'min')
    if (isNum(v.min) && isNum(v.max) && v.min > v.max) c.problem('range', where, 'min', `${v.min} > ${v.max}`)
  } else if (v.kind === 'jointType') {
    c.fields(v, ['kind', 'type'], where)
    c.word(v, 'type', Object.keys(JOINT_TYPE_SET), where, true)
  } else if (v.kind === 'machining') {
    c.fields(v, ['kind', 'machining', 'face', 'edge'], where)
    c.word(v, 'machining', MACHINING_KINDS, where, true)
    c.word(v, 'face', ['min', 'max'], where)
    c.word(v, 'edge', EDGES, where)
  } else if (v.kind === 'stands') {
    c.fields(v, ['kind'], where)
  } else {
    c.fields(v, ['kind', 'role'], where)
    c.word(v, 'role', BOARD_ROLES, where, true)
  }
}

const ENTRY_FIELDS = ['id', 'kind', 'statement', 'reason', 'wording', 'date', 'status', 'known', 'variants', 'provenance', 'links', 'relations',
  'check', 'checked', 'toCheck', 'groups', 'history', 'entered', 'confirmedInWindow', 'attachments', 'web', 'translations'] as const

function checkEntry(c: Checker, e: unknown, i: number): string | null {
  if (!isObj(e)) { c.problem('value', `entries[${i}]`, undefined, e); return null }
  const where = isText(e.id) && e.id.trim() ? e.id : `entries[${i}]`
  if (!isText(e.id) || !e.id.trim()) c.problem('missing', where, 'id')
  c.fields(e, ENTRY_FIELDS, where)
  c.word(e, 'kind', ENTRY_KINDS, where, true)
  c.text(e, 'statement', where, true)
  c.text(e, 'reason', where)
  c.text(e, 'wording', where)
  c.date(e, 'date', where)
  c.word(e, 'status', ENTRY_STATUSES, where, true)
  c.word(e, 'known', HOW_KNOWN, where)
  c.text(e, 'toCheck', where)
  if (e.variants !== undefined) {
    if (!Array.isArray(e.variants)) c.problem('list', where, 'variants')
    else e.variants.forEach((v, j) => {
      const w = `${where}.variants[${j}]`
      if (!isObj(v)) { c.problem('value', w, undefined, v); return }
      c.fields(v, ['text', 'rejected', 'reason'], w)
      c.text(v, 'text', w, true)
      if (v.rejected !== undefined && typeof v.rejected !== 'boolean') c.problem('value', w, 'rejected', v.rejected)
      c.text(v, 'reason', w)
    })
  }
  if (e.provenance !== undefined) {
    const w = `${where}.provenance`
    if (!isObj(e.provenance)) c.problem('value', w, undefined, e.provenance)
    else {
      c.fields(e.provenance, ['source', 'sourceKind', 'version', 'by', 'agent', 'at', 'via'], w)
      c.word(e.provenance, 'via', VIAS, w)
      for (const k of ['source', 'version', 'by']) c.text(e.provenance, k, w)
      c.word(e.provenance, 'sourceKind', SOURCE_KINDS, w)
      c.word(e.provenance, 'agent', AGENTS, w)
      c.date(e.provenance, 'at', w)
    }
  }
  if (e.links !== undefined) {
    if (!Array.isArray(e.links)) c.problem('list', where, 'links')
    else e.links.forEach((l, j) => checkLink(c, l, `${where}.links[${j}]`))
  }
  if (e.relations !== undefined) {
    if (!Array.isArray(e.relations)) c.problem('list', where, 'relations')
    else e.relations.forEach((r, j) => {
      const w = `${where}.relations[${j}]`
      if (!isObj(r)) { c.problem('value', w, undefined, r); return }
      c.fields(r, ['kind', 'to'], w)
      c.word(r, 'kind', RELATION_KINDS, w, true)
      c.text(r, 'to', w, true)
    })
  }
  if (e.check !== undefined) checkCriterion(c, e.check, `${where}.check`)
  if (e.checked !== undefined) c.stamp(e.checked, `${where}.checked`)
  if (e.entered !== undefined) c.stamp(e.entered, `${where}.entered`, true)
  if (e.confirmedInWindow !== undefined) c.stamp(e.confirmedInWindow, `${where}.confirmedInWindow`, true)
  if (e.groups !== undefined) {
    if (!Array.isArray(e.groups)) c.problem('list', where, 'groups')
    else e.groups.forEach((g) => { if (!oneOf(COMPETENCE_GROUPS, g)) c.problem('value', where, 'groups', g) })
  }
  if (e.attachments !== undefined) {
    if (!Array.isArray(e.attachments)) c.problem('list', where, 'attachments')
    else {
      const hashes = new Set<unknown>()
      e.attachments.forEach((a, j) => {
        const w = `${where}.attachments[${j}]`
        checkAttachment(c, a, w)
        // the same file once per entry
        if (isObj(a) && isAttachmentHash(a.hash) && hashes.has(a.hash)) c.problem('value', w, 'hash', a.hash)
        if (isObj(a)) hashes.add(a.hash)
      })
    }
  }
  if (e.web !== undefined) checkWeb(c, e.web, `${where}.web`)
  if (e.history !== undefined) {
    if (!Array.isArray(e.history)) c.problem('list', where, 'history')
    else e.history.forEach((h, j) => {
      const w = `${where}.history[${j}]`
      if (!isObj(h)) { c.problem('value', w, undefined, h); return }
      c.fields(h, ['status', 'at', 'by', 'agent', 'via', 'reason'], w)
      c.word(h, 'via', VIAS, w)
      c.word(h, 'status', ENTRY_STATUSES, w, true)
      c.date(h, 'at', w)
      c.text(h, 'by', w)
      c.word(h, 'agent', AGENTS, w)
      c.text(h, 'reason', w)
    })
  }
  c.translations(e, 'entry', where)
  return isText(e.id) && e.id.trim() ? e.id : null
}

function checkLink(c: Checker, l: unknown, w: string): void {
  if (!isObj(l)) { c.problem('value', w, undefined, l); return }
  c.fields(l, ['kind', 'id', 'field', 'seen'], w)
  c.word(l, 'kind', LINK_KINDS, w, true)
  c.text(l, 'id', w, true)
  if (l.field !== undefined) {
    if (l.kind !== 'part') c.problem('value', w, 'field', l.field)
    else c.word(l, 'field', PART_FIELDS, w)
  }
  if (l.seen !== undefined && !(isObj(l.seen) && Object.values(l.seen).every(isText))) c.problem('value', w, 'seen', l.seen)
}

/** An address a result from the web may have: http or https, nothing else (a script's or a data address is no source) */
export function isWebAddress(v: unknown): v is string {
  if (!isText(v) || /\s/.test(v)) return false
  try {
    const u = new URL(v)
    return u.protocol === 'https:' || u.protocol === 'http:'
  } catch {
    return false
  }
}

/** A result read from the web: an address, and where given a title, the day it was read and the passage */
function checkWeb(c: Checker, v: unknown, w: string): void {
  if (!isObj(v)) { c.problem('value', w, undefined, v); return }
  c.fields(v, ['url', 'title', 'readAt', 'passage'], w)
  if (v.url === undefined) c.problem('missing', w, 'url')
  else if (!isWebAddress(v.url)) c.problem('value', w, 'url', v.url)
  c.text(v, 'title', w)
  c.date(v, 'readAt', w)
  c.text(v, 'passage', w)
}

/** A file an entry rests on: the hash of its bytes and its media type, as attachments/ names it (src/shared/bundle.ts) */
function checkAttachment(c: Checker, a: unknown, w: string): void {
  if (!isObj(a)) { c.problem('value', w, undefined, a); return }
  c.fields(a, ['hash', 'type', 'name'], w)
  if (a.hash === undefined) c.problem('missing', w, 'hash')
  else if (!isAttachmentHash(a.hash)) c.problem('value', w, 'hash', a.hash)
  if (a.type === undefined) c.problem('missing', w, 'type')
  else if (!isAttachmentType(a.type)) c.problem('value', w, 'type', a.type)
  c.text(a, 'name', w)
}

/**
 * Check an entries file as read (JSON already parsed). Nothing is repaired or dropped: a file with a problem
 * is shown with its problems and not written (the window and the script refuse it), so a typo never passes
 * silently and never reads as something else. Unknown fields are kept and named.
 */
export function readDesign(raw: unknown): DesignReading {
  const c = new Checker()
  const out = (newer = false): DesignReading => ({ design: c.problems.length ? null : (raw as DesignFile), problems: c.problems, unknown: c.unknown, newer })
  if (!isObj(raw)) { c.problem('notObject', 'file'); return out() }
  if (raw.format !== DESIGN_FORMAT) { c.problem('format', 'file', 'format', raw.format); return out() }
  if (!isNum(raw.version) || !Number.isInteger(raw.version) || raw.version < 1) { c.problem('version', 'file', 'version', raw.version); return out() }
  const newer = raw.version > DESIGN_VERSION
  c.fields(raw, ['format', 'version', 'project', 'lastEntryNo', 'freeEntryNos', 'entries', 'bundles'], 'file')
  if (raw.project !== undefined) {
    if (!isObj(raw.project) || !isText(raw.project.id)) c.problem('value', 'file', 'project', raw.project)
    else c.fields(raw.project, ['id'], 'file.project')
  }
  if (raw.lastEntryNo !== undefined && !(isNum(raw.lastEntryNo) && Number.isInteger(raw.lastEntryNo) && raw.lastEntryNo >= 0)) {
    c.problem('value', 'file', 'lastEntryNo', raw.lastEntryNo)
  }
  if (raw.freeEntryNos !== undefined) {
    const isNo = (v: unknown): v is number => isNum(v) && Number.isInteger(v) && v >= 1
    const ranges = raw.freeEntryNos
    // ranges [from, to] of whole numbers, each from ≤ to, ascending and apart: anything else is not guessed at
    if (!Array.isArray(ranges) || !ranges.every((r, i) => Array.isArray(r) && r.length === 2 && isNo(r[0]) && isNo(r[1]) && r[0] <= r[1] && (i === 0 || (ranges[i - 1] as number[])[1] < r[0]))) {
      c.problem('value', 'file', 'freeEntryNos', raw.freeEntryNos)
    }
  }
  if (!Array.isArray(raw.entries)) { c.problem('list', 'file', 'entries'); return out(newer) }
  const seen = new Set<string>()
  raw.entries.forEach((e, i) => {
    const id = checkEntry(c, e, i)
    if (id === null) return
    if (seen.has(id)) c.problem('duplicate', id, 'id', id)
    seen.add(id)
  })
  if (raw.bundles !== undefined) {
    if (!Array.isArray(raw.bundles)) c.problem('list', 'file', 'bundles')
    else raw.bundles.forEach((b, i) => {
      const w = isObj(b) && isText(b.id) && b.id ? `bundle ${b.id}` : `bundles[${i}]`
      if (!isObj(b)) { c.problem('value', w, undefined, b); return }
      c.fields(b, ['id', 'title', 'entries', 'released', 'translations'], w)
      c.text(b, 'id', w, true)
      c.text(b, 'title', w, true)
      if (!Array.isArray(b.entries) || !b.entries.every(isText)) c.problem('list', w, 'entries')
      if (b.released !== undefined) c.stamp(b.released, `${w}.released`)
      c.translations(b, 'bundle', w)
    })
  }
  return out(newer)
}

/** readDesign of a file's text: one that is no JSON is a problem, not an exception */
export function readDesignText(content: string): DesignReading {
  let raw: unknown
  try {
    raw = JSON.parse(content)
  } catch (err) {
    return { design: null, problems: [{ code: 'notJson', where: 'file', value: show(err instanceof Error ? err.message : String(err)) }], unknown: [], newer: false }
  }
  return readDesign(raw)
}

// ── The door an entry came through ─────────────────────────────────────────────

/**
 * What an entry says and how it stands, as a fingerprint (designRefs fingerprint: it tells a change and holds no
 * value): kind, statement, reason, wording, date, status, how known, variants, criterion, groups, where it comes
 * from and who wrote it, what it points at, the files it rests on (by hash and type), the result from the web it rests
 * on, its relations, and every record of its history. Not in it: the check
 * against the model (`checked`, the links' fingerprints but a finding's, a mark "to check"), the doors (`via`,
 * `entered`, `confirmedInWindow`) and fields this build does not know.
 */
export function entryStanding(e: DesignEntry): string {
  const { via: _via, ...provenance } = e.provenance ?? {}
  return fingerprint({
    kind: e.kind, statement: e.statement, reason: e.reason, wording: e.wording, date: e.date, status: e.status, known: e.known,
    variants: e.variants, check: e.check, groups: e.groups, provenance,
    // a link to a finding with the finding as it was (its mark): which finding an entry accepts is part of what it
    // says, so taking the mark again for a finding that changed moves the door (a script cannot stretch what a person
    // accepted to another fact unseen). Every other link reads as before
    links: (e.links ?? []).map((l) => (l.kind === 'finding' ? [l.kind, l.id, l.field ?? null, l.seen?.self ?? null] : [l.kind, l.id, l.field ?? null])),
    relations: (e.relations ?? []).map((r) => [r.kind, r.to]),
    history: (e.history ?? []).map(({ via: _v, ...record }) => record),
    // only where the entry names a file: an entry without one reads as it did before the field was there
    attachments: e.attachments?.length ? e.attachments.map((a) => [a.hash, a.type]) : undefined,
    // likewise: only where the entry rests on a result from the web
    web: e.web ? [e.web.url, e.web.title ?? null, e.web.readAt ?? null, e.web.passage ?? null] : undefined
  })
}

/**
 * Through which door an entry came, as it stands (decision 0194), never stored:
 *  - confirmed: a person confirmed it in the window, and it still is what was confirmed;
 *  - window: written in the window, and every change since came through the window;
 *  - script: a script wrote it or changed it, and no person has confirmed it in the window since;
 *  - assistant: the assistant in the window wrote it or changed it (a proposal the person took over, decision 0342),
 *    and no person has confirmed it in the window since;
 *  - unknown: the file does not say — written before the door was recorded, or changed since by something that did
 *    not record it (an older build, a hand). Unknown is never "window".
 */
export type EntryDoor = 'confirmed' | 'window' | 'script' | 'assistant' | 'unknown'
export function entryDoor(e: DesignEntry): EntryDoor {
  const standing = entryStanding(e)
  if (e.confirmedInWindow?.seen === standing) return 'confirmed'
  if (e.entered?.seen === standing) return enteredThrough(e) ?? 'unknown'
  return 'unknown'
}

/**
 * The door the entry's last write came through, as its stamp says, whether or not the entry still is what the stamp
 * names: the window, a script, or the assistant. The assistant writes in the window and is no person: its door is read
 * from the two things the stamp already says, through the window and by an AI (decision 0342) — the file has no word
 * of its own for it. Null where the stamp does not say.
 */
export function enteredThrough(e: Pick<DesignEntry, 'entered'>): 'window' | 'script' | 'assistant' | null {
  const via = e.entered?.via
  if (via === 'script') return 'script'
  if (via === 'window') return e.entered?.agent === 'ai' ? 'assistant' : 'window'
  return null
}

/** Not a person's at the window, and no person has confirmed it there: entered by a script or by the assistant */
export const unconfirmedDoor = (door: EntryDoor): door is 'script' | 'assistant' => door === 'script' || door === 'assistant'

// ── An entry that accepts a finding ────────────────────────────────────────────

/** In force: decided or entered in the model. A superseded entry has the status "superseded" and is never in force */
export const inForce = (e: Pick<DesignEntry, 'status'>): boolean => e.status === 'decided' || e.status === 'inModel'

/**
 * The findings an entry accepts (decision 0233): it is a decision in force that gives its reason, and these are the
 * findings it points at. A proposed entry, one without a reason, one of another kind and a superseded one accept
 * nothing: their link is a pointer, no more. Computed, never stored. Whether an acceptance holds for the finding as it
 * is now is the list's to say (utils/findingStates applyStates): only while the link's mark is the finding's.
 */
export function acceptedFindings(e: DesignEntry): DesignLink[] {
  if (e.kind !== 'decision' || !inForce(e) || !e.reason?.trim()) return []
  return (e.links ?? []).filter((l) => l.kind === 'finding')
}

// ── Without provenance ─────────────────────────────────────────────────────────

/** A stamp without who and when: the name and the time go, the kind of agent stays */
function bareStamp<T extends DesignStamp>(s: T): Omit<T, 'at' | 'by'> {
  const { at: _at, by: _by, ...rest } = s
  return rest
}

/**
 * The entries without their provenance, for a log or a file that may be published (decision 0191). The one rule of
 * what counts as provenance; the decisions log's switch "without provenance" (decisionsLog.ts) and a script that
 * writes an entries file to publish both call it.
 *
 * Left out, wherever it stands: who (`by`), when (`at`, the entry's `date`), the source (`provenance.source`,
 * `sourceKind`, `version`) and the wording (`wording`) — in the entry, in its provenance, in every record of its
 * history, in its `checked`, `entered` and `confirmedInWindow` marks and in a bundle's `released` mark. Left out
 * too are the files the entry rests on (`attachments`, decision 0355): a maker's data sheet is a source, and not the
 * project's to publish. What is published names no file, so none is missing there. Of a result from the web
 * (`web`, decision 0363) the address and the title stay — a source entry keeps its address, spec 11 part 9 — and the
 * day it was read and the passage go: when is provenance, and a maker's words are not the project's to publish.
 *
 * Kept: id, kind, status, statement, reason, how it is known, variants, links with their fingerprints, relations, criterion,
 * groups, a mark "to check", every status of the history with its reason, and the fields this build does not know.
 * Kept too is the kind of agent (`agent`: person, AI, tool): it names nobody, and without it a decision an AI took
 * would read as a person's. Kept as well is the door (`via`): without it an entry a script wrote would no longer say
 * so. A mark stays as a mark: `checked` and `released` stay, without who and when (empty if nothing else is in them),
 * so an entry checked against the model does not read as never checked; `entered` and `confirmedInWindow` stay and
 * are bound to what is left of the entry, so it reads through the same door as before. The result reads as a valid
 * entries file; the file given is not touched.
 */
export function withoutProvenance(design: DesignFile): DesignFile {
  const entries = design.entries.map((entry): DesignEntry => {
    // field by field, so what stays keeps its place in the entry
    const next: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(entry) as [keyof DesignEntry, unknown][]) {
      if (k === 'wording' || k === 'date' || k === 'attachments') continue
      if (k === 'provenance') {
        const { source: _source, sourceKind: _sourceKind, version: _version, ...who } = v as DesignProvenance
        const bare = bareStamp(who)
        if (Object.keys(bare).length) next[k] = bare
      } else if (k === 'web') {
        const { readAt: _readAt, passage: _passage, ...where } = v as DesignWebSource
        next[k] = where
      } else if (k === 'history') next[k] = (v as DesignHistoryRecord[]).map(bareStamp)
      else if (k === 'checked' || k === 'entered' || k === 'confirmedInWindow') next[k] = bareStamp(v as DesignStamp)
      else next[k] = v
    }
    const bare = next as unknown as DesignEntry
    // a door mark that held for the entry holds for what is left of it; one that did not, still does not
    const was = entryStanding(entry)
    const now = entryStanding(bare)
    for (const k of ['entered', 'confirmedInWindow'] as const) {
      if (bare[k] && entry[k]?.seen === was) bare[k] = { ...bare[k], seen: now }
    }
    return bare
  })
  if (!design.bundles) return { ...design, entries }
  return { ...design, entries, bundles: design.bundles.map((b) => (b.released ? { ...b, released: bareStamp(b.released) } : b)) }
}

// ── Actions ────────────────────────────────────────────────────────────────────

/** What an action is applied against: the model as loaded, the date it stamps, and who acts */
export interface DesignContext {
  project: Project
  /** YYYY-MM-DD */
  at: string
  by?: string
  agent?: Agent
  /** the door the action comes through: 'window' from the window (designSync applyInWindow), 'script' from
   *  scripts/edit-design.mjs. The code path says it, never a request. Missing: nothing is recorded, and what the action
   *  changes reads as "not known" */
  via?: Via
  /** The findings of the checks as they are now (utils/findingStates findingsNow), worked out by the caller for
   *  `project`: the module runs no check. Missing: a link to a finding is not written, and none is checked again */
  findings?: FindingsNow | null
  /** The files in the project's attachments/ as they are now, by name (src/shared/bundle.ts attachmentFileName), listed
   *  by the caller: the module reads no folder. Missing: no attachment is written (the action attach is refused) */
  attachments?: ReadonlySet<string> | null
}

/** An action refused: `code` is its word (designText.ts refusalText), `params` what it names. Nothing changed. */
export class DesignRefusal extends Error {
  readonly code: string
  readonly params: Record<string, string>
  constructor(code: string, params: Record<string, string> = {}) {
    super(`abrichten:design-${code} ${Object.values(params).join(' ')}`.trim())
    this.name = 'DesignRefusal'
    this.code = code
    this.params = params
  }
}

/**
 * The fixed list of actions on entries, for the window and for scripts/edit-design.mjs, with their arguments:
 * 'entry' the id of an entry of the file, 'obj' an object, 'str' a text, 'id' any id; '?' optional.
 */
export const DESIGN_ACTIONS = Object.freeze({
  addEntry: ['obj'],
  updateEntry: ['entry', 'obj'],
  setStatus: ['entry', 'str', 'str?'],
  supersede: ['entry', 'entry', 'str?'],
  link: ['entry', 'obj'],
  unlink: ['entry', 'str', 'id'],
  relate: ['entry', 'str', 'entry'],
  unrelate: ['entry', 'str', 'id'],
  attach: ['entry', 'obj'],
  detach: ['entry', 'str'],
  confirm: ['entry'],
  confirmInWindow: ['entry'],
  markToCheck: ['entry', 'str'],
  addBundle: ['obj'],
  releaseBundle: ['id']
} as const)
export type DesignActionName = keyof typeof DESIGN_ACTIONS

/** What updateEntry may change; status, links, relations, attachments, checks and history have actions of their own */
const EDITABLE = ['kind', 'statement', 'reason', 'wording', 'date', 'known', 'variants', 'provenance', 'check', 'groups', 'web'] as const

const stamp = (ctx: DesignContext): DesignStamp => ({ at: ctx.at, ...(ctx.by ? { by: ctx.by } : {}), ...(ctx.agent ? { agent: ctx.agent } : {}), ...(ctx.via ? { via: ctx.via } : {}) })
const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

function entryOf(design: DesignFile, id: unknown): DesignEntry {
  const e = design.entries.find((x) => x.id === id)
  if (!e) throw new DesignRefusal('noEntry', { id: String(id) })
  return e
}

function replaced(design: DesignFile, next: DesignEntry): DesignFile {
  return { ...design, entries: design.entries.map((e) => (e.id === next.id ? next : e)) }
}

/** Unknown fields of an entry as the checker names them */
function unknownOf(entry: unknown): string[] {
  const c = new Checker()
  checkEntry(c, entry, 0)
  return c.unknown
}

/**
 * The entry as a whole checks out (the same rules as reading a file), else refused with the first problem. An
 * unknown field is refused too (a misspelt field in a script), except one `before` already had: kept as read.
 */
function checked(entry: unknown, before?: DesignEntry): DesignEntry {
  const c = new Checker()
  checkEntry(c, entry, 0)
  if (c.problems.length) {
    const p = c.problems[0]
    throw new DesignRefusal('invalid', { where: p.where, field: p.field ?? '', value: p.value ?? '' })
  }
  const had = new Set(before ? unknownOf(before) : [])
  const added = c.unknown.filter((f) => !had.has(f))
  if (added.length) throw new DesignRefusal('unknownField', { field: added[0] })
  return entry as DesignEntry
}

const ENTRY_NO = /^E(\d+)$/
/** The number of an id of the app's series ("E7", "E07" → 7); null for an id of the writer's own */
const entryNo = (id: string): number | null => { const m = ENTRY_NO.exec(id); return m ? Number(m[1]) : null }
function highestNo(design: DesignFile): number {
  return Math.max(design.lastEntryNo ?? 0, ...design.entries.map((e) => entryNo(e.id) ?? 0))
}

type Ranges = [number, number][]
const inRanges = (ranges: Ranges, n: number): boolean => ranges.some(([from, to]) => from <= n && n <= to)
/** The ranges without one number: its range ends before it, begins after it, or is split in two */
const rangesWithout = (ranges: Ranges, n: number): Ranges =>
  ranges.flatMap(([from, to]): Ranges => (n < from || n > to ? [[from, to]] : [...(from < n ? [[from, n - 1] as [number, number]] : []), ...(n < to ? [[n + 1, to] as [number, number]] : [])]))

/**
 * Where the file still names an id that no entry of it has: a relation of an entry, or a bundle. Such an id had an
 * entry once (a relation and a bundle are written only to entries that are there), and it is gone.
 */
function namedBy(design: DesignFile, id: string): string | null {
  for (const e of design.entries) if ((e.relations ?? []).some((r) => r.to === id)) return e.id
  return (design.bundles ?? []).find((b) => b.entries.includes(id))?.id ?? null
}

/** A link as written now: its object must be in the model, and it takes the object's fingerprints */
function freshLink(raw: unknown, ctx: DesignContext): DesignLink {
  const c = new Checker()
  checkLink(c, raw, 'link')
  if (c.problems.length) {
    const p = c.problems[0]
    throw new DesignRefusal('invalid', { where: p.where, field: p.field ?? '', value: p.value ?? '' })
  }
  const l = raw as DesignLink
  if (l.seen !== undefined) throw new DesignRefusal('seenGiven', { id: l.id })
  const index = modelIndex(ctx.project, ctx.findings)
  if (l.kind === 'finding') {
    // a finding that is there now, by a key that stays its own (decision 0233): never one not worked out, never an
    // entry's own state, never one the list tells from another only by its place
    const now = index.findings
    if (!now) throw new DesignRefusal('findingsNotRead', { id: l.id })
    if (now.unlinkable(l.id) === 'entry') throw new DesignRefusal('findingOfEntry', { id: l.id })
    const presence = now.presence(l.id)
    if (presence === 'unknown') throw new DesignRefusal('findingNotKnown', { id: l.id })
    if (presence === 'gone') throw new DesignRefusal('findingMissing', { id: l.id })
    if (now.unlinkable(l.id) === 'byPlace') throw new DesignRefusal('findingByPlace', { id: l.id })
  }
  if (!resolveLink(index, l).exists) throw new DesignRefusal('linkMissing', { kind: l.kind, id: l.id })
  return { kind: l.kind, id: l.id, ...(l.field ? { field: l.field } : {}), seen: fingerprints(index, l) ?? {} }
}

/** An attachment as written now: its file must be in the project's attachments/ (decision 0355), as a link is written
 *  only to an object that is there */
function freshAttachment(raw: unknown, ctx: DesignContext): DesignAttachment {
  const c = new Checker()
  checkAttachment(c, raw, 'attachment')
  if (c.problems.length) {
    const p = c.problems[0]
    throw new DesignRefusal('invalid', { where: p.where, field: p.field ?? '', value: p.value ?? '' })
  }
  if (c.unknown.length) throw new DesignRefusal('unknownField', { field: c.unknown[0] })
  const a = raw as DesignAttachment
  const file = attachmentFileName(a.hash, a.type)
  if (!ctx.attachments) throw new DesignRefusal('attachmentsNotRead', { file })
  if (!ctx.attachments.has(file)) throw new DesignRefusal('attachmentMissing', { file })
  return { hash: a.hash, type: a.type, ...(a.name?.trim() ? { name: a.name.trim() } : {}) }
}

/** Does `from` reach `to` by 'supersedes' relations? */
function supersedesPath(design: DesignFile, from: string, to: string): boolean {
  const byId = new Map(design.entries.map((e) => [e.id, e]))
  const seen = new Set<string>()
  const walk = (id: string): boolean => {
    if (id === to) return true
    if (seen.has(id)) return false
    seen.add(id)
    return (byId.get(id)?.relations ?? []).some((r) => r.kind === 'supersedes' && walk(r.to))
  }
  return walk(from)
}

const ACTIONS: Record<DesignActionName, (d: DesignFile, args: unknown[], ctx: DesignContext) => { design: DesignFile; returned?: unknown }> = {
  /** A new entry: proposed unless it says otherwise, its links checked against the model and fingerprinted */
  addEntry(d, [raw], ctx) {
    if (!isObj(raw)) throw new DesignRefusal('invalid', { where: 'entry', field: '', value: show(raw) })
    for (const k of ['seen', 'checked', 'history', 'toCheck', 'entered', 'confirmedInWindow']) if (raw[k] !== undefined) throw new DesignRefusal('notGiven', { field: k })
    // the door is the code path's to say, never the caller's
    if (isObj(raw.provenance) && raw.provenance.via !== undefined) throw new DesignRefusal('notGiven', { field: 'provenance.via' })
    // An id is never given twice (decision 0235): refused when an entry of the file has it, or had it. The next
    // number given by the app is the one after the highest, always; an entry that names its own number may take a
    // lower one that was never given — the file keeps those (freeEntryNos) — and passes over the ones below a higher.
    let id: string
    let no = highestNo(d)
    let free: Ranges = d.freeEntryNos ?? []
    if (raw.id === undefined) id = `E${++no}`
    else {
      if (!isText(raw.id) || !raw.id.trim()) throw new DesignRefusal('invalid', { where: 'entry', field: 'id', value: show(raw.id) })
      id = raw.id
      const n = entryNo(id)
      // the same id, or the same number written otherwise ("E07" beside "E7")
      if (d.entries.some((e) => e.id === id || (n !== null && entryNo(e.id) === n))) throw new DesignRefusal('idTaken', { id })
      // the file still points at it: it had an entry, which is gone. It does not come back with another meaning
      const by = namedBy(d, id)
      if (by !== null) throw new DesignRefusal('idPointedAt', { id, by })
      if (n !== null && n > no) {
        if (n > no + 1) free = [...free, [no + 1, n - 1]]
        no = n
      } else if (n !== null) {
        // at or below the highest: free only where the file says the number was never given. A number an entry had
        // and no longer has (taken out of the file by hand) is not among them, and stays refused
        if (!inRanges(free, n)) throw new DesignRefusal('idUsed', { id })
        free = rangesWithout(free, n)
      }
    }
    const status = raw.status ?? 'proposed'
    if (status === 'superseded') throw new DesignRefusal('useSupersede', { id })
    const links = Array.isArray(raw.links) ? raw.links.map((l) => freshLink(l, ctx)) : raw.links
    // the files it rests on, each there now
    const attachments = Array.isArray(raw.attachments) ? raw.attachments.map((a) => freshAttachment(a, ctx)) : raw.attachments
    const relations = raw.relations
    if (Array.isArray(relations)) {
      for (const r of relations) {
        if (isObj(r) && r.kind === 'supersedes') throw new DesignRefusal('useSupersede', { id })
        if (isObj(r) && !d.entries.some((e) => e.id === r.to)) throw new DesignRefusal('noEntry', { id: String(r.to) })
      }
    }
    if (raw.provenance !== undefined && !isObj(raw.provenance)) throw new DesignRefusal('invalid', { where: id, field: 'provenance', value: show(raw.provenance) })
    // who writes and when, unless the entry says where it comes from itself
    const provenance = { ...stamp(ctx), ...(isObj(raw.provenance) ? raw.provenance : {}) }
    const entry = checked({ ...raw, id, status, ...(links !== undefined ? { links } : {}), ...(attachments !== undefined ? { attachments } : {}), provenance, history: [{ status, ...stamp(ctx) }] })
    const { freeEntryNos: _free, ...rest } = d
    return { design: { ...rest, lastEntryNo: Math.max(no, d.lastEntryNo ?? 0), ...(free.length ? { freeEntryNos: free } : {}), entries: [...d.entries, entry] }, returned: id }
  },

  /** Statement, reason, wording, date, how known, variants, provenance, criterion, groups, the result from the web; null removes a field */
  updateEntry(d, [id, patch], _ctx) {
    const e = entryOf(d, id)
    if (!isObj(patch)) throw new DesignRefusal('invalid', { where: e.id, field: '', value: show(patch) })
    const extra = Object.keys(patch).filter((k) => !(EDITABLE as readonly string[]).includes(k))
    if (extra.length) throw new DesignRefusal('notEditable', { field: extra.join(', ') })
    if (e.status === 'superseded') throw new DesignRefusal('superseded', { id: e.id })
    const next: Record<string, unknown> = { ...e }
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) delete next[k]
      else next[k] = v
    }
    // the door the entry was written through stays as recorded: a patch cannot name another, or drop it
    if (patch.provenance !== undefined) {
      const given = isObj(patch.provenance) ? patch.provenance.via : undefined
      if (given !== undefined && given !== e.provenance?.via) throw new DesignRefusal('notGiven', { field: 'provenance.via' })
      if (e.provenance?.via && (patch.provenance === null || isObj(patch.provenance))) next.provenance = { ...(patch.provenance ?? {}), via: e.provenance.via }
    }
    const entry = checked(next, e)
    if (sameJson(entry, e)) throw new DesignRefusal('noChange', { id: e.id })
    return { design: replaced(d, entry) }
  },

  /** proposed, decided, entered in the model; with who and when in the history. Superseding has its own action. */
  setStatus(d, [id, status, reason], ctx) {
    const e = entryOf(d, id)
    if (!oneOf(ENTRY_STATUSES, status)) throw new DesignRefusal('invalid', { where: e.id, field: 'status', value: show(status) })
    if (status === 'superseded') throw new DesignRefusal('useSupersede', { id: e.id })
    if (e.status === 'superseded') throw new DesignRefusal('superseded', { id: e.id })
    if (e.status === status) throw new DesignRefusal('noChange', { id: e.id })
    const record: DesignHistoryRecord = { status, ...stamp(ctx), ...(isText(reason) && reason.trim() ? { reason } : {}) }
    return { design: replaced(d, { ...e, status, history: [...(e.history ?? []), record] }) }
  },

  /** `newId` replaces `oldId`: the old one becomes superseded, stays in the file and is never used again */
  supersede(d, [newId, oldId, reason], ctx) {
    const n = entryOf(d, newId), o = entryOf(d, oldId)
    if (n.id === o.id) throw new DesignRefusal('self', { id: n.id })
    if (n.status === 'superseded') throw new DesignRefusal('superseded', { id: n.id })
    if (o.status === 'superseded') throw new DesignRefusal('superseded', { id: o.id })
    if (supersedesPath(d, o.id, n.id)) throw new DesignRefusal('cycle', { id: n.id, other: o.id })
    const record: DesignHistoryRecord = { status: 'superseded', ...stamp(ctx), ...(isText(reason) && reason.trim() ? { reason } : {}) }
    const relations = (n.relations ?? []).some((r) => r.kind === 'supersedes' && r.to === o.id) ? n.relations : [...(n.relations ?? []), { kind: 'supersedes' as const, to: o.id }]
    let next = replaced(d, { ...n, relations })
    next = replaced(next, { ...o, status: 'superseded', history: [...(o.history ?? []), record] })
    return { design: next }
  },

  /** Point at a part (or one of its fields), a joint, a cutout, a room element or a step that is in the model now, or
   *  at a finding the checks give now */
  link(d, [id, raw], ctx) {
    const e = entryOf(d, id)
    if (e.status === 'superseded') throw new DesignRefusal('superseded', { id: e.id })
    const l = freshLink(raw, ctx)
    if ((e.links ?? []).some((x) => x.kind === l.kind && x.id === l.id && x.field === l.field)) throw new DesignRefusal('noChange', { id: e.id })
    return { design: replaced(d, { ...e, links: [...(e.links ?? []), l] }) }
  },

  /** Stop pointing at an object (also one that is gone: this is how a missing id is dealt with on purpose) */
  unlink(d, [id, kind, objId], _ctx) {
    const e = entryOf(d, id)
    const links = (e.links ?? []).filter((l) => !(l.kind === kind && l.id === objId))
    if (links.length === (e.links ?? []).length) throw new DesignRefusal('noChange', { id: e.id })
    const next: DesignEntry = { ...e, links }
    if (!links.length) delete next.links
    return { design: replaced(d, next) }
  },

  relate(d, [id, kind, to], _ctx) {
    const e = entryOf(d, id)
    if (!oneOf(RELATION_KINDS, kind)) throw new DesignRefusal('invalid', { where: e.id, field: 'relation', value: show(kind) })
    if (kind === 'supersedes') throw new DesignRefusal('useSupersede', { id: e.id })
    const other = entryOf(d, to)
    if (other.id === e.id) throw new DesignRefusal('self', { id: e.id })
    if (e.status === 'superseded') throw new DesignRefusal('superseded', { id: e.id })
    if ((e.relations ?? []).some((r) => r.kind === kind && r.to === other.id)) throw new DesignRefusal('noChange', { id: e.id })
    return { design: replaced(d, { ...e, relations: [...(e.relations ?? []), { kind, to: other.id }] }) }
  },

  unrelate(d, [id, kind, to], _ctx) {
    const e = entryOf(d, id)
    const relations = (e.relations ?? []).filter((r) => !(r.kind === kind && r.to === to))
    if (relations.length === (e.relations ?? []).length) throw new DesignRefusal('noChange', { id: e.id })
    const next: DesignEntry = { ...e, relations }
    if (!relations.length) delete next.relations
    return { design: replaced(d, next) }
  },

  /** The entry rests on a file that is in the project's attachments/ now: named by its hash and type, once */
  attach(d, [id, raw], ctx) {
    const e = entryOf(d, id)
    if (e.status === 'superseded') throw new DesignRefusal('superseded', { id: e.id })
    const a = freshAttachment(raw, ctx)
    if ((e.attachments ?? []).some((x) => x.hash === a.hash)) throw new DesignRefusal('noChange', { id: e.id })
    return { design: replaced(d, { ...e, attachments: [...(e.attachments ?? []), a] }) }
  },

  /** The entry no longer names the file (also one that is missing). The file itself is not touched: one no entry names
   *  is kept and named */
  detach(d, [id, hash], _ctx) {
    const e = entryOf(d, id)
    const attachments = (e.attachments ?? []).filter((a) => a.hash !== hash)
    if (attachments.length === (e.attachments ?? []).length) throw new DesignRefusal('noChange', { id: e.id })
    const next: DesignEntry = { ...e, attachments }
    if (!attachments.length) delete next.attachments
    return { design: replaced(d, next) }
  },

  /**
   * Checked against the model as it is now: every link whose object is there takes its fingerprints again (a
   * link to an object that is gone keeps pointing at it and stays reported; so does a link to a finding that is gone
   * or not known now), the entry records who checked it and when, and a mark "to check" is cleared.
   */
  confirm(d, [id], ctx) {
    const e = entryOf(d, id)
    if (e.status === 'superseded') throw new DesignRefusal('superseded', { id: e.id })
    const index = modelIndex(ctx.project, ctx.findings)
    const links = e.links?.map((l) => {
      const now = fingerprints(index, l)
      return now ? { ...l, seen: now } : l
    })
    const next: DesignEntry = { ...e, ...(links ? { links } : {}), checked: stamp(ctx) }
    delete next.toCheck
    if (sameJson(next, e)) throw new DesignRefusal('noChange', { id: e.id })
    return { design: replaced(d, next) }
  },

  /**
   * A person confirms in the window that the entry stands as they gave it: statement, reason, wording, status, who
   * decided, what it points at (entryStanding). Only through the window and only by a person — a script cannot, whoever
   * it says it is. It clears the mark "entered by a script, not confirmed in the window", and gives an entry whose door
   * is not known one. Not the check against the model: that is confirm.
   */
  confirmInWindow(d, [id], ctx) {
    const e = entryOf(d, id)
    if (e.status === 'superseded') throw new DesignRefusal('superseded', { id: e.id })
    if (ctx.via !== 'window' || ctx.agent !== 'person') throw new DesignRefusal('confirmInWindowOnly', { id: e.id })
    const door = entryDoor(e)
    if (door === 'window' || door === 'confirmed') throw new DesignRefusal('noChange', { id: e.id })
    return { design: replaced(d, { ...e, confirmedInWindow: { ...stamp(ctx), seen: entryStanding(e) } }) }
  },

  markToCheck(d, [id, reason], _ctx) {
    const e = entryOf(d, id)
    if (!isText(reason) || !reason.trim()) throw new DesignRefusal('invalid', { where: e.id, field: 'toCheck', value: show(reason) })
    if (e.status === 'superseded') throw new DesignRefusal('superseded', { id: e.id })
    if (e.toCheck === reason) throw new DesignRefusal('noChange', { id: e.id })
    return { design: replaced(d, { ...e, toCheck: reason }) }
  },

  /** A set of entries to be released together */
  addBundle(d, [raw], _ctx) {
    if (!isObj(raw) || !isText(raw.title) || !raw.title.trim() || !Array.isArray(raw.entries) || !raw.entries.length) {
      throw new DesignRefusal('invalid', { where: 'bundle', field: '', value: show(raw) })
    }
    const extra = Object.keys(raw).filter((k) => !['id', 'title', 'entries'].includes(k))
    if (extra.length) throw new DesignRefusal('unknownField', { field: extra.join(', ') })
    for (const id of raw.entries) entryOf(d, id)
    const bundles = d.bundles ?? []
    const id = isText(raw.id) && raw.id.trim() ? raw.id : `B${bundles.length + 1}`
    if (bundles.some((b) => b.id === id)) throw new DesignRefusal('idTaken', { id })
    const bundle: DesignBundle = { id, title: raw.title, entries: [...new Set(raw.entries as string[])] }
    return { design: { ...d, bundles: [...bundles, bundle] }, returned: id }
  },

  /** The designer releases a bundle: who and when; released once */
  releaseBundle(d, [id], ctx) {
    const bundles = d.bundles ?? []
    const b = bundles.find((x) => x.id === id)
    if (!b) throw new DesignRefusal('noBundle', { id: String(id) })
    if (b.released) throw new DesignRefusal('noChange', { id: b.id })
    if (ctx.agent !== 'person') throw new DesignRefusal('releaseByPerson', { id: b.id })
    return { design: { ...d, bundles: bundles.map((x) => (x.id === b.id ? { ...x, released: stamp(ctx) } : x)) } }
  }
}

/**
 * Apply one action by name, as the window and the script do. Returns the new file (the old one is not
 * touched) and what the action returns (a new entry's id). Refused with DesignRefusal: nothing changed.
 */
export function applyDesignAction(design: DesignFile, name: string, args: unknown[], ctx: DesignContext): { design: DesignFile; returned?: unknown } {
  if (!Object.hasOwn(ACTIONS, name)) throw new DesignRefusal('unknownAction', { name })
  if (isAssistant(ctx)) proposesOnly(design, name as DesignActionName, args)
  const out = ACTIONS[name as DesignActionName](design, args, ctx)
  return { ...out, design: throughDoor(design, out.design, ctx) }
}

/** The assistant in the window: it writes through the window's path and is no person (decision 0342) */
const isAssistant = (ctx: DesignContext): boolean => ctx.via === 'window' && ctx.agent === 'ai'

/** What the assistant may change of an entry that is there: one that is proposed. What a person decided is theirs */
const ON_PROPOSED: readonly DesignActionName[] = ['updateEntry', 'link', 'unlink', 'relate', 'unrelate', 'attach', 'detach']

/**
 * The assistant proposes, a person decides (docs/intent.md, spec 11 part 3): what comes through the window from an AI
 * is refused where it would decide, confirm or check.
 *  - a new entry is proposed, never decided or in the model;
 *  - no status is set and nothing is superseded: both are decisions;
 *  - an entry is changed, pointed or related, and a file named on it or taken off it, only while it is proposed — a
 *    decision in force is the person's, and a pointer at a finding on one would accept that finding (acceptedFindings);
 *  - "checked against the model" is never the assistant's to say (spec 11 part 6).
 * Confirming in the window and releasing a bundle are refused where they are, for everyone but a person. A mark "to
 * check" and a bundle decide nothing, and stay open to it. A script that says "ai" is not held to this: it reads
 * "decided by an AI" where it decides (designChecks), as before.
 */
function proposesOnly(d: DesignFile, name: DesignActionName, args: unknown[]): void {
  if (name === 'addEntry') {
    const status = isObj(args[0]) ? args[0].status : undefined
    if (status !== undefined && status !== 'proposed') throw new DesignRefusal('assistantProposes', { status: show(status) })
    return
  }
  if (name === 'setStatus' || name === 'supersede') throw new DesignRefusal('assistantDecides', { id: String(args[0]) })
  if (name === 'confirm') throw new DesignRefusal('assistantChecks', { id: String(args[0]) })
  if (ON_PROPOSED.includes(name)) {
    const e = entryOf(d, args[0])
    if (e.status !== 'proposed') throw new DesignRefusal('assistantOnlyProposed', { id: e.id })
  }
}

/**
 * Every entry an action changed in what it says or how it stands (entryStanding) records the door it came through
 * (decision 0194). One rule for every action, by what changed and not by the action's name:
 *  - through a script: the entry is entered by a script, and a confirmation in the window no longer holds;
 *  - through the window: a new entry, and one that was the window's or confirmed, is the window's — the assistant's
 *    when an AI wrote it, and a confirmation then no longer holds; one a script or the assistant
 *    entered stays theirs until a person confirms it (an edit is no confirmation); one whose door is not known
 *    stays so;
 *  - with no door named (ctx.via missing), nothing is recorded: what changed reads as "not known".
 * A change that leaves what the entry says alone (checked against the model, a mark "to check") moves nothing.
 */
function throughDoor(before: DesignFile, after: DesignFile, ctx: DesignContext): DesignFile {
  if (!ctx.via || after === before) return after
  const was = new Map(before.entries.map((e) => [e.id, e]))
  let moved = false
  const entries = after.entries.map((e) => {
    const old = was.get(e.id)
    if (old === e) return e
    const standing = entryStanding(e)
    if (old && entryStanding(old) === standing) return e
    const door = old ? entryDoor(old) : null
    let next: DesignEntry
    if (ctx.via === 'script') {
      const { confirmedInWindow: _c, ...rest } = e
      next = { ...rest, entered: { ...stamp(ctx), seen: standing } }
    } else if (door === null || door === 'window' || door === 'confirmed') {
      const { confirmedInWindow: _c, ...rest } = e
      next = { ...rest, entered: { ...stamp(ctx), seen: standing } }
    } else if (door === 'script' || door === 'assistant') {
      next = { ...e, entered: { ...e.entered, seen: standing } }
    } else return e
    moved = true
    return next
  })
  return moved ? { ...after, entries } : after
}

/** Today as YYYY-MM-DD, the date an action stamps */
export const todayText = (now: Date = new Date()): string =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
