/*
 * What a request cost (spec 11, part 10). A provider that lists its prices is read from its list (OpenRouter), and
 * one that reports a request's cost is believed. Anthropic does neither through its API, so its published prices
 * stand here, in one place, with the page they were read from and the day. A model that is not in this table has no
 * known price: the app then holds no limit in money for it and asks for one in tokens (decision 0348).
 */
import type { ModelPrice, Usage } from './seam'

/** Where the table below was read */
export const ANTHROPIC_PRICES_SOURCE = 'https://platform.claude.com/docs/en/about-claude/pricing'
/** The day it was read */
export const ANTHROPIC_PRICES_AS_OF = '2026-11-30'

/** One search of Anthropic's web search tool: 10 US dollars per 1,000 searches. Reading a page costs its tokens only */
const ANTHROPIC_WEB_SEARCH = 0.01

type Row = [input: number, output: number, cacheWrite5m: number, cacheRead: number]

/**
 * US dollars per million tokens: base input, output, a write to the five-minute cache, a read from it. The id is the
 * model's own; a dated id of the same model ("claude-haiku-4-5-20251001") is read by its start.
 */
const ANTHROPIC_PRICES: Readonly<Record<string, Row>> = Object.freeze({
  'claude-fable-5-2': [8, 40, 10, 0.2],
  'claude-mythos-5-2': [8, 40, 10, 0.2],
  'claude-fable-5-1': [10, 50, 12.5, 0.25],
  'claude-mythos-5-1': [10, 50, 12.5, 0.25],
  'claude-fable-5': [10, 50, 12.5, 1],
  'claude-mythos-5': [10, 50, 12.5, 1],
  'claude-opus-5-5': [4, 20, 5, 0.2],
  'claude-opus-5': [5, 25, 6.25, 0.5],
  'claude-opus-4-8': [5, 25, 6.25, 0.5],
  'claude-opus-4-7': [5, 25, 6.25, 0.5],
  'claude-opus-4-6': [5, 25, 6.25, 0.5],
  'claude-opus-4-5': [5, 25, 6.25, 0.5],
  'claude-sonnet-5-5': [2, 10, 2.5, 0.1],
  'claude-sonnet-5': [2, 10, 2.5, 0.2],
  'claude-sonnet-4-6': [3, 15, 3.75, 0.3],
  'claude-sonnet-4-5': [3, 15, 3.75, 0.3],
  'claude-haiku-5-5': [0.1, 0.5, 0.125, 0.01],
  'claude-haiku-4-5': [1, 5, 1.25, 0.1]
})

/** Claude Haiku 5.5 is priced by the length of the prompt: over 100,000 tokens the whole request costs these */
const ANTHROPIC_TIERS: Readonly<Record<string, { above: number; row: Row }>> = Object.freeze({
  'claude-haiku-5-5': { above: 100_000, row: [0.5, 2.5, 0.625, 0.05] }
})

/** The model ids the table has a price for */
export const anthropicPricedModels = (): string[] => Object.keys(ANTHROPIC_PRICES)

/** The published price of an Anthropic model; null: not in the table */
export function anthropicPrice(modelId: string): ModelPrice | null {
  const id = ANTHROPIC_PRICES[modelId] ? modelId : modelId.replace(/-\d{8}$/, '')
  const row = ANTHROPIC_PRICES[id]
  if (!row) return null
  const tier = ANTHROPIC_TIERS[id]
  return {
    input: row[0], output: row[1], cacheWrite: row[2], cacheRead: row[3], webSearch: ANTHROPIC_WEB_SEARCH,
    ...(tier ? { tier: { above: tier.above, input: tier.row[0], output: tier.row[1], cacheWrite: tier.row[2], cacheRead: tier.row[3] } } : {}),
    source: ANTHROPIC_PRICES_SOURCE, asOf: ANTHROPIC_PRICES_AS_OF
  }
}

/** What a request used, as its cost is worked out from */
export type UsedTokens = Pick<Usage, 'inputTokens' | 'outputTokens' | 'cachedInputTokens' | 'cacheWriteTokens' | 'webSearches'>

/**
 * The cost of what a request used at a model's listed price, in US dollars. The prompt's tokens that were read from a
 * kept start or written to be kept have their own prices, the rest is input.
 */
export function costAt(price: ModelPrice, used: UsedTokens): number {
  const p = price.tier && used.inputTokens > price.tier.above ? price.tier : price
  const plain = Math.max(0, used.inputTokens - used.cachedInputTokens - used.cacheWriteTokens)
  const perToken = (perMillion: number): number => perMillion / 1_000_000
  return plain * perToken(p.input)
    + used.cachedInputTokens * perToken(p.cacheRead ?? p.input)
    + used.cacheWriteTokens * perToken(p.cacheWrite ?? p.input)
    + used.outputTokens * perToken(p.output)
    + used.webSearches * (price.webSearch ?? 0)
}

/** Usage with its cost: at the listed price where there is one, else not known */
export function pricedUsage(used: UsedTokens, price: ModelPrice | null | undefined): Usage {
  return { ...used, costUsd: price ? costAt(price, used) : null, costFrom: price ? 'price-list' : null }
}
