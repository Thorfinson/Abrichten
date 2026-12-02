import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, FIELD_CLASS } from '../components/ui/Dialog'
import type { Translate } from '../services/contactText'
import { otherLang, TEXT_LANGS, type Lang, type TextRow } from '../utils/texts'
import { entryShown, entryTextRows, holderLangs, type EntryHolder } from './entryTexts'
import { writeInWindow } from './designSync'
import { marksOfShown, useEntryLangs } from './EntryText'

/*
 * Every text of an entry (or a bundle) in both languages, side by side (spec 13, decision 0423): German and English in
 * two equal columns, neither shown as the original. The text in the language its field is written in is read here and
 * changed with the entry's form; the other language is written here — by a person, through the window, so it is read —
 * and "Read, says the same" confirms what a script or the assistant translated, and what was older than its text
 * (confirmTranslation, a person's in the window only). A quote stays as it was said: what is written beside it is its
 * translation. Where no language is stated for the texts, the person says which one they are written in first
 * (setEntryBase). Read only where the window writes no entries (designSync notWritable).
 */

/** The label of a text of an entry or a bundle, by its path */
export function textLabel(path: string, t: Translate): string {
  const at = /^(variants|history)\[(\d+)\]\.(text|reason)$/.exec(path)
  if (at) {
    const key = at[1] === 'history' ? 'historyReason' : at[3] === 'text' ? 'variantText' : 'variantReason'
    return t(`texts.entries.field.${key}`, { n: Number(at[2]) + 1 })
  }
  const key = ({ statement: 'statement', reason: 'reason', toCheck: 'toCheck', wording: 'wording', 'provenance.source': 'source', 'web.title': 'webTitle', 'web.passage': 'webPassage', title: 'title' } as Record<string, string>)[path]
  return key ? t(`texts.entries.field.${key}`) : path
}

/** The text a row holds in its other language: the translation, or the text itself where it reads the same */
const otherText = (row: TextRow): string => (row.record ? (row.record.same ? row.original : row.record.text ?? '') : '')

/** Whether what stands in a language needs a person's confirmation: written by a script or the assistant and not read,
 *  or older than the text beside it, or written by a person after both were in step */
function toConfirm(holder: EntryHolder, rows: TextRow[]): Lang[] {
  return TEXT_LANGS.filter((l) => rows.some((r) => r.base && otherLang(r.base) === l && r.record &&
    (r.record.unread || r.state === 'translationOlder' || r.state === 'originalOlder' || r.state === 'bothChanged')) && Object.keys(holder.translations?.[l] ?? {}).length > 0)
}

export function DesignTranslations({ holder, target, writable }: { holder: EntryHolder; target: string | { bundle: string }; writable: boolean }) {
  const { t: tr } = useTranslation()
  const t = tr as unknown as Translate
  const { tl } = useEntryLangs()
  const langs = holderLangs(holder, tl)
  const rows = entryTextRows(holder, tl)
  // what is being written, by path, in each row's other language
  const [draft, setDraft] = useState<Record<string, string>>({})
  const name = (l: Lang): string => t(`texts.entries.lang.${l}`)

  if (!langs) {
    return (
      <div className="mt-1 rounded border border-chrome-border px-2 py-1.5" data-testid="design-translations" data-stated="false">
        <p className="text-chrome-muted">{t('texts.entries.panel.unstated')}</p>
        {writable && (
          <div className="mt-1 flex flex-wrap gap-2">
            {TEXT_LANGS.map((l) => (
              <Button key={l} size="sm" onClick={() => { void writeInWindow((apply) => { apply('setEntryBase', [target, l]) }) }} data-testid="design-translations-base" data-lang={l}>
                {t('texts.entries.panel.writtenIn', { lang: name(l) })}
              </Button>
            ))}
          </div>
        )}
      </div>
    )
  }

  const changed = rows.filter((r) => draft[r.path] !== undefined && draft[r.path] !== otherText(r) && !(draft[r.path].trim() === '' && !r.record))
  const confirmable = toConfirm(holder, rows)
  const save = (): void => {
    // one write: per language, the texts written in it
    const byLang = new Map<Lang, Record<string, string | null>>()
    for (const r of changed) {
      const l = otherLang(r.base as Lang)
      byLang.set(l, { ...(byLang.get(l) ?? {}), [r.path]: draft[r.path].trim() ? draft[r.path] : null })
    }
    void writeInWindow((apply) => { for (const [l, texts] of byLang) apply('translateEntry', [target, l, texts]) }).then((ok) => { if (ok) setDraft({}) })
  }
  const confirm = (): void => { void writeInWindow((apply) => { for (const l of confirmable) apply('confirmTranslation', [target, l]) }) }

  return (
    <div className="mt-1 rounded border border-chrome-border px-2 py-1.5" data-testid="design-translations" data-stated="true">
      <div className="grid grid-cols-[minmax(6rem,auto)_1fr_1fr] items-start gap-x-2 gap-y-1">
        <span />
        {TEXT_LANGS.map((l) => <span key={l} className="section-label text-chrome-hint">{name(l)}</span>)}
        {rows.map((r) => {
          const base = r.base as Lang
          const other = otherLang(base)
          const cell = (l: Lang) => {
            const s = entryShown(holder, r.path, l, tl)
            // its marks in the one key of the marks (utils/textMarks), as every text of the project carries them
            const marks = marksOfShown(s, base, l, (k, o) => tr(k, o ?? {}))
            if (l === base) {
              return (
                <div key={l} className={`whitespace-pre-wrap break-words ${s.older ? marks.classes : ''}`} title={s.older ? marks.title : undefined} data-testid="design-translation-own" data-lang={l}>
                  {r.texts[base] ?? ''}
                </div>
              )
            }
            const value = draft[r.path] ?? otherText(r)
            return (
              <div key={l} data-testid="design-translation-other" data-lang={l} data-state={r.state} data-unread={r.record?.unread ?? ''}>
                {writable
                  ? <textarea rows={Math.min(4, Math.max(1, Math.ceil(Math.max(value.length, r.original.length) / 40)))} className={`${FIELD_CLASS} w-full`} value={value}
                      placeholder={t('texts.entries.panel.notTranslated')} aria-label={`${textLabel(r.path, t)} (${name(l)})`}
                      onChange={(e) => setDraft((d) => ({ ...d, [r.path]: e.target.value }))} data-testid="design-translation-input" data-path={r.path} data-lang={l} />
                  : <div className="whitespace-pre-wrap break-words">{value || <span className="text-chrome-hint">{t('texts.entries.panel.notTranslated')}</span>}</div>}
                {/* the state of this side: not read, older, the same — said, not only coloured */}
                {(s.unread || s.older || r.state === 'same' || !r.record) && r.original && (
                  <div className={`text-[11px] ${s.unread || s.older ? marks.classes : 'text-chrome-muted'}`} data-testid="design-translation-state">
                    {r.record ? marks.title : t('texts.entries.panel.notTranslated')}
                  </div>
                )}
              </div>
            )
          }
          return (
            <div key={r.path} className="contents" data-testid="design-translation-row" data-path={r.path} data-state={r.state} data-quote={r.quote ? 'true' : 'false'}>
              <span className="text-chrome-muted" title={r.quote ? t('texts.entries.panel.quote') : undefined}>
                {textLabel(r.path, t)}{r.quote ? ' “”' : ''}
              </span>
              {TEXT_LANGS.map((l) => (l === base || l === other ? cell(l) : null))}
            </div>
          )
        })}
      </div>
      {writable && (
        <div className="mt-1.5 flex flex-wrap justify-end gap-2">
          {confirmable.length > 0 && (
            <Button size="sm" onClick={confirm} title={t('texts.entries.panel.confirmTitle')} data-testid="design-translations-confirm">{t('texts.entries.panel.confirm')}</Button>
          )}
          <Button size="sm" variant="primary" disabled={!changed.length} onClick={save} data-testid="design-translations-save">{t('texts.entries.panel.save')}</Button>
        </div>
      )}
    </div>
  )
}
