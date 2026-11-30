/**
 * The window's two languages, for what is no word of the JSON files (decision 0299): a catalogue item's name — a
 * material, a hardware item — is data with a German and an English name, read here in the UI language; every word of
 * the window itself goes through t() and i18n/de.json, en.json.
 */

/** The UI language as the app knows it: German, else English */
export const uiLang = (lang: string | undefined): 'de' | 'en' => (lang === 'de' ? 'de' : 'en')

/** A catalogue item's name in the UI language */
export const localName = (item: { name: string; nameEn: string }, lang: string | undefined): string => (uiLang(lang) === 'de' ? item.name : item.nameEn)
