import { create } from 'zustand'
import { useTranslation } from 'react-i18next'
import { IS_WEB_PAGE } from '../../services/webPage'
import { useUIStore } from '../../store/useUIStore'
import { WebLargeLine, WebSaveLine, useSaysWhenLarge } from './WebSaveLine'
import { useAppSettings } from '../../assistant/assistantSettings'
import { useAssistantKeys } from '../../assistant/keyStates'
import { useLeaveGuard } from '../../assistant/leaveGuard'
import { providerInfo } from '../../../../shared/assistant/providers'

/*
 * What the web page says about itself (decisions 0240, 0279, services/webPage.ts), once and quietly: one line under
 * the toolbar — this is the web page, nothing is kept, "Save" downloads the project — and, when asked, what only the
 * desktop app does. While the published example is open, a second short line says that it is a kitchen being
 * planned, so its open points are part of it. Closed, the band stays closed for the visit; only then does the status
 * bar show its one line, which brings it back, so the two never say the same at once. In the desktop app and the
 * end-to-end harness neither is rendered.
 *
 * The page says what leaves it (spec 11, part 1; decision 0347). While no key of a provider is entered the band reads
 * as above. With one, it says that what is typed, the parts of the project the assistant asks for and the pictures it
 * is shown go to the named provider under the person's key, and that the page itself still keeps nothing.
 */

const useNotice = create<{ shown: boolean; details: boolean }>(() => ({ shown: IS_WEB_PAGE, details: false }))

/** The held file is the example published beside the page (services/webFiles.ts names it web:example:<name>) */
const isExample = (target: string | undefined): boolean => !!target?.startsWith('web:example:')

export function WebPageNotice() {
  const { t } = useTranslation()
  const { shown, details } = useNotice()
  const example = useUIStore((s) => isExample(s.projectFile?.target))
  // what the tab holds passes 100 MB: said once, also while the band is closed (./WebSaveLine)
  useSaysWhenLarge()
  // the tab is not left without a word while the assistant's outcomes are not saved (assistant/leaveGuard.ts, decision 0362)
  useLeaveGuard()
  // a key is entered for the chosen provider: all the page knows of it is that it is set (assistant/keyStates.ts)
  const provider = useAppSettings((s) => s.assistant.provider)
  const keyed = useAssistantKeys((s) => !!s.states[provider]?.set)
  const to = { provider: providerInfo(provider).name }
  if (!IS_WEB_PAGE || !shown) return null
  return (
    <div
      role="note"
      aria-label={t('webPage.label')}
      data-testid="web-page-notice"
      className="shrink-0 border-b border-chrome-border bg-chrome-deep px-3 py-1 text-[11px] leading-relaxed text-chrome-secondary select-text"
    >
      <div className="flex items-center gap-2">
        <p className={keyed ? 'min-w-0' : 'min-w-0 truncate'} title={keyed ? t('webPage.keepsNothingWithKey', to) : t('webPage.keepsNothing')} data-testid="web-page-line" data-key={keyed ? provider : undefined}>
          {keyed ? t('webPage.noticeWithKey', to) : t('webPage.notice')}
        </p>
        <button
          type="button"
          aria-expanded={details}
          onClick={() => useNotice.setState({ details: !details })}
          data-testid="web-page-desktop-only"
          className="shrink-0 rounded px-1 text-chrome-text underline decoration-chrome-divider underline-offset-2 hover:bg-chrome-surface"
        >
          {t('webPage.desktopOnly')}
        </button>
        {/* which "Save" it is: the bundle, as soon as the tab holds entries or attachments (decision 0356) */}
        <WebSaveLine />
        <span className="flex-1" />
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
      {/* the example is a project half-way through planning: what the checks find in it is part of it (review 1.2) */}
      {example && <p className="truncate text-chrome-muted" data-testid="web-page-example-note">{t('webPage.exampleNote')}</p>}
      <WebLargeLine />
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

/** The status bar's line on the web page while the notice is closed, where the desktop app says "auto-saved": it
 *  brings the notice back. While the notice is shown it would only repeat it, so there is none. */
export function WebPageStatus() {
  const { t } = useTranslation()
  const shown = useNotice((s) => s.shown)
  if (!IS_WEB_PAGE || shown) return null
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
