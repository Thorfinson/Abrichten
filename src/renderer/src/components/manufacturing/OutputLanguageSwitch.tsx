import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { segmentClass } from '../ui/Dialog'
import { useOutputLang, useOutputLanguage } from './outputWords'

/**
 * "Sprache: Deutsch | English" in an output's frame (components/manufacturing/OutputFrame): the language of every
 * workshop output (outputWords), the window's until one is chosen. Each language is named in its own words.
 */
export function OutputLanguageSwitch() {
  const { t } = useTranslation()
  const lang = useOutputLang()
  const set = useOutputLanguage((s) => s.set)
  const labelId = useId()
  return (
    <div role="group" aria-labelledby={labelId} className="flex shrink-0 items-center gap-1 text-meta" title={t('texts.print.languageTitle')} data-testid="output-language" data-lang={lang}>
      <span id={labelId} className="text-chrome-muted">{t('texts.print.language')}</span>
      {(['de', 'en'] as const).map((l) => (
        <button key={l} type="button" lang={l} aria-pressed={lang === l} onClick={() => set(l)} data-testid={`output-language-${l}`}
          className={`${segmentClass(lang === l)} px-1.5! py-0.5! text-meta!`}>{t(`texts.print.${l}`)}</button>
      ))}
    </div>
  )
}
