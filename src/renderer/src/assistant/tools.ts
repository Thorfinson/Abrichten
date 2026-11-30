import type { AssistantTool } from './toolTypes'

/**
 * The tools the assistant has, in the order a provider is told them (spec 11, parts 2 and 3). Empty until the tools
 * are built: the conversation then runs without tools, as before.
 */
export function assistantTools(): AssistantTool[] {
  return []
}
