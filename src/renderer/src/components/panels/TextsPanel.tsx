import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Lang } from '../../types/furniture'
import { Dialog, Button, Select, segmentClass } from '../ui/Dialog'
import { CommitTextArea } from '../ui/CommitInput'
import { ShownText, TextMarkKey } from '../ui/ShownText'
import { useTexts } from '../../hooks/useTexts'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { useOfferedTextLanguage, useProjectStore } from '../../store/useProjectStore'
import { useUIStore, type Workspace } from '../../store/useUIStore'
import { lockedIn, textLockedIn } from '../../store/designLock'
import { useDesignStore } from '../../design/useDesignStore'
import { notWritable, writeInWindow } from '../../design/designSync'
import { textLabel } from '../../design/entryTexts'
import type { Texts } from '../../utils/texts'
import { shownText, TEXT_LANGS, TEXT_PAIRS, type TextOwner } from '../../utils/texts'
import { byWordSaid } from '../../utils/byWord'
import type { Translate } from '../../services/contactText'
import {
  confirmPlan, entryTarget, fieldLabel, filterCounts, filteredRows, panelRows, rowTarget, PANEL_FILTERS, PANEL_KINDS,
  type PanelFilter, type PanelKind, type PanelRow
} from './textsPanelModel'

/*
 * The Texts panel (spec 13 part P4, decision 0442): every text of the project and of its entries in German and English
 * side by side — neither shown as the original —, with where it stands, its field and its state, filtered by what is
 * missing, older, not read by a person, accepted on a person's word (decision 0444), or all, and by the kind of object.
 * A person edits either language in place: a project's text through the store's setTexts, an entry's translation through
 * translateEntry and its statement and reason through the entry's own edit; a material's or hardware item's name in its
 * own field. "Read, says the same" confirms one text; "Confirm all shown" confirms every text the filter lists that a
 * person can confirm here — it says how many of the project's and of the entries' it confirms and asks once, in the
 * panel; the project's are one undo step. Only a person in the window does this: no door has it.
 * What the workspace shown may not change (the design lock, store/designLock textLockedIn) is read only, and not
 * confirmed; the entries are read only where the window writes none (design/designSync notWritable). A hundred texts per
 * page, so a project with thousands of texts does not hold up the window.
 */

const PAGE = 100

export function TextsPanel() {
  const show = useUIStore((s) => s.showTextsPanel)
  return show ? <TextsDialog /> : null
}

/** Whether the workspace shown may change a text of the project file (the design lock: a text, or a name kept as two fields) */
function projectWritable(r: PanelRow, workspace: Workspace): boolean {
  if (r.row.pair) return !lockedIn(workspace, r.kind === 'material' ? 'customMaterials' : 'customHardware')
  return !textLockedIn(workspace, r.kind as TextOwner, r.path)
}

function TextsDialog() {
  const { t, i18n } = useTranslation()
  const tr = t as unknown as Translate
  const tx = useTexts()
  const project = useProjectStore((s) => s.project)
  const design = useDesignStore((s) => (s.status === 'loaded' ? s.design : null))
  const designStatus = useDesignStore((s) => s.status)
  const workspace = useUIStore((s) => s.workspace)
  useDesignLocked()   // re-render when the workspace changes
  const hint = useDesignHint()
  const close = (): void => useUIStore.getState().setShowTextsPanel(false)

  const rows = useMemo(() => panelRows(project, design, tx), [project, design, tx])
  // opens on what is to be done: not read, older, missing; else all
  const [filter, setFilter] = useState<PanelFilter>(() => {
    const c = filterCounts(rows, null)
    return (['unread', 'older', 'missing'] as const).find((f) => c[f] > 0) ?? 'all'
  })
  const [kind, setKind] = useState<PanelKind | null>(null)
  const [page, setPage] = useState(0)
  const [asking, setAsking] = useState(false)
  const shown = useMemo(() => filteredRows(rows, filter, kind), [rows, filter, kind])
  const counts = useMemo(() => filterCounts(rows, kind), [rows, kind])
  const kinds = useMemo(() => PANEL_KINDS.filter((k) => rows.some((r) => r.kind === k)), [rows])
  const entriesWhy = design ? notWritable() : null
  const writable = (r: PanelRow): boolean => (r.file === 'entries' ? !entriesWhy : projectWritable(r, workspace))
  const plan = confirmPlan(shown, writable)
  const toConfirm = plan.counts.project + plan.counts.entries
  const pages = Math.max(1, Math.ceil(shown.length / PAGE))
  const at = Math.min(page, pages - 1)
  const pageRows = shown.slice(at * PAGE, (at + 1) * PAGE)
  // another filter: the first page, and a question asked for the old one is gone
  useEffect(() => { setPage(0); setAsking(false) }, [filter, kind])

  const confirmAll = async (): Promise<void> => {
    setAsking(false)
    if (plan.project.length) useProjectStore.getState().confirmManyTexts(plan.project)
    if (plan.entries.length) await writeInWindow((apply) => { for (const e of plan.entries) apply('confirmTranslation', [e.target, e.lang, e.paths]) })
  }

  return (
    <Dialog
      title={t('texts.panel.title')}
      titleId="texts-panel-title"
      onClose={close}
      size="xl"
      tall
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted" data-testid="texts-count">{t('texts.panel.count', { shown: shown.length, total: rows.length })}</span>
        <Button onClick={close}>{t('ui.close')}</Button>
      </>}
    >
      <div data-testid="texts-panel" data-lang={i18n.language}>
        <p className="text-xs text-chrome-muted">{t('texts.panel.intro')}</p>
        {!tx.textLanguage && <StateLanguage />}
        {designStatus !== 'loaded' && <p className="mt-1 text-xs text-chrome-muted" data-testid="texts-no-entries">{t('texts.panel.noEntries')}</p>}
        {entriesWhy && <p className="mt-1 text-xs text-chrome-muted" data-testid="texts-entries-read-only">{t('texts.panel.entriesReadOnly', { why: entriesWhy })}</p>}

        <div className="mt-3 flex flex-wrap items-center gap-1" role="group" aria-label={t('texts.panel.filterLabel')}>
          {PANEL_FILTERS.map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} title={t(`texts.panel.filterTitle.${f}`)} onClick={() => setFilter(f)}
              className={segmentClass(filter === f)} data-testid="texts-filter" data-filter={f}>
              {t(`texts.panel.filter.${f}`)} <span className="font-mono text-chrome-muted">{counts[f]}</span>
            </button>
          ))}
          <Select dense className="ml-2 w-auto" value={kind ?? ''} aria-label={t('texts.panel.kindLabel')} onChange={(e) => setKind((e.target.value || null) as PanelKind | null)} data-testid="texts-kind">
            <option value="">{t('texts.panel.kind.all')}</option>
            {kinds.map((k) => <option key={k} value={k}>{t(`texts.panel.kind.${k}`)}</option>)}
          </Select>
          <span className="ml-auto" />
          <Button size="sm" disabled={!toConfirm} onClick={() => setAsking(true)} title={t('texts.panel.confirmAllTitle')} data-testid="texts-confirm-all" data-count={toConfirm}>
            {t('texts.panel.confirmAll', { count: toConfirm })}
          </Button>
        </div>
        {asking && toConfirm > 0 && (
          <div className="mt-2 rounded border border-action/60 bg-chrome-surface/40 px-3 py-2 text-xs" role="group" aria-label={t('texts.panel.confirmAllTitle')} data-testid="texts-confirm-all-ask"
            data-project={plan.counts.project} data-entries={plan.counts.entries}>
            <p>{t('texts.panel.confirmAllAsk', { count: toConfirm, project: plan.counts.project, entries: plan.counts.entries })}</p>
            {plan.counts.notHere > 0 && <p className="mt-1 text-chrome-muted">{t('texts.panel.confirmAllNotHere', { count: plan.counts.notHere })}</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="primary" onClick={() => { void confirmAll() }} data-testid="texts-confirm-all-yes">{t('texts.panel.confirmAllYes', { count: toConfirm })}</Button>
              <Button size="sm" onClick={() => setAsking(false)} data-testid="texts-confirm-all-no">{t('texts.panel.confirmAllNo')}</Button>
            </div>
          </div>
        )}
        <TextMarkKey className="mt-2" />

        {shown.length === 0
          ? <p className="mt-3 text-xs text-chrome-muted" data-testid="texts-none">{t('texts.panel.none')}</p>
          : (
            <div className="mt-2 grid grid-cols-[minmax(8rem,14rem)_minmax(6rem,10rem)_1fr_1fr_minmax(8rem,12rem)] text-xs" role="table" aria-label={t('texts.panel.title')}>
              <div className="contents" role="row">
                {['where', 'field', 'de', 'en', 'state'].map((c) => (
                  <span key={c} role="columnheader" className="border-b border-chrome-border px-1.5 py-1 font-medium text-chrome-muted">{t(`texts.panel.column.${c}`)}</span>
                ))}
              </div>
              {pageRows.map((r) => <Row key={r.key} r={r} writable={writable(r)} lockHint={r.file === 'project' ? hint.readOnly : entriesWhy ?? ''} t={tr} />)}
            </div>
          )}
        {pages > 1 && (
          <div className="mt-2 flex items-center justify-end gap-2 text-xs" data-testid="texts-pages">
            <span className="text-chrome-muted">{t('texts.panel.page', { from: at * PAGE + 1, to: Math.min(shown.length, (at + 1) * PAGE), count: shown.length })}</span>
            <Button size="xs" disabled={at === 0} onClick={() => setPage(at - 1)} data-testid="texts-page-back">{t('texts.panel.back')}</Button>
            <Button size="xs" disabled={at >= pages - 1} onClick={() => setPage(at + 1)} data-testid="texts-page-next">{t('texts.panel.next')}</Button>
          </div>
        )}
      </div>
    </Dialog>
  )
}

/** Asked where the project does not say which language its texts are written in: nothing can be translated before */
function StateLanguage() {
  const { t } = useTranslation()
  const offered = useOfferedTextLanguage()
  const [lang, setLang] = useState<Lang>(offered)
  return (
    <div className="mt-2 rounded border border-chrome-border px-3 py-2 text-xs" data-testid="texts-unstated">
      <p className="text-chrome-secondary">{t('texts.panel.unstated')}</p>
      <div className="mt-1 flex flex-wrap items-center gap-1">
        {TEXT_LANGS.map((l) => (
          <button key={l} type="button" className={segmentClass(lang === l)} aria-pressed={lang === l} onClick={() => setLang(l)} data-testid={`texts-unstated-${l}`}>{t(`texts.print.${l}`)}</button>
        ))}
        <Button size="sm" onClick={() => { useProjectStore.getState().setTextLanguage(lang) }} data-testid="texts-unstated-state">{t('texts.field.stateLanguage')}</Button>
      </div>
    </div>
  )
}

/** The state of a text in words: how its two languages stand, and who wrote what no person read */
function stateWords(r: PanelRow, t: Translate, tx: Texts): string {
  if (!r.row.base && !r.row.pair) return t('texts.panel.state.unstated')
  const tag = (r.recordLang ?? 'en').toUpperCase(), base = (r.row.base ?? 'de').toUpperCase()
  const words = [r.row.pair && r.row.state === 'untranslated' ? t('texts.panel.state.untranslated', { tag: 'EN' }) : t(`texts.panel.state.${r.row.state}`, { tag, base })]
  // the word as said, with its translation beside it in the window's language (decision 0451)
  if (r.word) words.push(byWordSaid(r.word, t as never, 'text', tx.lang))
  else if (r.row.record?.unread) words.push(t(`texts.mark.unread_${r.row.record.unread}`))
  return words.join(' · ')
}

/** One text: where it is, its field, both languages, its state */
function Row({ r, writable, lockHint, t }: { r: PanelRow; writable: boolean; lockHint: string; t: Translate }) {
  const tx = useTexts()
  const [editing, setEditing] = useState<Lang | null>(null)
  const cell = 'border-b border-chrome-border/60 px-1.5 py-1'
  const kindWord = r.kind === 'entry' ? `${t('texts.panel.kind.entry')} ${r.id}` : r.kind === 'bundle' ? `${t('texts.panel.kind.bundle')} ${r.id}` : t(`texts.panel.kind.${r.kind}`)
  return (
    <div className="contents" role="row" data-testid="texts-row" data-file={r.file} data-kind={r.kind} data-id={r.id ?? ''} data-path={r.path} data-state={r.row.state}
      data-unread={r.row.record?.unread ?? ''} data-by-word={r.word ? 'true' : 'false'} data-writable={writable ? 'true' : 'false'}>
      <span role="cell" className={`${cell} min-w-0 break-words`} title={kindWord}>
        <span className="block text-chrome-muted">{kindWord}</span>
        {r.kind !== 'entry' && r.kind !== 'bundle' && <span className="block">{r.label}</span>}
      </span>
      <span role="cell" className={`${cell} text-chrome-muted`}>{fieldLabel(r, t, (p) => textLabel(p, t))}{r.row.quote ? ' “”' : ''}</span>
      {!r.row.base && !r.row.pair
        ? <span role="cell" className={`${cell} col-span-2 whitespace-pre-wrap break-words`} data-testid="texts-cell" data-lang="">{r.row.original}</span>
        : TEXT_LANGS.map((l) => (
          <span key={l} role="cell" className={`${cell} min-w-0`} data-testid="texts-cell" data-lang={l}>
            {editing === l
              ? <Editor r={r} lang={l} t={t} onDone={() => setEditing(null)} />
              : <LangText r={r} lang={l} t={t} editable={writable && editableIn(r, l)} lockHint={writable ? '' : lockHint} onEdit={() => setEditing(l)} />}
          </span>
        ))}
      <span role="cell" className={`${cell} min-w-0`} data-testid="texts-state">
        <span className="block break-words text-chrome-muted">{stateWords(r, t, tx)}</span>
        {r.confirmable && writable && (
          <button type="button" className="mt-0.5 rounded border border-white/15 px-1.5 py-0.5 text-white/80 hover:text-white" title={t('texts.mark.confirmTitle')}
            onClick={() => confirmOne(r)} data-testid="texts-confirm">{t('texts.mark.confirm')}</button>
        )}
      </span>
    </div>
  )
}

/** Whether a language of a text can be written here: a project's text in either; a name kept as two fields in either; an
 *  entry's translation, and its statement and reason in their own language (a quote stays as it was said) */
function editableIn(r: PanelRow, lang: Lang): boolean {
  if (r.file === 'project') return true
  if (lang === r.recordLang) return true
  return r.kind === 'entry' && (r.path === 'statement' || r.path === 'reason')
}

/** A text in one language, with its marks; a click opens it for writing where it may be written */
function LangText({ r, lang, t, editable, lockHint, onEdit }: { r: PanelRow; lang: Lang; t: Translate; editable: boolean; lockHint: string; onEdit: () => void }) {
  const tx = useTexts()
  let body
  if (r.row.pair) {
    // a name kept as two fields (a material, a hardware item): each language its own field, no state between them
    const own = r.row.texts[lang]
    body = own ? <span className="whitespace-pre-wrap break-words">{own}</span> : <Missing t={t} />
  } else {
    const s = shownText(r.kind as TextOwner, r.owner, r.path, lang, tx.textLanguage)
    body = s.own && s.text ? <ShownText shown={s} base={r.row.base} className="whitespace-pre-wrap break-words" /> : <Missing t={t} />
  }
  if (!editable) return <div title={lockHint || undefined} data-testid="texts-text">{body}</div>
  return (
    <button type="button" className="block w-full rounded px-0.5 text-left hover:bg-chrome-surface/60 focus-visible:outline focus-visible:outline-1 focus-visible:outline-action"
      title={t('texts.panel.editTitle', { tag: lang.toUpperCase() })} onClick={onEdit} data-testid="texts-text" data-editable="true">{body}</button>
  )
}

const Missing = ({ t }: { t: Translate }) => <span className="italic text-chrome-hint" data-testid="texts-missing">{t('texts.panel.missing')}</span>

/** The text of one language being written: committed on leaving the field or Ctrl+Enter, Esc puts it back */
function Editor({ r, lang, t, onDone }: { r: PanelRow; lang: Lang; t: Translate; onDone: () => void }) {
  const value = r.row.texts[lang] ?? ''
  return (
    <div onBlur={onDone}>
      <CommitTextArea autoFocus value={value} rows={Math.min(6, Math.max(2, Math.ceil(value.length / 50)))} aria-label={t('texts.panel.editTitle', { tag: lang.toUpperCase() })}
        className="w-full rounded border border-chrome-border bg-chrome-deep px-1 py-0.5 text-xs text-chrome-text" data-testid="texts-edit" data-lang={lang}
        onCommit={(text) => writeOne(r, lang, text)} />
    </div>
  )
}

/** Write one language of a text, as the person typed it: through the store or the entries' actions */
// design-lock-ok: called only for a text the workspace shown may change (projectWritable reads the lock), and the store refuses the rest
function writeOne(r: PanelRow, lang: Lang, text: string): void {
  const value = text.trim() ? text : null
  const store = useProjectStore.getState()
  if (r.file === 'project') {
    if (r.row.pair) {
      if (!value) return
      // a name kept as two fields, one per language (utils/texts TEXT_PAIRS)
      const field = TEXT_PAIRS[r.kind === 'material' ? 'material' : 'hardware'][0][lang]
      if (r.kind === 'material') store.updateCustomMaterial(r.id as string, { [field]: value })
      else store.updateCustomHardware(r.id as string, { [field]: value })
      return
    }
    const target = rowTarget(r)
    if (target) store.setTexts(target, lang, { [r.path]: value })
    return
  }
  if (lang === r.recordLang) { void writeInWindow((apply) => { apply('translateEntry', [entryTarget(r), lang, { [r.path]: value }]) }); return }
  if (r.path === 'statement' && !value) return
  void writeInWindow((apply) => { apply('updateEntry', [r.id, { [r.path]: value }]) })
}

/** "Read, says the same" for one text */
function confirmOne(r: PanelRow): void {
  if (r.file === 'project') {
    const target = rowTarget(r)
    if (target && r.recordLang) useProjectStore.getState().confirmTexts(target, r.recordLang, [r.path])
    return
  }
  if (r.recordLang) void writeInWindow((apply) => { apply('confirmTranslation', [entryTarget(r), r.recordLang, [r.path]]) })
}
