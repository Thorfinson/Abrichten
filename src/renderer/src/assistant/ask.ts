import { create } from 'zustand'
import { useUIStore } from '../store/useUIStore'

/*
 * A request to the assistant that needs no typing (spec 11 part 6, decision 0361): "Ask the assistant" at a finding
 * or a part, "Review the plan" in the conversation. Whoever asks hands the sentence over here; the conversation
 * (components/ai/ChatPanel) opens, takes it and sends it as the person's message — so it is shown, counted and kept
 * like one they typed. Without a key the conversation says what is missing, and the request waits in its field.
 * This file holds the request alone and loads nothing of the conversation.
 */

export interface AssistantRequest {
  /** The message, in the app's words: sent as the person's */
  text: string
  /** A review of the plan: the conversation adds the app's own line that a review is a look, never a check */
  review?: boolean
  /** Counts the requests, so the same sentence asked twice is two requests */
  n: number
}

interface AskState {
  waiting: AssistantRequest | null
  /** The conversation takes the request that waits: it is sent once */
  take: () => AssistantRequest | null
}

export const useAssistantAsk = create<AskState>((set, get) => ({
  waiting: null,
  take: () => {
    const request = get().waiting
    if (request) set({ waiting: null })
    return request
  }
}))

let count = 0

/** Whether the assistant can be asked where the window is now: its conversation is in the design workspace */
export const canAskAssistant = (workspace: string): boolean => workspace === 'design'

/** Hands the assistant a request and opens its conversation */
export function askAssistant(text: string, o: { review?: boolean } = {}): void {
  useAssistantAsk.setState({ waiting: { text, ...(o.review ? { review: true } : {}), n: ++count } })
  useUIStore.getState().setShowChatPanel(true)
}
