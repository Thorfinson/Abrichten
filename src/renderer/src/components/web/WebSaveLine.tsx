import { useEffect, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { webFiles, type WebHeld } from '../../services/webFiles'
import { useUIStore } from '../../store/useUIStore'
import { STATE_CLASSES } from '../../utils/stateColors'
import { bytesText } from '../../utils/bytesText'

/*
 * What "Save" hands over on the web page (decision 0356): the band's first line says that it downloads the project;
 * WebSaveLine, in the same row, says which — while the tab holds entries or attachments it is the bundle, the
 * project's folder as one zip file (src/shared/bundle.ts), and without them the project file alone, which needs no
 * further word. The band stays one line (decision 0279). A bundle of more than 100 MB is held in the page's memory:
 * WebLargeLine then says so in a line of its own, and the page says it once when the size is passed
 * (useSaysWhenLarge, in the band's own component before it decides to show, so it is said also while the band is closed).
 */

const never = (): (() => void) => () => {}
const NONE: WebHeld = { own: false, entries: false, attachments: 0, documents: 0, saves: 'file', unsaved: false, bytes: 0, large: false }

/** What the tab holds of the project beside its model (services/webFiles.ts); nothing in the desktop app */
export function useWebHeld(): WebHeld {
  const files = webFiles()
  return useSyncExternalStore(files?.subscribe ?? never, () => files?.state() ?? NONE)
}

/** In the band's row: which "Save" it is. Nothing while it is the project file alone */
export function WebSaveLine() {
  const { t } = useTranslation()
  const held = useWebHeld()
  if (held.saves !== 'bundle') return null
  return <p className="min-w-0 truncate" data-testid="web-page-save" data-saves={held.saves} title={t('bundle.web.savesTitle')}>{t('bundle.web.saves')}</p>
}

/** A line of its own while the tab holds more than 100 MB: the page holds a bundle in memory */
export function WebLargeLine() {
  const { t, i18n } = useTranslation()
  const held = useWebHeld()
  if (!held.large) return null
  return <p className={`truncate ${STATE_CLASSES.warning.soft}`} data-testid="web-page-large">{t('bundle.web.large', { size: bytesText(held.bytes, i18n.language) })}</p>
}

/** Says once, when what the tab holds passes 100 MB, that the page holds it in memory */
export function useSaysWhenLarge(): void {
  const { t, i18n } = useTranslation()
  const held = useWebHeld()
  useEffect(() => {
    if (held.large) useUIStore.getState().setExportStatus(t('bundle.web.large', { size: bytesText(webFiles()?.state().bytes ?? 0, i18n.language) }))
  }, [held.large]) // eslint-disable-line react-hooks/exhaustive-deps
}
