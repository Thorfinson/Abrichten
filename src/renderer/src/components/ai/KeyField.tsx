import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { PROVIDERS, providerInfo, type ProviderId } from '../../../../shared/assistant/providers'
import { ProviderError } from '../../../../shared/assistant/seam'
import { enterKey, forgetKey, refreshKey, useAssistantKeys } from '../../assistant/keyStates'
import { Button, FIELD_CLASS } from '../ui/Dialog'
import { ExternalLink } from './ExternalLink'

/**
 * The field a provider's key is entered in (spec 11, part 1; decision 0345). The key goes from this field straight to
 * the host — the desktop app's main process, or a worker of the page — and the field is emptied: the window keeps no
 * copy, not in a store, not in a component's state, not in an element. What the window shows afterwards is what the
 * host tells: that a key is set, and its last four characters.
 *
 * The field is not a controlled one on purpose: its value never becomes React state. A password manager can fill it:
 * it is a password field in a form of its own, beside a field that names the provider.
 *
 * Under it, in two lines: what the app cannot prevent, and what protects against it, with a link per provider to
 * where a spending limit is set.
 */
export function KeyField({ provider }: { provider: ProviderId }) {
  const { t } = useTranslation()
  const info = providerInfo(provider)
  const state = useAssistantKeys((s) => s.states[provider])
  const field = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setError('')
    if (field.current) field.current.value = ''
    void refreshKey(provider).catch(() => undefined)
  }, [provider])

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    const input = field.current
    if (!input || !input.value.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      // read from the field, handed to the host, and the field emptied: nothing here keeps it
      const entered = enterKey(provider, input.value)
      input.value = ''
      await entered
    } catch (err) {
      setError(err instanceof ProviderError && err.kind === 'bad-request' ? t('ai.key.notAKey') : `${t('ai.key.notSaved')}: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setBusy(false)
    }
  }
  const remove = async (): Promise<void> => {
    setError('')
    await forgetKey(provider).catch(() => undefined)
  }

  const label = 'mb-1.5 block text-xs font-medium text-chrome-secondary'
  return (
    <div data-testid="assistant-key" data-provider={provider} data-set={state?.set ? 'yes' : 'no'}>
      <form onSubmit={(e) => void submit(e)} autoComplete="on">
        <label className="block">
          <span className={label}>{t('ai.key.label', { provider: info.name })}</span>
          {/* names the provider for a password manager, which keeps a key beside a name */}
          <input type="text" name="username" autoComplete="username" value={info.name} readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
          <span className="flex gap-2">
            <input
              ref={field}
              type="password"
              name="password"
              autoComplete="current-password"
              spellCheck={false}
              placeholder={state?.set ? t('ai.key.replaceHint') : info.keyHint}
              aria-label={t('ai.key.label', { provider: info.name })}
              data-testid="assistant-key-field"
              className={`${FIELD_CLASS} min-w-0 flex-1 py-1.5 text-sm`}
            />
            <Button type="submit" disabled={busy} data-testid="assistant-key-save">{state?.set ? t('ai.key.replace') : t('ai.key.save')}</Button>
          </span>
        </label>
      </form>
      {error && <p role="alert" className="mt-1.5 text-xs text-danger" data-testid="assistant-key-error">{error}</p>}
      <p className="mt-1.5 text-xs leading-relaxed text-chrome-secondary" data-testid="assistant-key-state">
        {state?.set
          ? `${state.lastFour ? t('ai.key.set', { lastFour: state.lastFour }) : t('ai.key.setShort')} ${t(`ai.key.kept.${state.kept}`)}`
          : info.needsKey ? t('ai.key.none') : t('ai.key.notNeeded')}
        {state?.set && (
          <button type="button" onClick={() => void remove()} data-testid="assistant-key-remove" className="ml-2 rounded px-1 text-chrome-text underline decoration-chrome-divider underline-offset-2 hover:bg-chrome-surface">
            {t('ai.key.remove')}
          </button>
        )}
      </p>
      {/* what the app cannot prevent, and what protects against it: two lines, and where each provider sets a limit */}
      <div className="mt-2 text-xs leading-relaxed text-chrome-muted" data-testid="assistant-key-advice">
        <p>{t('ai.key.risk')}</p>
        <p>
          {t('ai.key.protect')}{' '}
          {PROVIDERS.filter((p) => p.limitPage).map((p) => (
            <span key={p.id} className="mr-2 whitespace-nowrap">
              <ExternalLink href={p.limitPage!}>{t('ai.key.limitAt', { provider: p.name })}</ExternalLink>
            </span>
          ))}
        </p>
      </div>
    </div>
  )
}
