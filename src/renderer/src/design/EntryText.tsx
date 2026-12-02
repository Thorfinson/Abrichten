import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../store/useProjectStore'
import type { Translate } from '../services/contactText'
import { STATE_CLASSES, knownClass } from '../utils/stateColors'
import { otherLang, UNREAD_MARK, type Lang, type ShownText } from '../utils/texts'
import { textLanguageOf } from './designModel'
import { entryShown, quoteIn, type EntryHolder } from './entryTexts'

/*
 * An entry's text as the window shows it (spec 13, decision 0423): in the window's language, through the one rule of
 * utils/texts, with its marks — the other language's text with its tag where it has none in this one ("DE", muted), a
 * side older than the other ("older", the colour of "to look at"), and a text a script or the assistant translated that
 * no person has read since (the look of an estimated value, decision 0364, with "†"). A quote stands as said, and where
 * it was said in the other language its translation beside it, marked as the translation of a quote. The entries'
 * own view: the display primitives of the project's texts are another part's, and this reads P0's resolver directly.
 */

/** The window's language and the project's stated text language: what every entry's text is read in */
export function useEntryLangs(): { lang: Lang; tl: Lang | undefined } {
  const { i18n } = useTranslation()
  const tl = useProjectStore((s) => textLanguageOf(s.project))
  return { lang: i18n.language === 'en' ? 'en' : 'de', tl }
}

/** The marks of a text as shown: what is said about it in a title, and the classes it is shown in */
export function shownMarks(s: ShownText, t: Translate): { classes: string; title: string } {
  const name = (l: Lang): string => t(`texts.entries.lang.${l}`)
  const titles: string[] = []
  let classes = ''
  if (!s.own && s.lang) {
    classes = 'text-chrome-muted'
    titles.push(t('texts.entries.mark.notTranslated', { lang: name(s.lang) }))
  }
  if (s.older) {
    classes = STATE_CLASSES.warning.soft
    titles.push(s.state === 'bothChanged' ? t('texts.entries.mark.bothChanged') : t('texts.entries.mark.older', { lang: name(otherLang(s.lang ?? 'de')) }))
  }
  if (s.unread) {
    classes = `${classes} ${knownClass('estimated')}`.trim()
    titles.push(t(`texts.entries.unread.${s.unread}`))
  }
  if (s.state === 'same') titles.push(t('texts.entries.mark.same'))
  return { classes, title: titles.join(' · ') }
}

/** One text of an entry or a bundle, by its path, in the window's language with its marks */
export function EntryText({ holder, path, className = '', testId }: { holder: EntryHolder; path: string; className?: string; testId?: string }) {
  const { t: tr } = useTranslation()
  const t = tr as unknown as Translate
  const { lang, tl } = useEntryLangs()
  const s = entryShown(holder, path, lang, tl)
  if (!s.text) return null
  const { classes, title } = shownMarks(s, t)
  return (
    <span className={`${className} ${classes}`.trim()} title={title || undefined} data-testid={testId ?? 'entry-text'} data-path={path}
      data-own={s.own ? 'true' : 'false'} data-state={s.state} data-unread={s.unread ?? ''} data-lang={s.lang ?? ''}>
      {s.text}
      {!s.own && s.lang && <span className="ml-1 rounded border border-chrome-divider px-0.5 align-middle font-mono text-meta not-italic text-chrome-muted" data-testid="entry-text-tag">{s.lang.toUpperCase()}</span>}
      {s.older && <span className={`ml-1 rounded border px-0.5 align-middle text-meta not-italic ${STATE_CLASSES.warning.border} ${STATE_CLASSES.warning.soft}`} data-testid="entry-text-older">
        {t(s.state === 'bothChanged' ? 'texts.entries.mark.checkWord' : 'texts.entries.mark.olderWord')}</span>}
      {s.unread && <span className={knownClass('estimated')} aria-hidden="true">{UNREAD_MARK}</span>}
    </span>
  )
}

/** A quote of an entry as said, and where it was said in the other language than the window's, its translation beside it */
export function EntryQuote({ holder, path, className = '', testId }: { holder: EntryHolder; path: string; className?: string; testId?: string }) {
  const { t } = useTranslation()
  const { lang, tl } = useEntryLangs()
  const q = quoteIn(holder, path, lang, tl)
  if (!q.said) return null
  return (
    <span className={className} data-testid={testId ?? 'entry-quote'} data-path={path} data-said-in={q.saidIn ?? ''}>
      <span>{q.said}</span>
      {q.translation && (
        <span className={`ml-1.5 not-italic ${q.translation.unread ? knownClass('estimated') : 'text-chrome-muted'}`} data-testid="entry-quote-translation"
          title={[t('texts.entries.panel.translationOfQuote'), q.translation.unread ? t(`texts.entries.unread.${q.translation.unread}`) : ''].filter(Boolean).join(' · ')}>
          ({t('texts.entries.panel.translationOfQuote')}: {q.translation.text}{q.translation.unread ? UNREAD_MARK : ''})
        </span>
      )}
      {q.older && <span className={`ml-1 rounded border px-0.5 align-middle text-meta not-italic ${STATE_CLASSES.warning.border} ${STATE_CLASSES.warning.soft}`}
        title={t('texts.entries.mark.older', { lang: t(`texts.entries.lang.${q.saidIn ?? 'de'}`) })} data-testid="entry-text-older">{t('texts.entries.mark.olderWord')}</span>}
    </span>
  )
}
