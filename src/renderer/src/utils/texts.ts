import { BOARD_ROLES, ROOM_FACINGS, TEXT_DOORS, TEXT_LANGS, type Lang, type Project, type RecordedIn, type TextDoor, type TranslatedText, type Translations } from '../types/furniture'
import { hashText } from './release'
import { cleanName } from './validateProject'
import { cleanShortName, MAX_STORED_SHORT_NAME } from './partLabel'

/*
 * Every text of a project in German and English (spec 13; decisions 0418, 0419, 0420): the one rule for where a text and
 * its other language are kept, which texts there are, how the two sides stand to each other, what the window shows and a
 * print says, and what a change does to them. Nothing here uses React, the DOM, the store or the design module: the
 * store, the scripts' door, the entries' actions, the window and the documents call it.
 *
 * - A text keeps the language it was written in, in its own field, as before. Its other language stands beside it in
 *   the `translations` of the object that holds it (the owner), by the text's path in the owner: "name",
 *   "cutouts[id:c1].purpose", "installation.gaps[0].note", "width.history[2].reason".
 * - Which language the fields are in: the owner's `translations.base`, else the project's `textLanguage`. Neither:
 *   not stated, and every text reads as written, with no mark and no translation (as before the field was there).
 * - Which side is older is computed from the hash a translation keeps of the field's text it was made to match (`of`)
 *   and its mark `ahead`, never stored as a state.
 * - No fingerprint reads a translation (decision 0419): `withoutTranslations` at each place that hashes a whole owner.
 */

export { TEXT_LANGS, TEXT_DOORS }
export type { Lang, TextDoor, TranslatedText, Translations }

/** Something that may hold translations: an owner of texts */
export interface TextHolder { translations?: Translations }

export const isLang = (v: unknown): v is Lang => v === 'de' || v === 'en'
export const otherLang = (l: Lang): Lang => (l === 'de' ? 'en' : 'de')
const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

// ── Which texts there are ──────────────────────────────────────────────────────────

/** The kinds of object that hold texts and keep their translations beside them (`translations`) */
export const TEXT_OWNERS = ['project', 'assembly', 'board', 'joint', 'step', 'roomElement', 'keyDimension', 'hardware', 'entry', 'bundle'] as const
export type TextOwner = (typeof TEXT_OWNERS)[number]
/** The owners of the project file and of the entries file */
export const PROJECT_OWNERS: readonly TextOwner[] = ['project', 'assembly', 'board', 'joint', 'step', 'roomElement', 'keyDimension', 'hardware']
export const ENTRY_OWNERS: readonly TextOwner[] = ['entry', 'bundle']

/**
 * Every kind of object of the two files whose string members the registry names, by the name of its type: the owners,
 * and two that hold no translations — a material (its name is a pair, TEXT_PAIRS) and the entries file's top level.
 * tests/unit/texts-registry.test.mjs walks the files' types from `Project` and `DesignFile` and holds every string member
 * against TEXT_PATHS, TEXT_PAIRS and NOT_TRANSLATED, by the nearest of these it lies in.
 */
export const REGISTRY_TYPES = {
  Project: 'project', Assembly: 'assembly', Board: 'board', Joint: 'joint', AssemblyStep: 'step', RoomElement: 'roomElement',
  KeyDimension: 'keyDimension', CustomHardwareItem: 'hardware', Material: 'material', DesignFile: 'entriesFile',
  DesignEntry: 'entry', DesignBundle: 'bundle'
} as const
export type RegistryKind = (typeof REGISTRY_TYPES)[keyof typeof REGISTRY_TYPES]

/**
 * How a text of a field is cleaned, the field's own rule (as utils/validateProject cleans the field itself):
 *  line   one line: control characters become a space, trimmed (cleanName); empty: no text
 *  short  a short word of a part label: as a line, at most MAX_STORED_SHORT_NAME characters (utils/partLabel)
 *  text   any text, more lines too, kept as written; only blank: no text
 */
export type TextRule = 'line' | 'short' | 'text'
interface FieldSpec { rule: TextRule; quote?: true }
const LINE: FieldSpec = { rule: 'line' }
const TEXT: FieldSpec = { rule: 'text' }
/** A quote: a person's own words, a passage or title as read, a citation of where a value comes from. It stays exactly as
 *  it was said; its translation stands beside it and reads as the translation of a quote (the owner's word, spec 13). */
const QUOTE_LINE: FieldSpec = { rule: 'line', quote: true }
const QUOTE_TEXT: FieldSpec = { rule: 'text', quote: true }

/** Where a room element holds a room value (types RoomValue): each has a source and a reason, and so has each record of its history */
const ROOM_VALUE_PLACES = ['position.x', 'position.y', 'position.z', 'width', 'height', 'depth', 'keepFree.depth', 'keepFree.margin',
  'keepFreeZones[i].depth', 'keepFreeZones[i].margin', 'keepFreeZones[i].sides.<side>'] as const
const ROOM_VALUE_TEXTS = Object.fromEntries(ROOM_VALUE_PLACES.flatMap((place) =>
  ['source', 'reason', 'history[i].source', 'history[i].reason'].map((field) => [`${place}.${field}`, LINE])))

/**
 * Every text of each owner, as a pattern of its path, with the field's rule. `[i]` stands for a place in a list,
 * `[id]` for an entry of a list by its id ("cutouts[id:c1]"), `<role>`, `<side>`, `<id>` for a key of a map.
 */
const FIELDS: Readonly<Record<TextOwner, Readonly<Record<string, FieldSpec>>>> = {
  project: { name: LINE, 'roleFinishes.<role>.note': LINE, 'materialGrades.<id>.source': LINE },
  // the short word of the part label follows the language; the number stays (the owner's word, spec 13)
  assembly: { name: LINE, shortName: { rule: 'short' } },
  board: {
    name: LINE, materialReason: LINE, 'finish.note': LINE, 'compensation.note': LINE,
    'installation.source': LINE, 'installation.gaps[i].note': LINE, 'installation.connections[i].name': LINE, 'installation.fixings[i].note': LINE,
    'cutouts[id].purpose': LINE, 'wallFixings[id].note': LINE,
    // where the part's weight comes from: a citation (a page's title, a data sheet's name)
    'weightBasis.source': QUOTE_LINE
  },
  joint: { note: TEXT },
  step: { title: LINE, note: TEXT },
  roomElement: { name: LINE, note: TEXT, 'keepFreeZones[i].name': LINE, ...ROOM_VALUE_TEXTS },
  keyDimension: { name: LINE, source: LINE },
  hardware: { 'accessories[i].name': LINE, 'basis.source': QUOTE_LINE },
  entry: {
    statement: TEXT, reason: TEXT, toCheck: TEXT, 'variants[i].text': TEXT, 'variants[i].reason': TEXT, 'history[i].reason': TEXT,
    // the person's own words, a passage and its page's title as read, where it is recorded: quotes
    wording: QUOTE_TEXT, 'web.title': QUOTE_TEXT, 'web.passage': QUOTE_TEXT, 'provenance.source': QUOTE_TEXT
  },
  bundle: { title: TEXT }
}

/** The paths of every text of each kind of owner (patterns: see FIELDS) */
export const TEXT_PATHS: Readonly<Record<TextOwner, readonly string[]>> = Object.freeze(
  Object.fromEntries(TEXT_OWNERS.map((k) => [k, Object.freeze(Object.keys(FIELDS[k]))])) as Record<TextOwner, readonly string[]>)

/**
 * Names that were two fields before this rule, one per language, both filled: a material's and a hardware item's
 * `name` (German) and `nameEn` (English). They stay two fields (old files and older builds read them so); the resolver
 * reads them as one text in two languages (pairText). Neither is the other's translation, so there is no hash, no
 * older side and no "not read" mark; equal, they read the same in both languages.
 */
export const TEXT_PAIRS: Readonly<Record<'material' | 'hardware', readonly { de: string; en: string }[]>> = Object.freeze({
  material: [{ de: 'name', en: 'nameEn' }],
  hardware: [{ de: 'name', en: 'nameEn' }]
})

/**
 * A pair's two names as the app keeps them: both filled (decision 0427) — the German name cleaned as a name (`fallback`
 * where it has none, an id), the English name where it has none the German one. Loading reads a file's so
 * (utils/validateProject), and the store keeps every material and hardware item it adds so.
 */
export function pairNames(name: unknown, nameEn: unknown, fallback: string): { name: string; nameEn: string } {
  const de = cleanName(name, fallback)
  return { name: de, nameEn: cleanName(nameEn, de) }
}

/** Why a string of a file is not a text in two languages */
export const NOT_TRANSLATED_REASONS = {
  id: 'an id, or a key that names something by its id: never shown as words',
  time: 'a date or a time, written in a form of its own',
  hash: 'a hash or fingerprint: a check value',
  record: 'a record of what was printed, released or noted then, kept as it was',
  formula: 'a formula or a code (a strength class, a category): read by the app, the same in every language',
  properName: 'a proper name: a maker, a supplier, who said or did it',
  articleNo: "an article number, as the maker prints it",
  fileName: 'a file name, as the file is named',
  address: 'an address on the web',
  colour: 'a colour or a look by its name in the app',
  mark: 'what a person wrote on the piece: the same characters in every language',
  mediaType: 'a media type'
} as const
export type NotTranslatedReason = keyof typeof NOT_TRANSLATED_REASONS

/**
 * Every other string member of the files' types, by kind and path pattern (as FIELDS; `[i]` also for an entry of a list
 * by id), with why it is not a text in two languages. With TEXT_PATHS and TEXT_PAIRS this names every string of both
 * files: tests/unit/texts-registry.test.mjs fails for a string member in none of them, and for a name here no type has.
 */
export const NOT_TRANSLATED: Readonly<Record<RegistryKind, Readonly<Record<string, NotTranslatedReason>>>> = {
  project: {
    id: 'id', createdAt: 'time', updatedAt: 'time',
    'materialStock.<id>[i].supplier': 'properName', 'stockOnHand[i].materialId': 'id', 'materialGrades.<id>.strengthClass': 'formula',
    'release.at': 'time', 'release.fingerprint': 'hash', 'release.parts.<id>.label': 'record', 'release.parts.<id>.name': 'record',
    'release.parts.<id>.groups.<id>': 'hash', 'release.joints.<id>.a': 'id', 'release.joints.<id>.b': 'id', 'release.joints.<id>.hash': 'hash',
    'release.data.<id>': 'hash', 'release.texts.project.hash': 'hash', 'release.texts.entries.hash': 'hash',
    'planSets.revisions[i].date': 'time', 'planSets.revisions[i].fingerprint': 'hash', 'planSets.revisions[i].changes[i].label': 'record',
    'planSets.revisions[i].changes[i].id': 'id',
    'planSets.parts.<id>.l': 'record', 'planSets.parts.<id>.s': 'record', 'planSets.parts.<id>.p': 'record', 'planSets.parts.<id>.r': 'record',
    'planSets.parts.<id>.m': 'id', 'planSets.parts.<id>.o': 'hash', 'planSets.jointsHash': 'hash', 'planSets.roomHash': 'hash',
    // notes on findings an earlier version wrote: kept as they were, never written again (decision 0234)
    'findingNotes[i].key': 'id', 'findingNotes[i].kind': 'id', 'findingNotes[i].severity': 'id', 'findingNotes[i].reason': 'record',
    'findingNotes[i].basis': 'hash', 'findingNotes[i].text': 'record', 'findingNotes[i].at': 'time',
    // a person's acceptance given in words outside the window (decision 0444, utils/byWord): who and when, the words as
    // said then, and the hash of each translation it accepted
    'acceptedByWord[i].by': 'properName', 'acceptedByWord[i].at': 'time', 'acceptedByWord[i].wording': 'record',
    'acceptedByWord[i].texts.<key>.de.<path>': 'hash', 'acceptedByWord[i].texts.<key>.en.<path>': 'hash'
  },
  material: { id: 'id', color: 'colour', look: 'colour' },
  hardware: { id: 'id', category: 'formula', manufacturer: 'properName', articleNo: 'articleNo', 'accessories[i].articleNo': 'articleNo' },
  assembly: { id: 'id', parentId: 'id' },
  board: {
    id: 'id', materialId: 'id', color: 'colour', writtenMark: 'mark', pieceOf: 'id', widthFormula: 'formula', heightFormula: 'formula', depthFormula: 'formula',
    'cutouts[i].id': 'id', 'cutouts[i].roomElementId': 'id', 'machining[i].id': 'id', 'loads[i].id': 'id', 'hardware[i].hardwareId': 'id',
    'wallFixings[i].id': 'id', 'wallFixings[i].wallId': 'id'
  },
  joint: { id: 'id', boardA: 'id', boardB: 'id', 'fasteners[i].id': 'id' },
  step: { id: 'id', 'boardIds[i]': 'id' },
  roomElement: { id: 'id' },
  keyDimension: { id: 'id', 'a.boardId': 'id', 'b.boardId': 'id', compensatedBy: 'id', checkStepId: 'id' },
  entriesFile: { 'project.id': 'id' },
  entry: {
    id: 'id', date: 'time', 'provenance.version': 'hash', 'provenance.by': 'properName', 'provenance.at': 'time',
    'links[i].id': 'id', 'links[i].seen.<id>': 'hash', 'relations[i].to': 'id',
    'checked.at': 'time', 'checked.by': 'properName', 'entered.at': 'time', 'entered.by': 'properName', 'entered.seen': 'hash',
    'confirmedInWindow.at': 'time', 'confirmedInWindow.by': 'properName', 'confirmedInWindow.seen': 'hash',
    'attachments[i].hash': 'hash', 'attachments[i].type': 'mediaType', 'attachments[i].name': 'fileName',
    'web.url': 'address', 'web.readAt': 'time', 'history[i].at': 'time', 'history[i].by': 'properName',
    // a person's acceptance given in words outside the window (decision 0444): as on the project file, and what the entry
    // said then (its fingerprint)
    'acceptedByWord.by': 'properName', 'acceptedByWord.at': 'time', 'acceptedByWord.wording': 'record', 'acceptedByWord.seen': 'hash',
    'acceptedByWord.texts.de.<path>': 'hash', 'acceptedByWord.texts.en.<path>': 'hash'
  },
  bundle: {
    id: 'id', 'entries[i]': 'id', 'released.at': 'time', 'released.by': 'properName',
    'acceptedByWord.by': 'properName', 'acceptedByWord.at': 'time', 'acceptedByWord.wording': 'record', 'acceptedByWord.seen': 'hash',
    'acceptedByWord.texts.de.<path>': 'hash', 'acceptedByWord.texts.en.<path>': 'hash'
  }
}

/** Whether a text of this kind and path is a quote: its translation reads as the translation of a quote */
export function isQuote(kind: TextOwner, path: string): boolean {
  const pattern = textPattern(kind, path)
  return pattern !== null && FIELDS[kind][pattern].quote === true
}

/** The rule a text of this kind and path is cleaned by; null for a path that is no text of the kind */
export function textRule(kind: TextOwner, path: string): TextRule | null {
  const pattern = textPattern(kind, path)
  return pattern === null ? null : FIELDS[kind][pattern].rule
}

// ── Paths ───────────────────────────────────────────────────────────────────────

/** One step of a text's path: a field, then an entry of the list there by its place or its id */
interface PathStep { name: string; index?: number; id?: string }
interface PatternStep { name: string; key?: 'role' | 'side' | 'id'; sel?: 'i' | 'id' }

/**
 * A text's path in its owner, in steps: fields by "." , an entry of a list by "[n]" or by "[id:…]". An id or a key
 * with ".", "[" or "]" in it cannot be named in a path. null: not a path.
 */
export function parseTextPath(path: string): PathStep[] | null {
  const out: PathStep[] = []
  let i = 0
  while (i < path.length) {
    let j = i
    while (j < path.length && path[j] !== '.' && path[j] !== '[') j++
    const step: PathStep = { name: path.slice(i, j) }
    if (!step.name) return null
    if (path[j] === '[') {
      const end = path.indexOf(']', j)
      if (end < 0) return null
      const inner = path.slice(j + 1, end)
      if (/^\d+$/.test(inner)) step.index = Number(inner)
      else if (inner.startsWith('id:') && inner.length > 3) step.id = inner.slice(3)
      else return null
      j = end + 1
    }
    out.push(step)
    if (j === path.length) return out
    if (path[j] !== '.' || j === path.length - 1) return null
    i = j + 1
  }
  return out.length ? out : null
}

function parsePattern(pattern: string): PatternStep[] {
  return pattern.split('.').map((seg) => {
    const m = /^([^[]+)(?:\[(i|id)\])?$/.exec(seg)
    if (!m) throw new Error(`not a text pattern: ${pattern}`)
    const key = /^<(role|side|id)>$/.exec(m[1])?.[1] as PatternStep['key'] | undefined
    return { name: m[1], ...(key ? { key } : {}), ...(m[2] ? { sel: m[2] as 'i' | 'id' } : {}) }
  })
}

const PATTERNS: Readonly<Record<TextOwner, readonly [string, PatternStep[]][]>> = Object.fromEntries(
  TEXT_OWNERS.map((k) => [k, TEXT_PATHS[k].map((p) => [p, parsePattern(p)] as [string, PatternStep[]])])) as Record<TextOwner, [string, PatternStep[]][]>

const keyFits = (key: PatternStep['key'], name: string): boolean =>
  key === 'role' ? (BOARD_ROLES as readonly string[]).includes(name) : key === 'side' ? (ROOM_FACINGS as readonly string[]).includes(name) : name !== ''

function fits(pattern: PatternStep[], steps: PathStep[]): boolean {
  return pattern.length === steps.length && pattern.every((p, i) => {
    const s = steps[i]
    const named = p.key ? keyFits(p.key, s.name) : p.name === s.name
    const selected = p.sel === 'i' ? s.index !== undefined : p.sel === 'id' ? s.id !== undefined : s.index === undefined && s.id === undefined
    return named && selected
  })
}

/** The patterns found so far, by kind and path: every text read asks it, and the paths of a project repeat */
const patternFound = new Map<string, string | null>()

/** The pattern of TEXT_PATHS a path is, for its kind; null for a path that is no text of the kind */
export function textPattern(kind: TextOwner, path: string): string | null {
  const key = `${kind}\u0000${path}`
  const known = patternFound.get(key)
  if (known !== undefined) return known
  const steps = parseTextPath(path)
  const found = steps ? PATTERNS[kind].find(([, p]) => fits(p, steps))?.[0] ?? null : null
  if (patternFound.size < 10_000) patternFound.set(key, found)
  return found
}

/**
 * The text at a path of an owner: `holds` false when what holds it is not there (a cut-out by an id the part has not, a
 * gap past the end of the list, a finish the part has not); the text '' when it is there and says nothing.
 */
export function textAt(owner: object, path: string): { holds: boolean; text: string } {
  const steps = parseTextPath(path)
  if (!steps) return { holds: false, text: '' }
  let v: unknown = owner
  for (let i = 0; i < steps.length; i++) {
    if (!isPlain(v)) return { holds: false, text: '' }
    const s = steps[i]
    let next: unknown = v[s.name]
    if (s.index !== undefined) next = Array.isArray(next) ? next[s.index] : undefined
    else if (s.id !== undefined) next = Array.isArray(next) ? next.find((x) => isPlain(x) && x.id === s.id) : undefined
    if (i === steps.length - 1) {
      if (s.index !== undefined || s.id !== undefined) return { holds: false, text: '' }
      return { holds: true, text: typeof next === 'string' ? next : '' }
    }
    v = next
  }
  return { holds: false, text: '' }
}

/** The owner with the text at a path set (undefined: taken away), copied along the path; throws where nothing holds it */
function withTextAt<T extends object>(owner: T, path: string, text: string | undefined): T {
  const steps = parseTextPath(path)
  if (!steps || !textAt(owner, path).holds) throw new Error(`abrichten:text-not-held ${path}`)
  const set = (v: Record<string, unknown>, i: number): Record<string, unknown> => {
    const s = steps[i]
    if (i === steps.length - 1) {
      const { [s.name]: _old, ...rest } = v
      return text === undefined ? rest : { ...v, [s.name]: text }
    }
    const child = v[s.name]
    if (s.index === undefined && s.id === undefined) return { ...v, [s.name]: set(child as Record<string, unknown>, i + 1) }
    const list = child as Record<string, unknown>[]
    const at = s.index ?? list.findIndex((x) => isPlain(x) && x.id === s.id)
    return { ...v, [s.name]: list.map((x, k) => (k === at ? set(x, i + 1) : x)) }
  }
  return set(owner as Record<string, unknown>, 0) as T
}

/** Every path of an owner a pattern names whose holder is there, with the text it holds */
function pathsOf(owner: object, pattern: PatternStep[]): string[] {
  const out: string[] = []
  const go = (v: unknown, i: number, prefix: string): void => {
    if (!isPlain(v)) return
    const p = pattern[i]
    const names = p.key ? Object.keys(v).filter((k) => keyFits(p.key, k)) : [p.name]
    for (const name of names) {
      const at = prefix ? `${prefix}.${name}` : name
      if (i === pattern.length - 1) { out.push(at); continue }
      const child = v[name]
      if (p.sel === 'i') { if (Array.isArray(child)) child.forEach((x, k) => go(x, i + 1, `${at}[${k}]`)) }
      else if (p.sel === 'id') { if (Array.isArray(child)) for (const x of child) if (isPlain(x) && typeof x.id === 'string' && x.id && !/[.[\]]/.test(x.id)) go(x, i + 1, `${at}[id:${x.id}]`) }
      else go(child, i + 1, at)
    }
  }
  go(owner, 0, '')
  return out
}

// ── The hash a translation keeps ───────────────────────────────────────────────

/**
 * The hash of a text a translation was made to match (`TranslatedText.of`): 8 hex digits (utils/release hashText, a
 * change detector, not a seal); '' for no text, so a translation written while the field was empty keeps ''.
 */
export function textHash(text: string | undefined | null): string {
  return text ? hashText(text, true) : ''
}

// ── How the two languages of a text stand ───────────────────────────────────────

/** The language an owner's fields are written in: its own `base`, else the project's; undefined: not stated */
export function baseOf(owner: TextHolder, textLanguage: Lang | undefined): Lang | undefined {
  const base = owner.translations?.base
  return isLang(base) ? base : textLanguage
}

/**
 * How the two languages of one text stand, computed from the field's text and the translation's record, never stored:
 *  unstated          no language is stated (Project.textLanguage, Translations.base): the text reads as written, no marks
 *  empty             no text in either language
 *  untranslated      only the field's language has the text: the other is not translated
 *  translatedOnly    the field is empty, the other language has a text: only in that language
 *  same              reads the same in both languages (a name, a size)
 *  inStep            both say the same thing: the translation was made to the field's text as it is
 *  translationOlder  the field's text changed since the translation was made to it: the translation is the older side
 *  originalOlder     a person changed the translation after both were in step: the field's text is the older side
 *  bothChanged       both changed since they were in step: to check
 * Which side is older is kept only for this; neither language is shown as the original and the other as a translation.
 */
export const TEXT_STATES = ['unstated', 'empty', 'untranslated', 'translatedOnly', 'same', 'inStep', 'translationOlder', 'originalOlder', 'bothChanged'] as const
export type TextState = (typeof TEXT_STATES)[number]

const readable = (r: unknown): r is TranslatedText => isPlain(r) && typeof r.of === 'string' && (typeof r.text === 'string' ? r.text !== '' : r.same === true)

/** The record of the translation of a text in a language, where there is one that reads */
export function translationOf(owner: TextHolder, path: string, lang: Lang): TranslatedText | undefined {
  const r = owner.translations?.[lang]?.[path]
  return readable(r) ? r : undefined
}

/**
 * The two sides of one text: the language its field is in, and the record of the other language. A text's field is in
 * its owner's language — but a quote is in the language it was said in: where its translation stands in the owner's own
 * language (and none in the other), the quote is in the other language (a German wording in an entry written in
 * English). `quoteIn` names a quote's language where no translation says it yet. null: no language is stated.
 */
export function textSides(kind: TextOwner, owner: TextHolder & object, path: string, textLanguage: Lang | undefined, quoteIn?: Lang): { base: Lang; other: Lang; record?: TranslatedText } | null {
  const own = baseOf(owner, textLanguage)
  if (!own) return null
  let base = own
  if (isQuote(kind, path)) {
    if (quoteIn) base = quoteIn
    else if (!translationOf(owner, path, otherLang(own)) && translationOf(owner, path, own)) base = otherLang(own)
  }
  const record = translationOf(owner, path, otherLang(base))
  return { base, other: otherLang(base), ...(record ? { record } : {}) }
}

/** The state of a text between its field and the translation beside it (TextState) */
export function textState(kind: TextOwner, owner: TextHolder & object, path: string, textLanguage: Lang | undefined): TextState {
  const sides = textSides(kind, owner, path, textLanguage)
  return sides ? relation(textAt(owner, path).text, sides.record) : 'unstated'
}

function relation(original: string, r: TranslatedText | undefined): TextState {
  if (!r) return original ? 'untranslated' : 'empty'
  if (r.same) return !original ? 'empty' : r.of === textHash(original) ? 'same' : 'translationOlder'
  if (!original) return 'translatedOnly'
  if (r.of === textHash(original)) return r.ahead ? 'originalOlder' : 'inStep'
  return r.ahead ? 'bothChanged' : 'translationOlder'
}

/** What stands in one language's place for a text */
export interface ShownText {
  /** The text that stands ('' when neither language has one) */
  text: string
  /** The language `text` is in; null when no language is stated */
  lang: Lang | null
  /** `text` is in the language asked for; false: the other language stands in its place, with its tag */
  own: boolean
  state: TextState
  /** What stands is the older side, or both changed since they were in step */
  older: boolean
  /** What stands was written by a script or the assistant and not read by a person in the window since */
  unread?: TextDoor
  /** A quote: it stays as it was said; a translation of it reads as the translation of a quote */
  quote: boolean
}

/** The text of an owner at a path as it stands in a language (the window's reading, decision 0420) */
export function shownText(kind: TextOwner, owner: TextHolder & object, path: string, lang: Lang, textLanguage: Lang | undefined): ShownText {
  const quote = isQuote(kind, path)
  const original = textAt(owner, path).text
  const sides = textSides(kind, owner, path, textLanguage)
  if (!sides) return { text: original, lang: null, own: true, state: 'unstated', older: false, quote }
  const { base, other, record: r } = sides
  const state = relation(original, r)
  const unread = r?.unread && TEXT_DOORS.includes(r.unread) ? { unread: r.unread } : {}
  if (lang === base) {
    if (original) return { text: original, lang: base, own: true, state, older: state === 'originalOlder' || state === 'bothChanged', quote }
    if (r?.text) return { text: r.text, lang: other, own: false, state, older: false, ...unread, quote }
    return { text: '', lang: base, own: true, state, older: false, quote }
  }
  const older = state === 'translationOlder' || state === 'bothChanged'
  if (r?.same && original) return { text: original, lang, own: true, state, older, ...unread, quote }
  if (r?.text) return { text: r.text, lang, own: true, state, older, ...unread, quote }
  return { text: original, lang: base, own: false, state, older: false, quote }
}

/**
 * The language a record's labels and names are written in as the project is now (E89): its text language (none where it
 * states none), and each part whose texts are in the other (its own base). What a release and a printed plan set keep
 * beside the labels and names they record, in no fingerprint, so a part that is gone is said with its own tag.
 */
export function recordedIn(project: Pick<Project, 'assemblies' | 'textLanguage'>): RecordedIn {
  const tl = isLang(project.textLanguage) ? project.textLanguage : undefined
  if (!tl) return {}
  const parts: Record<string, Lang> = {}
  for (const a of project.assemblies) for (const b of a.boards) { const base = baseOf(b, tl); if (base && base !== tl) parts[b.id] = base }
  return { lang: tl, ...(Object.keys(parts).length ? { parts } : {}) }
}

/** The language a record of a part is in: a language; null where none was stated when it was recorded (said as
 *  written); undefined for a record older than the rule (the language the project states now is taken) */
export const recordedLang = (r: RecordedIn | undefined, id: string | undefined): Lang | null | undefined =>
  (r ? (id ? r.parts?.[id] : undefined) ?? r.lang ?? null : undefined)

/** A record's language as a file holds it: what reads is kept (an unknown field too), what does not is left out */
export function cleanRecordedIn(v: unknown): RecordedIn | undefined {
  if (!isPlain(v)) return undefined
  const out: RecordedIn & Record<string, unknown> = { ...v }
  if (out.lang !== undefined && !isLang(out.lang)) delete out.lang
  if (out.parts !== undefined) {
    const parts = isPlain(out.parts) ? Object.fromEntries(Object.entries(out.parts).filter(([, l]) => isLang(l))) as Record<string, Lang> : {}
    if (Object.keys(parts).length) out.parts = parts
    else delete out.parts
  }
  return out
}

/** A quote as said, in its own language, and — where that is not the language asked for — its translation beside it */
export interface QuoteSaid {
  /** the quote as said */
  said: string
  /** its language; null where none is stated */
  saidIn: Lang | null
  /** its translation into the language asked for, where the quote is in the other language and has one that is not
   *  older than it */
  translation?: { text: string; unread?: TextDoor }
  /** its translation into the language asked for is older than the quote (the quote changed since): not shown as current */
  older?: true
}

/**
 * A quote in a language (the owner's word, spec 13): as said, and its translation beside it where the quote was said in
 * the other language — the one rule for a person's wording, a source, a page's title and passage, and the words of an
 * acceptance on a person's word (utils/byWord wordSaid).
 */
export function quoteSaid(kind: TextOwner, owner: TextHolder & object, path: string, lang: Lang, textLanguage: Lang | undefined): QuoteSaid {
  const said = textAt(owner, path).text
  const sides = textSides(kind, owner, path, textLanguage)
  if (!sides || !said) return { said, saidIn: sides?.base ?? null }
  if (sides.base === lang || !sides.record) return { said, saidIn: sides.base }
  const shown = shownText(kind, owner, path, lang, textLanguage)
  if (shown.older) return { said, saidIn: sides.base, older: true }
  return { said, saidIn: sides.base, ...(shown.own && shown.text && shown.text !== said ? { translation: { text: shown.text, ...(shown.unread ? { unread: shown.unread } : {}) } } : {}) }
}

/** The tag a text in the other language than a print's carries: " [DE]", " [EN]" */
export const textTag = (lang: Lang): string => ` [${lang.toUpperCase()}]`
/** The mark of a text a script or the assistant wrote and no person has read (a print's foot note says what it means) */
export const UNREAD_MARK = '†'

/**
 * A text as a print in one language says it (decision 0420): in that language and current, as it is; a text a script or
 * the assistant wrote and no person read, with "†"; without one in that language, the other language's with its tag
 * (" [DE]"); where that language's text is the older side, the newer side's with its tag; where both changed, the
 * field's text (in the field's language as it is, in the other with its tag). Unstated: as written.
 */
export function printText(kind: TextOwner, owner: TextHolder & object, path: string, lang: Lang, textLanguage: Lang | undefined): string {
  const p = printedText(kind, owner, path, lang, textLanguage)
  return p.text ? `${p.text}${p.unread ? UNREAD_MARK : ''}${p.tag ? textTag(p.tag) : ''}` : ''
}

/** What a print says of a text, in its pieces (printText joins them; a print counts its marks by them) */
export interface PrintedText {
  /** The text that is printed ('' for none) */
  text: string
  /** Written by a script or the assistant and not read by a person: printed with "†" */
  unread: boolean
  /** The language `text` is in where it is not the print's: printed with its tag (" [DE]"); null: none */
  tag: Lang | null
  /** own: in the print's language and current; other: that language has none, the other's stands; older: that
   *  language's text is the older side, the newer stands; changed: both changed since they were in step; plain: no
   *  language stated, or nothing to print */
  why: 'own' | 'other' | 'older' | 'changed' | 'plain'
}

/** A text as a print in one language says it, in its pieces (the rule: printText) */
export function printedText(kind: TextOwner, owner: TextHolder & object, path: string, lang: Lang, textLanguage: Lang | undefined): PrintedText {
  const s = shownText(kind, owner, path, lang, textLanguage)
  if (s.state === 'unstated' || !s.text) return { text: s.text, unread: false, tag: null, why: 'plain' }
  if (!s.own) return { text: s.text, unread: !!s.unread, tag: s.lang as Lang, why: 'other' }
  if (!s.older) return { text: s.text, unread: !!s.unread, tag: null, why: 'own' }
  const other = shownText(kind, owner, path, otherLang(lang), textLanguage)
  if (s.state === 'bothChanged' && lang === textSides(kind, owner, path, textLanguage)?.base) return { text: s.text, unread: false, tag: null, why: 'changed' }
  if (!other.text) return { text: '', unread: false, tag: null, why: 'plain' }
  return { text: other.text, unread: !!other.unread, tag: other.lang as Lang, why: s.state === 'bothChanged' ? 'changed' : 'older' }
}

/**
 * Whether a search finds a text (decision 0420): 'own' where the text that stands in the language asked for holds it,
 * 'other' where only the other language's does (a hit in the other language says so), null where neither does.
 * Case is not told apart.
 */
export function textMatches(kind: TextOwner, owner: TextHolder & object, path: string, query: string, lang: Lang, textLanguage: Lang | undefined): 'own' | 'other' | null {
  const q = query.trim().toLowerCase()
  if (!q) return 'own'
  const shown = shownText(kind, owner, path, lang, textLanguage)
  if (shown.text.toLowerCase().includes(q)) return shown.own ? 'own' : 'other'
  const others = [textAt(owner, path).text, ...TEXT_LANGS.map((l) => translationOf(owner, path, l)?.text ?? '')]
  return others.some((t) => t.toLowerCase().includes(q)) ? 'other' : null
}

/** A name kept as two fields, one per language (TEXT_PAIRS): a material, a hardware item */
export interface TextPair { name: string; nameEn?: string }

/** A pair's name as it stands in a language: German `name`, English `nameEn`; equal, it reads the same */
export function pairText(item: TextPair, lang: Lang): ShownText {
  const en = typeof item.nameEn === 'string' && item.nameEn ? item.nameEn : ''
  if (lang === 'en' && !en) return { text: item.name, lang: 'de', own: false, state: 'untranslated', older: false, quote: false }
  return { text: lang === 'de' ? item.name : en, lang, own: true, state: en === item.name ? 'same' : 'inStep', older: false, quote: false }
}

/**
 * The resolver of one language, bound to the project's stated text language: what the window and a print read every text
 * through. `tx(kind, owner, path)` is the text that stands; `shown`, `print`, `matches` and `pair` as above.
 */
export interface Texts {
  (kind: TextOwner, owner: TextHolder & object, path: string): string
  readonly lang: Lang
  readonly textLanguage: Lang | undefined
  shown(kind: TextOwner, owner: TextHolder & object, path: string): ShownText
  print(kind: TextOwner, owner: TextHolder & object, path: string): string
  matches(kind: TextOwner, owner: TextHolder & object, path: string, query: string): 'own' | 'other' | null
  pair(item: TextPair): ShownText
}

/** The texts of a project (or of its entries, with the project's text language) in a language */
export function textsOf(project: Pick<Project, 'textLanguage'>, lang: Lang): Texts {
  const textLanguage = isLang(project.textLanguage) ? project.textLanguage : undefined
  const tx = ((kind: TextOwner, owner: TextHolder & object, path: string) => shownText(kind, owner, path, lang, textLanguage).text) as Texts
  return Object.assign(tx, {
    lang, textLanguage,
    shown: (kind: TextOwner, owner: TextHolder & object, path: string) => shownText(kind, owner, path, lang, textLanguage),
    print: (kind: TextOwner, owner: TextHolder & object, path: string) => printText(kind, owner, path, lang, textLanguage),
    matches: (kind: TextOwner, owner: TextHolder & object, path: string, query: string) => textMatches(kind, owner, path, query, lang, textLanguage),
    pair: (item: TextPair) => pairText(item, lang)
  })
}

// ── What a change does (section 3 of the design; the store and the doors call these) ──

/** Who writes: a person in the window, or a script or the assistant through their door (with the hash the request names) */
export type TextWriter = { by: 'person' } | { by: TextDoor; of?: string }

/** The owner with its translations set; an empty language and empty translations are taken away, `translations` last */
function withTranslations<T extends TextHolder>(owner: T, t: Translations): T {
  const kept: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(t)) if (v !== undefined && !(isPlain(v) && TEXT_LANGS.includes(k as Lang) && !Object.keys(v).length)) kept[k] = v
  const { translations: _old, ...rest } = owner as TextHolder & Record<string, unknown>
  return (Object.keys(kept).length ? { ...rest, translations: kept } : rest) as unknown as T
}

function withRecord<T extends TextHolder>(owner: T, lang: Lang, path: string, r: TranslatedText | undefined): T {
  const t = owner.translations ?? {}
  const { [path]: _old, ...others } = t[lang] ?? {}
  return withTranslations(owner, { ...t, [lang]: r ? { ...others, [path]: r } : others })
}

/** Two records that say the same: text, hash, the marks `ahead` and `same`; with `unread` too unless `door` is false */
const sameRecord = (a: TranslatedText | undefined, b: TranslatedText | undefined, door = true): boolean =>
  a === b || (!!a && !!b && a.text === b.text && a.of === b.of && !!a.ahead === !!b.ahead && !!a.same === !!b.same && !!a.app === !!b.app && (!door || a.unread === b.unread))

/**
 * A text written in a language: in the owner's own language the field, in the other its translation. `text` null or
 * blank takes it away. The text is cleaned by its field's rule. What it does to the other side (design section 3):
 *  - a person writes a side that was the older one, or where both changed, or the first translation, or a translation
 *    a door wrote that no person had read: both are in step (`of` the hash of the field's text, `ahead` dropped); a side
 *    that was not older: the other side becomes the older one (a new field's text leaves `of` as it is; a new
 *    translation gets `ahead`); what a person wrote is read;
 *  - a script or the assistant writes a translation: `of` the hash of the field's text now (or the hash its request
 *    names, so a text changed since lands as older), `unread` its door; it writes a field's text: nothing else changes,
 *    the state follows from the hash.
 * A quote is written in its own language as the field and in the other as its translation (textSides; `quoteIn` names a
 * quote's language where no translation says it yet).
 * Throws where no language is stated (the store asks first) and where nothing holds the text.
 */
export function writeText<T extends TextHolder & object>(kind: TextOwner, owner: T, path: string, lang: Lang, text: string | null, writer: TextWriter, textLanguage: Lang | undefined, quoteIn?: Lang): T {
  const rule = textRule(kind, path)
  if (!rule) throw new Error(`abrichten:no-text ${kind} ${path}`)
  const sides = textSides(kind, owner, path, textLanguage, quoteIn)
  if (!sides) throw new Error('abrichten:text-language-unstated')
  if (!textAt(owner, path).holds) throw new Error(`abrichten:text-not-held ${path}`)
  const { base, other, record: r } = sides
  const clean = text === null ? '' : cleanText(rule, text)
  const original = textAt(owner, path).text
  if (lang === base) {
    if (clean === original) return owner
    const next = withTextAt(owner, path, clean || undefined)
    if (writer.by !== 'person' || !r) return next
    const state = relation(original, r)
    // the field's side was the older one, or both changed: now in step; else the translation becomes the older side
    if (state === 'originalOlder' || state === 'bothChanged') {
      const { ahead: _a, ...rest } = r
      return withRecord(next, other, path, { ...rest, of: textHash(clean) })
    }
    return next
  }
  if (!clean) return r || owner.translations?.[lang]?.[path] !== undefined ? withRecord(owner, lang, path, undefined) : owner
  if (writer.by !== 'person') {
    const made: TranslatedText = { text: clean, of: writer.of ?? textHash(original), unread: writer.by }
    return r && r.text === clean && r.of === made.of && !r.ahead ? owner : withRecord(owner, lang, path, made)
  }
  // the same text again tells nothing new (a person reads and confirms with confirmTexts)
  if (r?.text === clean) return owner
  const state = relation(original, r)
  // a translation a door wrote and no person read: what the person writes in its place is the translation of the field
  // as it is (decision 0422), not a change that makes the field the older side
  const inStep = !r || !original || state === 'translationOlder' || state === 'bothChanged' || !!r.unread
  const made: TranslatedText = inStep ? { text: clean, of: textHash(original) } : { text: clean, of: (r as TranslatedText).of, ahead: true }
  return sameRecord(r, made) ? owner : withRecord(owner, lang, path, made)
}

/** The other language of a text reads the same as the field's (a name, a size); a script's or the assistant's is not read */
export function sameText<T extends TextHolder & object>(kind: TextOwner, owner: T, path: string, writer: TextWriter, textLanguage: Lang | undefined, quoteIn?: Lang): T {
  if (!textRule(kind, path)) throw new Error(`abrichten:no-text ${kind} ${path}`)
  const sides = textSides(kind, owner, path, textLanguage, quoteIn)
  if (!sides) throw new Error('abrichten:text-language-unstated')
  const original = textAt(owner, path).text
  if (!original) throw new Error(`abrichten:no-text-to-match ${path}`)
  const made: TranslatedText = { of: writer.by === 'person' ? textHash(original) : writer.of ?? textHash(original), same: true, ...(writer.by === 'person' ? {} : { unread: writer.by }) }
  return sameRecord(sides.record, made) ? owner : withRecord(owner, sides.other, path, made)
}

// ── A table of texts written outside the file (design section 6 of spec 13) ─────────────────────────────────────

/**
 * One row of a table of texts: `old` is the text in the table's language (or `oldLang`), `new` the text as the file
 * holds it now. Without `kind`, `id` and `path` the row is every text whose field reads exactly `new`; with them that
 * one text (`id` not for the project). The one row rule for the project file (store/textActions withTextTable) and the
 * entries file (design/designModel takeTextTable).
 */
export interface TextTableRow { old: string; new: string; oldLang?: Lang; kind?: TextOwner; id?: string; path?: string }

const TABLE_ROW_FIELDS = new Set(['old', 'new', 'oldLang', 'kind', 'id', 'path'])

/** Why a row of a table does not read, or null: the field at fault ('' for the row itself, or a field it does not
 *  know). `kinds`: the owners of the file the table is for */
export function textTableRowProblem(v: unknown, kinds: readonly TextOwner[]): { field: string } | null {
  if (!isPlain(v)) return { field: '' }
  const extra = Object.keys(v).find((k) => !TABLE_ROW_FIELDS.has(k))
  if (extra) return { field: extra }
  for (const k of ['old', 'new']) if (typeof v[k] !== 'string' || !(v[k] as string).trim()) return { field: k }
  if (v.oldLang !== undefined && !isLang(v.oldLang)) return { field: 'oldLang' }
  if (v.kind === undefined && v.id === undefined && v.path === undefined) return null
  if (!(kinds as readonly unknown[]).includes(v.kind)) return { field: 'kind' }
  if (typeof v.path !== 'string' || !textRule(v.kind as TextOwner, v.path)) return { field: 'path' }
  return (v.kind === 'project' ? v.id === undefined : typeof v.id === 'string' && v.id !== '') ? null : { field: 'id' }
}

/** What a row did to one text: taken (in step with the text as it is), older (taken, but the field moved on since the
 *  table was made against `new`), same (reads the same in both languages), skipped (the row's language is the text's
 *  own), unchanged (the file had it so already), unstated (no language is stated for the text: nothing taken) */
export type TextTableDid = 'taken' | 'older' | 'same' | 'skipped' | 'unchanged' | 'unstated'

/**
 * One text of an owner taken from a row, in the row's language (`oldLang`, else `lang`), as the other language of the
 * text: made against `new` (its hash: one whose field moved on since lands as older); `old` equal to `new` says the text
 * reads the same in both languages. `by`: a door's reads "not read by a person" with its door until a person reads it;
 * a person's table is read. The one rule of a table's row, for both files.
 */
export function takeTextRow<T extends TextHolder & object>(kind: TextOwner, owner: T, path: string, row: TextTableRow, lang: Lang, by: 'person' | TextDoor, textLanguage: Lang | undefined): { owner: T; did: TextTableDid } {
  const sides = textSides(kind, owner, path, textLanguage)
  if (!sides) return { owner, did: 'unstated' }
  if (sides.base === (row.oldLang ?? lang)) return { owner, did: 'skipped' }
  // written as a door with `of` the hash of `new`, so a field that moved on since reads as older; a person's then read
  const writer: TextWriter = { by: by === 'person' ? 'script' : by, of: textHash(row.new) }
  const same = row.old === row.new
  const field = textAt(owner, path).text
  if (same && !field) return { owner, did: 'unchanged' }
  let next = same ? sameText(kind, owner, path, writer, textLanguage) : writeText(kind, owner, path, row.oldLang ?? lang, row.old, writer, textLanguage)
  const written = next.translations?.[sides.other]?.[path]
  if (by === 'person' && written?.unread) { const { unread: _u, ...read } = written; next = withRecord(next, sides.other, path, read) }
  if (next === owner || JSON.stringify(next) === JSON.stringify(owner)) return { owner, did: 'unchanged' }
  return { owner: next, did: same ? 'same' : field === row.new ? 'taken' : 'older' }
}

/** The states where one side of a text is older than the other, or both changed since they were in step */
const OLDER_STATES: readonly TextState[] = ['translationOlder', 'originalOlder', 'bothChanged']

/**
 * Whether a person can confirm a translation in the window, "Read, says the same" (decisions 0422, 0444, 0451): one a
 * script or the assistant wrote that no person read, one whose side is older than the other or where both changed, and
 * one a person's word accepted outside the window that nobody read here (`byWord`). The one rule for every place that
 * offers it: the text field, an entry's two columns and the Texts panel. A name kept as two fields has no translation.
 */
export function confirmableText(record: TranslatedText | undefined | null, state: TextState, byWord: boolean): boolean {
  return !!record && (!!record.unread || OLDER_STATES.includes(state) || byWord)
}

/**
 * A person read a text in both languages and says they say the same (in the window only; the store refuses a script and
 * the assistant): each translation named (all, without paths) is in step with the field's text and read.
 */
export function confirmTexts<T extends TextHolder & object>(kind: TextOwner, owner: T, paths: readonly string[] | undefined, textLanguage: Lang | undefined): T {
  let next = owner
  const all = TEXT_LANGS.flatMap((l) => Object.keys(owner.translations?.[l] ?? {}))
  for (const path of paths ?? [...new Set(all)]) {
    const sides = textSides(kind, owner, path, textLanguage)
    const r = sides?.record
    if (!sides || !r || !textAt(owner, path).holds || !textRule(kind, path)) continue
    const { ahead: _a, unread: _u, ...rest } = r
    const made = { ...rest, of: textHash(textAt(owner, path).text) }
    if (!sameRecord(r, made)) next = withRecord(next, sides.other, path, made)
  }
  return next
}

/**
 * States the language an owner's fields are written in (an object made while the window was not in the project's text
 * language). Refused where the owner holds translations in that language: which side is the original is not swapped.
 */
export function setTextBase<T extends TextHolder>(owner: T, lang: Lang): T {
  if (Object.keys(owner.translations?.[lang] ?? {}).length) throw new Error(`abrichten:text-base-taken ${lang}`)
  if (owner.translations?.base === lang) return owner
  return withTranslations(owner, { ...(owner.translations ?? {}), base: lang })
}

/**
 * After a run of a script or the assistant: every translation it made or changed reads "not read by a person" (the
 * door's mark, decision 0422 of the store's part); what it did not touch keeps its mark — also where the run wrote it
 * back without the mark (only a person in the window takes a mark off). What the app wrote in its own words (`app`,
 * decision 0427) is not the door's: it keeps what it says, also when a door's run made it (a room element without a
 * name, a copy of a part named in the app's words).
 */
export function unreadAfter<T extends TextHolder>(before: TextHolder | undefined, after: T, door: TextDoor): T {
  const t = after.translations
  if (!t) return after
  let changed = false
  const out: Translations = { ...t }
  for (const lang of TEXT_LANGS) {
    const block = t[lang]
    if (!isPlain(block)) continue
    const marked = Object.fromEntries(Object.entries(block).map(([path, r]) => {
      const was = before?.translations?.[lang]?.[path]
      if (!readable(r) || r.unread === door || r.app) return [path, r]
      if (readable(was) && sameRecord(was, r, false)) {
        if (r.unread || !was.unread) return [path, r]
        changed = true
        return [path, { ...r, unread: was.unread }]
      }
      changed = true
      return [path, { ...r, unread: door }]
    }))
    out[lang] = marked
  }
  return changed ? { ...after, translations: out } : after
}

// ── Every text of a project ─────────────────────────────────────────────────────

/** An owner of texts in a project: its kind, its id (null for the project), where it is in the file, its name there */
export interface TextOwnerAt { kind: TextOwner; owner: TextHolder & object; id: string | null; at: string }

/** Every owner of texts in a project file, in the file's order (the project first) */
export function textOwners(project: Project): TextOwnerAt[] {
  const out: TextOwnerAt[] = [{ kind: 'project', owner: project, id: null, at: '' }]
  project.assemblies.forEach((a, i) => {
    out.push({ kind: 'assembly', owner: a, id: a.id, at: `assemblies[${i}]` })
    a.boards.forEach((b, j) => out.push({ kind: 'board', owner: b, id: b.id, at: `assemblies[${i}].boards[${j}]` }))
    a.joints.forEach((j, k) => out.push({ kind: 'joint', owner: j, id: j.id, at: `assemblies[${i}].joints[${k}]` }))
  })
  project.assemblySteps?.forEach((s, i) => out.push({ kind: 'step', owner: s, id: s.id, at: `assemblySteps[${i}]` }))
  project.room?.elements.forEach((e, i) => out.push({ kind: 'roomElement', owner: e, id: e.id, at: `room.elements[${i}]` }))
  project.keyDimensions?.forEach((k, i) => out.push({ kind: 'keyDimension', owner: k, id: k.id, at: `keyDimensions[${i}]` }))
  project.customHardware?.forEach((h, i) => out.push({ kind: 'hardware', owner: h, id: h.id, at: `customHardware[${i}]` }))
  return out
}

/** One text, for a listing and the Texts panel: both languages, its state and the record of its translation */
export interface TextRow {
  kind: TextOwner | 'material'
  id: string | null
  /** The text's path in its owner; for a pair 'name' */
  path: string
  /** Its pattern in TEXT_PATHS */
  pattern: string
  /** The language of the owner's fields; null where none is stated, and for a pair */
  base: Lang | null
  state: TextState
  /** The field's text ('' where the field is empty); for a pair the German name */
  original: string
  /** What each language holds of its own */
  texts: Partial<Record<Lang, string>>
  /** The record of the translation, where there is one */
  record?: TranslatedText
  quote: boolean
  /** A name kept as two fields (TEXT_PAIRS) */
  pair: boolean
}

/** Every text an owner holds, or has a translation of: one row per text (an owner of the entries file too) */
export function ownerTextRows(kind: TextOwner, owner: TextHolder & object, id: string | null, textLanguage: Lang | undefined): TextRow[] {
  const out: TextRow[] = []
  for (const [pattern, steps] of PATTERNS[kind]) {
    for (const path of pathsOf(owner, steps)) {
      const original = textAt(owner, path).text
      const sides = textSides(kind, owner, path, textLanguage)
      const base = sides?.base ?? null, record = sides?.record
      if (!original && !record) continue
      const state = sides ? relation(original, record) : 'unstated'
      const texts: Partial<Record<Lang, string>> = {}
      if (sides && original) texts[sides.base] = original
      if (sides && record) texts[sides.other] = record.same ? original : record.text
      out.push({ kind, id, path, pattern, base, state, original, texts, ...(record ? { record } : {}), quote: FIELDS[kind][pattern].quote === true, pair: false })
    }
  }
  return out
}

/** Every text of a project file: each owner's texts, and the names of its materials and hardware kept as pairs */
export function listTexts(project: Project): TextRow[] {
  const textLanguage = isLang(project.textLanguage) ? project.textLanguage : undefined
  const pairRow = (kind: 'material' | 'hardware', item: TextPair & { id: string }): TextRow => {
    const de = pairText(item, 'de'), en = pairText(item, 'en')
    return { kind, id: item.id, path: 'name', pattern: 'name', base: null, state: en.state, original: item.name, texts: { de: de.text, ...(en.own ? { en: en.text } : {}) }, quote: false, pair: true }
  }
  return [
    ...textOwners(project).flatMap((o) => ownerTextRows(o.kind, o.owner, o.id, textLanguage)),
    ...(project.customMaterials ?? []).map((m) => pairRow('material', m)),
    ...(project.customHardware ?? []).map((h) => pairRow('hardware', h))
  ]
}

// ── Reading translations from a file ────────────────────────────────────────────

/** A text cleaned by its field's rule; '' where nothing is left */
export function cleanText(rule: TextRule, v: unknown): string {
  if (typeof v !== 'string') return ''
  if (rule === 'line') return cleanName(v, '')
  if (rule === 'short') return cleanShortName(v, MAX_STORED_SHORT_NAME)
  return v.trim() ? v : ''
}

const HASH = /^[0-9a-f]{1,64}$/

/** A record as a file holds it, or null where it does not read; `clean`: its text cleaned by the rule (the project file),
 *  else the text must be one as it is (the entries file, which repairs nothing) */
function readRecord(v: unknown, rule: TextRule, clean: boolean): TranslatedText | null {
  if (!isPlain(v)) return null
  if (typeof v.of !== 'string' || !(v.of === '' || HASH.test(v.of))) return null
  if (v.ahead !== undefined && v.ahead !== true) return null
  if (v.same !== undefined && v.same !== true) return null
  if (v.unread !== undefined && !(TEXT_DOORS as readonly unknown[]).includes(v.unread)) return null
  if (v.app !== undefined && v.app !== true) return null
  if (v.same) return v.text === undefined ? (v as unknown as TranslatedText) : null
  const text = clean ? cleanText(rule, v.text) : typeof v.text === 'string' && v.text.trim() ? v.text : ''
  if (!text) return null
  return (text === v.text ? v : { ...v, text }) as unknown as TranslatedText
}

/** A translation kept as it is but not read: a path that is no text of its owner, one whose holder is gone, or one of a
 *  project that states no language for its texts. Named once on loading (utils/loadChanges), never shown. */
export interface KeptText { lang: string; path: string; why: 'path' | 'gone' }

/**
 * An owner's translations as loading reads them (the project file, which repairs and reports; utils/validateProject):
 * not an object, dropped; a `base` that is no language, dropped; a record in the owner's own language (its `base`, else
 * the project's), dropped — its text is the field — but for a quote said in the other language, which has its
 * translation there (textSides); a record that does not read, dropped; a text cleaned by its field's rule. Each of these
 * the load report says. Kept as they are and named: a language this build does not know (an unknown field, decision
 * 0017), a path that is no text of the owner, and one whose holder is gone. The order of what stays is kept; a language
 * left with nothing is dropped.
 */
export function cleanTranslations(v: unknown, kind: TextOwner, owner: object, textLanguage: Lang | undefined): { translations?: Translations; kept: KeptText[] } {
  const kept: KeptText[] = []
  if (!isPlain(v)) return { kept }
  const base = isLang(v.base) ? v.base : textLanguage
  const out: Record<string, unknown> = {}
  for (const [k, block] of Object.entries(v)) {
    if (k === 'base') { if (isLang(block)) out[k] = block; continue }
    if (!isLang(k)) { out[k] = block; continue }
    if (!isPlain(block)) continue
    const records: Record<string, unknown> = {}
    for (const [path, r] of Object.entries(block)) {
      const pattern = textPattern(kind, path)
      // a path this build does not know: kept as it is, whatever it holds (a newer build's)
      if (!pattern) { records[path] = r; kept.push({ lang: k, path, why: 'path' }); continue }
      // the owner's own language: only the translation of a quote said in the other language, where that has none
      if (k === base && !(FIELDS[kind][pattern].quote && !readable((v[otherLang(base)] as Record<string, unknown> | undefined)?.[path]))) continue
      const record = readRecord(r, FIELDS[kind][pattern].rule, true)
      if (!record) continue
      records[path] = record
      if (!textAt(owner, path).holds) kept.push({ lang: k, path, why: 'gone' })
    }
    if (k !== base || Object.keys(records).length) out[k] = records
  }
  return Object.keys(out).length ? { translations: out as Translations, kept } : { kept }
}

/**
 * An owner's translations as the entries file is checked (design/designModel readDesign: nothing is repaired): what does
 * not read is a problem — not an object, a `base` that is no language, a language block that is no object, a record in
 * the owner's own language (its `base`) but for a quote said in the other language, a record that does not read; a
 * language or a path this build does not know, or a path whose holder is gone, is an unknown field, kept and named.
 */
export function checkTranslations(v: unknown, kind: TextOwner, owner: object): { bad: { field: string; value: unknown }[]; unknown: string[] } {
  const bad: { field: string; value: unknown }[] = [], unknown: string[] = []
  if (!isPlain(v)) return { bad: [{ field: '', value: v }], unknown }
  if (v.base !== undefined && !isLang(v.base)) bad.push({ field: 'base', value: v.base })
  for (const [k, block] of Object.entries(v)) {
    if (k === 'base') continue
    if (!isLang(k)) { unknown.push(k); continue }
    if (!isPlain(block)) { bad.push({ field: k, value: block }); continue }
    for (const [path, r] of Object.entries(block)) {
      const pattern = textPattern(kind, path)
      if (!pattern) { unknown.push(`${k}.${path}`); continue }
      if (k === v.base && !(FIELDS[kind][pattern].quote && !readable((v[otherLang(k)] as Record<string, unknown> | undefined)?.[path]))) {
        bad.push({ field: `${k}.${path}`, value: r })
        continue
      }
      if (!readRecord(r, FIELDS[kind][pattern].rule, false)) bad.push({ field: `${k}.${path}`, value: r })
      else if (!textAt(owner, path).holds) unknown.push(`${k}.${path}`)
      else if (isPlain(r)) for (const f of Object.keys(r)) if (!['text', 'of', 'ahead', 'same', 'unread', 'app'].includes(f)) unknown.push(`${k}.${path}.${f}`)
    }
  }
  return { bad, unknown }
}

/**
 * Every translation of a loaded project that is kept and not read, by owner (KeptText), and whether the project holds
 * translations although it states no language for its texts (they are then kept and not read until it does).
 */
export function keptTexts(project: Project): { owners: { at: TextOwnerAt; kept: KeptText[] }[]; unstated: number } {
  const textLanguage = isLang(project.textLanguage) ? project.textLanguage : undefined
  const owners: { at: TextOwnerAt; kept: KeptText[] }[] = []
  let unstated = 0
  for (const at of textOwners(project)) {
    const t = at.owner.translations
    if (!isPlain(t)) continue
    if (!baseOf(at.owner, textLanguage) && TEXT_LANGS.some((l) => isPlain(t[l]) && Object.keys(t[l] as object).length)) unstated++
    const { kept } = cleanTranslations(t, at.kind, at.owner, textLanguage)
    if (kept.length) owners.push({ at, kept })
  }
  return { owners, unstated }
}

// ── What loading fills in ───────────────────────────────────────────────────────

/**
 * The words loading fills in where a file gives no usable text (utils/validateProject; utils/roomModel, utils/keyDims),
 * in both languages (the owner's word, spec 13): German as before; in a project that states its text language, the
 * field takes that language's word and the other language stands beside it (withDefaultText).
 */
export const LOADER_DEFAULTS = {
  project: { path: 'name', de: 'Projekt', en: 'Project' },
  assembly: { path: 'name', de: 'Baugruppe', en: 'Assembly' },
  board: { path: 'name', de: 'Brett', en: 'Board' },
  step: { path: 'title', de: 'Schritt {n}', en: 'Step {n}' },
  roomElement: { path: 'name', de: 'Raumelement', en: 'Room element' },
  keyDimension: { path: 'name', de: 'Maß', en: 'Dimension' }
} as const satisfies Partial<Record<TextOwner, { path: string } & Record<Lang, string>>>
export type DefaultedOwner = keyof typeof LOADER_DEFAULTS

/** The name a new project is given (store/useProjectStore): one text in the window's language, since a new project states
 *  no language for its texts yet (decision 0427) */
export const NEW_PROJECT_NAME: Readonly<Record<Lang, string>> = Object.freeze({ de: 'Neues Projekt', en: 'New project' })

/** A loader's word in a language ("Schritt 3") */
export const defaultText = (kind: DefaultedOwner, lang: Lang, n = 1): string => LOADER_DEFAULTS[kind][lang].replace('{n}', String(n))

/**
 * An owner whose text loading filled in (the file gave none that reads), in a project that states its text language:
 * the field in the owner's language, the other language's word beside it, in step and marked as the app's (withAppText,
 * decision 0427). Where the file already has a translation of that text it stays. Without a stated language the German
 * word stays, as before.
 */
export function withDefaultText<T extends TextHolder & object>(kind: DefaultedOwner, owner: T, textLanguage: Lang | undefined, n = 1): T {
  const base = baseOf(owner, textLanguage)
  if (!base) return owner
  const path = LOADER_DEFAULTS[kind].path
  const words: AppText = { de: defaultText(kind, 'de', n), en: defaultText(kind, 'en', n) }
  if (owner.translations?.[otherLang(base)]?.[path] === undefined) return withAppText(kind, owner, path, words, textLanguage, base)
  const own = defaultText(kind, base, n)
  return textAt(owner, path).text === own ? owner : withTextAt(owner, path, own)
}

// ── What the app writes in its own words ────────────────────────────────────────

/**
 * The app's own words for one text in a language (decision 0427): the words, or the words with the door of a text they
 * are made of that no person has read (a step's title the app makes from the names of its parts, one of which a script
 * translated). An app word with a text a person wrote in it (a part's name in a step's title) is the app's too: the app
 * puts both together, in each language from the texts as they stand there.
 */
export type AppWord = string | { text: string; unread?: TextDoor }
/** The app's own words for one text, in each language */
export type AppText = Readonly<Record<Lang, AppWord>>

const appWord = (w: AppWord): { text: string; unread?: TextDoor } => (typeof w === 'string' ? { text: w } : w)

/** The app's words for one text from what it says in each language (`say`: its word list in a language) */
export const appText = (say: (lang: Lang) => AppWord): AppText => ({ de: say('de'), en: say('en') })

/** The app's words in a language, as plain text */
export const appWordIn = (words: AppText, lang: Lang): string => appWord(words[lang]).text

/**
 * An owner with a text written in the app's own words, in both languages at once (decision 0427): the field in the
 * language the owner's fields are in (its `base`, else the project's text language), the other language beside it, in
 * step with the field and marked as the app's (`app`): no script or assistant wrote it, and no person needs to read it to
 * vouch for it. Where the two languages read alike the other is "the same" (a number, a name). Where what the app put
 * together holds a text a door wrote and no person read, the record keeps that door's mark (it is the pair's one mark).
 * A record of that text there was is replaced. Without a stated language: the field in `writing` (the window's
 * language), nothing beside it — one text, as before. The field's words cleaned by its rule; none in the field's
 * language: the owner as it is. Throws where nothing holds the text (as writeText).
 *
 * An object the app makes holds no translations yet: its fields are then in the project's text language, and it needs
 * no `base` (store/textActions madeIn leaves an object that holds translations as it is). An object that also holds a
 * text a person typed in the window's language says first that it is written in that language (madeIn), and its app
 * words go into its fields in that language.
 */
export function withAppText<T extends TextHolder & object>(kind: TextOwner, owner: T, path: string, words: AppText, textLanguage: Lang | undefined, writing: Lang): T {
  const rule = textRule(kind, path)
  if (!rule) throw new Error(`abrichten:no-text ${kind} ${path}`)
  if (!textAt(owner, path).holds) throw new Error(`abrichten:text-not-held ${path}`)
  const base = baseOf(owner, textLanguage)
  const own = cleanText(rule, appWord(words[base ?? writing]).text)
  if (!own) return owner
  const next = textAt(owner, path).text === own ? owner : withTextAt(owner, path, own)
  if (!base) return next
  const other = appWord(words[otherLang(base)])
  const there = cleanText(rule, other.text)
  const unread = other.unread ?? appWord(words[base]).unread
  const record: TranslatedText | undefined = !there ? undefined
    : there === own ? { of: textHash(own), same: true, app: true, ...(unread ? { unread } : {}) }
      : { text: there, of: textHash(own), app: true, ...(unread ? { unread } : {}) }
  const was = next.translations?.[otherLang(base)]?.[path]
  if (record ? sameRecord(was, record) : was === undefined) return next
  return withRecord(next, otherLang(base), path, record)
}

// ── Fingerprints ────────────────────────────────────────────────────────────────

/**
 * A value as a fingerprint reads it (decision 0419): without the translations an owner keeps beside its texts, so adding,
 * changing or confirming a translation moves no release, plan set, finding's mark or entry's link. Of an owner, or a
 * list of owners; an owner holds no other owner at any place that hashes one whole, so the owner's own field is all.
 * What holds none is handed back as it is.
 */
export function withoutTranslations<T>(v: T): T {
  if (Array.isArray(v)) return (v.some((x) => isPlain(x) && 'translations' in x) ? v.map((x) => withoutTranslations(x)) : v) as T
  if (!isPlain(v) || !('translations' in v)) return v
  const { translations: _t, ...rest } = v
  return rest as T
}
