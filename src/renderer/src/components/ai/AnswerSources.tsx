import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Source } from '../../../../shared/assistant/seam'
import { safeHref } from '../../assistant/links'
import { ExternalLink } from './ExternalLink'

/**
 * Where an answer's statements from the web are from (spec 11 part 5, decisions 0363 and 0365): each source with its
 * title, its address, the day it was read and the passage — as text, never as markup — and the control that takes it
 * over as a `source` entry of the project, as a proposal the person then accepts at the card, without typing. What no
 * source covers is the assistant's own words, and the list says so; an answer that searched or read the web and names
 * no source says that all of it is.
 */
export function AnswerSources({ sources, researched }: { sources: readonly Source[] | undefined; researched: boolean }) {
  const { t } = useTranslation()
  /** what taking a source over came to, by its place in the list */
  const [said, setSaid] = useState<Record<number, { ok: boolean; text: string }>>({})
  const [busy, setBusy] = useState<number | null>(null)

  if (!sources?.length) {
    // the web was searched or read, and the answer names no source: nothing in it is a statement from the web
    return researched ? <div className="mt-2 border-t border-chrome-border pt-1.5 text-xs text-chrome-muted" data-testid="chat-own-words">{t('ai.source.ownWords')}</div> : null
  }

  const takeOver = async (source: Source, i: number): Promise<void> => {
    setBusy(i)
    try {
      // the tools are loaded when they are first used: the conversation pays nothing for them before
      const result = (await import('../../assistant/research')).takeOverSource(source)
      setSaid((prev) => ({ ...prev, [i]: { ok: result.ok, text: result.ok ? t('ai.source.proposed') : result.text } }))
    } catch (err) {
      setSaid((prev) => ({ ...prev, [i]: { ok: false, text: err instanceof Error ? err.message : String(err) } }))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="mt-2 border-t border-chrome-border pt-1.5 text-xs" data-testid="chat-sources-block">
      <div className="mb-1 text-chrome-muted" data-testid="chat-sources-rule">{t('ai.source.rule', { count: sources.length })}</div>
      <ul className="space-y-1.5" data-testid="chat-sources" aria-label={t('ai.sources')}>
        {sources.map((s, i) => (
          <li key={i} data-testid="chat-source" data-url={s.url}>
            <div className="font-medium text-chrome-secondary" data-testid="chat-source-title">{s.title}</div>
            <ExternalLink href={s.url} />
            <div className="text-chrome-muted" data-testid="chat-source-read">{s.readAt ? t('ai.source.readAt', { date: s.readAt.slice(0, 10) }) : t('ai.source.readAtUnknown')}</div>
            {s.passage && <div className="mt-0.5 border-l-2 border-chrome-divider pl-2 text-chrome-muted whitespace-pre-wrap break-words" data-testid="chat-source-passage">{s.passage}</div>}
            {/* only an address a source entry can hold (http or https) can be taken over */}
            {safeHref(s.url) && (
              <button type="button" disabled={busy !== null || said[i]?.ok} onClick={() => { void takeOver(s, i) }}
                className="mt-1 rounded border border-chrome-border px-1.5 py-0.5 text-chrome-secondary enabled:hover:bg-chrome-hover enabled:hover:text-chrome-text disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-action"
                title={t('ai.source.takeOverTitle')} data-testid="chat-source-take-over">{t('ai.source.takeOver')}</button>
            )}
            {said[i] && <div role={said[i].ok ? undefined : 'alert'} className={`mt-0.5 whitespace-pre-wrap ${said[i].ok ? 'text-chrome-muted' : 'text-danger'}`} data-testid="chat-source-said">{said[i].text}</div>}
          </li>
        ))}
      </ul>
    </div>
  )
}
