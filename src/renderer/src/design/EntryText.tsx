import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../store/useProjectStore'
import { STATE_CLASSES, knownClass } from '../utils/stateColors'
import { otherLang, UNREAD_MARK, type Lang, type ShownText as Shown } from '../utils/texts'
import { textMarkClass, textMarks, textMarkWords } from '../utils/textMarks'
import { ShownText } from '../components/ui/ShownText'
import { textLanguageOf } from './designModel'
import { entryShown, holderLangs, quoteIn, type EntryHolder } from './entryTexts'

/*
 * An entry's text as the window shows it (spec 13, decisions 0423, 0431): in the window's language through the one
 * rule of utils/texts, with the marks every text of the project carries (components/ui/ShownText, utils/textMarks) —
 * the other language's text with its tag where it has none in this one, a side older than the other, a text a script
 * or the assistant translated that no person has read since (the look of an estimated value, with "†"). A quote stands
 * as said, and where it was said in the other language its translation beside it, marked as the translation of a quote.
 */

/** The window's language and the project's stated text language: what every entry's text is read in */
export function useEntryLangs(): { lang: Lang; tl: Lang | undefined } {
  const { i18n } = useTranslation()
  const tl = useProjectStore((s) => textLanguageOf(s.project))
  return { lang: i18n.language === 'en' ? 'en' : 'de', tl }
}

/** A text's marks in their look and their words (utils/textMarks, the one key of the marks), where a text stands as
 *  plain text in a cell: the class of the mark that colours it, and what its marks mean, as its tooltip */
export function marksOfShown(s: Shown, base: Lang | undefined, readIn: Lang, t: (key: string, o?: Record<string, unknown>) => string): { classes: string; title: string } {
  const marks = textMarks(s, base)
  const coloured = marks.find((m) => m === 'older' || m === 'changed') ?? (marks.includes('unread') ? 'unread' : marks.includes('other') ? 'other' : undefined)
  const words = marks.map((m) => textMarkWords(m, s, otherLang(readIn), t).title)
  if (s.state === 'same') words.push(t('texts.field.same'))
  return { classes: coloured ? textMarkClass(coloured) : '', title: words.join(' · ') }
}

/** One text of an entry or a bundle, by its path, in the window's language with its marks */
export function EntryText({ holder, path, className = '', testId }: { holder: EntryHolder; path: string; className?: string; testId?: string }) {
  const { lang, tl } = useEntryLangs()
  const s = entryShown(holder, path, lang, tl)
  if (!s.text) return null
  return (
    <span className={className} data-testid={testId ?? 'entry-text'} data-path={path}
      data-own={s.own ? 'true' : 'false'} data-state={s.state} data-unread={s.unread ?? ''} data-lang={s.lang ?? ''}>
      <ShownText shown={s} base={holderLangs(holder, tl)?.base ?? null} />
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
