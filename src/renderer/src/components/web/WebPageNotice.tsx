import { create } from 'zustand'
import { useTranslation } from 'react-i18next'
import { IS_WEB_PAGE } from '../../services/webPage'

/*
 * What the web page says about itself (decision 0240, services/webPage.ts), once and quietly: a band under the
 * toolbar that says this is the web page, that nothing is uploaded and nothing is kept, and, when asked, what only the
 * desktop app does. Closed, it stays closed for the visit; the status bar keeps one line that brings it back. In the
 * desktop app and the end-to-end harness neither is rendered.
 */

const useNotice = create<{ shown: boolean; details: boolean }>(() => ({ shown: IS_WEB_PAGE, details: false }))

export function WebPageNotice() {
  const { t } = useTranslation()
  const { shown, details } = useNotice()
  if (!IS_WEB_PAGE || !shown) return null
  return (
    <div
      role="note"
      aria-label={t('webPage.label')}
      data-testid="web-page-notice"
      className="shrink-0 border-b border-chrome-border bg-chrome-deep px-3 py-1.5 text-[11px] leading-relaxed text-chrome-secondary select-text"
    >
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1">
          <strong className="font-semibold text-chrome-text">{t('webPage.title')}</strong>{' '}
          {t('webPage.keepsNothing')}
        </p>
        <button
          type="button"
          aria-expanded={details}
          onClick={() => useNotice.setState({ details: !details })}
          data-testid="web-page-desktop-only"
          className="shrink-0 rounded px-1.5 text-chrome-text underline decoration-chrome-divider underline-offset-2 hover:bg-chrome-surface"
        >
          {t('webPage.desktopOnly')}
        </button>
        <button
          type="button"
          aria-label={t('ui.close')}
          title={t('ui.close')}
          onClick={() => useNotice.setState({ shown: false })}
          data-testid="web-page-notice-close"
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-chrome-muted hover:bg-chrome-surface hover:text-chrome-text"
        >
          <svg viewBox="0 0 16 16" className="h-3 w-3" aria-hidden="true">
            <path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      {details && (
        <ul className="mt-1 list-disc space-y-0.5 pl-5" data-testid="web-page-desktop-list">
          <li>{t('webPage.desktopFiles')}</li>
          <li>{t('webPage.desktopEntries')}</li>
          <li>{t('webPage.desktopAssistant')}</li>
          <li>{t('webPage.desktopScripts')}</li>
        </ul>
      )}
    </div>
  )
}

/** The status bar's line on the web page, where the desktop app says "auto-saved": it brings the notice back */
export function WebPageStatus() {
  const { t } = useTranslation()
  if (!IS_WEB_PAGE) return null
  return (
    <button
      type="button"
      onClick={() => useNotice.setState({ shown: true })}
      title={t('webPage.statusTitle')}
      data-testid="web-page-status"
      className="text-chrome-muted hover:text-chrome-text"
    >
      {t('webPage.status')}
    </button>
  )
}
