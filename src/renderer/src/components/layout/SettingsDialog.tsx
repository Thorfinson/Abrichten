import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { Dialog, Button, segmentClass } from '../ui/Dialog'
import { INPUT_DEVICES, ALT_KEY, type InputDevice } from '../../utils/canvasInput'
import { getCsvDelimiter, useAppSettings } from '../../assistant/assistantSettings'
import { AssistantSettings } from '../ai/AssistantSettings'

/* What is kept and how settings of before are read: assistant/assistantSettings.ts and settingsShape.ts. Older
   versions stored more (colour scheme, default values, tips) that nothing read, and the assistant's key in plain
   text: only the settings that still exist are kept, each checked, and the key is moved to where keys are held. */
export { getCsvDelimiter }

type SectionId = 'general' | 'export' | 'ai'

const INPUT_LABEL: Record<InputDevice, string> = {
  auto: 'settings.inputAuto', mouse: 'settings.inputMouse', trackpad: 'settings.inputTrackpad'
}
const INPUT_HINT: Record<InputDevice, string> = {
  auto: 'settings.inputHintAuto', mouse: 'settings.inputHintMouse', trackpad: 'settings.inputHintTrackpad'
}

/* The settings keep no list of shortcuts of their own: the overview (components/overlays/ShortcutsOverlay.tsx,
   the ? key) is the one place, and the settings open it (decision 0280). */

export function SettingsDialog() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const settingsOpen = useUIStore((s) => s.settingsOpen)
  const setSettingsOpen = useUIStore((s) => s.setSettingsOpen)
  const inputDevice = useUIStore((s) => s.inputDevice)
  const setInputDevice = useUIStore((s) => s.setInputDevice)

  const csvDelimiter = useAppSettings((s) => s.csvDelimiter)
  const setCsvDelimiter = useAppSettings((s) => s.setCsvDelimiter)
  const [activeSection, setActiveSection] = useState<SectionId>('general')

  // what is kept is read again when the dialog opens
  useEffect(() => {
    if (settingsOpen) useAppSettings.getState().reload()
  }, [settingsOpen])

  // the window's language is the app's, kept on this computer (i18n/index.ts): switching it changes no project, and
  // the assistant answers in it (decision 0421)
  const handleLanguageChange = (l: 'de' | 'en') => {
    i18n.changeLanguage(l)
  }

  // Every setting applies at once, as the language and the input device always did: there is nothing to cancel,
  // so the dialog closes with one "Close" (decision 0280)
  const close = (): void => setSettingsOpen(false)
  const openShortcuts = (): void => {
    close()
    useUIStore.getState().setShowShortcutsOverlay(true)
  }

  if (!settingsOpen) return null

  const sections: { id: SectionId; label: string }[] = [
    { id: 'general', label: t('settings.general') },
    { id: 'export', label: t('settings.export') },
    // the assistant, on the web page too: its key is held for the open tab only (decision 0347)
    { id: 'ai', label: t('settings.ai') }
  ]

  const fieldLabel = 'mb-1.5 block text-xs font-medium text-chrome-secondary'
  const hint = 'mt-1.5 text-xs leading-relaxed text-chrome-muted'

  return (
    <Dialog
      title={t('settings.title')}
      titleId="settings-title"
      onClose={close}
      size="md"
      bodyClassName="flex min-h-0"
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted" data-testid="settings-applies">{t('settings.appliesAtOnce')}</span>
        <Button onClick={close}>{t('ui.close')}</Button>
      </>}
    >
      {/* Left nav */}
      <nav aria-label={t('settings.title')} className="w-44 shrink-0 border-r border-chrome-border py-2">
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-current={activeSection === s.id ? 'page' : undefined}
            onClick={() => setActiveSection(s.id)}
            className={`w-full border-l-2 px-4 py-2 text-left text-sm outline-none transition-colors focus-visible:bg-chrome-hover ${
              activeSection === s.id
                ? 'border-action bg-chrome-surface/60 font-medium text-chrome-text'
                : 'border-transparent text-chrome-muted hover:bg-chrome-hover/40 hover:text-chrome-text'
            }`}
          >
            {s.label}
          </button>
        ))}
      </nav>

      {/* Content */}
      <div className="min-w-0 flex-1 overflow-y-auto p-5">
        {activeSection === 'general' && (
          <div className="space-y-5">
            {/* Language */}
            <div>
              <span className={fieldLabel}>{t('settings.language')}</span>
              <div className="flex gap-2">
                {(['de', 'en'] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => handleLanguageChange(l)}
                    aria-pressed={lang === l}
                    className={segmentClass(lang === l)}
                  >
                    {l === 'de' ? 'Deutsch' : 'English'}
                  </button>
                ))}
              </div>
            </div>

            {/* Input device: how wheel and ⌥-drag move the camera */}
            <div>
              <span className={fieldLabel}>{t('settings.inputDevice')}</span>
              <div className="flex gap-2" role="group" aria-label={t('settings.inputDevice')}>
                {INPUT_DEVICES.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setInputDevice(d)}
                    aria-pressed={inputDevice === d}
                    className={segmentClass(inputDevice === d)}
                  >
                    {t(INPUT_LABEL[d])}
                  </button>
                ))}
              </div>
              <p className={hint} data-testid="settings-input-hint">{t(INPUT_HINT[inputDevice], { alt: ALT_KEY })}</p>
            </div>

            {/* the shortcuts have one place, the overview: the settings open it instead of keeping a list of their own */}
            <div>
              <span className={fieldLabel}>{t('settings.shortcuts')}</span>
              <p className="mb-2 text-xs leading-relaxed text-chrome-muted">{t('settings.shortcutsHint')}</p>
              <Button size="sm" onClick={openShortcuts} data-testid="settings-shortcuts">
                {t('settings.shortcutsOpen')}
                <kbd className="rounded border border-chrome-border bg-chrome-deep px-1 font-mono text-label text-chrome-muted">?</kbd>
              </Button>
            </div>
          </div>
        )}

        {activeSection === 'export' && (
          <div>
            <span className={fieldLabel}>{t('settings.csvDelimiter')}</span>
            <div className="flex gap-2">
              {[
                { v: ';' as const, label: t('settings.csvSemicolon') },
                { v: ',' as const, label: t('settings.csvComma') },
                { v: '\t' as const, label: t('settings.csvTab') }
              ].map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  aria-pressed={csvDelimiter === opt.v}
                  onClick={() => setCsvDelimiter(opt.v)}
                  className={segmentClass(csvDelimiter === opt.v)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className={hint}>{t('settings.csvHint')}</p>
          </div>
        )}

        {/* the assistant: the provider, its key (never in the window's hands), the model and the limits */}
        {activeSection === 'ai' && <AssistantSettings />}
      </div>
    </Dialog>
  )
}
