// The stand-in's script (src/shared/assistant/standIn.ts StandInStep) in each provider's own wire format: a `fetch`
// that plays it, one step per request, and keeps every request as it was asked — its address, its headers, its body.
// With it a provider's module runs as it does against the real host, and no request leaves the machine: these are
// the recorded answers of the modules' contract tests (spec 11, acceptance criteria 1 and 2).
//
//   const wire = anthropicWire(script)        // or chatWire(script) for the chat-completions format
//   createAssistantHost({ keys, desktop: true, fetch: wire.fetch })
//   wire.requests                             // [{ url, method, headers, body }]
//
// Nothing here imports the app: the end-to-end tests use the same events to answer for a provider's host in a browser.
const encoder = new TextEncoder()

/** A streamed body of server-sent events, one piece per event */
function sse(events) {
  return new ReadableStream({
    start(controller) {
      for (const e of events) controller.enqueue(encoder.encode(e))
      controller.close()
    }
  })
}

/** A body that sends its first events and then waits until the request is aborted */
function hanging(events, signal) {
  return new ReadableStream({
    start(controller) {
      for (const e of events) controller.enqueue(encoder.encode(e))
      signal?.addEventListener('abort', () => controller.error(Object.assign(new Error('aborted'), { name: 'AbortError' })))
    }
  })
}

function record(requests, input, init) {
  const url = typeof input === 'string' ? input : input.url ?? String(input)
  const headers = {}
  new Headers(init?.headers ?? {}).forEach((value, name) => { headers[name] = value })
  let body = null
  if (typeof init?.body === 'string') { try { body = JSON.parse(init.body) } catch { body = init.body } }
  const request = { url, method: init?.method ?? 'GET', headers, body, init }
  requests.push(request)
  return request
}

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const pieces = (text, size = 7) => { const out = []; for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size)); return out }

// ── Anthropic: the Messages API ─────────────────────────────────────────────

const ANTHROPIC_MODELS = {
  data: [
    { type: 'model', id: 'claude-opus-5-5', display_name: 'Claude Opus 5.5', created_at: '2026-09-21T00:00:00Z', deprecated_at: null, retires_at: null, lifecycle: 'active', line: 'opus', max_input_tokens: 1000000, max_tokens: 128000,
      capabilities: { image_input: { supported: true }, pdf_input: { supported: true }, server_tools: { supported: true, web_search: { supported: true }, code_execution: { supported: true } } } },
    { type: 'model', id: 'claude-haiku-4-5-20251001', display_name: 'Claude Haiku 4.5', created_at: '2025-10-01T00:00:00Z', deprecated_at: null, retires_at: null, lifecycle: 'active', line: 'haiku', max_input_tokens: 200000, max_tokens: 64000,
      capabilities: { image_input: { supported: true }, pdf_input: { supported: true }, server_tools: { supported: true, web_search: { supported: true }, code_execution: { supported: true } } } },
    { type: 'model', id: 'claude-next-9', display_name: 'Claude Next 9', created_at: '2026-11-01T00:00:00Z', deprecated_at: null, retires_at: null, lifecycle: 'active', line: null, max_input_tokens: 1000000, max_tokens: 128000, capabilities: null }
  ],
  has_more: false, first_id: 'claude-opus-5-5', last_id: 'claude-next-9'
}

const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`

/** One step of the script as the events of a streamed message */
export function anthropicEvents(step, model, n) {
  const used = { inputTokens: 1000, outputTokens: 100, cachedInputTokens: 0, cacheWriteTokens: 0, webSearches: 0, ...step.usage }
  const usage = {
    input_tokens: used.inputTokens - used.cachedInputTokens - used.cacheWriteTokens, output_tokens: 1,
    cache_read_input_tokens: used.cachedInputTokens, cache_creation_input_tokens: used.cacheWriteTokens,
    cache_creation: null, server_tool_use: used.webSearches ? { web_search_requests: used.webSearches, web_fetch_requests: 0 } : null,
    service_tier: 'standard', inference_geo: null, iterations: null, output_tokens_details: null, speed: null, fallback_credit: null
  }
  const out = [event('message_start', { message: { id: `msg_${n}`, type: 'message', role: 'assistant', model: step.model ?? model, content: [], stop_reason: null, stop_sequence: null, stop_details: null, container: null, context_management: null, diagnostics: null, usage } })]
  let index = 0
  const block = (start, deltas = []) => {
    out.push(event('content_block_start', { index, content_block: start }))
    for (const delta of deltas) out.push(event('content_block_delta', { index, delta }))
    out.push(event('content_block_stop', { index }))
    index++
  }
  // what the model thought before it answered: handed back unchanged in the next request
  if (step.thinking) block({ type: 'thinking', thinking: '', signature: '' }, [{ type: 'signature_delta', signature: step.thinking }])
  for (const r of step.research ?? []) {
    const id = `srvtoolu_${n}_${index}`
    const name = r.action === 'search' ? 'web_search' : 'web_fetch'
    block({ type: 'server_tool_use', id, name, input: {} }, [{ type: 'input_json_delta', partial_json: JSON.stringify(r.action === 'search' ? { query: r.query } : { url: r.url }) }])
    if (r.action === 'search') block({ type: 'web_search_tool_result', tool_use_id: id, content: r.failed ? { type: 'web_search_tool_result_error', error_code: r.failed } : (step.sources ?? []).map((s) => ({ type: 'web_search_result', url: s.url, title: s.title, encrypted_content: 'enc', page_age: null })) })
    else block({ type: 'web_fetch_tool_result', tool_use_id: id, content: r.failed ? { type: 'web_fetch_tool_result_error', error_code: r.failed } : { type: 'web_fetch_result', url: r.url, retrieved_at: '2026-11-30T10:00:00Z', content: { type: 'document', title: (step.sources ?? [])[0]?.title ?? null, citations: null, source: { type: 'text', media_type: 'text/plain', data: 'text of the page' } } } })
  }
  if (step.text || step.sources?.length) {
    block({ type: 'text', text: '', citations: step.sources?.length ? [] : null }, [
      ...(step.sources ?? []).map((s) => ({ type: 'citations_delta', citation: { type: 'web_search_result_location', url: s.url, title: s.title, cited_text: s.passage, encrypted_index: 'idx' } })),
      ...pieces(step.text ?? '').map((text) => ({ type: 'text_delta', text }))
    ])
  }
  ;(step.toolCalls ?? []).forEach((c, i) => {
    block({ type: 'tool_use', id: c.id ?? `toolu_${n}_${i}`, name: c.name, input: {} }, pieces(c.invalid ?? JSON.stringify(c.input), 9).map((partial_json) => ({ type: 'input_json_delta', partial_json })))
  })
  const stop = { end: 'end_turn', 'tool-calls': 'tool_use', 'max-tokens': 'max_tokens', paused: 'pause_turn', refusal: 'refusal' }[step.stop ?? (step.toolCalls?.length ? 'tool-calls' : 'end')]
  out.push(event('message_delta', {
    delta: { stop_reason: stop, stop_sequence: null, stop_details: step.refusal ? { type: 'refusal', category: step.refusal.category, explanation: step.refusal.explanation } : null, container: null },
    usage: { ...usage, output_tokens: used.outputTokens }
  }))
  out.push(event('message_stop', {}))
  return out
}

/** A fetch that plays the script as Anthropic's API does */
export function anthropicWire(script, { models = ANTHROPIC_MODELS } = {}) {
  const steps = script.map((s) => structuredClone(s))
  const requests = []
  let n = 0
  const fetch = async (input, init) => {
    const { url, body } = record(requests, input, init)
    const path = new URL(url).pathname
    if (path === '/v1/models') return json(200, models)
    if (path !== '/v1/messages') return json(404, { type: 'error', error: { type: 'not_found_error', message: `no such address: ${path}` } })
    const step = steps.shift()
    if (!step) return json(400, { type: 'error', error: { type: 'invalid_request_error', message: 'the recorded answers are used up' } })
    if (step.error) return json(step.error.status ?? 400, { type: 'error', error: { type: 'api_error', message: step.error.message } })
    const events = anthropicEvents(step, body.model, ++n)
    const stream = step.hang ? hanging(events.slice(0, -3), init?.signal) : sse(events)
    return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } })
  }
  return { fetch, requests }
}

// ── chat completions: OpenRouter, a custom endpoint ─────────────────────────

const CHAT_MODELS = {
  data: [
    { id: 'anthropic/claude-opus-5.5', name: 'Anthropic: Claude Opus 5.5', context_length: 1000000, architecture: { input_modalities: ['text', 'image', 'file'] },
      pricing: { prompt: '0.000004', completion: '0.00002', web_search: '0.01', input_cache_read: '0.0000002', input_cache_write: '0.000005' },
      top_provider: { max_completion_tokens: 128000 }, supported_parameters: ['max_tokens', 'tool_choice', 'tools'] },
    { id: 'anthropic/claude-opus-5.5:batch', name: 'Anthropic: Claude Opus 5.5 (batch)', context_length: 1000000, architecture: { input_modalities: ['text', 'image', 'file'] },
      pricing: { prompt: '0.000002', completion: '0.00001' }, top_provider: { max_completion_tokens: 128000 }, supported_parameters: ['max_tokens', 'tool_choice', 'tools'] },
    { id: 'muster/plain-1', name: 'Muster: Plain 1', context_length: 32000, architecture: { input_modalities: ['text'] },
      pricing: { prompt: '0.000001', completion: '0.000002' }, top_provider: { max_completion_tokens: 4000 }, supported_parameters: ['max_tokens', 'temperature'] },
    { id: 'muster/auto', name: 'Muster: Auto Router', context_length: 200000, architecture: { input_modalities: ['text', 'image'] },
      pricing: { prompt: '-1', completion: '-1' }, top_provider: { max_completion_tokens: null }, supported_parameters: ['max_tokens', 'tools'] }
  ]
}

const data = (body) => `data: ${JSON.stringify(body)}\n\n`

/**
 * One step of the script as the chunks of a streamed chat completion. `signatures`: the first tool call of an answer
 * carries what Google puts beside it, the signature of the thinking that led to it (`extra_content`).
 */
export function chatEvents(step, model, n, { cost = true, signatures = false } = {}) {
  const used = { inputTokens: 1000, outputTokens: 100, cachedInputTokens: 0, cacheWriteTokens: 0, webSearches: 0, ...step.usage }
  const chunk = (delta, finish_reason = null) => data({ id: `gen-${n}`, model: step.model ?? model, choices: [{ index: 0, delta, finish_reason }] })
  const out = [': OPENROUTER PROCESSING\n\n']
  for (const text of pieces(step.text ?? '')) out.push(chunk({ role: 'assistant', content: text }))
  if (step.sources?.length) out.push(chunk({ annotations: step.sources.map((s) => ({ type: 'url_citation', url_citation: { url: s.url, title: s.title, content: s.passage, start_index: 0, end_index: 1 } })) }))
  ;(step.toolCalls ?? []).forEach((c, index) => {
    out.push(chunk({ tool_calls: [{ index, id: c.id ?? `call_${n}_${index}`, type: 'function', function: { name: c.name, arguments: '' }, ...(signatures && index === 0 ? { extra_content: { google: { thought_signature: `signature-${n}` } } } : {}) }] }))
    for (const part of pieces(c.invalid ?? JSON.stringify(c.input), 9)) out.push(chunk({ tool_calls: [{ index, function: { arguments: part } }] }))
  })
  const finish = { end: 'stop', 'tool-calls': 'tool_calls', 'max-tokens': 'length', refusal: 'content_filter' }[step.stop ?? (step.toolCalls?.length ? 'tool-calls' : 'end')] ?? 'stop'
  out.push(chunk({}, finish))
  out.push(data({ id: `gen-${n}`, model: step.model ?? model, choices: [], usage: {
    prompt_tokens: used.inputTokens, completion_tokens: used.outputTokens, total_tokens: used.inputTokens + used.outputTokens,
    prompt_tokens_details: { cached_tokens: used.cachedInputTokens, cache_write_tokens: used.cacheWriteTokens },
    // as OpenRouter reports it: the request's cost in US dollars (here 2 and 10 dollars per million tokens)
    ...(cost ? { cost: (used.inputTokens * 2 + used.outputTokens * 10) / 1_000_000 } : {})
  } }))
  out.push('data: [DONE]\n\n')
  return out
}

/**
 * A fetch that plays the script as a chat-completions endpoint does (OpenRouter's addresses, or a custom endpoint's).
 * `errorBody`: a failure as this host words it. `refused`: what the host answers every request while it does not take
 * the key (the request's own headers and path are handed in); missing: the key is taken.
 */
export function chatWire(script, { models = CHAT_MODELS, cost = true, keyStatus = 200, signatures = false, errorBody = (error) => ({ error: { message: error.message, code: error.status ?? 400 } }), refused = null } = {}) {
  const steps = script.map((s) => structuredClone(s))
  const requests = []
  let n = 0
  const fetch = async (input, init) => {
    const { url, body, headers } = record(requests, input, init)
    const path = new URL(url).pathname
    if (path.endsWith('/key')) return keyStatus === 200 ? json(200, { data: { label: 'sk-or-…', limit: null, usage: 0 } }) : json(keyStatus, { error: { message: 'No auth credentials found', code: keyStatus } })
    const no = refused?.({ path, headers })
    if (no) return json(no.status, no.body)
    if (path.endsWith('/models')) return json(200, models)
    if (!path.endsWith('/chat/completions')) return json(404, { error: { message: `no such address: ${path}`, code: 404 } })
    const step = steps.shift()
    if (!step) return json(400, { error: { message: 'the recorded answers are used up', code: 400 } })
    if (step.error) return json(step.error.status ?? 400, errorBody(step.error))
    const events = chatEvents(step, body.model, ++n, { cost, signatures })
    const stream = step.hang ? hanging(events.slice(0, -3), init?.signal) : sse(events)
    return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } })
  }
  return { fetch, requests }
}

// ── OpenAI, and Google's Gemini API through its OpenAI-compatible interface ──
//
// Written from the two providers' public documentation as read on 2026-11-30, not recorded from a conversation:
// neither module has been tried with a real key. The two answers to a key the host does not take are the hosts' own,
// as they answered an obviously invalid key on that day (decision 0367).
//
// The ids are the documentation's where it names one ("gpt-6.2-sol", "gpt-5.6-sol", "gemini-4-neon",
// "gemini-4-hydrogen", "gemini-embedding-2"); the dated one and the "muster" ones are invented.

/** OpenAI's list of models: the id, when it was made, who owns it, a shutdown date where one is announced. Nothing else */
export const OPENAI_MODELS = {
  object: 'list',
  data: [
    { id: 'muster-embedding-1', object: 'model', created: 1760000000, owned_by: 'system', shutdown_date: null },
    { id: 'gpt-6.2-sol-2026-10-06', object: 'model', created: 1791244800, owned_by: 'system', shutdown_date: null },
    { id: 'gpt-6.2-sol', object: 'model', created: 1791244800, owned_by: 'system', shutdown_date: null },
    { id: 'gpt-5.6-sol', object: 'model', created: 1780000000, owned_by: 'system', shutdown_date: '2027-06-30' }
  ]
}

/**
 * Google's list of models through the OpenAI-compatible interface. The documentation shows the request and that an
 * entry has an `id`, and no answer: the form "models/<id>" is how the Gemini API names a model as a resource, so the
 * module takes an id with or without it.
 */
export const GOOGLE_MODELS = {
  object: 'list',
  data: [
    { id: 'models/gemini-embedding-2', object: 'model', owned_by: 'google' },
    { id: 'models/gemini-4-hydrogen', object: 'model', owned_by: 'google' },
    { id: 'models/gemini-4-neon', object: 'model', owned_by: 'google' },
    { id: 'muster-flash-1', object: 'model', owned_by: 'google' }
  ]
}

/** A failure as OpenAI words it: a sentence, a type, and a word of its own for the cause */
export const openaiError = (error) => ({ error: { message: error.message, type: error.type ?? 'invalid_request_error', param: null, code: error.code ?? null } })

/** A failure as Google words it for a request for an answer: a list of one, with the status as a number and as a word */
export const googleError = (error) => [{ error: { code: error.status ?? 400, message: error.message, status: error.code ?? 'INVALID_ARGUMENT' } }]

/** What OpenAI's host answers a key it does not take: 401, with the key's first eight and last four characters around a row of stars */
export function openaiRefusesKey({ headers }) {
  const key = (headers.authorization ?? '').replace(/^Bearer /, '')
  const shown = key.length > 12 ? `${key.slice(0, 8)}${'*'.repeat(key.length - 12)}${key.slice(-4)}` : key
  return { status: 401, body: { error: { message: `Incorrect API key provided: ${shown}. You can find your API key at https://platform.openai.com/account/api-keys.`, type: 'invalid_request_error', param: null, code: 'invalid_api_key' } } }
}

/** What Google's host answers a key it does not take: a bad request (400), for the list as one error and for an answer as a list of one */
export function googleRefusesKey({ path }) {
  const error = { error: { code: 400, message: 'Please pass a valid API key', status: 'INVALID_ARGUMENT' } }
  return { status: 400, body: path.endsWith('/models') ? error : [error] }
}

/** A fetch that plays the script as OpenAI's API does: its list, its failures, usage in tokens and no cost */
export const openaiWire = (script, options = {}) => chatWire(script, { models: OPENAI_MODELS, cost: false, errorBody: openaiError, ...options })

/** A fetch that plays the script as Google's OpenAI-compatible interface does: its list, its failures, a signature beside the first tool call of an answer */
export const googleWire = (script, options = {}) => chatWire(script, { models: GOOGLE_MODELS, cost: false, signatures: true, errorBody: googleError, ...options })
