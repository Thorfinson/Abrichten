import type { Project } from '../types/furniture'
import { translateFrom } from '../services/contactText'
import { designView, designViewText } from './designView'
import { useDesignStore } from './useDesignStore'
import de from '../i18n/de.json' with { type: 'json' }
import en from '../i18n/en.json' with { type: 'json' }

/**
 * The design entries for the AI assistant's context (spec 09 part 6), only when the module is there: always the
 * decisions in force, in short (decision 0193), and the entries around the selected parts, or without a selection
 * those open or not OK yet (designView.ts). Empty without an
 * entries file, and for one that cannot be used, so the context is then exactly as without the module.
 */
export function designAiContext(project: Project, partIds: string[], language: 'de' | 'en'): string {
  const s = useDesignStore.getState()
  if (s.status !== 'loaded' || !s.design) return ''
  const t = translateFrom(language === 'de' ? de : en)
  return `\n${designViewText(designView(s.design, project, { partIds, findings: s.findings }, t, language), t, s.name ?? '')}\n`
}
