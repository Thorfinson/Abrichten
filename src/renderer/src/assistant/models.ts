/*
 * The models of the providers as the window knows them (spec 11, part 1): each provider's list, asked of the host
 * once a key is set and kept for the visit, and which model is the chosen one. Nothing is asked of a provider before
 * a key is entered: until then the window knows a provider's start model only where the app knows it itself.
 */
import { create } from 'zustand'
import type { ModelInfo } from '../../../shared/assistant/seam'
import { ProviderError, modelOf } from '../../../shared/assistant/seam'
import { startModel, startModelInfo, type ProviderId } from '../../../shared/assistant/providers'
import type { AssistantSettings } from './settingsShape'
import { assistantTransport } from './transport'

interface ModelsStore {
  lists: Partial<Record<ProviderId, ModelInfo[]>>
  loading: ProviderId | null
  /** Why a provider's list could not be read */
  errors: Partial<Record<ProviderId, ProviderError>>
}

export const useAssistantModels = create<ModelsStore>(() => ({ lists: {}, loading: null, errors: {} }))

/** A provider's models: from this visit's list, else asked of the provider (through the host, with its key) */
export async function loadModels(provider: ProviderId, refresh = false): Promise<ModelInfo[]> {
  const had = useAssistantModels.getState().lists[provider]
  if (had && !refresh) return had
  useAssistantModels.setState({ loading: provider })
  try {
    const models = await assistantTransport().models(provider, refresh)
    useAssistantModels.setState((s) => ({ lists: { ...s.lists, [provider]: models }, errors: { ...s.errors, [provider]: undefined }, loading: s.loading === provider ? null : s.loading }))
    return models
  } catch (err) {
    const error = err instanceof ProviderError ? err : new ProviderError('unexpected-answer', err instanceof Error ? err.message : String(err))
    useAssistantModels.setState((s) => ({ errors: { ...s.errors, [provider]: error }, loading: s.loading === provider ? null : s.loading }))
    throw error
  }
}

/** A provider's list is read again after its key changed */
export function forgetModels(provider: ProviderId): void {
  useAssistantModels.setState((s) => ({ lists: { ...s.lists, [provider]: undefined }, errors: { ...s.errors, [provider]: undefined } }))
}

/** The id of the model in use: the one chosen for the provider, else the provider's start model; null: none yet */
export function chosenModelId(settings: Pick<AssistantSettings, 'provider' | 'models'>, models: readonly ModelInfo[] = []): string | null {
  return settings.models[settings.provider] ?? startModel(settings.provider, models)
}

/**
 * The model in use as the provider's list names it. Before the list is read the app knows only a start model it has
 * the facts of itself; null: the list does not name the model, or is not read yet.
 */
export function chosenModel(settings: Pick<AssistantSettings, 'provider' | 'models'>, models: readonly ModelInfo[] | undefined): ModelInfo | null {
  const id = chosenModelId(settings, models ?? [])
  if (!id) return null
  const listed = modelOf(models ?? [], id)
  if (listed) return listed
  const start = startModelInfo(settings.provider)
  return !models && start?.id === id ? start : null
}
