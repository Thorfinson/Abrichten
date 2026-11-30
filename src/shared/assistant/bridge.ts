/*
 * The assistant's part of the bridge src/preload/index.ts exposes to the window (spec 11, part 1): a call to the host
 * in the main process and its answer, and the events of a running request. Nothing of it hands out a key
 * (src/shared/assistant/host.ts). The window uses it through src/renderer/src/assistant/transport.ts.
 */
import type { HostCall, HostEvent, HostReply } from './host'

export interface AssistantAPI {
  /** One call to the host that holds the keys and asks the provider (channel assistant:call) */
  assistantCall: (call: HostCall) => Promise<HostReply>
  /** The pieces of a running answer (channel assistant:event); returns the unsubscribe */
  onAssistantEvent: (handler: (event: HostEvent) => void) => () => void
}
