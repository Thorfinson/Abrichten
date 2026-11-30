import { create } from 'zustand'
import type { Source } from '../../../shared/assistant/seam'
import type { Proposal } from './proposals'

/*
 * What a conversation with the assistant leaves that is not in the project yet (spec 11 part 8, decision 0362). The
 * conversation is not the project's memory: before it ends — a new conversation, its panel closed, the tab left on
 * the web page — the app names what is not saved, by rule and without asking a model:
 *  - the proposals that wait: a change, entries, a measurement the person gave — whatever the assistant proposed and
 *    the person neither accepted nor discarded (./proposals.ts);
 *  - the sources the conversation showed that no entry of the project names: what research found and nobody took over.
 * The person then takes them over (accepts a proposal, keeps a source as an entry) or lets them go.
 *
 * This file is the rule and a small store the conversation writes; it loads nothing else, so the card that is always
 * there (components/assistant/ProposalCard) can ask it.
 */

export interface UnsavedOutcomes {
  proposals: { id: string; title: string; kind: Proposal['kind'] }[]
  /** each address once, in the order shown */
  sources: Source[]
}

/** How a conversation is about to end: a new one, its panel closed, the tab or the window left */
export type Ending = 'new' | 'close' | 'leave'

interface OutcomesState {
  /** The sources the conversation showed, as the panel last had them (it is kept between openings of the panel) */
  sources: Source[]
  /** The conversation is asked to end and has unsaved outcomes: its panel names them first */
  ending: Ending | null
  setSources: (sources: Source[]) => void
  setEnding: (ending: Ending | null) => void
}

export const useConversationOutcomes = create<OutcomesState>((set) => ({
  sources: [],
  ending: null,
  setSources: (sources) => set((s) => (s.sources.length === sources.length && s.sources.every((x, i) => x.url === sources[i].url) ? s : { sources })),
  setEnding: (ending) => set({ ending })
}))

const isWebAddress = (url: string): boolean => /^https?:\/\//i.test(url)

/**
 * What is not saved yet. `sources`: those the conversation showed; `pending`: the proposals that wait; `entries`: the
 * project's entries as the window holds them (null: none) — a source counts as taken over once any entry holds its
 * address, wherever in the entry it stands. A source that a waiting proposal of entries would keep ("Take over as a
 * source", the tool propose_source: assistant/research.ts) is named once, as that proposal.
 */
export function unsavedOutcomes(sources: readonly Source[], pending: readonly Proposal[], entries: readonly unknown[] | null): UnsavedOutcomes {
  const held = (entries ? JSON.stringify(entries) : '') + JSON.stringify(pending.flatMap((p) => (p.kind === 'entries' ? p.actions ?? [] : [])))
  const seen = new Set<string>()
  const open: Source[] = []
  for (const s of sources) {
    if (!isWebAddress(s.url) || seen.has(s.url)) continue
    seen.add(s.url)
    // as JSON holds it: an address with a quote or a backslash is written escaped there
    if (!held.includes(JSON.stringify(s.url).slice(1, -1))) open.push(s)
  }
  return { proposals: pending.map((p) => ({ id: p.id, title: p.title, kind: p.kind })), sources: open }
}

export const outcomeCount = (o: UnsavedOutcomes): number => o.proposals.length + o.sources.length
