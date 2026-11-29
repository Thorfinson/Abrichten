/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** OpenRouter API key for the AI assistant: dev server only, never part of a build (fallback when not set in Settings) */
  readonly VITE_OPENROUTER_API_KEY?: string
  /** OpenRouter model id, e.g. "anthropic/claude-sonnet-4.5" */
  readonly VITE_OPENROUTER_MODEL?: string
  /** Override for OpenAI-compatible API endpoints (defaults to OpenRouter) */
  readonly VITE_OPENROUTER_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/**
 * API exposed by src/preload/index.ts via contextBridge, typed once in src/shared/projectFile.ts.
 * Optional because the renderer also runs without Electron: in the E2E tests, which may stand in for
 * only some of it, and as the web page, where services/webFiles.ts provides the part a browser can
 * keep. Callers use `?.` on the members that may be left out.
 */
interface Window {
  electronAPI?: Partial<import('../../shared/projectFile').ElectronAPI>
  /** Set while there are unsaved changes; the main process calls it when the user discards them on close. */
  __abrichtenDiscard?: () => Promise<void>
}
