import { createAssistantHost, memoryKeyStore, type HostCall } from '../../../shared/assistant/host'

/*
 * The worker that holds a provider's key on the web page and in the browser harness (spec 11, part 1; decision
 * 0345): the key goes from its field straight into this worker, which asks the provider. The page's own code keeps
 * no copy and gets none back: the host answers a call with what it found and the pieces of an answer, never with a
 * key (src/shared/assistant/host.ts). The key lives as long as the tab: a reload asks for it again.
 *
 * The worker takes a provider's name and never an address: its requests go to the providers' own hosts and nowhere
 * else, whatever the page asks. Started by assistant/transport.ts when the assistant is first used; a provider's
 * module, and with it Anthropic's SDK, is loaded in here when that provider is first asked.
 */

interface Request { n: number; call: HostCall }
const scope = self as unknown as { onmessage: ((e: MessageEvent<Request>) => void) | null; postMessage: (message: unknown) => void }

const host = createAssistantHost({ keys: memoryKeyStore('tab'), desktop: false })

scope.onmessage = (e) => {
  const { n, call } = e.data
  void host.call(call, (event) => scope.postMessage({ event })).then((reply) => scope.postMessage({ n, reply }))
}
