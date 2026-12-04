import type { AcceptedTexts, Lang, Project, TranslatedText, Translations, WordAcceptance, WordStamp } from '../types/furniture'
import { TEXT_LANGS, UNREAD_MARK, isLang, otherLang, quoteSaid, textAt, textHash, textOwners, translationOf, type QuoteSaid, type TextHolder, type TextOwner } from './texts'

/*
 * A person's acceptance given in words outside the window, entered by a script (decision 0444): the one rule of what it
 * holds, what it accepts and how long it holds. Not a confirmation in the window — a person who reads a text there and
 * says it says the same confirms it (utils/texts confirmTexts) —, and never the assistant's: what it accepts reads
 * "accepted on the word of …, not read in the window", in the window, in the decisions log and in a print's head line.
 *
 * - It takes the stamp of a person's word: who gave it, the day, and the words as said (`by`, `at`, `wording`, none of
 *   them empty), through the script door (`via: 'script'`). The words stay as said; their translation stands beside them
 *   (`translation`, in the language they were not said in), written by that script and so marked "not read by a
 *   person" (decision 0451), read by the quote rule of an entry's wording (wordSaid).
 * - A translation it accepts loses the mark "not read by a person" (its door), and the stamp keeps the hash of the
 *   translation as it was accepted (acceptedHash). A translation changed since — a script's new one, which is marked
 *   again by its door, or a person's in the window — no longer matches, and reads as what it is.
 * - The project file holds its acceptances in one list (Project.acceptedByWord), each with the texts it accepted by
 *   object: the objects of a project are hashed whole by its fingerprints, and a field of each would have to be left out
 *   of every one; a list beside them is read by none. The entries file holds the stamp on each entry and bundle
 *   (design/designModel DesignEntry.acceptedByWord), where the entry's door is read from the entry alone.
 * Nothing here uses React, the store or the window.
 */

const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
const DAY = /^\d{4}-\d{2}-\d{2}$/
const HASH = /^[0-9a-f]{8}$/

/** A person's word as a script enters it: who said it, the day (YYYY-MM-DD), the words verbatim, and — optional — their
 *  translation into the language they were not said in (`{ "en": "…" }`, decision 0451) */
export interface PersonWord { by: string; at: string; wording: string; translation?: Partial<Record<Lang, string>> }

/** Why a word cannot be entered: not an object, no name, no day, no words, a translation that is not one text in one
 *  language; null where it can */
export function wordRefusal(word: unknown): 'word' | 'by' | 'at' | 'wording' | 'translation' | null {
  if (!isPlain(word) || Object.keys(word).some((k) => !['by', 'at', 'wording', 'translation'].includes(k))) return 'word'
  if (!isText(word.by)) return 'by'
  if (!(typeof word.at === 'string' && DAY.test(word.at) && !Number.isNaN(Date.parse(`${word.at}T00:00:00Z`)))) return 'at'
  if (!isText(word.wording)) return 'wording'
  if (word.translation !== undefined) {
    const t = word.translation
    if (!isPlain(t) || Object.keys(t).length !== 1 || !Object.entries(t).every(([l, s]) => isLang(l) && isText(s))) return 'translation'
  }
  return null
}

/** The stamp of a word, as the files hold it: the words as said, their translation beside them written by the script
 *  that enters the word ("not read by a person") */
export function wordStamp(word: PersonWord): WordStamp {
  const [lang, text] = (Object.entries(word.translation ?? {}) as [Lang, string][])[0] ?? []
  const translations: Translations | undefined = lang && text ? { [lang]: { wording: { text, of: textHash(word.wording), unread: 'script' } } } : undefined
  return { by: word.by.trim(), at: word.at, wording: word.wording, via: 'script', ...(translations ? { translations } : {}) }
}

/**
 * The words of a stamp in a language (decision 0451): as said, and — where they were said in the other language — their
 * translation beside them, marked as the translation of a quote. The stamp holds its words as an entry holds a person's
 * wording, and they are read by the one quote rule of that field (utils/texts quoteSaid, the entry's `wording`). The
 * words are in the language their translation is not in, whatever language the project's texts are written in: the rule
 * is asked with either, and gives the same.
 */
export const wordSaid = (s: WordStamp, lang: Lang): QuoteSaid => quoteSaid('entry', s as TextHolder & object, 'wording', lang, otherLang(lang))

/** Which objects an acceptance names: every one, or those whose ids are listed (the project by its own id) */
export type WordScope = 'all' | readonly string[]
export const isWordScope = (v: unknown): v is WordScope => v === 'all' || (Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string' && x !== ''))
export const inScope = (scope: WordScope, id: string): boolean => scope === 'all' || scope.includes(id)

// ── A translation accepted ────────────────────────────────────────────────────────

/** The hash of a translation as it is accepted: its text (or that it reads the same), what it was made against, and
 *  whether the field was the older side — its mark of who wrote it is not in it */
export function acceptedHash(r: TranslatedText): string {
  return textHash(JSON.stringify([r.same ? null : r.text ?? null, r.of, !!r.same, !!r.ahead]))
}

/** Whether the translation of a text in a language stands as a word accepted it: it bears no mark "not read", and is
 *  what was accepted */
export function heldByWord(texts: AcceptedTexts | undefined, owner: TextHolder, lang: Lang, path: string): boolean {
  const h = texts?.[lang]?.[path]
  if (!h) return false
  const r = translationOf(owner, path, lang)
  return !!r && !r.unread && acceptedHash(r) === h
}

/**
 * An owner's translations as a word accepts them: every one a script or the assistant wrote that no person read loses
 * that mark, and every one an earlier word accepted that still stands so (`before`) is accepted again. The owner (the
 * very object where nothing changes), the texts it accepted by hash, and how many lost their mark. A translation whose
 * text the owner no longer holds is left as it is.
 */
export function acceptOwnerTexts<T extends TextHolder & object>(owner: T, before: AcceptedTexts | undefined): { owner: T; texts: AcceptedTexts; unmarked: number } {
  const t = owner.translations
  const texts: AcceptedTexts = {}
  let unmarked = 0
  if (!t) return { owner, texts, unmarked }
  const out: Record<string, unknown> = { ...t }
  let changed = false
  for (const lang of TEXT_LANGS) {
    const block = t[lang]
    if (!isPlain(block)) continue
    const next: Record<string, TranslatedText> = { ...block }
    for (const path of Object.keys(block)) {
      const r = translationOf(owner, path, lang)
      if (!r || !textAt(owner, path).holds) continue
      if (r.unread) {
        const { unread: _u, ...read } = r
        next[path] = read
        unmarked++
        changed = true
        texts[lang] = { ...texts[lang], [path]: acceptedHash(read) }
      } else if (heldByWord(before, owner, lang, path)) {
        texts[lang] = { ...texts[lang], [path]: acceptedHash(r) }
      }
    }
    out[lang] = next
  }
  return { owner: changed ? { ...owner, translations: out } as T : owner, texts, unmarked }
}

/** How many texts an AcceptedTexts names */
export const acceptedCount = (texts: AcceptedTexts | undefined): number => TEXT_LANGS.reduce((n, l) => n + Object.keys(texts?.[l] ?? {}).length, 0)

/** Accepted texts without the paths named (both languages), or without all; undefined where none is left */
export function acceptedWithout(texts: AcceptedTexts | undefined, paths?: readonly string[]): AcceptedTexts | undefined {
  if (!texts || !paths) return undefined
  const out: AcceptedTexts = {}
  for (const lang of TEXT_LANGS) {
    const kept = Object.entries(texts[lang] ?? {}).filter(([p]) => !paths.includes(p))
    if (kept.length) out[lang] = Object.fromEntries(kept)
  }
  return acceptedCount(out) ? out : undefined
}

// ── In a project file ─────────────────────────────────────────────────────────────

/** The key of an object of a project file in an acceptance's texts: 'project', or its kind and id ('board:b7') */
export const ownerKey = (kind: TextOwner, id: string | null): string => (kind === 'project' ? 'project' : `${kind}:${id}`)

/** The acceptance a text of a project stands by now, or null: the latest whose hash is the translation's as it is */
export function projectWordOf(stamps: readonly WordAcceptance[] | undefined, kind: TextOwner, id: string | null, owner: TextHolder, lang: Lang, path: string): WordAcceptance | null {
  if (!stamps?.length) return null
  const key = ownerKey(kind, id)
  for (let i = stamps.length - 1; i >= 0; i--) {
    const texts = stamps[i].texts?.[key]
    if (texts?.[lang]?.[path] !== undefined) return heldByWord(texts, owner, lang, path) ? stamps[i] : null
  }
  return null
}

/**
 * The acceptances without the texts of one object (`paths`; all of them without), as a person who read them in the window
 * confirmed them, or as a newer word takes them; an acceptance left with no text goes. undefined where none is left.
 */
export function stampsWithout(stamps: readonly WordAcceptance[] | undefined, key: string, paths?: readonly string[]): WordAcceptance[] | undefined {
  if (!stamps) return undefined
  let changed = false
  const out: WordAcceptance[] = []
  for (const s of stamps) {
    const of = s.texts[key]
    if (!of) { out.push(s); continue }
    changed = true
    const left = acceptedWithout(of, paths)
    const { [key]: _gone, ...rest } = s.texts
    const texts = left ? { ...rest, [key]: left } : rest
    if (Object.keys(texts).length) out.push({ ...s, texts })
  }
  if (!changed) return stamps as WordAcceptance[]
  return out.length ? out : undefined
}

/** The project with its acceptances set (none: the field goes), in the place the field has, else last */
export function withStamps(project: Project, stamps: WordAcceptance[] | undefined): Project {
  if (stamps === project.acceptedByWord) return project
  if (stamps?.length) return { ...project, acceptedByWord: stamps }
  const { acceptedByWord: _a, ...rest } = project
  return rest as Project
}

/** Every text of a project and of its owners an acceptance holds now, by object, in the file's order */
export function projectWordTexts(project: Project): { kind: TextOwner; id: string | null; owner: TextHolder & object; lang: Lang; path: string; stamp: WordAcceptance }[] {
  const out: { kind: TextOwner; id: string | null; owner: TextHolder & object; lang: Lang; path: string; stamp: WordAcceptance }[] = []
  if (!project.acceptedByWord?.length) return out
  for (const o of textOwners(project)) {
    for (const lang of TEXT_LANGS) {
      for (const path of Object.keys(o.owner.translations?.[lang] ?? {})) {
        const stamp = projectWordOf(project.acceptedByWord, o.kind, o.id, o.owner, lang, path)
        if (stamp) out.push({ kind: o.kind, id: o.id, owner: o.owner, lang, path, stamp })
      }
    }
  }
  return out
}

// ── Reading a file ────────────────────────────────────────────────────────────────

/** Accepted texts as a file holds them, or null where they do not read: by language, by path, an 8-digit hash */
export function readAcceptedTexts(v: unknown): AcceptedTexts | null {
  if (!isPlain(v)) return null
  const out: AcceptedTexts = {}
  for (const [k, block] of Object.entries(v)) {
    if (!isLang(k) || !isPlain(block)) return null
    for (const h of Object.values(block)) if (typeof h !== 'string' || !HASH.test(h)) return null
    out[k] = block as Record<string, string>
  }
  return out
}

/** Why a word's stamp of a file does not read ('' where it does): a field that is not what it holds. Who, the day and
 *  the words may be missing (a file published without provenance) */
export function stampProblem(v: unknown): string | null {
  if (!isPlain(v)) return ''
  if (v.via !== 'script') return 'via'
  if (v.by !== undefined && !isText(v.by)) return 'by'
  if (v.at !== undefined && !(typeof v.at === 'string' && DAY.test(v.at))) return 'at'
  if (v.wording !== undefined && !isText(v.wording)) return 'wording'
  if (v.translations !== undefined && !wordTranslations(v.translations)) return 'translations'
  return null
}

/** The words' translation of a stamp as a file holds it: one record of `wording` per language, each one that reads */
function wordTranslations(v: unknown): boolean {
  if (!isPlain(v)) return false
  return Object.entries(v).every(([l, block]) => isLang(l) && isPlain(block) && Object.keys(block).every((k) => k === 'wording') && translationOf({ translations: { [l]: block } } as TextHolder, 'wording', l) !== undefined)
}

/**
 * The project's acceptances as loading reads them (utils/validateProject): one that does not read is dropped — the load
 * report says it, as for every field it changes — and so is a text of one that does not read, and a translation of its
 * words that does not read (the words stay); a list without one is no list. The order is kept.
 */
export function cleanWordAcceptances(v: unknown): WordAcceptance[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out: WordAcceptance[] = []
  for (const given of v) {
    const s = isPlain(given) && given.translations !== undefined && !wordTranslations(given.translations) ? (({ translations: _t, ...rest }) => rest)(given) : given
    if (stampProblem(s) !== null || !isPlain(s) || !isPlain(s.texts)) continue
    const texts: Record<string, AcceptedTexts> = {}
    for (const [key, t] of Object.entries(s.texts)) {
      const read = readAcceptedTexts(t)
      if (read && acceptedCount(read)) texts[key] = read
    }
    if (Object.keys(texts).length) out.push({ ...(s as unknown as WordAcceptance), texts })
  }
  return out.length ? out : undefined
}

// ── In words ──────────────────────────────────────────────────────────────────────

type T = (key: string, options?: Record<string, string>) => string

/**
 * What a word's stamp says, the same in the window, the decisions log, a print and a script (i18n texts.byWord): "Auf das
 * Wort von <by> am <at> angenommen, nicht im Fenster gelesen: „<words>“". A stamp without who (a file published without
 * provenance) says "the owner's word", and names no day and no words. `what`: 'door' for an entry, 'text' for a
 * translation.
 */
export function byWordText(s: Pick<WordStamp, 'by' | 'at' | 'wording'>, t: T, what: 'door' | 'text' = 'door', said?: Pick<QuoteSaid, 'translation'>): string {
  if (!s.by) return t(`texts.byWord.${what}Owner`)
  // the words as said, their translation beside them where they were said in the other language (decision 0451)
  const tr = said?.translation
  const translation = tr ? t('texts.byWord.translation', { text: `${tr.text}${tr.unread ? UNREAD_MARK : ''}` }) : ''
  if (s.at && s.wording) return t(`texts.byWord.${what}`, { by: s.by, at: s.at, wording: s.wording, translation })
  return t(`texts.byWord.${what}By`, { by: s.by })
}

/** A stamp's words said in a language with their translation (byWordText), as the window, a log and a print say them */
export const byWordSaid = (s: WordStamp, t: T, what: 'door' | 'text', lang: Lang): string => byWordText(s, t, what, wordSaid(s, lang))

/** A stamp without who, when and the words, as a file published without provenance holds it (it reads "the owner's word") */
export function bareStamp<T extends WordStamp>(s: T): T {
  // the words' translation goes with the words
  const { by: _b, at: _a, wording: _w, translations: _t, ...rest } = s
  return rest as T
}
