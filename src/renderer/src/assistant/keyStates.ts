/*
 * What the window knows of the keys (spec 11, part 1): for each provider that one is set and its last four
 * characters — all the host tells (src/shared/assistant/host.ts) —, and the address of the custom endpoint. Read by
 * the toolbar, the command palette, the settings, the conversation and the web page's band.
 *
 * `startAssistant` runs once, when the window first shows something of the assistant: a key in the place of before
 * spec 11 is moved to the host (assistantSettings.ts moveOldKey), the dev server's key is handed over, and the chosen
 * provider's key state is asked. In a browser without a key none of this starts the worker.
 */
import { create } from 'zustand'
import { providerInfo, type ProviderId } from '../../../shared/assistant/providers'
import type { KeyState } from '../../../shared/assistant/host'
import { assistantTransport, hostIsDesktop } from './transport'
import { envHints, moveOldKey, useAppSettings } from './assistantSettings'
import { forgetModels } from './models'
import { openStandInDoor } from './standInDoor'

interface KeysStore {
  states: Partial<Record<ProviderId, KeyState>>
  /** The custom endpoint's address; '' none, null not asked yet */
  endpoint: string | null
}

export const useAssistantKeys = create<KeysStore>(() => ({ states: {}, endpoint: null }))

const put = (provider: ProviderId, state: KeyState): KeyState => {
  useAssistantKeys.setState((s) => ({ states: { ...s.states, [provider]: state } }))
  return state
}

/** Asks the host again whether a key is set */
export async function refreshKey(provider: ProviderId): Promise<KeyState> {
  return put(provider, await assistantTransport().keyState(provider))
}

/**
 * Hands a key to the host. The caller reads it from its field and keeps nothing of it; what comes back is that a key
 * is set and its last four characters.
 */
export async function enterKey(provider: ProviderId, key: string): Promise<KeyState> {
  const state = await assistantTransport().setKey(provider, key)
  forgetModels(provider)
  return put(provider, state)
}

export async function forgetKey(provider: ProviderId): Promise<KeyState> {
  const state = await assistantTransport().clearKey(provider)
  forgetModels(provider)
  return put(provider, state)
}

/** The custom endpoint's address (desktop app); a new one forgets the key entered for the one before */
export async function refreshEndpoint(): Promise<string> {
  const endpoint = hostIsDesktop() ? await assistantTransport().endpoint() : ''
  useAssistantKeys.setState({ endpoint })
  return endpoint
}
export async function enterEndpoint(address: string): Promise<string> {
  const { address: endpoint, key } = await assistantTransport().setEndpoint(address)
  useAssistantKeys.setState((s) => ({ endpoint, states: { ...s.states, custom: key } }))
  forgetModels('custom')
  return endpoint
}

/** A provider can be asked: its key is set, or it needs none (a custom endpoint needs its address) */
export function providerReady(provider: ProviderId, keys: KeysStore): boolean {
  if (provider === 'custom') return !!keys.endpoint
  return !providerInfo(provider).needsKey || !!keys.states[provider]?.set
}

// the tests' door to the stand-in provider (standInDoor.ts): choosing it asks its key state like any provider's
openStandInDoor(() => refreshKey('stand-in'))

let started: Promise<void> | null = null

/** Once per window: an old key is moved, the dev server's key handed over, the chosen provider's state asked */
export function startAssistant(): Promise<void> {
  return (started ??= (async () => {
    try {
      const transport = assistantTransport()
      const moved = await moveOldKey((provider, key) => transport.setKey(provider, key))
      if (moved) useAppSettings.getState().reload()
      const env = envHints()
      if (hostIsDesktop()) {
        // the build's endpoint fills the field while it is empty, as the build's address did before spec 11
        const endpoint = await refreshEndpoint()
        if (!endpoint && env.customBaseUrl) await enterEndpoint(env.customBaseUrl)
      } else {
        useAssistantKeys.setState({ endpoint: '' })
      }
      // the dev server's key (never part of a build): handed to the host like one typed into its field
      const envProvider: ProviderId = env.customBaseUrl ? 'custom' : 'openrouter'
      if (env.apiKey && !(await refreshKey(envProvider)).set) await enterKey(envProvider, env.apiKey).catch(() => undefined)
      await refreshKey(useAppSettings.getState().assistant.provider)
    } catch {
      // the host could not be reached: the assistant says so when it is used
    }
  })())
}

/** Whether the chosen provider can be asked; starts the assistant's side of the window when first used */
export function useAssistantReady(): boolean {
  void startAssistant()
  const provider = useAppSettings((s) => s.assistant.provider)
  return useAssistantKeys((s) => providerReady(provider, s))
}

/** The same without a component (the command palette builds its list when it opens) */
export function assistantReady(): boolean {
  void startAssistant()
  return providerReady(useAppSettings.getState().assistant.provider, useAssistantKeys.getState())
}
