/*
 * The window's settings as it keeps them (local storage 'abrichten-settings'; on the web page a store that ends with
 * the tab, services/webPage.ts): the CSV delimiter and the assistant's settings (settingsShape.ts). One place reads
 * and writes them. A key is never among them: it is the host's (assistant/transport.ts).
 */
import { create } from 'zustand'
import { DEFAULT_OPENROUTER_BASE_URL, loadEnvConfig } from '../config/env'
import { hostIsDesktop } from './transport'
import type { ProviderId } from '../../../shared/assistant/providers'
import { ProviderError } from '../../../shared/assistant/seam'
import { keptSettings, readSettings, tokenLimitKey, type AppSettings, type AssistantSettings, type CsvDelimiter, type EnvHints } from './settingsShape'

const STORAGE_KEY = 'abrichten-settings'

/** What the build's environment says about the assistant (a `.env` file, config/env.ts) */
export function envHints(): EnvHints {
  const env = loadEnvConfig()
  return { apiKey: env.openRouterApiKey, modelId: env.openRouterModelId, customBaseUrl: env.openRouterBaseUrl !== DEFAULT_OPENROUTER_BASE_URL ? env.openRouterBaseUrl : '' }
}

function kept(): unknown {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

/** The settings as kept now, and a key of before spec 11 that still waits to be moved */
export function loadSettings(): ReturnType<typeof readSettings> {
  // outside the desktop app (the web page, a browser) a provider that is the desktop app's is not the chosen one
  return readSettings(kept(), envHints(), !hostIsDesktop())
}

function save(settings: AppSettings): void {
  // a key of before stays where it was until it is moved (moveOldKey takes it out), so it cannot be lost on the way
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(keptSettings(settings, loadSettings().oldKey?.key))) } catch { /* this run only */ }
}

export function getCsvDelimiter(): CsvDelimiter {
  return loadSettings().settings.csvDelimiter
}

interface SettingsStore extends AppSettings {
  /** Read again what is kept (the settings dialog, when it opens) */
  reload(): void
  setCsvDelimiter(delimiter: CsvDelimiter): void
  setAssistant(change: Partial<AssistantSettings>): void
  setModel(provider: ProviderId, model: string): void
  setTokenLimit(provider: ProviderId, model: string, tokens: number | null): void
}

/** The settings of this window; every change is kept at once (decision 0280) */
export const useAppSettings = create<SettingsStore>((set, get) => {
  const change = (next: Partial<AppSettings>): void => {
    set(next)
    const { csvDelimiter, assistant } = get()
    save({ csvDelimiter, assistant })
  }
  return {
    ...loadSettings().settings,
    reload: () => set(loadSettings().settings),
    setCsvDelimiter: (csvDelimiter) => change({ csvDelimiter }),
    setAssistant: (part) => change({ assistant: { ...get().assistant, ...part } }),
    setModel: (provider, model) => change({ assistant: { ...get().assistant, models: { ...get().assistant.models, [provider]: model } } }),
    setTokenLimit: (provider, model, tokens) => {
      const tokenLimits = { ...get().assistant.tokenLimits }
      if (tokens === null) delete tokenLimits[tokenLimitKey(provider, model)]
      else tokenLimits[tokenLimitKey(provider, model)] = tokens
      change({ assistant: { ...get().assistant, tokenLimits } })
    }
  }
})

/**
 * A key found in the place of before spec 11 — the window's local storage, in plain text — is handed to the host,
 * which keeps it as it keeps every key, and is taken out of the storage. Once: afterwards there is none to find.
 * A text the host does not take as a key is taken out all the same: it is no key. Returns the provider the key was
 * moved to.
 */
export async function moveOldKey(setKey: (provider: ProviderId, key: string) => Promise<unknown>): Promise<ProviderId | null> {
  const { settings, oldKey } = loadSettings()
  if (!oldKey) return null
  let moved: ProviderId | null = oldKey.provider
  try {
    await setKey(oldKey.provider, oldKey.key)
  } catch (err) {
    // the host could not be reached: the key stays where it was, and the next start tries again
    if (!(err instanceof ProviderError) || (err.kind !== 'bad-request' && err.kind !== 'not-here')) return null
    moved = null
  }
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(keptSettings(settings))) } catch { /* nothing kept, nothing to take out */ }
  return moved
}
