import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { desktopOnlyProviders, endpointAddress, providerInfo, providersOffered, startChoice, startModelInfo, type ProviderId } from '../../../../shared/assistant/providers'
import type { ModelInfo } from '../../../../shared/assistant/seam'
import { useAppSettings } from '../../assistant/assistantSettings'
import { enterEndpoint, providerReady, refreshEndpoint, startAssistant, useAssistantKeys } from '../../assistant/keyStates'
import { hostIsDesktop } from '../../assistant/transport'
import { chosenModel, chosenModelId, loadModels, useAssistantModels } from '../../assistant/models'
import { assistantRefusal, canDo, modelNotes, priceKnown } from '../../assistant/modelUse'
import { DEFAULT_TOKEN_LIMIT, tokenLimitKey } from '../../assistant/settingsShape'
import { formatPlain, formatUsd, parseNumber } from '../../utils/units'
import { Button, FIELD_CLASS, segmentClass } from '../ui/Dialog'
import { ExternalLink } from './ExternalLink'
import { KeyField } from './KeyField'

const fieldLabel = 'mb-1.5 block text-xs font-medium text-chrome-secondary'
const hint = 'mt-1.5 text-xs leading-relaxed text-chrome-muted'

/** A model's price, in words: per million tokens, with where it is from */
function PriceLine({ model }: { model: ModelInfo }) {
  const { t, i18n } = useTranslation()
  if (!model.price) return <p className={hint} data-testid="assistant-model-price">{model.abilities.reportsCost ? t('ai.price.reported') : t('ai.price.unknown')}</p>
  const p = model.price
  return (
    <p className={hint} data-testid="assistant-model-price">
      {t('ai.price.perMillion', { input: formatUsd(p.input, i18n.language), output: formatUsd(p.output, i18n.language) })}{' '}
      {p.asOf ? t('ai.price.from', { date: p.asOf }) : t('ai.price.fromList')}{' '}
      <ExternalLink href={p.source}>{t('ai.price.source')}</ExternalLink>
    </p>
  )
}

/**
 * The assistant's settings (spec 11, parts 1 and 10): the provider, its key (KeyField: the window never holds it),
 * the model from the provider's list with what it can do in words, and the limits of a conversation. Every setting
 * applies at once (decision 0280). Nothing is asked of a provider before its key is entered.
 */
export function AssistantSettings() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const settings = useAppSettings((s) => s.assistant)
  const setAssistant = useAppSettings((s) => s.setAssistant)
  const setModel = useAppSettings((s) => s.setModel)
  const setTokenLimit = useAppSettings((s) => s.setTokenLimit)
  const keys = useAssistantKeys()
  const models = useAssistantModels((s) => s.lists[settings.provider])
  const loading = useAssistantModels((s) => s.loading === settings.provider)
  const listError = useAssistantModels((s) => s.errors[settings.provider])
  const provider = settings.provider
  const info = providerInfo(provider)
  const ready = providerReady(provider, keys)
  const endpointField = useRef<HTMLInputElement>(null)
  const [endpointError, setEndpointError] = useState(false)

  useEffect(() => { void startAssistant() }, [])
  // the provider's list, once its key is set: read with the key, never before
  useEffect(() => {
    if (ready && !models && !listError) void loadModels(provider).catch(() => undefined)
  }, [provider, ready, models, listError])
  useEffect(() => {
    if (provider === 'custom') void refreshEndpoint().catch(() => undefined)
  }, [provider])

  // in a browser the key is held by a worker of the page, which asks the providers' own hosts only: a provider with
  // an address of the person's own is the desktop app's, and the page says so
  const inBrowser = !hostIsDesktop()
  // the stand-in is the tests' provider: shown only while their door has chosen it
  const offered: ProviderId[] = [...providersOffered(inBrowser), ...(provider === 'stand-in' ? ['stand-in' as const] : [])]
  const modelId = chosenModelId(settings, models ?? [])
  const model = chosenModel(settings, models)
  const refusal = models && modelId ? assistantRefusal(model) : null
  const tokenLimit = modelId ? settings.tokenLimits[tokenLimitKey(provider, modelId)] ?? null : null
  // the start model the owner named, where the provider's list does not name it and the person has chosen none:
  // said in words, with what stands in for it, if anything does (decision 0368)
  const start = models && !settings.models[provider] && info.start.label ? startChoice(provider, models) : null
  const startMissing = start && (start.found === 'instead' || start.found === 'none') ? start.found : null

  const saveEndpoint = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    const typed = endpointField.current?.value ?? ''
    if (typed.trim() && !endpointAddress(typed)) { setEndpointError(true); return }
    setEndpointError(false)
    await enterEndpoint(typed).catch(() => setEndpointError(true))
  }
  const setLimit = (text: string): void => {
    const n = text.trim() === '' ? null : parseNumber(text)
    if (text.trim() !== '' && (n === null || n <= 0)) return
    setAssistant({ spendLimitUsd: n })
  }
  const setTokens = (text: string): void => {
    if (!modelId) return
    const n = text.trim() === '' ? null : parseNumber(text)
    if (text.trim() !== '' && (n === null || n < 1)) return
    setTokenLimit(provider, modelId, n === null ? null : Math.round(n))
  }

  return (
    <div className="space-y-5" data-testid="assistant-settings">
      {/* the provider */}
      <div>
        <span className={fieldLabel}>{t('ai.provider.label')}</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('ai.provider.label')}>
          {offered.map((id) => (
            <button key={id} type="button" aria-pressed={provider === id} onClick={() => setAssistant({ provider: id })} data-testid={`assistant-provider-${id}`} className={segmentClass(provider === id)}>
              {id === 'custom' ? t('ai.provider.custom') : providerInfo(id).name}
            </button>
          ))}
        </div>
        <p className={hint}>{t('ai.provider.hint')}</p>
        {inBrowser && desktopOnlyProviders().length > 0 && <p className={hint} data-testid="assistant-desktop-only">{t('ai.provider.desktopOnly')}</p>}
      </div>

      {/* a custom endpoint: its address, desktop app only; the key belongs to the address it was entered for */}
      {provider === 'custom' && (
        <form onSubmit={(e) => void saveEndpoint(e)}>
          <label className="block">
            <span className={fieldLabel}>{t('ai.endpoint.label')}</span>
            <span className="flex gap-2">
              <input ref={endpointField} key={keys.endpoint ?? ''} type="text" defaultValue={keys.endpoint ?? ''} placeholder="http://localhost:11434/v1" spellCheck={false} data-testid="assistant-endpoint-field" className={`${FIELD_CLASS} min-w-0 flex-1 py-1.5 text-sm`} />
              <Button type="submit">{t('ai.endpoint.save')}</Button>
            </span>
          </label>
          {endpointError && <p role="alert" className="mt-1.5 text-xs text-danger">{t('ai.endpoint.refused')}</p>}
          <p className={hint}>{t('ai.endpoint.hint')}</p>
        </form>
      )}

      <KeyField provider={provider} />
      {info.keyPage && <p className="-mt-3 text-xs text-chrome-muted"><ExternalLink href={info.keyPage}>{t('ai.key.makeAt', { provider: info.name })}</ExternalLink></p>}

      {/* the model: from the provider's list, with what it can do in words */}
      <div>
        <span className={fieldLabel}>{t('ai.model.label')}</span>
        {models ? (
          <select
            value={modelId ?? ''}
            onChange={(e) => { if (e.target.value) setModel(provider, e.target.value) }}
            aria-label={t('ai.model.label')}
            data-testid="assistant-model"
            className={`${FIELD_CLASS} w-full py-1.5 text-sm`}
          >
            {!models.some((m) => m.id === modelId) && <option value={modelId ?? ''}>{modelId ? t('ai.model.notInList', { model: modelId }) : `– ${t('ai.model.choose')} –`}</option>}
            {models.map((m) => (
              <option key={m.id} value={m.id}>{canDo(m, 'assistant') === 'no' ? t('ai.model.optionNoTools', { name: m.name }) : m.name}</option>
            ))}
          </select>
        ) : (
          <p className="text-sm text-chrome-text" data-testid="assistant-model-start">
            {modelId ? t('ai.model.start', { name: startModelInfo(provider)?.id === modelId ? startModelInfo(provider)!.name : modelId })
              : info.start.label ? t('ai.model.startNamed', { name: info.start.label }) : t('ai.model.afterKey')}
          </p>
        )}
        {startMissing && (
          <p className={hint} data-testid="assistant-model-start-missing">
            {startMissing === 'instead'
              ? t('ai.model.startInstead', { name: info.start.label, provider: info.name, model: model?.name ?? modelId ?? '' })
              : t('ai.model.startMissing', { name: info.start.label, provider: info.name })}
          </p>
        )}
        {refusal && <p role="alert" className="mt-1.5 text-xs text-danger" data-testid="assistant-model-refused">{t(refusal)}</p>}
        {model && modelNotes(model).filter((key) => key !== refusal).map((key) => (
          <p key={key} className={hint} data-testid="assistant-model-note">{t(key)}</p>
        ))}
        {model && <PriceLine model={model} />}
        <div className="mt-2 flex items-center gap-3">
          <Button size="sm" onClick={() => void loadModels(provider, true).catch(() => undefined)} disabled={!ready || loading} data-testid="assistant-models-load">
            {loading ? t('settings.loadingModels') : t('ai.model.reload')}
          </Button>
          {!ready && <span className="text-xs text-chrome-muted">{t('ai.model.afterKey')}</span>}
        </div>
        {listError && <p role="alert" className="mt-1.5 text-xs text-danger" data-testid="assistant-models-error">{t(`ai.error.${listError.kind}`, { provider: info.name })} {listError.message}</p>}
      </div>

      {/* what a conversation may cost (part 10) */}
      <div>
        <label className="block">
          <span className={fieldLabel}>{t('ai.limit.spendLabel')}</span>
          <input
            key={`spend-${settings.spendLimitUsd ?? 'none'}`}
            type="text" inputMode="decimal"
            defaultValue={settings.spendLimitUsd === null ? '' : formatPlain(settings.spendLimitUsd, lang, { digits: 2, grouping: false })}
            onBlur={(e) => setLimit(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') setLimit((e.target as HTMLInputElement).value) }}
            data-testid="assistant-spend-limit"
            className={`${FIELD_CLASS} w-32 py-1.5 text-sm`}
          />
        </label>
        <p className={hint}>{settings.spendLimitUsd === null ? t('ai.limit.spendNone') : t('ai.limit.spendHint', { limit: formatUsd(settings.spendLimitUsd, lang) })}</p>
        {model && !priceKnown(model) && modelId && (
          <label className="mt-3 block">
            <span className={fieldLabel}>{t('ai.limit.tokensLabel')}</span>
            <input
              key={`tokens-${modelId}-${tokenLimit ?? 'none'}`}
              type="text" inputMode="numeric"
              defaultValue={tokenLimit === null ? '' : formatPlain(tokenLimit, lang, { digits: 0, grouping: false })}
              placeholder={formatPlain(DEFAULT_TOKEN_LIMIT, lang, { digits: 0, grouping: false })}
              onBlur={(e) => setTokens(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') setTokens((e.target as HTMLInputElement).value) }}
              data-testid="assistant-token-limit"
              className={`${FIELD_CLASS} w-32 py-1.5 text-sm`}
            />
            <span className={`${hint} block`}>{t('ai.limit.tokensWhy')}</span>
          </label>
        )}
      </div>
    </div>
  )
}
