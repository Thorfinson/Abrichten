import type { Material } from '../../types/furniture'
import type { ChatMessage } from '../../services/openrouter'
import { extractBoardActions, type BoardAction } from '../../services/action-parser'

/** A message of the AI chat as the panel shows and keeps it */
export interface DisplayMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
  image?: string
  actions?: BoardAction | null
  /** The proposal was applied: kept across a restart (E32: before, every earlier proposal showed as not applied again) */
  actionsApplied?: boolean
}

/**
 * The chat as it was kept (localStorage): the assistant's proposals are read again from their text, so a fix of the
 * reader applies, with the project's own materials (E32); whether a proposal was applied is kept as it was.
 */
export function restoreChat(data: unknown, customMaterials: readonly Material[] = []): { messages: DisplayMessage[]; history: ChatMessage[] } {
  const d = (typeof data === 'object' && data !== null ? data : {}) as { messages?: unknown; history?: unknown }
  const messages = (Array.isArray(d.messages) ? d.messages : []).filter((m): m is DisplayMessage =>
    typeof m === 'object' && m !== null && typeof (m as DisplayMessage).content === 'string' && ['user', 'assistant', 'system'].includes((m as DisplayMessage).role))
  return {
    messages: messages.map((m) => (m.role === 'assistant' && m.content
      ? { ...m, actions: extractBoardActions(m.content, customMaterials), actionsApplied: m.actionsApplied === true }
      : m)),
    history: Array.isArray(d.history) ? (d.history as ChatMessage[]) : []
  }
}
