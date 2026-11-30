import { readFile } from 'fs/promises'
import { join } from 'path'
import { safeWriteFile } from './safeWrite'
import type { AssistantHost, HostCall, HostEvent, HostReply, KeyKept, KeyStore } from '../shared/assistant/host'
import { PROVIDER_IDS, endpointAddress, isProviderId, type ProviderId } from '../shared/assistant/providers'

/*
 * The assistant's side of the main process (spec 11, part 1; decision 0345): here the desktop app holds a provider's
 * key and asks the provider. The window sends a call and gets its answer, and the pieces of an answer as events; it
 * can learn that a key is set and its last four characters, nothing more (src/shared/assistant/host.ts).
 *
 * The key is kept through the operating system's key store (Electron's safeStorage: DPAPI on Windows, the keychain
 * on macOS, the secret service on Linux): the file `assistant.json` in the profile folder holds what safeStorage
 * made of it, never the key. Where the system offers no such store, or only one that does not encrypt, the key is
 * kept for this run of the app only, and the settings say so.
 *
 * The host and with it every provider's module load when the window first asks: the app's start pays nothing for them.
 */

/** What this module needs of Electron's safeStorage */
export interface SafeStorageLike {
  isEncryptionAvailable(): boolean
  encryptString(plain: string): Buffer
  decryptString(encrypted: Buffer): string
  /** Linux: which store is used; 'basic_text' encrypts with a fixed password, which is no key store */
  getSelectedStorageBackend?(): string
}

/** The name of the file in the profile folder */
export const ASSISTANT_FILE = 'assistant.json'

interface Kept {
  format: 1
  /** Per provider: what the system's key store made of the key, base64 */
  keys: Partial<Record<ProviderId, string>>
  /** The address of the custom endpoint (no secret) */
  endpoint: string
}

/**
 * The keys of the desktop app, and the address of its custom endpoint: in the profile folder, the keys only as the
 * system's key store encrypted them. `write` is the main process's one way to write a file (safeWrite.ts).
 */
export function fileKeyStore(userData: string, safe: SafeStorageLike, write: (path: string, data: string) => Promise<unknown> = safeWriteFile): KeyStore & { endpoint: { get(): Promise<string>; set(address: string): Promise<void> } } {
  const path = join(userData, ASSISTANT_FILE)
  /** Where no key store encrypts: the keys of this run */
  const session = new Map<ProviderId, string>()
  let loaded: Promise<Kept> | null = null

  const usable = (): boolean => {
    try {
      return safe.isEncryptionAvailable() && safe.getSelectedStorageBackend?.() !== 'basic_text'
    } catch {
      return false
    }
  }
  const read = async (): Promise<Kept> => {
    const empty: Kept = { format: 1, keys: {}, endpoint: '' }
    try {
      const raw = JSON.parse(await readFile(path, 'utf8')) as Partial<Kept> | null
      if (!raw || typeof raw !== 'object') return empty
      const keys: Kept['keys'] = {}
      for (const id of PROVIDER_IDS) {
        const value = (raw.keys as Record<string, unknown> | undefined)?.[id]
        if (typeof value === 'string' && value) keys[id] = value
      }
      return { format: 1, keys, endpoint: typeof raw.endpoint === 'string' ? endpointAddress(raw.endpoint) : '' }
    } catch {
      // no file yet, or one that cannot be read: nothing is kept
      return empty
    }
  }
  const state = (): Promise<Kept> => (loaded ??= read())
  const save = async (kept: Kept): Promise<void> => { await write(path, JSON.stringify(kept, null, 2)) }

  return {
    kept: (): KeyKept => (usable() ? 'key-store' : 'session'),
    async get(provider) {
      if (session.has(provider)) return session.get(provider)!
      const encrypted = (await state()).keys[provider]
      if (!encrypted || !usable()) return null
      try {
        return safe.decryptString(Buffer.from(encrypted, 'base64')) || null
      } catch {
        // kept by another user or another machine's key store: it cannot be read here, so none is set
        return null
      }
    },
    async set(provider, key) {
      if (!usable()) { session.set(provider, key); return }
      session.delete(provider)
      const kept = await state()
      kept.keys[provider] = safe.encryptString(key).toString('base64')
      await save(kept)
    },
    async clear(provider) {
      session.delete(provider)
      const kept = await state()
      if (!(provider in kept.keys)) return
      delete kept.keys[provider]
      await save(kept)
    },
    endpoint: {
      get: async () => (await state()).endpoint,
      async set(address) {
        const kept = await state()
        kept.endpoint = endpointAddress(address)
        await save(kept)
      }
    }
  }
}

/** The host of the desktop app, made when the window first asks */
export function lazyHost(userData: string, safe: SafeStorageLike): () => Promise<AssistantHost> {
  let host: Promise<AssistantHost> | null = null
  return () => (host ??= import('../shared/assistant/host').then(({ createAssistantHost }) => {
    const keys = fileKeyStore(userData, safe)
    return createAssistantHost({ keys, desktop: true, endpoint: keys.endpoint })
  }))
}

/** One call of the window, answered by the host; the events of a running request go to `emit` */
export async function answerAssistant(host: () => Promise<AssistantHost>, call: HostCall, emit: (event: HostEvent) => void): Promise<HostReply> {
  // a call that names a provider names one of the app's: checked before the host and its modules are loaded
  const provider = (call as { provider?: unknown } | null)?.provider
  if (provider !== undefined && !isProviderId(provider)) return { ok: false, error: { kind: 'bad-call', message: 'no such provider' } }
  return (await host()).call(call, emit)
}
