import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { useProjectStore } from '../../store/useProjectStore'
import { fetchVisionModels, type OpenRouterModel } from '../../services/openrouter'
import { loadEnvConfig } from '../../config/env'
import { Dialog, Button, FIELD_CLASS, segmentClass } from '../ui/Dialog'
import { INPUT_DEVICES, ALT_KEY, type InputDevice } from '../../utils/canvasInput'
import { IS_WEB_PAGE } from '../../services/webPage'

const STORAGE_KEY = 'abrichten-settings'

interface Settings {
  apiKey: string
  modelId: string
  csvDelimiter: ';' | ',' | '\t'
}

const CSV_DELIMITERS: Settings['csvDelimiter'][] = [';', ',', '\t']

function loadSettings(): Settings {
  let saved: Partial<Record<keyof Settings, unknown>> = {}
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) saved = JSON.parse(raw) ?? {}
  } catch { /* ignore */ }
  // Older versions stored more (colour scheme, default values, tips) that nothing read:
  // keep only the settings that still exist, each checked
  const d = defaultSettings()
  const merged: Settings = {
    apiKey: typeof saved.apiKey === 'string' ? saved.apiKey : d.apiKey,
    modelId: typeof saved.modelId === 'string' ? saved.modelId : d.modelId,
    csvDelimiter: CSV_DELIMITERS.includes(saved.csvDelimiter as Settings['csvDelimiter'])
      ? (saved.csvDelimiter as Settings['csvDelimiter'])
      : d.csvDelimiter
  }

  // .env values fill in when nothing is configured via the dialog
  const env = loadEnvConfig()
  return {
    ...merged,
    apiKey: merged.apiKey || env.openRouterApiKey,
    modelId: merged.modelId || env.openRouterModelId
  }
}

function defaultSettings(): Settings {
  return {
    apiKey: '',
    modelId: '',
    csvDelimiter: ';'
  }
}

function saveSettings(s: Settings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
}

export function getApiKey(): string {
  return loadSettings().apiKey
}

export function getModelId(): string {
  return loadSettings().modelId
}

export function getCsvDelimiter(): Settings['csvDelimiter'] {
  return loadSettings().csvDelimiter
}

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
  const setLanguage = useProjectStore((s) => s.setLanguage)
  const inputDevice = useUIStore((s) => s.inputDevice)
  const setInputDevice = useUIStore((s) => s.setInputDevice)

  const [settings, setSettings] = useState<Settings>(defaultSettings)
  const [models, setModels] = useState<OpenRouterModel[]>([])
  const [loading, setLoading] = useState(false)
  const [testStatus, setTestStatus] = useState<'idle' | 'ok' | 'error'>('idle')
  const [error, setError] = useState('')
  const [activeSection, setActiveSection] = useState<SectionId>('general')

  useEffect(() => {
    if (settingsOpen) {
      setSettings(loadSettings())
      setTestStatus('idle')
      setError('')
    }
  }, [settingsOpen])

  const handleFetchModels = async () => {
    if (!settings.apiKey.trim()) return
    setLoading(true)
    setError('')
    setTestStatus('idle')
    try {
      const m = await fetchVisionModels(settings.apiKey.trim())
      setModels(m)
      setTestStatus('ok')
    } catch (e: any) {
      setError(e.message || t('settings.fetchError'))
      setTestStatus('error')
    } finally {
      setLoading(false)
    }
  }

  const handleLanguageChange = (l: 'de' | 'en') => {
    i18n.changeLanguage(l)
    setLanguage(l)
  }

  // Every setting applies at once, as the language and the input device always did: there is nothing to cancel,
  // so the dialog closes with one "Close" (decision 0280)
  const update = (partial: Partial<Settings>) => setSettings((s) => {
    const next = { ...s, ...partial }
    saveSettings(next)
    return next
  })
  const close = (): void => setSettingsOpen(false)
  const openShortcuts = (): void => {
    close()
    useUIStore.getState().setShowShortcutsOverlay(true)
  }

  if (!settingsOpen) return null

  const sections: { id: SectionId; label: string }[] = [
    { id: 'general', label: t('settings.general') },
    { id: 'export', label: t('settings.export') },
    // the web page has no assistant and keeps no key (decision 0240)
    ...(IS_WEB_PAGE ? [] : [{ id: 'ai' as const, label: t('settings.ai') }])
  ]

  const fieldLabel = 'mb-1.5 block text-xs font-medium text-chrome-secondary'
  const hint = 'mt-1.5 text-xs leading-relaxed text-chrome-muted'

  return (
    <Dialog
      title={t('settings.title')}
      titleId="settings-title"
      onClose={close}
      className="w-[640px]"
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
                <kbd className="rounded border border-chrome-border bg-chrome-deep px-1 font-mono text-[10px] text-chrome-muted">?</kbd>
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
                  aria-pressed={settings.csvDelimiter === opt.v}
                  onClick={() => update({ csvDelimiter: opt.v })}
                  className={segmentClass(settings.csvDelimiter === opt.v)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className={hint}>{t('settings.csvHint')}</p>
          </div>
        )}

        {activeSection === 'ai' && (
          <div className="space-y-4">
            <label className="block">
              <span className={fieldLabel}>{t('settings.apiKey')}</span>
              <input
                type="password"
                value={settings.apiKey}
                onChange={(e) => update({ apiKey: e.target.value })}
                placeholder="sk-or-..."
                className={`${FIELD_CLASS} w-full py-1.5 text-sm`}
              />
            </label>
            <p className="-mt-2 text-xs text-chrome-muted">
              {t('ai.noApiKey')}{' '}
              <a
                href="https://openrouter.ai/keys"
                target="_blank"
                rel="noreferrer"
                className="text-info underline hover:text-info-text"
              >
                openrouter.ai/keys
              </a>
            </p>

            <div className="flex items-center gap-3">
              <Button onClick={handleFetchModels} disabled={!settings.apiKey.trim() || loading}>
                {loading ? t('settings.loadingModels') : t('settings.testConnection')}
              </Button>
              {testStatus === 'ok' && (
                <span className="text-sm text-chrome-secondary">✓ {t('settings.connected')}</span>
              )}
              {testStatus === 'error' && (
                <span className="text-sm text-danger">✗ {t('settings.error')}</span>
              )}
            </div>
            {error && <p role="alert" className="text-xs text-danger">{error}</p>}

            {models.length > 0 && (
              <label className="block">
                <span className={fieldLabel}>{t('settings.model')}</span>
                <select
                  value={settings.modelId}
                  onChange={(e) => update({ modelId: e.target.value })}
                  className={`${FIELD_CLASS} w-full py-1.5 text-sm`}
                >
                  <option value="">-- {t('ai.selectModel')} --</option>
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
      </div>
    </Dialog>
  )
}
