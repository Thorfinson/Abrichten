import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import type { Finding } from '../../utils/findings'
import { findingsContextText } from '../../utils/findingsContext'
import { useFindings } from './useFindings'

/**
 * The list of findings for the AI assistant's context (decision 0236), as one function: it takes the list the window
 * shows (useFindings: every check's findings, the design module's entries read through their mount, and where the
 * person stands with each), and gives it as text (utils/findingsContext) in the window's own words — the i18n runtime's
 * `t`, because the findings' sentences use plural forms. Nothing else in the assistant's context builds findings.
 *
 * `said`: the findings another section of the context says already (services/chat saidByStaticsSections). The text
 * is made when it is asked for, from the list as it is then.
 */
export function useFindingsContext(said?: (f: Finding) => boolean): () => string {
  const { t } = useTranslation()
  const list = useFindings()
  return useCallback(() => findingsContextText(list, (k, v) => t(k, v ?? {}), { said }), [list, t, said])
}
