import { useState, useRef, useEffect, useCallback, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { designAiContext } from '../../design/designAi'
import { entriesHeld, entriesStatus, useEntriesHeld } from '../../assistant/entries'
import { useFindingsContext } from '../findings/useFindingsContext'
import { Button, CloseButton, FIELD_CLASS } from '../ui/Dialog'
import { SwitchTrack } from '../layout/Switch'
import { restoreChat, restoreUsage, storedChat, type DisplayMessage } from './chatHistory'
import { ExternalLink } from './ExternalLink'
import { AnswerSources } from './AnswerSources'
import { Answer } from './Answer'
import type { ContentPart, ConversationMessage, ImageType, ModelInfo, TurnEvent, Usage } from '../../../../shared/assistant/seam'
import { NO_USAGE, ProviderError, addUsage } from '../../../../shared/assistant/seam'
import { providerInfo } from '../../../../shared/assistant/providers'
import { assistantTransport } from '../../assistant/transport'
import { assistantContext } from '../../assistant/context'
import { toldTexts } from '../../assistant/toldTexts'
import { limitReached, runAssistant, type Limits, type RunResult } from '../../assistant/loop'
import { assistantRefusal, canDo, priceKnown } from '../../assistant/modelUse'
import { chosenModel, loadModels, useAssistantModels } from '../../assistant/models'
import { useAppSettings } from '../../assistant/assistantSettings'
import { useAssistantReady } from '../../assistant/keyStates'
import { DEFAULT_TOKEN_LIMIT, tokenLimitKey } from '../../assistant/settingsShape'
import { formatPlain, formatUsd, parseNumber } from '../../utils/units'
import { uiLang } from '../../utils/localName'
import { useAssistantAsk } from '../../assistant/ask'
import { conversationText, saveConversation } from '../../assistant/conversationFile'
import { outcomeCount, unsavedOutcomes, useConversationOutcomes, type Ending, type UnsavedOutcomes } from '../../assistant/outcomes'
import { useProposals } from '../../assistant/proposals'
import { IS_WEB_PAGE } from '../../services/webPage'

const CHAT_STORAGE_KEY = 'abrichten-chat-history'
const IMAGE_TYPES: readonly ImageType[] = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

/** A message being written carries this mark until its answer is whole */
type Shown = DisplayMessage & { live?: boolean }
/** What the person attached to the next message */
type Attachment = { kind: 'image'; mediaType: ImageType; dataBase64: string; preview: string; /** a picture of the model: what it shows */ caption?: string } | { kind: 'pdf'; name: string; dataBase64: string }
/** A message given without typing: "Ask the assistant", "Review the plan" (assistant/ask.ts) */
interface Given { text: string; review?: boolean }

/** Load chat from localStorage (components/ai/chatHistory restoreChat), and what the conversation used so far */
function loadChatHistory(): { messages: Shown[]; history: ConversationMessage[]; usage: Usage } {
  try {
    const raw = localStorage.getItem(CHAT_STORAGE_KEY)
    if (raw) {
      const data = JSON.parse(raw)
      return { ...restoreChat(data), usage: restoreUsage(data) }
    }
  } catch { /* ignore */ }
  return { messages: [], history: [], usage: NO_USAGE }
}

/** Save chat to localStorage: without pictures and files (too large), with what the conversation used */
function saveChatHistory(messages: Shown[], history: ConversationMessage[], usage: Usage) {
  try {
    localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(storedChat(messages.map(({ live: _live, ...m }) => m), history, usage)))
  } catch { /* storage full, ignore */ }
}

/** The place of the last entry that fits; -1: none */
function lastIndex<T>(list: readonly T[], fits: (item: T) => boolean): number {
  for (let i = list.length - 1; i >= 0; i--) if (fits(list[i])) return i
  return -1
}

/** The last message that is still being written, changed; none: left as it is */
const patchLive = (list: Shown[], change: (m: Shown) => Shown): Shown[] => {
  const at = lastIndex(list, (m) => !!m.live)
  if (at < 0) return list
  const out = [...list]
  out[at] = change(out[at])
  return out
}

/**
 * The assistant's conversation (spec 11, parts 1, 2, 4, 6, 8 and 10). The window holds the conversation and runs its
 * loop (assistant/loop.ts); a provider is asked through the transport, which never hands the window a key. Nothing a
 * provider returns becomes markup: an answer is drawn as formatted text by the app, from a fixed set of elements
 * (components/ai/Answer, decision 0375), and everything else is shown as text. Every answer shows what it used, the
 * conversation its total, and a limit stops a run and says so.
 *  - The assistant is told the project in outline and reads the rest through its tools (assistant/context.ts); a
 *    change is a proposal on the card over the model, never something this panel applies.
 *  - A picture of the model that leaves — one a tool was handed, or the view the person sends — is shown here.
 *  - "Review the plan" and "Ask the assistant" (assistant/ask.ts) send a request without typing.
 *  - Before the conversation ends, what it leaves unsaved is named (assistant/outcomes.ts), and it can be saved into
 *    the project as a text file (assistant/conversationFile.ts).
 */
export function ChatPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const project = useProjectStore((s) => s.project)
  const setShowChatPanel = useUIStore((s) => s.setShowChatPanel)
  const setSettingsOpen = useUIStore((s) => s.setSettingsOpen)
  const settings = useAppSettings((s) => s.assistant)
  const setTokenLimit = useAppSettings((s) => s.setTokenLimit)
  const ready = useAssistantReady()
  const provider = providerInfo(settings.provider)

  // Load saved chat on mount
  const [messages, setMessages] = useState<Shown[]>(() => loadChatHistory().messages)
  const [chatHistory, setChatHistory] = useState<ConversationMessage[]>(() => loadChatHistory().history)
  const [spent, setSpent] = useState<Usage>(() => loadChatHistory().usage)
  const [input, setInput] = useState('')
  const [attachment, setAttachment] = useState<Attachment | null>(null)
  const [streaming, setStreaming] = useState(false)
  /** The chosen model has no known price and no limit in tokens yet: asked before the first request (part 10) */
  const [askTokens, setAskTokens] = useState<ModelInfo | null>(null)
  /** Research on the web, for this conversation: off at its start (part 5; what research returns is shown below) */
  const [research, setResearch] = useState(false)
  /** The conversation is being saved into the project */
  const [saving, setSaving] = useState(false)
  // the chosen model as the provider's list names it, once that list is read: what it can do decides what is offered
  const listed = useAssistantModels((s) => s.lists[settings.provider])
  const model = chosenModel(settings, listed)
  useEffect(() => { if (ready && !listed) void loadModels(settings.provider).catch(() => undefined) }, [ready, settings.provider, listed])
  const canResearch = canDo(model, 'research') === 'yes'
  const cannotSee = canDo(model, 'images') === 'no'
  const abortRef = useRef<AbortController | null>(null)
  /** Counts the conversations of this panel: what a run of an earlier one still reports is dropped */
  const talkRef = useRef(0)
  /** A message is on its way (from the first key press on: the provider's list may still be read) */
  const sendingRef = useRef(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const tokensRef = useRef<HTMLInputElement>(null)
  /** A message waits for the limit in tokens the app asked for */
  const waited = useRef(false)

  // the list of findings as the window shows it, as text, when a message is sent (decision 0236)
  const findingsContext = useFindingsContext()
  const findingsRef = useRef(findingsContext)
  findingsRef.current = findingsContext

  // Closing the panel mid-reply unmounts it: stop the request and save what
  // arrived so far plus a note, so the reply is never lost silently.
  const latestRef = useRef({ messages, chatHistory, spent })
  latestRef.current = { messages, chatHistory, spent }
  useEffect(() => () => {
    if (!abortRef.current) return
    abortRef.current.abort()
    abortRef.current = null
    const { messages: shown, chatHistory: history, spent: used } = latestRef.current
    const last = shown[shown.length - 1]
    const partial = last?.role === 'assistant' && last.live ? last.content : ''
    saveChatHistory(
      [...shown, { role: 'system', content: t('ui.chatAborted') }],
      partial ? [...history, { role: 'assistant', text: partial, toolCalls: [], sources: [] }] : history,
      used
    )
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Save chat history whenever messages change
  useEffect(() => {
    if (messages.length > 0) {
      saveChatHistory(messages, chatHistory, spent)
    }
  }, [messages, chatHistory, spent])

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Focus textarea on mount
  useEffect(() => {
    textareaRef.current?.focus()
  }, [])

  const note = useCallback((content: string, alert = false) => {
    setMessages((prev) => [...prev, { role: 'system', content, ...(alert ? { alert } : {}) }])
  }, [])

  const removeAttachment = useCallback(() => {
    setAttachment(null)
    if (fileRef.current) fileRef.current.value = ''
  }, [])

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = reader.result as string
      const [head, data = ''] = dataUrl.split(',')
      const type = /^data:([^;,]+)/.exec(head)?.[1] ?? file.type
      if (type === 'application/pdf') setAttachment({ kind: 'pdf', name: file.name, dataBase64: data })
      else if ((IMAGE_TYPES as readonly string[]).includes(type)) setAttachment({ kind: 'image', mediaType: type as ImageType, dataBase64: data, preview: dataUrl })
      else { removeAttachment(); note(t('ai.chat.fileType'), true) }
    }
    reader.readAsDataURL(file)
  }, [note, removeAttachment, t])

  /** A failure of a request, in the window's words, with what the provider said */
  const failureText = useCallback((error: ProviderError): string =>
    `${t(`ai.error.${error.kind}`, { provider: provider.name })}${error.message && error.kind !== 'no-key' ? ` (${error.message})` : ''}`, [provider.name, t])

  /** Why a run ended otherwise than with an answer, as a note; none for an answer and for a stop by the person */
  const endNote = useCallback((result: RunResult, limits: Limits, total: Usage): { text: string; alert: boolean } | null => {
    switch (result.end) {
      case 'spend-limit': return { alert: true, text: t('ai.limit.spendReached', { limit: formatUsd(limits.spendUsd ?? 0, lang), spent: formatUsd(total.costUsd ?? 0, lang) }) }
      case 'token-limit': return { alert: true, text: t('ai.limit.tokensReached', { limit: formatPlain(limits.tokens ?? 0, lang, { digits: 0 }), spent: formatPlain(total.inputTokens + total.outputTokens, lang, { digits: 0 }) }) }
      case 'refusal': return { alert: true, text: `${t('ai.refusal')}${result.refusal?.explanation ? ` ${result.refusal.explanation}` : ''}` }
      case 'max-tokens': return { alert: true, text: t('ai.cutOff') }
      case 'too-many-turns': return { alert: true, text: t('ai.tooManyTurns') }
      case 'model-refused': return { alert: true, text: t(result.reason ?? 'ai.model.notListed') }
      case 'error': return { alert: true, text: `${t('ai.chat.error')}: ${failureText(result.error ?? new ProviderError('unexpected-answer', ''))}` }
      case 'aborted': return { alert: false, text: t('ai.chat.stopped') }
      default: return null
    }
  }, [failureText, lang, t])

  const send = useCallback(async (given?: Given) => {
    const text = given ? given.text : input.trim()
    if (!text && !attachment) return
    if (!ready) return
    if (streaming) return

    // the chosen model, as the provider's list names it: what it can do decides before anything is sent
    let model: ModelInfo | null
    try {
      model = chosenModel(settings, await loadModels(settings.provider))
    } catch (err) {
      note(`${t('ai.chat.error')}: ${failureText(err instanceof ProviderError ? err : new ProviderError('unexpected-answer', String(err)))}`, true)
      return
    }
    const refusal = assistantRefusal(model)
    if (refusal || !model) { note(t(refusal ?? 'ai.model.notListed'), true); return }
    if (attachment?.kind === 'image' && canDo(model, 'images') === 'no') { note(t('ai.model.noImages'), true); return }
    if (attachment?.kind === 'pdf' && canDo(model, 'pdf') === 'no') { note(t('ai.model.noPdf'), true); return }
    // a limit in money needs a price: without one the app asks for a limit in tokens before the first request
    const limits: Limits = { spendUsd: settings.spendLimitUsd, tokens: priceKnown(model) ? null : settings.tokenLimits[tokenLimitKey(settings.provider, model.id)] ?? null }
    if (!priceKnown(model) && limits.tokens === null) { setAskTokens(model); return }
    const before = limitReached(spent, limits)
    if (before) {
      const said = endNote({ end: before, added: [], usage: NO_USAGE }, limits, spent)
      if (said) note(said.text, said.alert)
      return
    }

    const userContent = text || (attachment?.kind === 'pdf' ? t('ai.chat.fileUploaded') : attachment?.caption ? t('ai.chat.viewSent') : attachment ? t('ai.chat.imageUploaded') : '')

    // Add user message to display
    setMessages((prev) => [...prev, {
      role: 'user',
      content: userContent,
      ...(attachment?.kind === 'image' ? { image: attachment.preview, ...(attachment.caption ? { imageCaption: attachment.caption } : {}) } : {}),
      ...(attachment?.kind === 'pdf' ? { file: attachment.name } : {})
    }])

    // Build chat history entry
    const parts: ContentPart[] = [
      ...(attachment?.kind === 'image' ? [{ type: 'image' as const, mediaType: attachment.mediaType, dataBase64: attachment.dataBase64 }] : []),
      ...(attachment?.kind === 'pdf' ? [{ type: 'pdf' as const, dataBase64: attachment.dataBase64, name: attachment.name }] : []),
      { type: 'text', text: userContent }
    ]
    const newHistory: ConversationMessage[] = [...chatHistory, { role: 'user', parts }]
    setChatHistory(newHistory)

    // Clear input (what was typed stays when the message was given without typing)
    if (!given) setInput('')
    removeAttachment()

    // Start streaming
    setStreaming(true)
    const controller = new AbortController()
    abortRef.current = controller
    const talk = talkRef.current
    /** The conversation this run belongs to is still the one shown ("New Chat" starts another) */
    const shown = (): boolean => talkRef.current === talk

    /** The answer being written: started with its first piece, so a run that fails at once leaves no empty one */
    const live = (change: (m: Shown) => Shown): void => setMessages((prev) => {
      if (!shown()) return prev
      const list: Shown[] = prev.some((m) => m.live) ? prev : [...prev, { role: 'assistant', content: '', live: true }]
      return patchLive(list, change)
    })
    const onEvent = (event: TurnEvent): void => {
      if (event.type === 'text') live((m) => ({ ...m, content: m.content + event.delta }))
      else if (event.type === 'restart') live((m) => ({ ...m, content: '', tools: undefined, sources: undefined, research: undefined }))
      else if (event.type === 'tool-call') live((m) => ({ ...m, tools: [...(m.tools ?? []), { name: event.call.name, state: 'running' }] }))
      else if (event.type === 'source') live((m) => ({ ...m, sources: [...(m.sources ?? []), event.source] }))
      else if (event.type === 'research') live((m) => ({ ...m, research: [...(m.research ?? []), { action: event.action, ...(event.query ? { query: event.query } : {}), ...(event.url ? { url: event.url } : {}), ...(event.failed ? { failed: event.failed } : {}) }] }))
      else if (event.type === 'model') live((m) => ({ ...m, model: event.model }))
    }

    try {
      // the tools the assistant has (spec 11, part 2), loaded with the first message: the window's start pays nothing
      // for them. A model that cannot read images gets no tool for a picture (assistant/tools.ts toolsFor)
      const tools = (await import('../../assistant/tools')).toolsFor(model)
      // what the assistant is told before the conversation, taken once per run (assistant/context.ts): its rules, then
      // the project in outline with what is selected, the one list of findings of every check with where the person
      // stands with each (components/findings/useFindingsContext), and the design module's decisions in force with its
      // entries around the selection, only when the project has them (design/designAi.ts)
      // in the window's language, never the project's: the assistant answers in it, and the materials and the entries
      // it is told of are named in it (decision 0421)
      const ui = useUIStore.getState()
      const language = uiLang(i18n.language)
      const system = assistantContext({
        project, language, workspace: ui.workspace, selection: ui.selectedBoardIds, entriesState: entriesStatus(),
        findings: findingsRef.current(), entries: designAiContext(project, ui.selectedBoardIds, language),
        model: { pictures: canDo(model, 'images') !== 'no' }
      })
      let total = spent
      const result = await runAssistant({
        transport: assistantTransport(), provider: settings.provider, model, system, history: newHistory, tools, research: research && canDo(model, 'research') === 'yes', limits, spent,
        signal: controller.signal,
        onEvent,
        onUsage: (usage) => { total = addUsage(total, usage); if (shown()) setSpent((prev) => addUsage(prev, usage)) },
        onAdded: (message) => { if (shown()) setChatHistory((prev) => [...prev, message]) },
        // an answer is whole: its text as the provider gave it, what it used, where its statements are from
        onAnswer: (answer) => setMessages((prev) => {
          if (!shown()) return prev
          const list: Shown[] = prev.some((m) => m.live) || !(answer.message.text || answer.message.toolCalls.length) ? prev : [...prev, { role: 'assistant', content: '', live: true }]
          return patchLive(list, (m) => ({
            ...m, live: false, content: answer.message.text, usage: answer.usage,
            ...(answer.message.sources.length ? { sources: answer.message.sources } : {}),
            ...(answer.model !== model.id ? { model: answer.model } : {})
          }))
        }),
        onTool: (call, ran) => setMessages((prev) => {
          const at = lastIndex(prev, (m) => m.role === 'assistant' && !!m.tools?.some((x) => x.name === call.name && x.state === 'running'))
          if (at < 0 || !shown()) return prev
          const out = [...prev]
          const first = out[at].tools!.findIndex((x) => x.name === call.name && x.state === 'running')
          out[at] = {
            ...out[at], tools: out[at].tools!.map((x, i) => (i === first ? { ...x, state: ran.ok ? 'ok' : 'failed' } : x)),
            // every picture a tool handed the model is shown here, with the line that says what it is (part 4)
            ...(ran.images?.length ? { pictures: [...(out[at].pictures ?? []), ...ran.images.map((p) => ({ caption: p.caption ?? '', src: `data:${p.mediaType};base64,${p.dataBase64}` }))] } : {})
          }
          return out
        })
      })
      if (!shown()) return
      // what was still being written when the run ended is left as it came (a stopped or failed answer); what a
      // provider declined is no answer, so what came of it is not left standing as one
      setMessages((prev) => prev.filter((m) => !(m.live && result.end === 'refusal'))
        .map((m) => (m.live ? { ...m, live: false } : m))
        .filter((m) => m.role !== 'assistant' || m.content !== '' || !!m.tools?.length || !!m.usage))

      const said = endNote(result, limits, total)
      if (said) note(said.text, said.alert)
      // a review is a look by an AI, never a check: said by the app itself, whatever the answer says (part 6)
      if (given?.review && result.end !== 'model-refused') note(t('ai.review.note'))
    } catch (err) {
      if (shown()) note(`${t('ai.chat.error')}: ${err instanceof Error ? err.message : String(err)}`, true)
    } finally {
      setStreaming(false)
      if (abortRef.current === controller) abortRef.current = null
    }
  }, [input, attachment, ready, streaming, settings, spent, chatHistory, project, research, t, i18n, note, removeAttachment, endNote, failureText])

  /** One message at a time: a second key press while the first is on its way does nothing */
  const handleSend = useCallback(async (given?: Given) => {
    if (sendingRef.current) return
    sendingRef.current = true
    try {
      await send(given)
    } finally {
      sendingRef.current = false
    }
  }, [send])
  const sendRef = useRef(handleSend)
  sendRef.current = handleSend

  // a request that needs no typing ("Ask the assistant" at a finding or a part): taken once and sent as the person's
  // message; without a key it waits in the field, under what the panel says is missing
  const waiting = useAssistantAsk((s) => s.waiting)
  useEffect(() => {
    if (!waiting || streaming || sendingRef.current) return
    const request = useAssistantAsk.getState().take()
    if (!request) return
    if (!ready) { setInput(request.text); return }
    void sendRef.current({ text: request.text, review: request.review })
  }, [waiting, ready, streaming])

  /** "Send the view": a picture of what the person is looking at, attached to the next message and shown here first */
  const attachView = useCallback(async () => {
    const made = await (await import('../../assistant/picture')).modelPicture({ view: 'current', look: useUIStore.getState().viewLook === 'realistic' ? 'realistic' : 'working' })
    if (!made.ok) { note(made.why, true); return }
    const p = made.picture
    setAttachment({ kind: 'image', mediaType: p.mediaType, dataBase64: p.dataBase64, preview: `data:${p.mediaType};base64,${p.dataBase64}`, caption: p.caption })
    textareaRef.current?.focus()
  }, [note])

  const handleStop = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  const startNewChat = useCallback(() => {
    talkRef.current++
    waited.current = false
    setMessages([])
    setChatHistory([])
    setSpent(NO_USAGE)
    setInput('')
    setAskTokens(null)
    setResearch(false)
    removeAttachment()
    localStorage.removeItem(CHAT_STORAGE_KEY)
    if (streaming) {
      abortRef.current?.abort()
      abortRef.current = null
    }
  }, [removeAttachment, streaming])

  // what the conversation leaves that is not in the project yet (part 8, assistant/outcomes.ts): the proposals that
  // wait, and the sources it showed that no entry names. Named before the conversation ends.
  const pending = useProposals((s) => s.pending)
  const entries = useEntriesHeld()
  const sources = useConversationOutcomes((s) => s.sources)
  const ending = useConversationOutcomes((s) => s.ending)
  const setEnding = useConversationOutcomes((s) => s.setEnding)
  useEffect(() => { useConversationOutcomes.getState().setSources(messages.flatMap((m) => m.sources ?? [])) }, [messages])
  const outcomes = unsavedOutcomes(sources, pending, entries)
  const unsaved = outcomeCount(outcomes)
  /** Ends the conversation the way asked; with unsaved outcomes it names them first, and `sure` goes on */
  const closedSure = useRef(false)
  const end = useCallback((how: Exclude<Ending, 'leave'>, sure = false) => {
    if (unsaved > 0 && !sure) { setEnding(how); return }
    setEnding(null)
    if (how === 'new') startNewChat()
    else { closedSure.current = true; setShowChatPanel(false) }
  }, [unsaved, setEnding, startNewChat, setShowChatPanel])
  // the panel goes another way — Esc, the toolbar, another workspace — while something is not in the project yet: it
  // cannot ask then, so the message line says it. (The conversation itself is kept, and a proposal waits at its card.)
  useEffect(() => () => {
    const ui = useUIStore.getState()
    if (closedSure.current || (ui.showChatPanel && ui.workspace === 'design')) return
    const left = outcomeCount(unsavedOutcomes(useConversationOutcomes.getState().sources, useProposals.getState().pending, entriesHeld()))
    if (left > 0) ui.setExportStatus(t('ai.unsaved.closed', { count: left }))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // nothing left to name: the question goes with it; and it is asked anew each time, not kept while the panel is away
  useEffect(() => { if (ending && unsaved === 0) setEnding(null) }, [ending, unsaved, setEnding])
  useEffect(() => () => { if (useConversationOutcomes.getState().ending !== 'leave') useConversationOutcomes.getState().setEnding(null) }, [])

  /** "Save conversation": into the project, as a text file of documents/ (assistant/conversationFile.ts) */
  const handleSave = useCallback(async () => {
    if (saving || messages.length === 0) return
    setSaving(true)
    try {
      const at = new Date()
      // the project's name in the window's language, as a text the app writes out says it (assistant/toldTexts)
      const projectName = toldTexts(project, uiLang(i18n.language))('project', project, 'name')
      const text = conversationText(messages, { project: projectName, provider: provider.name, model: model?.name ?? '', at, usage: spent }, t)
      const saved = await saveConversation(text, at, useUIStore.getState().projectFile?.target, t)
      if (saved.saved) note(t(IS_WEB_PAGE ? 'ai.save.savedInTab' : 'ai.save.saved', { file: saved.file }))
      else note(t('ai.save.notSaved', { why: saved.why }), true)
    } finally {
      setSaving(false)
    }
  }, [saving, messages, project, provider.name, model, spent, t, i18n, note])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        handleSend()
      }
    },
    [handleSend]
  )

  /** The limit in tokens the person sets for a model without a known price; then the message goes out */
  const handleTokenLimit = useCallback((e: FormEvent) => {
    e.preventDefault()
    const n = parseNumber(tokensRef.current?.value ?? '')
    if (!askTokens || n === null || n < 1) return
    setTokenLimit(settings.provider, askTokens.id, Math.round(n))
    setAskTokens(null)
  }, [askTokens, setTokenLimit, settings.provider])
  // the limit is set: the message that waited goes out
  useEffect(() => {
    if (askTokens) { waited.current = true; return }
    if (waited.current) { waited.current = false; void handleSend() }
  }, [askTokens]) // eslint-disable-line react-hooks/exhaustive-deps

  const totalTokens = spent.inputTokens + spent.outputTokens

  return (
    // docked: it fills its pane of the right column, beside the findings, never over them (decision 0287)
    <div role="dialog" aria-label={t('ai.title')} data-testid="chat-panel" className="w-full flex-1 min-h-0 bg-chrome-bg text-chrome-text flex flex-col select-text [color-scheme:dark]">
      {/* Header: the AI purple is the accent (top rule + icon), the rest is chrome */}
      <div className="h-10 px-3 flex items-center justify-between border-b border-chrome-border border-t-2 border-t-ai shrink-0">
        <span className="flex items-center gap-1.5 text-sm font-semibold">
          <svg viewBox="0 0 24 24" className="h-4 w-4 text-ai" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9z" /><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />
          </svg>
          {t('ai.title')}
        </span>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => end('new')} title={t('ai.chat.newChat')}>
            {t('ai.chat.newChat')}
          </Button>
          {/* "Save conversation", as an icon: the header of a 320 px column has no room for three words more */}
          <Button variant="ghost" size="sm" className="w-7 px-0!" onClick={() => { void handleSave() }} disabled={saving || messages.length === 0}
            aria-label={t('ai.save.label')} title={`${t('ai.save.label')}: ${t('ai.save.hint')}`} data-testid="chat-save">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 4v10m0 0l-4-4m4 4l4-4" /><path d="M5 17v2a1 1 0 001 1h12a1 1 0 001-1v-2" />
            </svg>
          </Button>
          <CloseButton onClose={() => end('close')} />
        </div>
      </div>

      {/* Context indicator, and what the conversation used so far (part 10) */}
      <div className="px-3 py-1 text-meta text-chrome-hint border-b border-chrome-border bg-chrome-deep/60">
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1" title={t('ai.chat.contextTitle')}>{t('ai.chat.context')}</span>
          {/* research on the web, per conversation, off at its start; offered only where the model can (part 5) */}
          {canResearch && (
            <button type="button" role="switch" aria-checked={research} onClick={() => setResearch(!research)} title={t('ai.research.switchTitle')} data-testid="chat-research-switch"
              className="flex shrink-0 items-center gap-1.5 rounded px-1 text-chrome-secondary outline-none hover:text-chrome-text focus-visible:ring-1 focus-visible:ring-action">
              <SwitchTrack on={research} />
              {t('ai.research.switch')}
            </button>
          )}
        </div>
        {ready && model && canDo(model, 'research') === 'no' && <div data-testid="chat-research-unavailable">{t('ai.model.noResearch')}</div>}
        {totalTokens > 0 && (
          <div data-testid="chat-total" data-cost={spent.costUsd ?? ''} data-tokens={totalTokens}>
            {t('ai.usage.total', { tokens: formatPlain(totalTokens, lang, { digits: 0 }) })}
            {spent.costUsd !== null
              ? ` · ${settings.spendLimitUsd !== null ? t('ai.usage.ofLimit', { cost: formatUsd(spent.costUsd, lang), limit: formatUsd(settings.spendLimitUsd, lang) }) : formatUsd(spent.costUsd, lang)}`
              : ` · ${t('ai.usage.noPrice')}`}
          </div>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-3">
        {!ready ? (
          <div className="flex flex-col items-center gap-3 mt-6 px-2 text-center" data-testid="chat-no-key">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-ai-dim/60 text-ai">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9z" /><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />
              </svg>
            </span>
            <p className="text-sm font-medium text-chrome-text">{t('ai.noApiKey')}</p>
            <p className="text-xs text-chrome-muted">
              {t('ai.configureKey', { provider: provider.name })}
            </p>
            <Button
              variant="primary"
              onClick={() => { setShowChatPanel(false); setSettingsOpen(true) }}
              className="mt-1"
            >
              {t('ai.openSettings')}
            </Button>
          </div>
        ) : messages.length === 0 ? (
          <p className="text-xs text-chrome-hint mt-4 text-center" data-testid="chat-empty">{t('ai.chat.empty')}</p>
        ) : (
          messages.map((msg, i) => (
            <MessageBubble
              key={i}
              message={msg}
            />
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* before the conversation ends: what it leaves that is not in the project yet (part 8) */}
      {ending && unsaved > 0 && (
        <Unsaved outcomes={outcomes} ending={ending} saving={saving} canSave={messages.length > 0}
          onSave={() => { void handleSave() }} onBack={() => setEnding(null)} onGo={ending === 'leave' ? undefined : () => end(ending, true)} />
      )}

      {/* Input area */}
      {ready && (
        <div className="border-t border-chrome-border p-2 shrink-0">
          {/* requests that need no typing (part 6) */}
          <div className="mb-1.5 flex flex-wrap gap-1">
            <Button size="sm" variant="ghost" disabled={streaming} onClick={() => { void handleSend({ text: t('ai.review.request'), review: true }) }} title={t('ai.review.title')} data-testid="chat-review">
              {t('ai.review.label')}
            </Button>
          </div>
          {/* a model without a known price: a limit in tokens is asked for before the first request (part 10) */}
          {askTokens && (
            <form onSubmit={handleTokenLimit} className="mb-2 rounded border border-chrome-border bg-chrome-deep p-2 text-xs" data-testid="chat-token-limit">
              <p className="mb-1.5 leading-relaxed text-chrome-secondary">{t('ai.limit.tokensAsk', { model: askTokens.name })}</p>
              <span className="flex gap-2">
                <input ref={tokensRef} type="text" inputMode="numeric" defaultValue={formatPlain(DEFAULT_TOKEN_LIMIT, lang, { digits: 0, grouping: false })} aria-label={t('ai.limit.tokensLabel')} className={`${FIELD_CLASS} w-28`} />
                <Button type="submit" size="sm" variant="primary">{t('ai.limit.setAndSend')}</Button>
                <Button size="sm" onClick={() => { waited.current = false; setAskTokens(null) }}>{t('actions.cancel')}</Button>
              </span>
            </form>
          )}

          {/* Attachment preview */}
          {attachment && (
            <div className="mb-2 relative inline-block">
              {attachment.kind === 'image' ? (
                <>
                  <img
                    src={attachment.preview}
                    alt={attachment.caption ?? 'Upload'}
                    className="h-16 rounded border border-chrome-border object-cover"
                    data-testid="chat-attached-picture"
                  />
                  {attachment.caption && <span className="mt-0.5 block max-w-[16rem] text-meta text-chrome-muted" data-testid="chat-attached-caption">{attachment.caption}</span>}
                </>
              ) : (
                <span className="block rounded border border-chrome-border bg-chrome-deep px-2 py-1 text-xs text-chrome-secondary" data-testid="chat-attached-file">{attachment.name}</span>
              )}
              <button
                type="button"
                onClick={removeAttachment}
                aria-label={t('actions.delete')}
                className="absolute -top-1 -right-1 w-4 h-4 bg-chrome-surface text-chrome-text border border-chrome-divider hover:bg-danger rounded-full text-meta leading-none flex items-center justify-center"
              >
                &times;
              </button>
            </div>
          )}

          <div className="flex gap-1">
            {/* Image or PDF upload */}
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              onClick={() => fileRef.current?.click()}
              className="shrink-0 w-8 h-8 flex items-center justify-center rounded bg-chrome-surface hover:bg-chrome-hover text-chrome-secondary outline-none focus-visible:ring-2 focus-visible:ring-action"
              title={t('ai.chat.uploadImage')}
              aria-label={t('ai.chat.uploadImage')}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </button>

            {/* the view the person is looking at, as a picture for the next message (part 4) */}
            <button
              onClick={() => { void attachView() }}
              disabled={cannotSee}
              className="shrink-0 w-8 h-8 flex items-center justify-center rounded bg-chrome-surface enabled:hover:bg-chrome-hover text-chrome-secondary disabled:opacity-40 outline-none focus-visible:ring-2 focus-visible:ring-action"
              title={cannotSee ? t('ai.model.noImages') : t('ai.chat.sendView')}
              aria-label={t('ai.chat.sendView')}
              data-testid="chat-send-view"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.75" />
              </svg>
            </button>

            {/* Text input */}
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t('ai.chat.placeholder')}
              aria-label={t('ai.chat.placeholder')}
              rows={1}
              className={`${FIELD_CLASS} flex-1 text-sm! py-1.5! resize-none`}
            />

            {/* Send / Stop */}
            {streaming ? (
              <button
                onClick={handleStop}
                className="shrink-0 w-8 h-8 flex items-center justify-center rounded bg-chrome-surface hover:bg-chrome-hover text-danger outline-none focus-visible:ring-2 focus-visible:ring-action"
                title={t('ai.chat.stop')}
                aria-label={t('ai.chat.stop')}
              >
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                  <rect x="6" y="6" width="12" height="12" rx="1" />
                </svg>
              </button>
            ) : (
              <button
                onClick={() => { void handleSend() }}
                disabled={!input.trim() && !attachment}
                className="shrink-0 w-8 h-8 flex items-center justify-center rounded bg-action enabled:hover:bg-action-hover text-action-text disabled:opacity-40 outline-none focus-visible:ring-2 focus-visible:ring-action-hover"
                title={t('ai.chat.send')}
                aria-label={t('ai.chat.send')}
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 19V5m0 0l-7 7m7-7l7 7" />
                </svg>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * What the conversation leaves that is not in the project yet, named before it ends (part 8): the proposals that wait
 * and the sources no entry names. The person takes them over where each lives — a proposal at its card, a source at
 * its line in the conversation — or lets them go; the conversation itself can be saved as it is.
 */
function Unsaved({ outcomes, ending, saving, canSave, onSave, onBack, onGo }: {
  outcomes: UnsavedOutcomes; ending: Ending; saving: boolean; canSave: boolean; onSave: () => void; onBack: () => void; onGo?: () => void
}) {
  const { t } = useTranslation()
  const show = useProposals((s) => s.show)
  return (
    <div role="alertdialog" aria-label={t('ai.unsaved.title')} data-testid="chat-unsaved" data-ending={ending}
      className="shrink-0 border-t border-ai/60 bg-chrome-deep px-3 py-2 text-xs">
      <p className="font-semibold text-chrome-text">{t('ai.unsaved.title')}</p>
      <p className="mt-0.5 text-chrome-muted">{t(`ai.unsaved.why.${ending}`)}</p>
      <ul className="mt-1.5 max-h-40 space-y-1 overflow-y-auto">
        {outcomes.proposals.map((p) => (
          <li key={p.id} data-testid="chat-unsaved-proposal" data-id={p.id}>
            <span className="text-chrome-secondary">{t(p.kind === 'design' ? 'ai.unsaved.proposal' : 'ai.unsaved.proposalEntries')}:</span> {p.title}{' '}
            <button type="button" className="rounded px-1 underline decoration-chrome-divider underline-offset-2 hover:bg-chrome-surface" onClick={() => show(p.id)}>{t('ai.unsaved.show')}</button>
          </li>
        ))}
        {outcomes.sources.map((s) => (
          <li key={s.url} data-testid="chat-unsaved-source">
            <span className="text-chrome-secondary">{t('ai.unsaved.source')}:</span> {s.title} <ExternalLink href={s.url} />
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-chrome-muted">{t('ai.unsaved.how')}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Button size="sm" disabled={saving || !canSave} onClick={onSave} data-testid="chat-unsaved-save">{t('ai.save.label')}</Button>
        <span className="flex-1" />
        <Button size="sm" onClick={onBack} data-testid="chat-unsaved-back">{t('ai.unsaved.back')}</Button>
        {onGo && <Button size="sm" variant="primary" onClick={onGo} data-testid="chat-unsaved-go">{t(`ai.unsaved.go.${ending}`)}</Button>}
      </div>
    </div>
  )
}

/** What an answer used (part 10): tokens in and out, and its price where it is known */
function UsageLine({ usage }: { usage: Usage }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const n = (v: number): string => formatPlain(v, lang, { digits: 0 })
  return (
    <div
      className="mt-1.5 text-meta text-chrome-hint"
      data-testid="chat-usage" data-in={usage.inputTokens} data-out={usage.outputTokens} data-cost={usage.costUsd ?? ''}
      title={usage.costFrom === 'provider' ? t('ai.usage.fromProvider') : usage.costFrom === 'price-list' ? t('ai.usage.fromPriceList') : t('ai.usage.noPriceTitle')}
    >
      {t('ai.usage.answer', { in: n(usage.inputTokens), out: n(usage.outputTokens) })}
      {usage.cachedInputTokens > 0 ? ` · ${t('ai.usage.cached', { tokens: n(usage.cachedInputTokens) })}` : ''}
      {usage.webSearches > 0 ? ` · ${t('ai.usage.searches', { count: usage.webSearches })}` : ''}
      {` · ${usage.costUsd !== null ? formatUsd(usage.costUsd, lang) : t('ai.usage.noPrice')}`}
    </div>
  )
}

/**
 * Single chat message bubble. What a provider returns never becomes markup: an answer's text is drawn by `Answer`,
 * as formatted text from a fixed set of elements, and everything else is text
 */
function MessageBubble({
  message
}: {
  message: Shown
}) {
  const { t } = useTranslation()

  if (message.role === 'system') {
    return (
      <div className="text-center">
        <span
          role={message.alert ? 'alert' : undefined}
          data-testid={message.alert ? 'chat-alert' : 'chat-note'}
          className={`inline-block text-meta bg-chrome-deep border px-2 py-0.5 ${message.alert ? 'rounded-lg text-danger border-danger/50' : 'rounded-full text-chrome-muted border-chrome-border'}`}
        >
          {message.content}
        </span>
      </div>
    )
  }

  const isUser = message.role === 'user'

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        data-testid={isUser ? 'chat-question' : 'chat-answer'}
        className={`max-w-[90%] rounded-lg px-3 py-2 text-sm ${
          isUser
            ? 'bg-chrome-surface text-chrome-text'
            : 'bg-chrome-deep text-chrome-text border border-chrome-border border-l-2 border-l-ai/70'
        }`}
      >
        {/* Image */}
        {message.image && (
          <img
            src={message.image}
            alt={message.imageCaption ?? 'Upload'}
            className="max-h-32 rounded mb-1 object-contain"
          />
        )}
        {/* a picture of the model the person sent: what it shows, also once the picture itself is no longer kept */}
        {message.imageCaption && <div className="mb-1 text-meta text-chrome-muted" data-testid="chat-picture-caption">{message.imageCaption}</div>}
        {message.file && <div className="mb-1 text-xs text-chrome-muted" data-testid="chat-file">{message.file}</div>}

        {/* what the provider searched and read on the web: every address shown */}
        {message.research?.map((r, i) => (
          <div key={i} className="mb-1 text-xs text-chrome-muted" data-testid="chat-research">
            {r.failed ? `${t(r.action === 'search' ? 'ai.research.searchFailed' : 'ai.research.readFailed')} (${r.failed})`
              : r.action === 'search' ? t('ai.research.searched', { query: r.query ?? '' })
                : <>{t('ai.research.read')} <ExternalLink href={r.url ?? ''} /></>}
          </div>
        ))}

        {/* Text content — selectable and copyable: what the person wrote as it is, an answer as formatted text */}
        {isUser
          ? <div className="whitespace-pre-wrap break-words cursor-text" data-testid="chat-text">{message.content}</div>
          : <Answer text={message.content} live={!!message.live} />}

        {/* another model than the chosen one answered (a provider's own fallback) */}
        {message.model && <div className="mt-1.5 text-meta text-chrome-muted" data-testid="chat-model">{t('ai.answeredBy', { model: message.model })}</div>}

        {/* the tools the answer called, and how each ended */}
        {message.tools?.length ? (
          <ul className="mt-1.5 space-y-0.5 text-xs text-chrome-muted" data-testid="chat-tools">
            {message.tools.map((tool, i) => (
              <li key={i} data-state={tool.state}>{t(`ai.tool.${tool.state}`, { name: tool.name })}</li>
            ))}
          </ul>
        ) : null}

        {/* where a statement from the web is from: the address, the title, the day it was read and the passage, and
            the control that takes a source over into the project (part 5, components/ai/AnswerSources) */}
        {!isUser && <AnswerSources sources={message.sources} researched={!message.live && !!message.research?.length} />}

        {/* the pictures of the model the answer's tools were handed: every picture that leaves is shown (part 4) */}
        {message.pictures?.length ? (
          <ul className="mt-2 space-y-1.5" data-testid="chat-pictures" aria-label={t('ai.picture.sent')}>
            {message.pictures.map((p, i) => (
              <li key={i} data-testid="chat-picture">
                {p.src ? <img src={p.src} alt={p.caption} className="max-h-48 w-full rounded border border-chrome-border object-contain" /> : null}
                <div className="mt-0.5 text-meta text-chrome-muted" data-testid="chat-picture-caption">{p.src ? p.caption : t('ai.picture.notKept', { caption: p.caption })}</div>
              </li>
            ))}
          </ul>
        ) : null}

        {message.usage && <UsageLine usage={message.usage} />}
      </div>
    </div>
  )
}
