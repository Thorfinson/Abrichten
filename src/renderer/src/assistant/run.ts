import { useProposals, type Proposal } from './proposals'
import { assistantTools } from './tools'
import type { AssistantToolResult } from './toolTypes'

/*
 * The door's handle (spec 11, parts 2 and 3): one call runs a tool by its name, one accepts a proposal, one discards
 * it. The conversation calls them when a provider's answer names a tool; the card over the canvas calls the last two
 * when the person decides; a test drives all three. What they run is loaded when it is first asked for.
 */

/** Runs a tool by name with the input a provider's answer gave. A tool that is not there, or one that throws, is an
 *  answer like any other: said in words, never an exception into the conversation. */
export async function runAssistantTool(name: string, input: unknown): Promise<AssistantToolResult> {
  const tool = assistantTools().find((t) => t.name === name)
  if (!tool) return { ok: false, text: `There is no tool "${name}". The tools are: ${assistantTools().map((t) => t.name).join(', ')}.` }
  try {
    return await tool.run(input)
  } catch (err) {
    console.error(`The assistant's tool ${name} failed:`, err)
    return { ok: false, text: `The tool ${name} failed (${err instanceof Error ? err.message : String(err)}). Nothing was changed; what it would have answered is not known.` }
  }
}

/** How accepting or discarding came out, in words; `stale`: the proposal was made for another state and is made again */
export interface ProposalResult {
  ok: boolean
  text: string
  stale?: boolean
}

/** Accepts a proposal that waits: applied in one undo step, or written as the assistant's entries; never for a model
 *  that changed since it was made (assistant/propose.ts) */
export const acceptProposal = async (id: string): Promise<ProposalResult> => (await import('./propose')).acceptProposal(id)

/** Discards a proposal that waits: the model was never touched */
export const discardProposal = async (id: string): Promise<ProposalResult> => (await import('./propose')).discardProposal(id)

/** The proposals that wait for the person, oldest first */
export const pendingProposals = (): Proposal[] => useProposals.getState().pending

/** How a proposal ended, once the person decided: 'accepted' or 'discarded'; 'pending' while it waits; null for one
 *  this window never had */
export function proposalState(id: string): 'pending' | 'accepted' | 'discarded' | null {
  const s = useProposals.getState()
  if (s.pending.some((p) => p.id === id)) return 'pending'
  return s.settled.find((p) => p.id === id)?.outcome ?? null
}

// Test access, like __projectStore: the tools by name, a reading with what it was made from, and the proposals
declare global {
  interface Window {
    __assistant?: {
      tools: typeof assistantTools
      runTool: typeof runAssistantTool
      read: (name: string, input?: unknown) => Promise<{ ok: boolean; text: string; data?: unknown } | null>
      accept: typeof acceptProposal
      discard: typeof discardProposal
      proposals: typeof useProposals
    }
  }
}
if (typeof window !== 'undefined') {
  window.__assistant = {
    tools: assistantTools,
    runTool: runAssistantTool,
    read: async (name, input) => (await import('./readings')).READERS[name]?.(input) ?? null,
    accept: acceptProposal,
    discard: discardProposal,
    proposals: useProposals
  }
}
