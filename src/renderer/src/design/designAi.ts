import type { Project } from '../types/furniture'
import { translateFrom } from '../services/contactText'
import { designView, designViewTextWithin } from './designView'
import { useDesignStore } from './useDesignStore'
import de from '../i18n/de.json' with { type: 'json' }
import en from '../i18n/en.json' with { type: 'json' }

/** How much the entries around the selection may take in the assistant's standing context, in characters; the
 *  decisions in force have their own budget (designView.ts IN_FORCE_BUDGET, decision 0193) */
export const ENTRIES_CONTEXT_BUDGET = 3000

/**
 * The design entries for the AI assistant's context (spec 09 part 6), only when the module is there: always the
 * decisions in force, in short and within their budget (decision 0193), and the entries around the selected parts, or
 * without a selection those open or not OK yet (designView.ts), within a budget of their own: what does not fit is
 * named by id, and the assistant asks its entries tool for it (spec 11 part 2). Empty without an
 * entries file, and for one that cannot be used, so the context is then exactly as without the module.
 */
export function designAiContext(project: Project, partIds: string[], language: 'de' | 'en', budget = ENTRIES_CONTEXT_BUDGET): string {
  const s = useDesignStore.getState()
  if (s.status !== 'loaded' || !s.design) return ''
  const t = translateFrom(language === 'de' ? de : en)
  const view = designView(s.design, project, { partIds, findings: s.findings }, t, language)
  return `\n${designViewTextWithin(view, t, s.name ?? '', budget, 'Ask the tool "entries" by part or by topic.').text}\n`
}
