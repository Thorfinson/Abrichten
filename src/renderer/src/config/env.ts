export interface EnvConfig {
  openRouterApiKey: string
  openRouterModelId: string
  openRouterBaseUrl: string
}

/** OpenRouter's own address: a build that names another names a custom endpoint (assistant/settingsShape.ts) */
export const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1'

/**
 * Environment-based configuration, read from a `.env` file in the project
 * root (see `.env.example`). Vite loads it on startup; values act as
 * fallbacks — settings made in the Settings dialog take precedence.
 *
 * Vite inlines these values into the bundle, so the API key is only used by
 * the dev server (`npm run dev`) and never ends up in a build. There the window
 * hands it to the host once, like a key typed into its field (assistant/keyStates.ts).
 */
export function loadEnvConfig(): EnvConfig {
  return {
    openRouterApiKey: import.meta.env.DEV ? (import.meta.env.VITE_OPENROUTER_API_KEY ?? '') : '',
    openRouterModelId: import.meta.env.VITE_OPENROUTER_MODEL ?? '',
    openRouterBaseUrl: import.meta.env.VITE_OPENROUTER_BASE_URL || DEFAULT_OPENROUTER_BASE_URL
  }
}
