import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { findingsContextText } from '../../utils/findingsContext'
import { useFindings } from './useFindings'

/**
 * The list of findings for the AI assistant's context (decision 0236), as one function: it takes the list the window
 * shows (useFindings: every check's findings, the design module's entries read through their mount, and where the
 * person stands with each), and gives it as text (utils/findingsContext) in the window's own words — the i18n runtime's
 * `t`, because the findings' sentences use plural forms. Nothing else in the assistant's context builds findings.
 *
 * The text is made when it is asked for, from the list as it is then.
 */
export function useFindingsContext(): () => string {
  const { t } = useTranslation()
  const list = useFindings()
  return useCallback(() => findingsContextText(list, (k, v) => t(k, v ?? {})), [list, t])
}
