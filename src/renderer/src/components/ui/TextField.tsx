import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Lang, WordStamp } from '../../types/furniture'
import { useOfferedTextLanguage, useProjectStore } from '../../store/useProjectStore'
import { storeTextActions, targetKind, useTexts, type TextActions, type TextTarget } from '../../hooks/useTexts'
import { confirmableText, otherLang, shownText, textSides, type ShownText as Shown, type TextHolder, type TextOwner } from '../../utils/texts'
import { byWordSaid, projectWordOf } from '../../utils/byWord'
import { textMarkClass, textMarks, type TextMark } from '../../utils/textMarks'
import { CommitInput, CommitTextArea } from './CommitInput'
import { TextMarkChip } from './ShownText'
import { segmentClass } from './Dialog'

/*
 * A field that edits a text a person wrote (spec 13; decisions 0420, 0431): in the window's language. Where this
 * language has no text yet, the field is empty and shows the other language's text greyed in its place, with
 * "DE · nicht übersetzt"; typing writes this language only. The chip "EN" / "DE" opens the other language's field
 * below, with its state. The marks are the ones a text shows everywhere (utils/textMarks); "Read, says the same"
 * confirms a translation a script or the assistant wrote, one side that is older, or one a person's word accepted
 * outside the window, whose word it says — a person's act, in the window (utils/texts confirmableText, the one rule).
 *
 * Every edit is one commit, on blur or Enter (components/ui/CommitInput). A project that states no language for its
 * texts has no other language yet: the field writes its text as before (`onPlain`, the editor's own action), and the
 * chip asks once which language the texts are written in, preselected from the language the project was last saved
 * in. With a language stated, both languages go through the store's text actions (`actions`, by default the store's:
 * hooks/useTexts storeTextActions).
 */

/** What a text field shows: the text in the window's language, what stands in its place, and the other language */
export interface TextFieldModel {
  /** The project states the language of its texts (else: as written, no other language) */
  stated: boolean
  /** The window's language, and the other */
  lang: Lang
  other: Lang
  /** The language the text's field is in; null: not stated */
  base: Lang | null
  /** This language's own text ('' for none) */
  value: string
  /** Where this language has none: the other's text, shown greyed in its place ('' for none) */
  standIn: string
  /** The marks of what stands in this language (other, older, changed, unread, quote) */
  marks: TextMark[]
  shown: Shown
  /** The other language's own text, what stands in its place, and its marks */
  otherValue: string
  otherStandIn: string
  otherMarks: TextMark[]
  otherShown: Shown
  /** The word of a person that accepted the translation outside the window, where it still stands so (decision 0444) */
  word: WordStamp | null
  /** A person can confirm the translation (utils/texts confirmableText): a script or the assistant wrote it unread, one
   *  side is older, or a person's word accepted it outside the window */
  confirmable: boolean
}

/** The model of a text field for a text of an owner, in the window's language; `word`: the word that accepted its
 *  translation, where one stands (utils/byWord projectWordOf) */
export function textFieldModel(kind: TextOwner, owner: TextHolder & object, path: string, lang: Lang, textLanguage: Lang | undefined, word: WordStamp | null = null): TextFieldModel {
  const other = otherLang(lang)
  const sides = textSides(kind, owner, path, textLanguage)
  const base = sides?.base ?? null
  const shown = shownText(kind, owner, path, lang, textLanguage)
  const otherShown = shownText(kind, owner, path, other, textLanguage)
  const r = sides?.record
  return {
    stated: sides !== null, lang, other, base,
    value: shown.own ? shown.text : '', standIn: shown.own ? '' : shown.text, marks: textMarks(shown, base).filter((m) => m !== 'other'), shown,
    otherValue: otherShown.own ? otherShown.text : '', otherStandIn: otherShown.own ? '' : otherShown.text,
    otherMarks: textMarks(otherShown, base).filter((m) => m !== 'other'), otherShown,
    word, confirmable: confirmableText(r, shown.state, !!word)
  }
}

/** How a text field writes: its owner, the text's path, the store's text actions, the editor's own action */
export interface TextWrite {
  target: TextTarget
  path: string
  actions: TextActions | null
  onPlain: (text: string) => void
  /** An empty text is not taken (a name): the field shows the stored text again */
  required?: boolean
}

/**
 * What a commit of `text` in `lang` does: nothing (an empty text where one is required; a language no action writes);
 * the editor's own action ('plain': a project that states no language, or a store without text actions — then only
 * the language the field is in); or the store's setTexts ('texts': this language's text, empty takes it away).
 */
export function commitText(m: TextFieldModel, lang: Lang, text: string, w: TextWrite): 'none' | 'plain' | 'texts' {
  if (w.required && !text.trim()) return 'none'
  if (!m.stated || !w.actions) {
    if (lang !== (m.base ?? m.lang)) return 'none'
    w.onPlain(text)
    return 'plain'
  }
  w.actions.setTexts(w.target, lang, { [w.path]: text.trim() ? text : null })
  return 'texts'
}

export interface TextFieldProps {
  /** Whose text, as the store's text actions name it ({ board: id }, { joint: id } …) */
  target: TextTarget
  /** The owner as the project holds it now */
  owner: TextHolder & object
  /** The text's path in its owner ("name", "cutouts[id:c1].purpose") */
  path: string
  /** The editor's own action that writes the field as before, for a project that states no language for its texts */
  onPlain: (text: string) => void
  /** The store's text actions; default the project store's (hooks/useTexts storeTextActions) */
  actions?: TextActions | null
  multiline?: boolean
  required?: boolean
  /** The field's accessible name */
  label: string
  className?: string
  placeholder?: string
  disabled?: boolean
  title?: string
  testId?: string
}

const OTHER_CHIP = 'shrink-0 rounded border px-1 font-mono text-meta leading-4 outline-none focus-visible:ring-2 focus-visible:ring-action disabled:opacity-50'

export function TextField({ target, owner, path, onPlain, actions, multiline = false, required = false, label, className = '', placeholder, disabled, title, testId = 'text-field' }: TextFieldProps) {
  const { t } = useTranslation()
  const tx = useTexts()
  const projectLanguage = useOfferedTextLanguage()
  const [open, setOpen] = useState(false)
  const otherId = useId()
  const kind = targetKind(target)
  // the word of a person that accepted the translation outside the window (the project's acceptances, decision 0444)
  const stamps = useProjectStore((s) => s.project.acceptedByWord)
  const base = textSides(kind, owner, path, tx.textLanguage)?.base
  const word = base ? projectWordOf(stamps, kind, 'project' in target ? null : (Object.values(target)[0] as string), owner, otherLang(base), path) : null
  const m = textFieldModel(kind, owner, path, tx.lang, tx.textLanguage, word)
  const acts = actions === undefined ? storeTextActions() : actions
  const write: TextWrite = { target, path, actions: acts, onPlain, required }
  const tag = (l: Lang): string => l.toUpperCase()
  // the other language can be shown where a language is stated, or stated from here (the store's action)
  const canOther = !!acts
  const field = (lang: Lang, value: string, standIn: string, marks: TextMark[], id?: string, aria = label) => {
    const look = marks.includes('unread') ? textMarkClass('unread') : ''
    const props = {
      id, value, disabled, title, 'aria-label': aria, 'data-text-lang': lang,
      placeholder: standIn || placeholder, className: `${className} ${look}`,
      onCommit: (text: string) => { commitText(m, lang, text, write) }
    }
    return multiline ? <CommitTextArea {...props} /> : <CommitInput type="text" {...props} />
  }
  return (
    <div className="min-w-0" data-testid={testId} data-text-state={m.shown.state}>
      <div className="flex min-w-0 items-start gap-1">
        <div className="min-w-0 flex-1">{field(m.lang, m.value, m.standIn, m.marks)}</div>
        {canOther && (
          <button type="button" className={`${OTHER_CHIP} ${open ? 'border-action text-chrome-text' : 'border-white/15 text-chrome-muted hover:text-chrome-text'}`}
            aria-expanded={open} aria-controls={otherId} title={t(open ? 'texts.field.hideOther' : 'texts.field.showOther', { tag: tag(m.other) })}
            onClick={() => setOpen(!open)} data-testid={`${testId}-other-toggle`}>{tag(m.other)}</button>
        )}
      </div>
      <FieldMarks m={m} shown={m.shown} marks={m.marks} standIn={m.standIn} other={m.other} testId={`${testId}-marks`}
        onConfirm={acts && m.confirmable && m.base ? () => acts.confirmTexts(target, otherLang(m.base as Lang), [path]) : undefined} disabled={disabled} />
      {open && canOther && (
        <div id={otherId} className="mt-1 border-l border-white/15 pl-2" data-testid={`${testId}-other`}>
          {m.stated
            ? <>
                {field(m.other, m.otherValue, m.otherStandIn, m.otherMarks, undefined, t('texts.field.otherLabel', { label, tag: tag(m.other) }))}
                <FieldMarks m={m} shown={m.otherShown} marks={m.otherMarks} standIn={m.otherStandIn} other={m.lang} testId={`${testId}-other-marks`} disabled={disabled} />
              </>
            : <AskTextLanguage start={projectLanguage} disabled={disabled} onState={(l) => acts?.setTextLanguage(l)} testId={`${testId}-ask`} />}
        </div>
      )}
    </div>
  )
}

/** The line under a field: what stands in its place, its marks, how it stands to the other language, and the confirm */
function FieldMarks({ m, shown, marks, standIn, other, onConfirm, disabled, testId }: { m: TextFieldModel; shown: Shown; marks: TextMark[]; standIn: string; other: Lang; onConfirm?: () => void; disabled?: boolean; testId: string }) {
  const { t } = useTranslation()
  if (!m.stated) return null
  const inStep = shown.state === 'inStep' || shown.state === 'same'
  if (!standIn && !marks.length && !inStep && !onConfirm && !m.word) return null
  return (
    <div className="mt-0.5 flex flex-wrap items-center gap-x-1 text-meta" data-testid={testId}>
      {standIn && shown.lang && <span className={textMarkClass('other')} data-text-mark="other">{t('texts.field.notTranslated', { tag: shown.lang.toUpperCase() })}</span>}
      {marks.map((mk) => <TextMarkChip key={mk} mark={mk} shown={shown} other={other} />)}
      {inStep && !marks.length && <span className="text-chrome-hint">{t(shown.state === 'same' ? 'texts.field.same' : 'texts.field.inStep', { tag: other.toUpperCase() })}</span>}
      {m.word && shown === m.shown && <span className="text-chrome-secondary" data-testid={`${testId}-word`}>{byWordSaid(m.word, t as never, 'text', m.lang)}</span>}
      {onConfirm && (
        <button type="button" disabled={disabled} className="rounded border border-white/15 px-1.5 py-0.5 text-white/80 enabled:hover:text-white disabled:opacity-50"
          title={t('texts.mark.confirmTitle')} onClick={onConfirm} data-testid={`${testId}-confirm`}>{t('texts.mark.confirm')}</button>
      )}
    </div>
  )
}

/** Asked once, before the first translation of a project that states no language for its texts */
function AskTextLanguage({ start, onState, disabled, testId }: { start: Lang; onState: (lang: Lang) => void; disabled?: boolean; testId: string }) {
  const { t } = useTranslation()
  const [lang, setLang] = useState<Lang>(start)
  return (
    <div className="space-y-1 text-meta" data-testid={testId}>
      <p className="text-chrome-secondary">{t('texts.field.askLanguage')}</p>
      <div className="flex flex-wrap items-center gap-1">
        {(['de', 'en'] as const).map((l) => (
          <button key={l} type="button" className={segmentClass(lang === l)} aria-pressed={lang === l} onClick={() => setLang(l)} data-testid={`${testId}-${l}`}>{t(`texts.print.${l}`)}</button>
        ))}
        <button type="button" disabled={disabled} className="rounded border border-white/15 px-1.5 py-0.5 text-white/80 enabled:hover:text-white disabled:opacity-50"
          onClick={() => onState(lang)} data-testid={`${testId}-state`}>{t('texts.field.stateLanguage')}</button>
      </div>
      <p className="text-chrome-hint">{t('texts.field.askLanguageHint')}</p>
    </div>
  )
}
