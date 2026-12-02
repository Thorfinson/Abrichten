import i18n from '../i18n'
import type { Lang } from '../types/furniture'
import { useProjectStore } from '../store/useProjectStore'
import { statedLanguage } from '../store/textActions'
import { writingLanguage } from '../store/textSource'
import { appText, appWordIn, withAppText, type AppText, type TextHolder, type TextOwner } from '../utils/texts'

/*
 * The app's own words in a project's text, as the window writes them (spec 13 part P6, decision 0427): a new step's
 * "Neuer Schritt", a new assembly's "Baugruppe 3", a preset's and the carcass tool's part names, the corner of a new room,
 * the default of a connection zone or an accessory. The window takes them from its word list in both languages at once
 * and hands them to the store as the app's (utils/texts withAppText): the field in the project's text language, the
 * other beside it in step. A project that states no language for its texts gets one text, in the window's language, as
 * before. A word the person changed before it was written (a name field filled in advance) is the person's, not the app's.
 */

/** The app's words of one language, whatever the window's (i18next's fixed translator) */
export const sayIn = (lang: Lang): ((key: string, values?: Record<string, unknown>) => string) =>
  i18n.getFixedT(lang) as unknown as (key: string, values?: Record<string, unknown>) => string

/** The app's words for one text in both languages: one key of its word list, with its values */
export const appWords = (key: string, values?: Record<string, unknown>): AppText => appText((lang) => sayIn(lang)(key, values))

/** The language the window writes in now (store/textSource), German where none is known */
const writing = (): Lang => writingLanguage() ?? 'de'

/**
 * A new object of the window with its text at `path` in the app's words, both languages, before the store adds it: in
 * the project's text language, the other beside it (utils/texts withAppText); the store's `madeIn` leaves it so.
 */
export function appNamed<T extends TextHolder & object>(kind: TextOwner, owner: T, words: AppText, path = 'name'): T {
  return withAppText(kind, owner, path, words, statedLanguage(useProjectStore.getState().project), writing())
}

/** The app's words where a field filled in advance with them still says them (in either language: the window's may have
 *  been switched since); undefined where the person wrote a text of their own there */
export const keptAppWords = (text: string, words: AppText): AppText | undefined =>
  (['de', 'en'] as const).some((l) => text.trim() === appWordIn(words, l).trim()) ? words : undefined
