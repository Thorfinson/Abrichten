import { useTranslation } from 'react-i18next'
import type { Lang } from '../../types/furniture'
import { useTexts, useWindowLang } from '../../hooks/useTexts'
import { otherLang, textSides, type ShownText as Shown, type TextHolder, type TextOwner, type Texts } from '../../utils/texts'
import { textMarkClass, textMarkKeyWords, textMarks, textMarkWords, type TextMark } from '../../utils/textMarks'

/*
 * A text a person wrote, as the window shows it (spec 13; decisions 0420, 0431): in the window's language, with one
 * mark per state it is in (utils/textMarks) — the other language's text muted with its tag where this language has
 * none, "older than EN" where the other side changed after it, "both changed" where both did, the look of an
 * estimated value with "†" where a script or the assistant wrote it and no person read it, and "translation of a
 * quote". A text of a project that states no language shows as written, with no mark.
 */

const CHIP = 'ml-1 inline-block rounded px-1 align-baseline font-mono text-meta leading-4 whitespace-nowrap'

/** One mark beside a text: its words (or "†"), its colour, and what it means as its tooltip */
export function TextMarkChip({ mark, shown, other }: { mark: TextMark; shown: Shown; other: Lang }) {
  const { t } = useTranslation()
  const words = textMarkWords(mark, shown, other, t)
  const look = mark === 'unread' ? '' : 'border border-white/15'
  return (
    <span className={`${CHIP} ${look} ${textMarkClass(mark)}`} title={words.title} data-text-mark={mark}>
      {mark === 'unread' ? <><span aria-hidden="true">{words.label}</span><span className="sr-only">{words.title}</span></> : words.label}
    </span>
  )
}

/**
 * A text with its marks. Either `shown` (what stands, from a resolver, with `base`: the language its field is in), or
 * the text by its owner and path, read through the window's resolver (or `tx`).
 */
export function ShownText(props: ({ shown: Shown; base?: Lang | null } | { kind: TextOwner; owner: TextHolder & object; path: string; tx?: Texts }) & { className?: string; testId?: string }) {
  const windowTx = useTexts()
  let shown: Shown, base: Lang | null | undefined, lang: Lang
  if ('shown' in props) {
    shown = props.shown; base = props.base
    // the language it was read in: its own, or the one beside the other language's text that stands in its place
    lang = shown.lang ? (shown.own ? shown.lang : otherLang(shown.lang)) : windowTx.lang
  } else {
    const tx = props.tx ?? windowTx
    shown = tx.shown(props.kind, props.owner, props.path)
    base = textSides(props.kind, props.owner, props.path, tx.textLanguage)?.base
    lang = tx.lang
  }
  const marks = textMarks(shown, base)
  const look = marks.includes('other') ? 'text-chrome-muted' : marks.includes('unread') ? textMarkClass('unread') : ''
  return (
    <span className={props.className} data-testid={props.testId} data-text-lang={shown.lang ?? undefined} data-text-state={shown.state}
      {...(marks.includes('unread') ? { 'data-known': 'estimated' } : {})}>
      <span className={look} lang={shown.lang ?? undefined}>{shown.text}</span>
      {marks.map((m) => <TextMarkChip key={m} mark={m} shown={shown} other={otherLang(lang)} />)}
    </span>
  )
}

/**
 * The key of the marks of a text (decision 0431), for a view that shows texts with their marks: each mark in its look
 * and its words, one line, the same wherever it stands.
 */
export function TextMarkKey({ className = '' }: { className?: string }) {
  const { t } = useTranslation()
  const other = otherLang(useWindowLang())
  return (
    <p className={`text-meta text-chrome-muted ${className}`} data-testid="text-mark-key">
      {t('texts.mark.key')}{' '}
      {textMarkKeyWords(t, other).map(({ mark, words }, i) => (
        <span key={mark} data-text-mark={mark}>
          {i > 0 ? ' · ' : ''}
          <span className={textMarkClass(mark)}>{words}</span>
        </span>
      ))}
    </p>
  )
}
