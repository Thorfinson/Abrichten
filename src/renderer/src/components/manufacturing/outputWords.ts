import { useMemo } from 'react'
import { create } from 'zustand'
import i18n from '../../i18n'
import type { Lang } from '../../types/furniture'
import { useTexts, useWindowLang } from '../../hooks/useTexts'
import type { Texts } from '../../utils/texts'

/*
 * The language the workshop outputs are in (spec 13; decisions 0420, 0431): one for every output — the cut list, the
 * bar plan, the sheet layout, the drilling list, the shop drawings, the DXF, the order list, the binder, the plan set,
 * the key dimensions —, chosen in an output's frame ("Sprache: Deutsch | English", components/manufacturing/OutputFrame),
 * the window's language until a person chooses one. A label and the list it belongs to, a binder and its sections, are
 * so printed in one language together. The choice is the window's for this session: it is no part of the project file,
 * and a print in the other language changes nothing in the project.
 *
 * An output in its language: its own words through `outputT(lang)`, the project's texts through the resolver in that
 * language (useOutputTexts in the panel; a print through utils/textMarks printTextsOf, which also counts its marks).
 */

/** The output language chosen in this session; null: none chosen, the outputs follow the window's language */
export const useOutputLanguage = create<{ lang: Lang | null; set: (lang: Lang | null) => void }>((set) => ({
  lang: null,
  set: (lang) => set({ lang })
}))

/** The language the outputs are in now, for a print outside React: the chosen one, else the window's */
export const outputLang = (windowLang: Lang): Lang => useOutputLanguage.getState().lang ?? windowLang

/** The language the outputs are in: the chosen one, else the window's */
export function useOutputLang(): Lang {
  const windowLang = useWindowLang()
  const chosen = useOutputLanguage((s) => s.lang)
  return chosen ?? windowLang
}

/** The app's own words in a language, whatever the window's (i18next's fixed translator) */
export const outputT = (lang: Lang): ((key: string, options?: Record<string, unknown>) => string) =>
  i18n.getFixedT(lang) as unknown as (key: string, options?: Record<string, unknown>) => string

/** An output's language, its words and the project's texts in it (as the window shows them: for the panel) */
export function useOutputWords(): { lang: Lang; t: (key: string, options?: Record<string, unknown>) => string; tx: Texts } {
  const lang = useOutputLang()
  const tx = useTexts(lang)
  const t = useMemo(() => outputT(lang), [lang])
  return { lang, t, tx }
}
