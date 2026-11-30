/*
 * A custom OpenAI-compatible endpoint behind the seam (spec 11, part 1): the address a person enters, in the desktop
 * app only. The app knows nothing of what its models can do or cost, and says so: every ability is "not known", there
 * is no price, so a limit is asked for in tokens (part 10). Before spec 11 the address came from the build
 * (VITE_OPENROUTER_BASE_URL); it now has a field in the settings, and the build's value fills it while it is empty.
 */
import type { ModelInfo, ProviderModule } from './seam'
import { ProviderError } from './seam'
import { chatTurn, listWireModels, type Dialect } from './openaiCompatible'
import { endpointAddress } from './providers'

const baseOf = (baseUrl: string | undefined): string => {
  const address = endpointAddress(baseUrl ?? '')
  if (!address) throw new ProviderError('refused-host', 'no address of an endpoint is entered, or it is neither https nor on this machine')
  return address
}

const dialect = (baseUrl: string): Dialect => ({
  provider: 'custom',
  baseUrl,
  // as before spec 11: an endpoint the app knows nothing of is asked for a short answer
  maxOutputTokens: () => 4_000
})

export const custom: ProviderModule = {
  async listModels(ctx, signal) {
    return (await listWireModels(ctx, baseOf(ctx.baseUrl), signal)).map((m): ModelInfo => ({
      id: String(m.id), name: String(m.id), price: null, contextTokens: null, maxOutputTokens: null,
      abilities: { tools: null, images: null, pdf: null, webResearch: false, cachedStart: null, reportsCost: null }
    }))
  },
  runTurn: (ctx, request, emit, signal) => chatTurn(dialect(baseOf(ctx.baseUrl)), ctx, request, emit, signal)
}
