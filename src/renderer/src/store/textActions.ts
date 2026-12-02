import type { AcceptedTexts, Assembly, Lang, Project, TextDoor, TranslatedText, Translations } from '../types/furniture'
import {
  LOADER_DEFAULTS, PROJECT_OWNERS, TEXT_LANGS, baseOf, cleanText, confirmTexts, isLang, isQuote, listTexts, sameText,
  setTextBase, shownText, textAt, textHash, textOwners, textPattern, textRule, textSides, translationOf, unreadAfter, writeText,
  type TextHolder, type TextOwner, type TextRow, type TextState, type TextWriter
} from '../utils/texts'
import {
  acceptOwnerTexts, acceptedCount, acceptedHash, inScope, isWordScope, ownerKey, projectWordOf, stampsWithout, withStamps, wordRefusal, wordStamp,
  type PersonWord, type WordScope
} from '../utils/byWord'
import { cleanShortName, defaultShortName, MAX_STORED_SHORT_NAME, partLabels, partTitle } from '../utils/partLabel'
import type { TextWriterKind } from './textSource'

/*
 * What the project store's text actions do to a project (spec 13 part P1, decision 0422): set the language the texts
 * are written in, write a text in a language, state an object's own language, confirm, take a table of texts written
 * elsewhere, mark what a door wrote — and what a new object and a copy carry. Pure functions on a project; the store
 * (store/useProjectStore) runs them in one change each, the door (store/projectActions) asks them why it refuses. The
 * rule of a text and its other language is utils/texts: every write goes through its writeText, sameText,
 * confirmTexts, setTextBase and unreadAfter.
 */

type Owner = TextHolder & object

const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The language a project states for its texts, or undefined */
export const statedLanguage = (project: Pick<Project, 'textLanguage'>): Lang | undefined => (isLang(project.textLanguage) ? project.textLanguage : undefined)

// ── Which object a text action names ───────────────────────────────────────────────

/** One object of the project that holds texts, as an action names it: `{ "board": "b7" }`, `{ "project": true }` */
export type TextTarget =
  | { project: true } | { assembly: string } | { board: string } | { joint: string } | { step: string }
  | { roomElement: string } | { keyDimension: string } | { hardware: string }

/** The kind and id of an object that holds texts (null for the project) */
export interface TextPlace { kind: TextOwner; id: string | null }

/** The place a target names, or null where it is none: one key, a kind of the project file, an id (true for the project) */
export function targetPlace(target: unknown): TextPlace | null {
  if (!isPlain(target)) return null
  const keys = Object.keys(target)
  if (keys.length !== 1 || !(PROJECT_OWNERS as readonly string[]).includes(keys[0])) return null
  const kind = keys[0] as TextOwner
  if (kind === 'project') return target.project === true ? { kind, id: null } : null
  const id = target[kind]
  return typeof id === 'string' && id ? { kind, id } : null
}

/** The target of a place */
export const targetOf = (place: TextPlace): TextTarget => (place.kind === 'project' ? { project: true } : { [place.kind]: place.id } as unknown as TextTarget)

const byId = <T extends { id: string }>(list: readonly T[] | undefined, id: string | null): T | undefined => list?.find((x) => x.id === id)

/** The object a place names in a project, or undefined */
export function ownerAt(project: Project, place: TextPlace): Owner | undefined {
  switch (place.kind) {
    case 'project': return project
    case 'assembly': return byId(project.assemblies, place.id)
    case 'board': for (const a of project.assemblies) { const b = byId(a.boards, place.id); if (b) return b } return undefined
    case 'joint': for (const a of project.assemblies) { const j = byId(a.joints, place.id); if (j) return j } return undefined
    case 'step': return byId(project.assemblySteps, place.id)
    case 'roomElement': return byId(project.room?.elements, place.id)
    case 'keyDimension': return byId(project.keyDimensions, place.id)
    case 'hardware': return byId(project.customHardware, place.id)
  }
  return undefined
}

/** A list with the entry of `id` replaced by fn's; the same list where there is none or fn changes nothing */
function swapIn<T extends { id: string }>(list: T[], id: string | null, fn: (o: Owner) => Owner): T[] {
  const i = list.findIndex((x) => x.id === id)
  if (i < 0) return list
  const next = fn(list[i]) as T
  return next === list[i] ? list : list.map((x, k) => (k === i ? next : x))
}

/** The project with fn applied to the object at a place; the same project where it is not there or fn changes nothing.
 *  The time of the change is the store's. */
export function withOwner(project: Project, place: TextPlace, fn: (o: Owner) => Owner): Project {
  const keep = <K extends keyof Project>(key: K, value: Project[K]): Project => (value === project[key] ? project : { ...project, [key]: value })
  switch (place.kind) {
    case 'project': return fn(project) as Project
    case 'assembly': return keep('assemblies', swapIn(project.assemblies, place.id, fn))
    case 'board':
    case 'joint': {
      const key = place.kind === 'board' ? 'boards' : 'joints'
      const assemblies = project.assemblies.map((a) => {
        const list = swapIn(a[key] as { id: string }[], place.id, fn)
        return list === a[key] ? a : { ...a, [key]: list }
      })
      return keep('assemblies', assemblies.every((a, i) => a === project.assemblies[i]) ? project.assemblies : assemblies as Assembly[])
    }
    case 'step': return project.assemblySteps ? keep('assemblySteps', swapIn(project.assemblySteps, place.id, fn)) : project
    case 'roomElement': {
      const room = project.room
      if (!room) return project
      const elements = swapIn(room.elements, place.id, fn)
      return elements === room.elements ? project : { ...project, room: { ...room, elements } }
    }
    case 'keyDimension': return project.keyDimensions ? keep('keyDimensions', swapIn(project.keyDimensions, place.id, fn)) : project
    case 'hardware': return project.customHardware ? keep('customHardware', swapIn(project.customHardware, place.id, fn)) : project
  }
  return project
}

/** An object with its translations as the last of its fields, as a file holds them (decision 0418) */
export function translationsLast<T extends Owner>(owner: T): T {
  const keys = Object.keys(owner)
  if (owner.translations === undefined || keys[keys.length - 1] === 'translations') return owner
  const { translations, ...rest } = owner as T & Record<string, unknown>
  return { ...rest, translations } as unknown as T
}

const writerOf = (who: TextWriterKind, of?: string): TextWriter => (who === 'person' ? { by: 'person' } : { by: who, ...(of !== undefined ? { of } : {}) })

// ── The language of a project's texts ──────────────────────────────────────────────

/**
 * Whether a translation reads by the project's text language: an object without a language of its own (`base`) that
 * holds a translation. The language is then not changed: which side is the original would swap under it.
 */
export function textsHangOnLanguage(project: Project): boolean {
  return textOwners(project).some(({ owner }) => {
    const t = owner.translations
    return isPlain(t) && !isLang(t.base) && TEXT_LANGS.some((l) => isPlain(t[l]) && Object.keys(t[l] as object).length > 0)
  })
}

/** The project with its texts' language stated (null: not stated), right after the window's `language`; the same
 *  project where it is so already, or where a translation reads by it (textsHangOnLanguage) */
export function withTextLanguage(project: Project, lang: Lang | null): Project {
  const now = statedLanguage(project) ?? null
  if (now === lang || (lang !== null && !isLang(lang)) || textsHangOnLanguage(project)) return project
  const { textLanguage: _old, ...rest } = project
  if (lang === null) return rest as Project
  // where the file has it, it stays in its place; else it follows the window's language
  if (project.textLanguage !== undefined) return { ...project, textLanguage: lang }
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(rest)) {
    if (k === 'translations' && !('textLanguage' in out)) out.textLanguage = lang
    out[k] = v
    if (k === 'language') out.textLanguage = lang
  }
  if (!('textLanguage' in out)) out.textLanguage = lang
  return out as unknown as Project
}

// ── Writing texts ──────────────────────────────────────────────────────────────────

/** A text as an action writes it: the text (null or blank takes it away), or `{ same: true }`: the other language
 *  reads the same as this one (a name, a size) */
export type TextValue = string | null | { same: true }
export interface TextsOptions {
  /** By path: the hash of the text a door's translation was made against (a listing's `of`); a text changed since lands as older */
  of?: Record<string, string>
  /** By path, for a quote: the language it was said in, where no translation says it yet */
  quoteIn?: Record<string, Lang>
}

const isSameValue = (v: unknown): v is { same: true } => isPlain(v) && Object.keys(v).length === 1 && v.same === true
const HASH_RE = /^(?:[0-9a-f]{1,64})?$/
/** The texts that are never empty in the language they are written in: those loading fills in (LOADER_DEFAULTS) */
const REQUIRED = new Set(Object.entries(LOADER_DEFAULTS).map(([kind, d]) => `${kind}\u0000${d.path}`))

/** Why a text action is refused, for the door's words (store/projectActions); null: it is taken */
export type TextRefusal =
  | { why: 'target' | 'lang' | 'unstated' | 'empty' }
  | { why: 'notText' | 'notHeld' | 'required' | 'value' | 'of' | 'quoteIn' | 'sameSide'; path: string }
  | { why: 'wordTaken'; word: string }
  | { why: 'baseTaken'; lang: Lang }

/** An assembly's short word of its own in a language: the field's in the field's language, its translation's in the other */
const ownShortWord = (a: Assembly, lang: Lang, textLanguage: Lang | undefined): string => {
  const shown = shownText('assembly', a, 'shortName', lang, textLanguage)
  return shown.own ? cleanShortName(shown.text, MAX_STORED_SHORT_NAME) : ''
}

/**
 * The short word of an assembly's part labels as it stands in a language: its own short word there; else the field's
 * short word (a word kept for both, "UL", until the other language has one); else the first word of its name as it
 * stands there. Two assemblies with parts never share one in a language (setTexts; setAssemblyShortName in the field's).
 */
export function shortWordIn(a: Assembly, lang: Lang, textLanguage: Lang | undefined): string {
  return ownShortWord(a, lang, textLanguage) || cleanShortName(a.shortName, MAX_STORED_SHORT_NAME) ||
    defaultShortName(shownText('assembly', a, 'name', lang, textLanguage).text)
}

/** Why `withTexts` would be refused, or null */
export function textsRefusal(project: Project, target: unknown, lang: unknown, texts: unknown, opts: TextsOptions = {}): TextRefusal | null {
  const place = targetPlace(target)
  const owner = place ? ownerAt(project, place) : undefined
  if (!place || !owner) return { why: 'target' }
  if (!isLang(lang)) return { why: 'lang' }
  if (!isPlain(texts) || Object.keys(texts).length === 0) return { why: 'empty' }
  const tl = statedLanguage(project)
  for (const [path, value] of Object.entries(texts)) {
    const rule = textRule(place.kind, path)
    if (!rule) return { why: 'notText', path }
    if (!textAt(owner, path).holds) return { why: 'notHeld', path }
    if (!(typeof value === 'string' || value === null || isSameValue(value))) return { why: 'value', path }
    const of = opts.of?.[path]
    if (of !== undefined && !(typeof of === 'string' && HASH_RE.test(of))) return { why: 'of', path }
    const quoteIn = opts.quoteIn?.[path]
    if (quoteIn !== undefined && !(isLang(quoteIn) && isQuote(place.kind, path))) return { why: 'quoteIn', path }
    const sides = textSides(place.kind, owner, path, tl, quoteIn)
    if (!sides) return { why: 'unstated' }
    const blank = value === null || (typeof value === 'string' && !cleanText(rule, value))
    if (lang === sides.base && blank && REQUIRED.has(`${place.kind}\u0000${path}`)) return { why: 'required', path }
    if (isSameValue(value) && (lang !== sides.other || !textAt(owner, path).text)) return { why: 'sameSide', path }
  }
  // the short word of the part labels stays one assembly's in each language (as setAssemblyShortName holds it)
  if (place.kind === 'assembly' && 'shortName' in texts) {
    const after = ownerAt(withTexts(project, target as TextTarget, lang, texts as Record<string, TextValue>, 'person', opts), place) as Assembly
    const word = shortWordIn(after, lang, tl)
    const key = word.toLocaleLowerCase(lang)
    if (key && project.assemblies.some((o) => o.id !== after.id && o.boards.length > 0 && shortWordIn(o, lang, tl).toLocaleLowerCase(lang) === key)) return { why: 'wordTaken', word }
  }
  return null
}

/**
 * Renaming keeps the part labels, in each language (as the store's renameAssembly): an assembly with parts whose short
 * word in that language comes from its name keeps the word it had, where it had a name of its own there.
 */
function keptWord(before: Assembly, after: Assembly, lang: Lang, tl: Lang | undefined, writer: TextWriter): Assembly {
  if (before === after || before.boards.length === 0) return after
  // the word does not come from the name where a short word stands (shortWordIn)
  if (ownShortWord(before, lang, tl) || cleanShortName(before.shortName, MAX_STORED_SHORT_NAME)) return after
  const old = shownText('assembly', before, 'name', lang, tl)
  const word = old.own ? defaultShortName(old.text) : ''
  if (!word || word === defaultShortName(shownText('assembly', after, 'name', lang, tl).text)) return after
  return writeText('assembly', after, 'shortName', lang, word, writer, tl)
}

/**
 * The project with texts of one object written in a language (utils/texts writeText, sameText): in the object's own
 * language its fields, in the other their translations. A person's writing is read; a door's reads "not read by a
 * person", against the hash its request names (`of`). The short word of an assembly is cleaned as one typed; renaming
 * an assembly keeps its part labels. Only after textsRefusal said null.
 */
export function withTexts(project: Project, target: TextTarget, lang: Lang, texts: Record<string, TextValue>, who: TextWriterKind, opts: TextsOptions = {}): Project {
  const place = targetPlace(target)
  if (!place) return project
  const tl = statedLanguage(project)
  return withOwner(project, place, (owner) => {
    let next = owner
    for (const [path, value] of Object.entries(texts)) {
      const writer = writerOf(who, opts.of?.[path])
      const quoteIn = opts.quoteIn?.[path]
      if (isSameValue(value)) { next = sameText(place.kind, next, path, writer, tl, quoteIn); continue }
      const text = place.kind === 'assembly' && path === 'shortName' && typeof value === 'string' ? cleanShortName(value) : value
      const written = writeText(place.kind, next, path, lang, text, writer, tl, quoteIn)
      next = place.kind === 'assembly' && path === 'name' ? keptWord(next as Assembly, written as Assembly, lang, tl, writer) : written
    }
    return next === owner ? owner : translationsLast(next)
  })
}

/** Why `withBase` would be refused, or null: the object holds translations in the language it would be written in */
export function baseRefusal(project: Project, target: unknown, lang: unknown): TextRefusal | null {
  const place = targetPlace(target)
  const owner = place ? ownerAt(project, place) : undefined
  if (!place || !owner) return { why: 'target' }
  if (lang !== null && !isLang(lang)) return { why: 'lang' }
  const becomes = lang ?? statedLanguage(project)
  if (becomes && Object.keys(owner.translations?.[becomes] ?? {}).length) return { why: 'baseTaken', lang: becomes }
  return null
}

/** The project with an object's own language stated (utils/texts setTextBase), or taken back (null: the project's) */
export function withBase(project: Project, target: TextTarget, lang: Lang | null): Project {
  const place = targetPlace(target)
  if (!place || baseRefusal(project, target, lang)) return project
  return withOwner(project, place, (owner) => {
    if (lang) return translationsLast(setTextBase(owner, lang))
    const t = owner.translations
    if (!t || t.base === undefined) return owner
    const { base: _b, ...rest } = t
    const { translations: _t, ...fields } = owner as Owner & Record<string, unknown>
    return (Object.keys(rest).length ? { ...fields, translations: rest } : fields) as Owner
  })
}

/** Why `withTextsConfirmed` would be refused, or null */
export function confirmRefusal(project: Project, target: unknown, lang: unknown, paths: unknown): TextRefusal | null {
  const place = targetPlace(target)
  if (!place || !ownerAt(project, place)) return { why: 'target' }
  if (!isLang(lang)) return { why: 'lang' }
  if (paths !== undefined && !(Array.isArray(paths) && paths.every((p) => typeof p === 'string'))) return { why: 'value', path: String(paths) }
  for (const path of (paths as string[] | undefined) ?? []) if (!textRule(place.kind, path)) return { why: 'notText', path }
  return null
}

/**
 * The project with an object's texts confirmed by a person who read them in `lang` (utils/texts confirmTexts): each
 * named (all, without paths) is in step in both languages and read. Only a person, in the window: the door refuses it
 * to a script and the assistant, and the store to anyone but a person.
 */
export function withTextsConfirmed(project: Project, target: TextTarget, paths?: readonly string[]): Project {
  const place = targetPlace(target)
  if (!place) return project
  const tl = statedLanguage(project)
  const confirmed = withOwner(project, place, (owner) => confirmTexts(place.kind, owner, paths, tl))
  // read in the window: no longer "accepted on a word, not read" (decision 0444)
  return withStamps(confirmed, stampsWithout(confirmed.acceptedByWord, ownerKey(place.kind, place.id), paths))
}

/** One object's texts a person confirms: the object, and the paths (all of them without) */
export interface ConfirmItem { target: TextTarget; paths?: readonly string[] }

/**
 * The project with the texts of several objects confirmed by a person who read them (withTextsConfirmed, each in turn):
 * "confirm all shown" of the Texts panel (decision 0442), one change and so one undo step. Only a person, in the window:
 * the store refuses anyone else, and no door has it.
 */
export function withManyTextsConfirmed(project: Project, items: readonly ConfirmItem[]): Project {
  let out = project
  for (const item of items) out = withTextsConfirmed(out, item.target, item.paths)
  return out
}

/** Why `withAcceptedByWord` would be refused, or null: a word without a name, a day or words; a scope that names no
 *  object of the project (by the ids it names that are none) */
export function wordAcceptRefusal(project: Project, scope: unknown, word: unknown): { why: 'scope' } | { why: 'word'; field: string } | { why: 'scopeIds'; ids: string[] } | null {
  if (!isWordScope(scope)) return { why: 'scope' }
  const bad = wordRefusal(word)
  if (bad) return { why: 'word', field: bad }
  if (scope === 'all') return null
  const ids = new Set(textOwners(project).map((o) => (o.kind === 'project' ? project.id : o.id as string)))
  const unknown = scope.filter((id) => !ids.has(id))
  return unknown.length ? { why: 'scopeIds', ids: unknown } : null
}

/**
 * The project with its translations accepted on a person's word (decision 0444, utils/byWord): of every object of the
 * scope ('all', or the objects whose ids are named — the project by its own id), every translation a script or the
 * assistant wrote that no person read loses that mark, and every one an earlier word accepted that still stands so is
 * accepted again; one new acceptance holds them all, and the earlier ones give up what it holds. How many texts it
 * holds, and how many lost their mark. Entered by a script only: the store refuses the window and the assistant.
 */
export function withAcceptedByWord(project: Project, scope: WordScope, word: PersonWord): { project: Project; accepted: number; unmarked: number } {
  let out = project
  let stamps = project.acceptedByWord
  const texts: Record<string, AcceptedTexts> = {}
  let accepted = 0, unmarked = 0
  for (const o of textOwners(project)) {
    if (!inScope(scope, o.kind === 'project' ? project.id : o.id as string)) continue
    const key = ownerKey(o.kind, o.id)
    // what an earlier word holds of it now
    const before: AcceptedTexts = {}
    for (const lang of TEXT_LANGS) {
      for (const path of Object.keys(o.owner.translations?.[lang] ?? {})) {
        if (projectWordOf(stamps, o.kind, o.id, o.owner, lang, path)) before[lang] = { ...before[lang], [path]: acceptedHash(translationOf(o.owner, path, lang) as TranslatedText) }
      }
    }
    const done = acceptOwnerTexts(o.owner, before)
    if (!acceptedCount(done.texts)) continue
    texts[key] = done.texts
    accepted += acceptedCount(done.texts)
    unmarked += done.unmarked
    stamps = stampsWithout(stamps, key)
    if (done.owner !== o.owner) out = withOwner(out, { kind: o.kind, id: o.id }, () => translationsLast(done.owner as Owner))
  }
  if (!accepted) return { project, accepted: 0, unmarked: 0 }
  return { project: withStamps(out, [...(stamps ?? []), { ...wordStamp(word), texts }]), accepted, unmarked }
}

// ── What a new object and a copy carry ─────────────────────────────────────────────

/**
 * A new object made while texts are written in another language than the project's (the window's language, a request's
 * `writtenIn`, store/textSource): its fields are in that language, and it says so (`translations.base`). Where the
 * project states no language, the writing language is the project's, or the object brings translations of its own
 * (a copy, a door's object), nothing is added.
 */
export function madeIn<T extends Owner>(owner: T, textLanguage: Lang | undefined, writing: Lang | undefined): T {
  if (!isLang(textLanguage) || !isLang(writing) || writing === textLanguage || owner.translations !== undefined) return owner
  return { ...owner, translations: { base: writing } }
}

/**
 * An object replaced by a description that says nothing of its translations (a room element, a key dimension written
 * again whole) keeps those of the one it replaces: they stand beside its texts, and a text changed since reads as older.
 * A description with `translations` of its own gives them.
 */
export function keptTranslations<T extends Owner>(replaced: Owner | undefined, read: T, given: unknown): T {
  if (!replaced?.translations || (isPlain(given) && 'translations' in given)) return read
  return { ...read, translations: replaced.translations }
}

/** The word the app adds to the name of a copy, in each language */
export const COPY_WORD: Readonly<Record<Lang, string>> = Object.freeze({ de: ' (Kopie)', en: ' (copy)' })

/** The name of a copy: its original's, with the copy's word in the language that name is written in (German where none is stated, as before) */
export const copyName = (owner: Owner & { name: string }, textLanguage: Lang | undefined): string => `${owner.name}${COPY_WORD[baseOf(owner, textLanguage) ?? 'de']}`

/** A translation of a text that a copy changed by a word the app added: the same word in the other language, in step where it was */
function followed(r: TranslatedText, was: string, now: string, base: Lang | undefined, lang: Lang): TranslatedText {
  if (was === now || !was || !now.startsWith(was)) return r
  const added = now.slice(was.length)
  const there = base && added === COPY_WORD[base] ? COPY_WORD[lang] : added
  const inStep = r.of === textHash(was)
  if (r.same) {
    if (!inStep) return r
    return there === added ? { ...r, of: textHash(now) } : { text: `${was}${there}`, of: textHash(now), ...(r.unread ? { unread: r.unread } : {}) }
  }
  return typeof r.text === 'string' ? { ...r, text: `${r.text}${there}`, ...(inStep ? { of: textHash(now) } : {}) } : r
}

/**
 * The translations of a copy (a duplicate, a split's new piece, the piece that stays): those of its original for the
 * texts the copy holds. A text held under another path in the copy (a cut-out under a new id: `rename`) follows it; a
 * text the copy changed by a word the app adds ("(Kopie)", " (2)") takes that word in the other language and stays as it
 * stood; a text the copy does not hold is not carried. A path that is no text of its kind is kept as it is.
 */
export function copiedTexts<T extends Owner>(kind: TextOwner, from: Owner, to: T, textLanguage: Lang | undefined, rename: (path: string) => string = (p) => p): T {
  const { translations: _t, ...fields } = to as T & Record<string, unknown>
  const t = from.translations
  if (!isPlain(t)) return (to.translations === undefined ? to : fields) as T
  const base = baseOf(from, textLanguage)
  const out: Record<string, unknown> = {}
  for (const [k, block] of Object.entries(t)) {
    if (!isLang(k) || !isPlain(block)) { out[k] = block; continue }
    const records: Record<string, unknown> = {}
    for (const [path, r] of Object.entries(block)) {
      const at = rename(path)
      if (!textPattern(kind, path)) { records[path] = r; continue }
      if (!textAt(to, at).holds) continue
      records[at] = isPlain(r) ? followed(r as unknown as TranslatedText, textAt(from, path).text, textAt(to, at).text, base, k) : r
    }
    if (Object.keys(records).length) out[k] = records
  }
  return (Object.keys(out).length ? { ...fields, translations: out } : fields) as unknown as T
}

// ── What a door wrote ──────────────────────────────────────────────────────────────

/** One text a door marks as not read by a person: the translation of `path` in `lang` of the object `target` names */
export interface TextMark { target: TextTarget; lang: Lang; path: string }

const placeKey = (kind: TextOwner, id: string | null): string => `${kind}\u0000${id ?? ''}`

/** Why `withUnreadMarks` would be refused, or null */
export function marksRefusal(project: Project, marks: unknown): TextRefusal | null {
  if (!Array.isArray(marks) || marks.length === 0) return { why: 'empty' }
  for (const m of marks) {
    if (!isPlain(m)) return { why: 'empty' }
    const place = targetPlace(m.target)
    if (!place || !ownerAt(project, place)) return { why: 'target' }
    if (!isLang(m.lang)) return { why: 'lang' }
    if (typeof m.path !== 'string' || !textRule(place.kind, m.path)) return { why: 'notText', path: String(m.path) }
  }
  return null
}

/** The project with the named translations marked as written by `door` and not read by a person (utils/texts
 *  unreadAfter); one that has no record, or is marked already, stays as it is */
export function withUnreadMarks(project: Project, door: TextDoor, marks: readonly TextMark[]): Project {
  const byPlace = new Map<string, { place: TextPlace; marks: TextMark[] }>()
  for (const m of marks) {
    const place = targetPlace(m.target)
    if (!place) continue
    const key = placeKey(place.kind, place.id)
    byPlace.set(key, { place, marks: [...(byPlace.get(key)?.marks ?? []), m] })
  }
  let out = project
  for (const { place, marks: own } of byPlace.values()) {
    out = withOwner(out, place, (owner) => {
      const t = owner.translations
      if (!t) return owner
      // what the owner was before the door wrote the named texts: without them, so unreadAfter marks exactly those
      const before: Translations = { ...t }
      for (const m of own) {
        const r = t[m.lang]?.[m.path]
        if (!r || r.unread) continue
        const { [m.path]: _r, ...others } = before[m.lang] ?? {}
        before[m.lang] = others
      }
      return unreadAfter({ translations: before }, owner, door)
    })
  }
  return out
}

/**
 * What a door's run left to be marked (decision 0422): every translation it made or changed that does not say its
 * door, and every one whose mark it took off (utils/texts unreadAfter), by the objects of `before` and `after`.
 */
export function unreadMarks(before: Project, after: Project, door: TextDoor): TextMark[] {
  const was = new Map(textOwners(before).map((o) => [placeKey(o.kind, o.id), o.owner]))
  const out: TextMark[] = []
  for (const o of textOwners(after)) {
    if (!o.owner.translations) continue
    const marked = unreadAfter(was.get(placeKey(o.kind, o.id)), o.owner, door)
    if (marked === o.owner) continue
    for (const lang of TEXT_LANGS) {
      for (const [path, r] of Object.entries(marked.translations?.[lang] ?? {})) {
        // a translation the run accepted on a person's word, as it accepted it, bears no mark of its door (decision 0444)
        if (projectWordOf(after.acceptedByWord, o.kind, o.id, o.owner, lang, path)) continue
        if (r !== o.owner.translations?.[lang]?.[path]) out.push({ target: targetOf(o), lang, path })
      }
    }
  }
  return out
}

/** How many translations of `after` a run made or changed and no person has read: each marked, and not as it was before */
export function unreadByRun(before: Project, after: Project): number {
  const was = new Map(textOwners(before).map((o) => [placeKey(o.kind, o.id), o.owner]))
  let n = 0
  for (const o of textOwners(after)) {
    const old = was.get(placeKey(o.kind, o.id))?.translations
    for (const lang of TEXT_LANGS) {
      for (const [path, r] of Object.entries(o.owner.translations?.[lang] ?? {})) {
        if (isPlain(r) && r.unread && JSON.stringify(r) !== JSON.stringify(old?.[lang]?.[path])) n++
      }
    }
  }
  return n
}

// ── A table of texts written elsewhere (design section 6) ─────────────────────────

/**
 * One row of a table: `old` is the text in the table's language (or `oldLang`), `new` the text as the project holds it.
 * Without `kind`, the row is every text whose field holds exactly `new`; with `kind`, `id` (not for the project) and
 * `path`, that one text.
 */
export interface TextTableRow { old: string; new: string; oldLang?: Lang; kind?: TextOwner; id?: string; path?: string }

/** What a row did to a text: written (`taken`), "the same in both languages" (`same`), already so (`unchanged`), its
 *  field is in the row's language already (`skipped`), or a material's or hardware item's name, two fields of their own
 *  (`pair`, not written: their `nameEn`) */
export type TableDid = 'taken' | 'same' | 'unchanged' | 'skipped' | 'pair'
export interface TableText { kind: TextOwner | 'material'; id: string | null; path: string; did: TableDid }
/** A row as it was taken: what it did to each text it names (`notFound`: none; `mixed`: not the same to all) */
export interface TableRowDone { row: number; did: TableDid | 'notFound' | 'mixed'; texts: TableText[] }

const ROW_FIELDS = new Set(['old', 'new', 'oldLang', 'kind', 'id', 'path'])

/** Why `withTextTable` would be refused, or null: the language, a project that states none, rows that do not read (by number) */
export function tableRefusal(project: Project, lang: unknown, rows: unknown): { why: 'lang' | 'unstated' | 'empty' } | { why: 'rows'; rows: number[] } | null {
  if (!isLang(lang)) return { why: 'lang' }
  if (!statedLanguage(project)) return { why: 'unstated' }
  if (!Array.isArray(rows) || rows.length === 0) return { why: 'empty' }
  const bad = rows.flatMap((r, i): number[] => {
    if (!isPlain(r) || Object.keys(r).some((k) => !ROW_FIELDS.has(k))) return [i + 1]
    const text = (v: unknown): boolean => typeof v === 'string' && v.trim() !== ''
    if (!text(r.old) || !text(r.new) || (r.oldLang !== undefined && !isLang(r.oldLang))) return [i + 1]
    if (r.kind === undefined && r.id === undefined && r.path === undefined) return []
    if (!(PROJECT_OWNERS as readonly unknown[]).includes(r.kind) || typeof r.path !== 'string' || !textRule(r.kind as TextOwner, r.path)) return [i + 1]
    return (r.kind === 'project' ? r.id === undefined : typeof r.id === 'string' && r.id !== '') ? [] : [i + 1]
  })
  return bad.length ? { why: 'rows', rows: bad } : null
}

/**
 * The project with a table of texts taken (design section 6): each row, in its language (`oldLang`, else `lang`), as
 * the other language of the texts it names. A text taken is made against `new` (`of` its hash, so one whose field moved
 * on since lands as older); a door's reads "not read by a person", a person's is read. `old` equal to `new`: the same in
 * both languages. A text whose field is in the row's language already is skipped. Every row is said, in order.
 */
export function withTextTable(project: Project, lang: Lang, rows: readonly TextTableRow[], who: TextWriterKind): { project: Project; rows: TableRowDone[] } {
  const tl = statedLanguage(project)
  // every text by what its field holds, and the names kept as pairs, once
  const byText = new Map<string, TextRow[]>()
  for (const row of listTexts(project)) {
    const keys = row.pair ? Object.values(row.texts) : row.original ? [row.original] : []
    for (const k of new Set(keys)) byText.set(k, [...(byText.get(k) ?? []), row])
  }
  let current = project
  const done = rows.map((row, i): TableRowDone => {
    const inLang = row.oldLang ?? lang
    const named: { kind: TextOwner | 'material'; id: string | null; path: string; pair: boolean }[] = row.kind
      ? [{ kind: row.kind, id: row.kind === 'project' ? null : row.id ?? null, path: row.path as string, pair: false }]
      : (byText.get(row.new) ?? []).map((r) => ({ kind: r.kind, id: r.id, path: r.path, pair: r.pair }))
    const texts: TableText[] = []
    for (const n of named) {
      if (n.pair || n.kind === 'material') { texts.push({ kind: n.kind, id: n.id, path: n.path, did: 'pair' }); continue }
      const place: TextPlace = { kind: n.kind, id: n.id }
      const owner = ownerAt(current, place)
      const field = owner ? textAt(owner, n.path) : { holds: false, text: '' }
      const sides = owner ? textSides(n.kind, owner, n.path, tl) : null
      if (!owner || !field.holds || !sides || (row.old === row.new && !field.text)) continue
      if (sides.base === inLang) { texts.push({ kind: n.kind, id: n.id, path: n.path, did: 'skipped' }); continue }
      // a person's table is read; a door's says its door until a person reads it
      const writer: TextWriter = { by: who === 'person' ? 'script' : who, of: textHash(row.new) }
      const same = row.old === row.new
      let next = same ? sameText(n.kind, owner, n.path, writer, tl) : writeText(n.kind, owner, n.path, inLang, row.old, writer, tl)
      if (who === 'person' && next !== owner) next = withoutUnread(next, sides.other, n.path)
      texts.push({ kind: n.kind, id: n.id, path: n.path, did: next === owner ? 'unchanged' : same ? 'same' : 'taken' })
      if (next !== owner) current = withOwner(current, place, () => translationsLast(next))
    }
    const dids = new Set(texts.map((x) => x.did))
    return { row: i + 1, did: texts.length === 0 ? 'notFound' : dids.size === 1 ? texts[0].did : 'mixed', texts }
  })
  return { project: current, rows: done }
}

/** The record of a translation without its door's mark: what a person states is read */
function withoutUnread<T extends Owner>(owner: T, lang: Lang, path: string): T {
  const r = owner.translations?.[lang]?.[path]
  if (!r?.unread) return owner
  const { unread: _u, ...read } = r
  return { ...owner, translations: { ...owner.translations, [lang]: { ...owner.translations?.[lang], [path]: read } } }
}

// ── A listing for a translator ─────────────────────────────────────────────────────

/** Which texts a listing in one language holds: those without a text in it, those whose text in it is the older side,
 *  those whose text in it a door wrote and no person read, or all */
export const LISTED_STATES = ['missing', 'older', 'unread', 'all'] as const
export type ListedState = (typeof LISTED_STATES)[number]

/** One text of a listing: where it is, what it says in its field's language and in the language asked for */
export interface ListedText {
  kind: TextRow['kind']
  id: string | null
  path: string
  /** What the object is called, so a reader finds it: a part's label and name, an assembly's or a step's name */
  label: string
  /** The language of the field; null where none is stated, and for a pair */
  lang: Lang | null
  /** The field's text */
  original: string
  /** The hash of the field's text: given back with a translation (setTexts `of`), it lands as older if the field changed meanwhile */
  of?: string
  /** The text in the language asked for, where it has one of its own */
  text: string | null
  state: TextState
  unread?: TextDoor
  quote?: true
  pair?: true
}

const OLDER_IN_RECORD: readonly TextState[] = ['translationOlder', 'bothChanged']
const OLDER_IN_FIELD: readonly TextState[] = ['originalOlder', 'bothChanged']

/** Whether a text belongs to a listing in `lang` for `state` */
export function listedIn(row: TextRow, lang: Lang, state: ListedState): boolean {
  if (state === 'all') return true
  if (row.pair) return state === 'missing' && !row.texts[lang]
  if (row.base === null) return state === 'missing'
  const inField = row.base === lang
  if (state === 'missing') return inField ? row.state === 'translatedOnly' : row.state === 'untranslated'
  if (state === 'older') return (inField ? OLDER_IN_FIELD : OLDER_IN_RECORD).includes(row.state)
  return !inField && !!row.record?.unread
}

/** The texts of a project for a listing in `lang` (scripts/edit-project.mjs --texts), in the file's order */
export function textsFor(project: Project, lang: Lang, state: ListedState = 'all'): ListedText[] {
  const labels = partLabels(project.assemblies)
  const boards = new Map(project.assemblies.flatMap((a) => a.boards.map((b) => [b.id, b] as const)))
  const named = (list: readonly { id: string; name: string }[] | undefined): Map<string, string> => new Map((list ?? []).map((x) => [x.id, x.name]))
  const names = {
    assembly: named(project.assemblies), roomElement: named(project.room?.elements), keyDimension: named(project.keyDimensions),
    hardware: named(project.customHardware), material: named(project.customMaterials)
  }
  const joints = new Map(project.assemblies.flatMap((a) => a.joints.map((j) => [j.id, j] as const)))
  const steps = new Map((project.assemblySteps ?? []).map((s) => [s.id, s.title]))
  const boardTitle = (id: string): string => {
    const b = boards.get(id)
    return b ? partTitle(labels.get(id), b.name) : id
  }
  const label = (row: TextRow): string => {
    const id = row.id ?? ''
    switch (row.kind) {
      case 'project': return project.name
      case 'board': return boardTitle(id)
      case 'joint': { const j = joints.get(id); return j ? `${boardTitle(j.boardA)} – ${boardTitle(j.boardB)}` : id }
      case 'step': return steps.get(id) ?? id
      case 'assembly': case 'roomElement': case 'keyDimension': case 'hardware': case 'material': return names[row.kind].get(id) ?? id
    }
    return id
  }
  return listTexts(project).filter((row) => listedIn(row, lang, state)).map((row) => ({
    kind: row.kind, id: row.id, path: row.path, label: label(row), lang: row.base, original: row.original,
    ...(row.pair ? {} : { of: textHash(row.original) }),
    text: row.texts[lang] ?? null, state: row.state,
    ...(row.record?.unread && row.base !== lang ? { unread: row.record.unread } : {}),
    ...(row.quote ? { quote: true as const } : {}), ...(row.pair ? { pair: true as const } : {})
  }))
}
