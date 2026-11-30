/*
 * What the chosen model can be used for (spec 11, part 1): the app offers a kind of work only where the model can do
 * it, and says in words what is missing. One rule, read by the settings (what a model can do, as sentences) and by
 * the conversation (whether a message may be sent at all). The words are the i18n keys `ai.model.*`.
 */
import type { Ability, ModelInfo } from '../../../shared/assistant/seam'

/** A kind of work, by what it needs of the model */
export type Work = 'assistant' | 'research' | 'images' | 'pdf'

const NEEDS: Record<Work, keyof ModelInfo['abilities']> = { assistant: 'tools', research: 'webResearch', images: 'images', pdf: 'pdf' }

/**
 * Whether a model can do a kind of work: 'yes'; 'no' (the provider's list says it cannot); 'unknown' (the provider
 * does not say: a custom endpoint, or a model its list does not name).
 */
export function canDo(model: ModelInfo | null | undefined, work: Work): 'yes' | 'no' | 'unknown' {
  const ability: Ability | undefined = model?.abilities[NEEDS[work]]
  return ability === true ? 'yes' : ability === false ? 'no' : 'unknown'
}

/**
 * Why the assistant cannot be used with a model, as the key of its sentence; null: it can.
 *  - a model the provider's list does not name is refused: the app knows nothing of it (unknown is not OK);
 *  - a model that cannot call tools is refused: the assistant works through its tools;
 *  - a model whose provider does not say (a custom endpoint) is used, and the settings say that it is not known.
 */
export function assistantRefusal(model: ModelInfo | null | undefined): 'ai.model.notListed' | 'ai.model.noTools' | null {
  if (!model) return 'ai.model.notListed'
  return canDo(model, 'assistant') === 'no' ? 'ai.model.noTools' : null
}

/** What a model cannot do, or is not known to do, one sentence key each, for the settings */
export function modelNotes(model: ModelInfo): string[] {
  const out: string[] = []
  const say = (work: Work, no: string, unknown: string): void => {
    const can = canDo(model, work)
    if (can === 'no') out.push(no)
    else if (can === 'unknown') out.push(unknown)
  }
  say('assistant', 'ai.model.noTools', 'ai.model.toolsUnknown')
  say('research', 'ai.model.noResearch', 'ai.model.researchUnknown')
  say('images', 'ai.model.noImages', 'ai.model.imagesUnknown')
  say('pdf', 'ai.model.noPdf', 'ai.model.pdfUnknown')
  if (model.abilities.cachedStart === false) out.push('ai.model.noCachedStart')
  if (!priceKnown(model)) out.push('ai.model.noPrice')
  return out
}

/** A limit in money can be held for this model: its price is listed, or its provider says what a request cost */
export const priceKnown = (model: ModelInfo | null | undefined): boolean => !!model && (model.price !== null || model.abilities.reportsCost === true)
