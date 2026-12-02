import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../store/useProjectStore'
import type { Lang } from '../types/furniture'
import { uiLang } from '../utils/localName'
import { textsOf, type TextOwner, type Texts } from '../utils/texts'

/*
 * The project's texts as the window reads them (spec 13; decisions 0420, 0431): through the one resolver of utils/texts,
 * in the window's language (the app's, not the project's: decision 0421). A view reads a text a person wrote — a part's
 * name, a joint's note, a room element's source — as `tx(kind, owner, path)`, never as the field itself;
 * tests/unit/text-guard.test.mjs holds every reader of a text to that. A text with its marks: components/ui/ShownText;
 * a field that edits it: components/ui/TextField; an output's language: components/manufacturing/outputWords.
 */

/** The window's language, as a language of texts */
export function useWindowLang(): Lang {
  const { i18n } = useTranslation()
  return uiLang(i18n.language)
}

/**
 * The project's texts in the window's language (or in `lang`): `tx(kind, owner, path)` is the text that stands,
 * `tx.shown` with its language and state, `tx.print` as a print says it, `tx.matches` a search over both languages,
 * `tx.pair` a material's or hardware item's two names. The same resolver while neither language changes.
 */
export function useTexts(lang?: Lang): Texts {
  const windowLang = useWindowLang()
  const textLanguage = useProjectStore((s) => s.project.textLanguage)
  const shownIn = lang ?? windowLang
  return useMemo(() => textsOf({ textLanguage }, shownIn), [textLanguage, shownIn])
}

// ── Writing a text (the store's actions, part P1 of spec 13) ─────────────────────

/** Whose text: the owner as the store's text actions name it (store/textActions, spec 13 section 5) */
export type TextTarget =
  | { board: string } | { assembly: string } | { joint: string } | { step: string }
  | { roomElement: string } | { keyDimension: string } | { hardware: string } | { project: true }

/** The kind of owner (utils/texts TEXT_OWNERS) a target names */
export function targetKind(target: TextTarget): Exclude<TextOwner, 'entry' | 'bundle'> {
  if ('project' in target) return 'project'
  if ('hardware' in target) return 'hardware'
  return Object.keys(target)[0] as Exclude<TextOwner, 'entry' | 'bundle' | 'project' | 'hardware'>
}

/**
 * The store's actions a text field writes through (spec 13 section 5): a text in a language — in the owner's own
 * language its field, in the other its translation —, the language a project's texts are written in, and a person's
 * "read, says the same". Only a person in the window confirms; the store refuses a script and the assistant.
 */
export interface TextActions {
  setTexts(target: TextTarget, lang: Lang, texts: Record<string, string | null>): void
  setTextLanguage(lang: Lang): void
  confirmTexts(target: TextTarget, lang: Lang, paths?: string[]): void
}

/**
 * The project store's text actions, where it has them; null before it does. A small adapter, so a text field does not
 * name the store's own types: the field takes `actions` as a prop and falls back on this.
 */
export function storeTextActions(): TextActions | null {
  const s = useProjectStore.getState() as unknown as Partial<TextActions>
  const { setTexts, setTextLanguage, confirmTexts } = s
  if (typeof setTexts !== 'function' || typeof setTextLanguage !== 'function' || typeof confirmTexts !== 'function') return null
  return { setTexts, setTextLanguage, confirmTexts }
}
