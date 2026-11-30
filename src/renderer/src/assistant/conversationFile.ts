import type { Usage } from '../../../shared/assistant/seam'
import { conversationFileName } from '../../../shared/bundle'
import type { DisplayMessage } from '../components/ai/chatHistory'

/*
 * A conversation with the assistant as a text file of the project (spec 11 part 8, decision 0362): saved on request
 * into documents/ of the project's folder (the desktop app) or of the bundle the tab holds (the web page), through
 * the bridge's one call (src/shared/bundle.ts BundleAPI documentSave). It is a record for a person to read: plain
 * text, what was said in its order, with the tools an answer called, the sources it named and what it used. Its first
 * lines say what it is not — a result of a check, a decision, a measurement — and nothing in the app reads it back.
 * Pictures and attached files are named by their line, not included: they are too large, and a picture of the model
 * can be made again.
 */

type T = (key: string, values?: Record<string, unknown>) => string

export interface ConversationMeta {
  /** the project's name */
  project: string
  /** the provider's name and the model chosen, as the settings show them */
  provider: string
  model: string
  at: Date
  /** what the conversation used so far */
  usage: Usage
}

const two = (v: number): string => String(v).padStart(2, '0')
/** A day and time as a person reads it, the same in every language: 2026-11-30 14:05 */
export const stampText = (at: Date): string => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`

/** The conversation as text; `t`: the app's words */
export function conversationText(messages: readonly DisplayMessage[], meta: ConversationMeta, t: T): string {
  const lines: string[] = [
    t('ai.save.title'),
    t('ai.save.project', { name: meta.project }),
    t('ai.save.savedAt', { at: stampText(meta.at) }),
    t('ai.save.model', { provider: meta.provider, model: meta.model }),
    t('ai.save.used', { tokens: meta.usage.inputTokens + meta.usage.outputTokens, cost: meta.usage.costUsd === null ? t('ai.usage.noPrice') : `${meta.usage.costUsd.toFixed(4)} USD` }),
    '',
    t('ai.save.notAFact'),
    ''
  ]
  for (const m of messages) {
    const who = m.role === 'user' ? t('ai.save.you') : m.role === 'assistant' ? t('ai.save.assistant') : t('ai.save.app')
    lines.push(`[${who}]`)
    if (m.image || m.imageCaption) lines.push(`(${t('ai.save.picture', { caption: m.imageCaption ?? t('ai.chat.imageUploaded') })})`)
    if (m.file) lines.push(`(${t('ai.save.file', { name: m.file })})`)
    for (const r of m.research ?? []) {
      lines.push(`(${r.failed ? `${t(r.action === 'search' ? 'ai.research.searchFailed' : 'ai.research.readFailed')}: ${r.failed}` : r.action === 'search' ? t('ai.research.searched', { query: r.query ?? '' }) : `${t('ai.research.read')} ${r.url ?? ''}`})`)
    }
    if (m.content) lines.push(m.content)
    if (m.model) lines.push(`(${t('ai.answeredBy', { model: m.model })})`)
    for (const tool of m.tools ?? []) lines.push(`(${t(`ai.tool.${tool.state}`, { name: tool.name })})`)
    for (const p of m.pictures ?? []) lines.push(`(${t('ai.save.picture', { caption: p.caption })})`)
    for (const s of m.sources ?? []) lines.push(`(${t('ai.save.source', { title: s.title, url: s.url })}${s.passage ? `: „${s.passage.replace(/\s+/g, ' ').trim()}“` : ''})`)
    if (m.usage) lines.push(`(${t('ai.usage.answer', { in: m.usage.inputTokens, out: m.usage.outputTokens })})`)
    lines.push('')
  }
  return `${lines.join('\n').replace(/\n+$/, '')}\n`
}

export type ConversationSaved = { saved: true; file: string } | { saved: false; /** why not, as the key of its sentence, or the bridge's own words */ why: string }

/**
 * Saves the text as a conversation of the project `target` (the held project file, as the window names it): refused
 * in words where no project file is held or the bridge cannot (the end-to-end harness, an older preload).
 */
export async function saveConversation(text: string, at: Date, target: string | null | undefined, t: T): Promise<ConversationSaved> {
  const save = typeof window === 'undefined' ? undefined : window.electronAPI?.documentSave
  if (!save || !target) return { saved: false, why: t('ai.save.needsFile') }
  try {
    return { saved: true, file: (await save(target, conversationFileName(at), text)).file }
  } catch (err) {
    const said = err instanceof Error ? err.message : String(err)
    // the bridge's own sentence where it has one (the web page's example), else what failed
    return { saved: false, why: /^abrichten:|Error invoking remote method/.test(said) ? t('ai.save.failed', { reason: said.replace(/^.*?abrichten:/, '') }) : said }
  }
}
