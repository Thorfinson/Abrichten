import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, Button, CHECK_CLASS, FIELD_CLASS, segmentClass } from '../components/ui/Dialog'
import { useDesignLocked } from '../hooks/useDesignLocked'
import { useProjectStore } from '../store/useProjectStore'
import { useUIStore } from '../store/useUIStore'
import { DESIGN_FILTERS, NOT_OK_KINDS, filterEntries, type DesignFilter, type EntryReport } from './designChecks'
import { checkText, dayOf, doorText, linkTitle, linkValueText, problemText, reasonText, resultText, viaWord, type DesignWords } from './designText'
import { ENTRY_STATUSES, RELATION_KINDS, unconfirmedDoor, type DesignEntry, type DesignFile, type EntryStatus, type RelationKind } from './designModel'
import { NotOkMarks, StatusChip, notOkTone, resultTone, RESULT_SIGN, useDesignReport, useDesignWords } from './designUi'
import { STATE_CLASSES, knownClass } from '../utils/stateColors'
import { applyInWindow, notWritable } from './designSync'
import { useDesignStore } from './useDesignStore'
import { DesignEntryForm } from './DesignEntryForm'
import { AttachmentNotices, EntryAttachments, useAttachmentReport } from './DesignAttachments'
import type { AttachmentReport } from '../../../shared/bundle'
import { decisionsLogMarkdown } from './decisionsLog'
import { exportFile } from '../services/exportFile'
import { DECISIONS_LOG_FILE } from '../../../shared/designFile'
import { ExternalLink } from '../components/ai/ExternalLink'
import { printText } from '../utils/texts'
import { EntryQuote, EntryText, useEntryLangs } from './EntryText'
import { DesignTranslations } from './DesignTranslations'
import { ConfirmScriptEntries } from './ConfirmScriptEntries'
import { entryPrint, quotePrint } from './entryTexts'

/**
 * The entries panel (spec 06 item 4, spec 09): every entry with its status, statement, reason, wording and date, the
 * variants considered and rejected, where it comes from, what it points at in the model — values read live —
 * its relations, the result of its criterion per part, and why it is not OK yet. Filters: open (decided, not in
 * the model), to check, pointing at a missing id, not OK, proposed. Superseded entries come last, marked, and
 * are never used. A person writes entries here as the script does (the same actions, decision 0142): a new entry
 * (DesignEntryForm), its fields, the parts selected in the model and a step it is checked at, relations to other
 * entries, marking it checked against the model, its status, and confirming an entry a script entered (decision 0194:
 * every entry says through which door it came); superseding and bundles stay with the script
 * (scripts/edit-design.mjs). An entry lists the files it rests on, and a file is added to it here (DesignAttachments,
 * decision 0355). Read only in the assembly workspace, for a file with problems and for one of a newer
 * build. The footer exports the entries as the project's decisions log, a page to read (decisionsLog.ts, the builder
 * scripts/export-documents.mjs calls too; decision 0191), with or without who, when, source and wording.
 * Each entry is one line that opens to the rest; contradictions come first, and "not OK" can be filtered by its kind
 * (decision 0274).
 * A project without entries gets its first one here (decision 0362): the panel then says that there are none yet and
 * offers the form; writing the entry makes the entries file beside the project file. Without a project file it says
 * that the entries lie beside one.
 * Every text of an entry stands in the window's language, with the marks of the one rule (EntryText, decision 0423): the
 * other language's text with its tag where it has none, an older side, a translation no person has read; a quote as
 * said, its translation beside it. "Both languages" shows an entry's texts side by side, where a person writes the other
 * language and confirms what a script or the assistant translated (DesignTranslations).
 */
export function DesignPanel() {
  const show = useDesignStore((s) => s.showPanel)
  return show ? <DesignDialog /> : null
}

function DesignDialog() {
  const { t } = useTranslation()
  const s = useDesignStore()
  const report = useDesignReport()
  const words = useDesignWords()
  // the files the entries rest on, held against what lies in attachments/ (decision 0355)
  const attachments = useAttachmentReport()
  useDesignLocked()   // read only in the assembly workspace: re-render when it changes
  const close = (): void => s.setShowPanel(false)
  // no entries file yet: the first entry makes it (designSync applyInWindow), so the panel may write
  const first = s.status === 'none'
  const why = notWritable(first)
  // contradictions first, else in the file's order; superseded ones stay last
  const contradicts = (r: EntryReport): boolean => !r.superseded && r.notOk.includes('contradictory')
  const filtered = report ? filterEntries(report, s.filter) : []
  const list = [...filtered.filter(contradicts), ...filtered.filter((r) => !contradicts(r))]
  const counts: Partial<Record<DesignFilter, number>> = report
    ? Object.fromEntries([...DESIGN_FILTERS, ...NOT_OK_KINDS].map((f) => [f, filterEntries(report, f).length])) : {}
  // the kinds of "not OK" to filter by: those there are, and the one chosen
  const kinds = NOT_OK_KINDS.filter((k) => (counts[k] ?? 0) > 0 || s.filter === k)
  const notice = `text-xs ${STATE_CLASSES.warning.soft}`
  const focusRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => { focusRef.current?.scrollIntoView({ block: 'nearest' }) }, [s.focus])
  // the entries opened to their detail, kept while the panel is open (a filter, an edit, a write keep them open);
  // one opened from elsewhere (the card, a relation, a finding) opens
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set(s.focus ? [s.focus] : []))
  useEffect(() => { if (s.focus) setOpened((o) => (o.has(s.focus!) ? o : new Set([...o, s.focus!]))) }, [s.focus])
  const setOpen = (id: string, open: boolean): void => setOpened((o) => {
    if (o.has(id) === open) return o
    const next = new Set(o)
    if (open) next.add(id); else next.delete(id)
    return next
  })
  const heading = 'section-label text-chrome-hint mt-3 mb-1'
  // the form open: 'new' for a new entry, else the id of the entry whose fields are edited
  const [editing, setEditing] = useState<string | null>(null)
  const entries = s.design?.entries ?? []
  // the decisions log without who, when, source and wording: for one that may be published
  const [noProvenance, setNoProvenance] = useState(false)
  const exportLog = (): void => {
    if (!s.design) return
    void exportFile(decisionsLogMarkdown(s.design, words, { provenance: !noProvenance, name: s.name ?? '' }), DECISIONS_LOG_FILE, 'text/markdown')
  }

  return (
    // Esc closes the panel: the app's key handler closes only the modals of the UI store
    <div onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() } }}>
      <Dialog
        title={t('design.panel.title')}
        titleId="design-panel-title"
        onClose={close}
        size="lg"
        headerExtra={s.name ? <span className="text-xs text-chrome-muted truncate" data-testid="design-file">{t('design.panel.file', { name: s.name })}</span> : undefined}
        footer={<>
          <span className="mr-auto text-xs text-chrome-muted">{t('design.panel.count', { count: report?.entries.length ?? 0 })}</span>
          {s.design && s.status === 'loaded' && <>
            <label className="flex items-center gap-1 text-xs text-chrome-muted" title={t('design.log.noProvenanceTitle')}>
              <input type="checkbox" className={CHECK_CLASS} checked={noProvenance} onChange={(e) => setNoProvenance(e.target.checked)} data-testid="design-log-no-provenance" />
              {t('design.log.noProvenance')}
            </label>
            <Button onClick={exportLog} title={t('design.log.exportTitle')} data-testid="design-log-export">{t('design.log.export')}</Button>
          </>}
          <Button onClick={close}>{t('ui.close')}</Button>
        </>}
      >
        <p className="text-xs text-chrome-muted" data-testid="design-limits">{t('design.panel.limits')}</p>
        {/* no entries yet: the first one is written here and makes the entries file (decision 0362) */}
        {(first || s.status === 'off') && (
          <div className="mt-3" data-testid="design-first" data-status={s.status}>
            <p className="text-xs text-chrome-secondary">{first ? t('design.panel.noneYet', { name: s.name ?? '' }) : t('design.panel.noFile')}</p>
            {first && why && <p className={`mt-1 ${notice}`} data-testid="design-read-only">{t('design.panel.readOnly', { why })}</p>}
            {first && !why && (
              <div className="mt-2">
                {editing === 'new'
                  ? <DesignEntryForm entry={null} entries={[]} onDone={() => setEditing(null)} />
                  : <Button size="sm" variant="primary" onClick={() => setEditing('new')} title={t('design.action.newTitle')} data-testid="design-new">{t('design.action.first')}</Button>}
              </div>
            )}
          </div>
        )}
        {why && s.status === 'loaded' && <p className={`mt-1 ${notice}`} data-testid="design-read-only">{t('design.panel.readOnly', { why })}</p>}
        {s.status === 'unavailable' && <p className={`mt-2 ${notice}`} data-testid="design-unavailable">{t('design.panel.unavailable', { name: s.name ?? '', reason: s.reason ?? '' })}</p>}
        {s.status === 'invalid' && (
          <div className={`mt-2 ${notice}`} data-testid="design-problems">
            <p>{t('design.panel.problems', { name: s.name ?? '' })}</p>
            <ul className="mt-1 list-disc pl-5">
              {s.problems.map((p, i) => <li key={i} data-testid="design-problem">{problemText(p, words.t)}</li>)}
            </ul>
          </div>
        )}
        {s.unknown.length > 0 && <p className="mt-1 text-xs text-chrome-muted" data-testid="design-unknown">{t('design.panel.unknown', { fields: s.unknown.join(', ') })}</p>}
        {report?.otherProject && <p className={`mt-1 ${notice}`} data-testid="design-other-project">{t('design.panel.otherProject', { id: report.otherProject })}</p>}
        {report && <AttachmentNotices writable={!why} report={attachments} />}

        {report && (
          <div className="mt-3 flex flex-wrap gap-1" role="group" aria-label={t('design.panel.title')}>
            {DESIGN_FILTERS.map((f) => (
              <button key={f} type="button" aria-pressed={s.filter === f} title={t(`design.filterTitle.${f}`)}
                onClick={() => s.setFilter(f)} className={segmentClass(s.filter === f)} data-testid="design-filter" data-filter={f}>
                {t(`design.filter.${f}`)} <span className="font-mono text-chrome-muted">{counts[f]}</span>
              </button>
            ))}
            {/* "not OK" by its kind, each in its state's colour */}
            {kinds.length > 0 && <span className="mx-1 self-center text-chrome-hint" aria-hidden="true">·</span>}
            {kinds.map((k) => (
              <button key={k} type="button" aria-pressed={s.filter === k} title={t('design.filterKindTitle', { kind: t(`design.notOk.${k}`) })}
                onClick={() => s.setFilter(k)} className={segmentClass(s.filter === k)} data-testid="design-filter" data-filter={k}>
                <span className={notOkTone(k)}>{t(`design.notOk.${k}`)}</span> <span className="font-mono text-chrome-muted">{counts[k]}</span>
              </button>
            ))}
          </div>
        )}
        {report && !why && (
          <div className="mt-2">
            {editing === 'new'
              ? <DesignEntryForm entry={null} entries={entries} onDone={() => setEditing(null)} />
              : <Button size="sm" onClick={() => setEditing('new')} title={t('design.action.newTitle')} data-testid="design-new">{t('design.action.new')}</Button>}
          </div>
        )}
        {/* every entry the filter shows that a script entered, confirmed in one write (decision 0442) */}
        {report && !why && <ConfirmScriptEntries shown={list} />}
        {report && list.length === 0 && <p className="mt-3 text-xs text-chrome-muted">{t('design.panel.none')}</p>}
        <div className="mt-2">
          {list.map((r) => (
            <div key={r.entry.id} ref={r.entry.id === s.focus ? focusRef : undefined}>
              {editing === r.entry.id && !why
                ? <DesignEntryForm entry={r.entry} entries={entries} onDone={() => setEditing(null)} />
                : <EntryCard r={r} words={words} writable={!why} focused={r.entry.id === s.focus} entries={entries} attachments={attachments}
                    open={opened.has(r.entry.id)} onOpen={(open) => setOpen(r.entry.id, open)}
                    onFocus={(id) => s.setShowPanel(true, id)} onEdit={() => setEditing(r.entry.id)} />}
            </div>
          ))}
        </div>

        {(s.design?.bundles ?? []).length > 0 && (
          <>
            <div className={heading}>{t('design.panel.bundles')}</div>
            {s.design!.bundles!.map((b) => (
              <div key={b.id} className="text-xs" data-testid="design-bundle" data-id={b.id} data-released={b.released ? 'true' : 'false'}>
                <span className="font-mono text-chrome-muted">{b.id}</span> <EntryText holder={b} path="title" /> · {b.entries.join(', ')} ·{' '}
                <span className={b.released ? '' : STATE_CLASSES.warning.soft}>{b.released ? [t('design.panel.bundleReleased', { at: b.released.at ?? '—' }), viaWord(b.released, t)].filter(Boolean).join(', ') : t('design.panel.bundleOpen')}</span>
                <BothLanguages holder={b} target={{ bundle: b.id }} writable={!why} />
              </div>
            ))}
          </>
        )}
      </Dialog>
    </div>
  )
}

/** How sure a value the entry rests on is known, as every view shows it (decision 0218): assumed with care, open not known */
const knownTone = (known: NonNullable<DesignEntry['known']>): string => knownClass(known === 'open' ? 'open' : known === 'assumed' ? 'estimated' : 'known')

/** "Both languages": a button that opens an entry's or a bundle's texts side by side (DesignTranslations) */
function BothLanguages({ holder, target, writable }: { holder: DesignEntry | NonNullable<DesignFile['bundles']>[number]; target: string | { bundle: string }; writable: boolean }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" aria-pressed={open} onClick={() => setOpen((o) => !o)} title={t('texts.entries.panel.bothTitle')}
        className="ml-2 rounded border border-chrome-divider px-1 text-[11px] text-chrome-muted hover:text-chrome-text" data-testid="design-both-languages">
        DE · EN
      </button>
      {open && <DesignTranslations holder={holder} target={target} writable={writable} />}
    </>
  )
}

/** A sentence of the panel's words with an entry's text inside it, where the words put it ("Grund: …") */
function Worded({ text, children }: { text: string; children: ReactNode }) {
  const [before, after = ''] = text.split('\u0000')
  return <>{before}{children}{after}</>
}

/**
 * One entry: a line — id, kind, statement, status, the marks of what is not OK yet — that opens on a click to the rest
 * (decision 0274). Each reason it is not OK yet is said once, in the list of reasons in its kind's colour: that it came
 * in by a script and is not confirmed in the window is that list's line, with the button that confirms it; that it was
 * never checked against the model is said there and not again beside its date.
 */
function EntryCard({ r, words, writable, focused, entries, attachments, open, onOpen, onFocus, onEdit }: {
  r: EntryReport; words: DesignWords; writable: boolean; focused: boolean; entries: DesignEntry[]; attachments: AttachmentReport
  open: boolean; onOpen: (open: boolean) => void; onFocus: (id: string) => void; onEdit: () => void
}) {
  const t = words.t
  const e = r.entry
  const p = e.provenance
  const muted = r.superseded ? 'opacity-50' : ''
  const selected = useUIStore((st) => st.selectedBoardIds)
  const steps = useProjectStore((st) => st.project.assemblySteps) ?? []
  const [relating, setRelating] = useState<{ kind: Exclude<RelationKind, 'supersedes'>; to: string } | null>(null)
  const edit = writable && !r.superseded
  // every text in the window's language (decision 0423); in a sentence of the panel's words as a print says it
  const { lang, tl } = useEntryLangs()
  const said = (key: string): string => t(key, { reason: '\u0000' })
  const stepTitle = (st: (typeof steps)[number]): string => printText('step', st, 'title', lang, tl)
  // the parts selected in the model that the entry does not point at yet
  const toLink = selected.filter((id) => words.index.boards.has(id) && !(e.links ?? []).some((l) => l.kind === 'part' && l.id === id && !l.field))
  const linkSelection = async (): Promise<void> => {
    for (const id of toLink) if (!(await applyInWindow('link', [e.id, { kind: 'part', id }]))) return
  }
  // through which door it came; when that is a reason it is not OK yet, it is said in the list of reasons, once
  const doorReason = r.reasons.find((x) => x.code === 'viaScript' || x.code === 'viaAssistant')
  const doorIsReason = !!doorReason
  const reasons = r.reasons.filter((x) => x !== doorReason)
  const neverChecked = r.reasons.some((x) => x.code === 'neverChecked')
  const doorOpen = unconfirmedDoor(r.door) || r.door === 'unknown'
  const door = !r.superseded && (
    <span className={`inline-flex flex-wrap items-center gap-2 ${doorOpen ? notOkTone('uncertain') : 'text-chrome-muted'}`} data-testid="design-door" data-door={r.door}>
      <span>{doorText(r.door, e, t, lang)}</span>
      {/* accepted on a person's word, not read in the window (decision 0444): a person may still confirm it here */}
      {edit && (doorOpen || r.door === 'byWord') && (
        <Button size="sm" onClick={() => { void applyInWindow('confirmInWindow', [e.id]) }} title={t('design.action.confirmInWindowTitle')} data-testid="design-confirm-in-window">
          {t('design.action.confirmInWindow')}
        </Button>
      )}
    </span>
  )
  return (
    <details open={open} onToggle={(ev) => onOpen(ev.currentTarget.open)}
      className={`mb-1 rounded border text-xs ${focused ? 'border-action' : 'border-chrome-border'} ${muted}`}
      data-testid="design-entry" data-id={e.id} data-status={e.status} data-not-ok={r.notOk.join(' ')}
      data-open={r.open ? 'true' : 'false'} data-to-check={r.toCheck ? 'true' : 'false'} data-missing={r.missing ? 'true' : 'false'}>
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded px-2 py-1 outline-none hover:bg-chrome-surface/40 focus-visible:ring-2 focus-visible:ring-action [&::-webkit-details-marker]:hidden"
        data-testid="design-entry-row" title={entryPrint(e, 'statement', lang, tl)}>
        <span aria-hidden="true" className="w-2 shrink-0 text-chrome-hint">{open ? '▾' : '▸'}</span>
        <span className="shrink-0 font-mono text-chrome-muted">{e.id}</span>
        <span className="shrink-0 text-chrome-muted">{t(`design.kind.${e.kind}`)}</span>
        <EntryText holder={e} path="statement" className="min-w-0 flex-1 truncate font-semibold" testId="design-statement" />
        <StatusChip status={e.status} t={t} />
        <NotOkMarks kinds={r.notOk} t={t} />
      </summary>
      <div className="border-t border-chrome-border px-2 py-1.5" data-testid="design-entry-detail">
        {r.superseded && (
          <div className="text-chrome-muted" data-testid="design-superseded">
            {t('design.panel.superseded')} · {r.supersededBy.length ? t('design.panel.supersededBy', { ids: r.supersededBy.join(', ') }) : t('design.panel.supersededByNone')}
          </div>
        )}
        {entryPrint(e, 'reason', lang, tl) && <div className="mt-0.5 whitespace-pre-wrap text-chrome-secondary" data-testid="design-reason-why"><Worded text={said('design.panel.reason')}><EntryText holder={e} path="reason" /></Worded></div>}
        {/* text-ok: whether the entry has a wording; shown as said, with its translation beside it (EntryQuote) */}
        {e.wording && <div className="mt-0.5 whitespace-pre-wrap italic text-chrome-secondary" data-testid="design-wording">{t('design.panel.wording')}: <EntryQuote holder={e} path="wording" /></div>}
        <div className="mt-0.5 flex flex-wrap gap-x-3 text-chrome-muted">
          {e.date && <span>{t('design.panel.date', { date: e.date })}</span>}
          {e.known && <span className={knownTone(e.known)} data-testid="design-known" data-known={e.known}>{t('design.panel.known', { known: t(`design.known.${e.known}`) })}</span>}
          {p && (
            <span data-testid="design-provenance">
              {t('design.panel.provenance')}:{' '}
              {/* text-ok: whether a source is given; said as a quote (quotePrint) */}
              {[p.sourceKind ? t(`design.sourceKind.${p.sourceKind}`) : '', p.source ? t('design.panel.source', { source: quotePrint(e, 'provenance.source', lang, tl, t('texts.entries.quoteTranslation')) }) : '',
                p.by ? t('design.panel.by', { by: p.by }) : '', p.agent ? `(${t(`design.agent.${p.agent}`)})` : '', p.at ? t('design.panel.at', { at: p.at }) : '',
                viaWord(p, t), p.version ?? ''].filter(Boolean).join(' ')}
            </span>
          )}
          {/* "never checked" is one of its reasons, said below; checked, it says when */}
          {!r.superseded && e.checked && !neverChecked && <span>{[t('design.panel.checked', { at: e.checked.at ?? '—' }), viaWord(e.checked, t)].filter(Boolean).join(', ')}</span>}
          {(e.groups ?? []).length > 0 && <span data-testid="design-groups">{t('design.panel.groups')}: {e.groups!.map((g) => t(`design.group.${g}`)).join(', ')}</span>}
        </div>

        {!doorIsReason && door && <div className="mt-0.5">{door}</div>}
        {r.links.length > 0 && (
          <div className="mt-1">
            <span className="text-chrome-muted">{t('design.panel.points')}: </span>
            {r.links.map((l, i) => {
              const value = linkValueText(l.link, words)
              // what it points at is gone or has changed since: outdated, to look at
              const tone = !l.found.exists || l.changed.length ? notOkTone('outdated') : ''
              return (
                <span key={i} className={`mr-2 ${tone}`} data-testid="design-link" data-kind={l.link.kind} data-id={l.link.id} data-exists={l.found.exists ? 'true' : 'false'}>
                  {linkTitle(l.link, words)}{value ? ` · ${value}` : ''}
                  {edit && (
                    <button type="button" className="ml-0.5 text-chrome-muted hover:text-chrome-text" onClick={() => { void applyInWindow('unlink', [e.id, l.link.kind, l.link.id]) }}
                      aria-label={t('design.action.unlink', { object: linkTitle(l.link, words) })} title={t('design.action.unlink', { object: linkTitle(l.link, words) })} data-testid="design-unlink">✕</button>
                  )}
                  {i < r.links.length - 1 ? ';' : ''}
                </span>
              )
            })}
          </div>
        )}
        {(e.relations ?? []).length > 0 && (
          <div className="mt-0.5">
            <span className="text-chrome-muted">{t('design.panel.relations')}: </span>
            {e.relations!.map((rel, i) => (
              <span key={i} className="mr-2">
                <button type="button" onClick={() => onFocus(rel.to)} className="underline decoration-dotted hover:text-chrome-text" data-testid="design-relation" data-kind={rel.kind} data-to={rel.to}>
                  {t(`design.relation.${rel.kind}`)} {rel.to}
                </button>
                {edit && rel.kind !== 'supersedes' && (
                  <button type="button" className="ml-0.5 text-chrome-muted hover:text-chrome-text" onClick={() => { void applyInWindow('unrelate', [e.id, rel.kind, rel.to]) }}
                    aria-label={t('design.action.unrelate', { relation: t(`design.relation.${rel.kind}`), entry: rel.to })} data-testid="design-unrelate">✕</button>
                )}
              </span>
            ))}
          </div>
        )}
        {/* the result from the web it rests on (decision 0363): where it was read, when, and the passage — as text */}
        {e.web && (
          <div className="mt-1" data-testid="design-web">
            <span className="text-chrome-muted">{t('design.web.label')}: </span>
            {/* text-ok: whether the web source has a title; shown as a quote (EntryQuote) */}
            {e.web.title && <EntryQuote holder={e} path="web.title" className="mr-1.5 text-chrome-secondary" />}
            <ExternalLink href={e.web.url} />
            <span className="ml-1.5 text-chrome-muted" data-testid="design-web-read">{e.web.readAt ? t('design.web.readAt', { date: dayOf(e.web.readAt) }) : t('design.web.readAtUnknown')}</span>
            {/* text-ok: as above, its passage */}
            {e.web.passage && <div className="mt-0.5 whitespace-pre-wrap break-words border-l-2 border-chrome-divider pl-2 text-chrome-secondary" data-testid="design-web-passage"><EntryQuote holder={e} path="web.passage" /></div>}
          </div>
        )}
        {/* the files it rests on; a superseded entry keeps naming its own and takes no new one */}
        <EntryAttachments entry={e} writable={edit} report={attachments} />
        {e.check && (
          <div className="mt-0.5" data-testid="design-check">
            <span className="text-chrome-muted">{t('design.check.label')}: </span>{checkText(e.check, words)}
            {!r.superseded && r.results.map((p, i) => (
              <span key={i} className={`ml-2 ${resultTone(p.result)}`} data-testid="design-result" data-result={p.result} data-part={p.partId}>
                {RESULT_SIGN[p.result]} {resultText(p, words)}
              </span>
            ))}
          </div>
        )}
        {(e.variants ?? []).length > 0 && (
          <div className="mt-0.5">
            <span className="text-chrome-muted">{t('design.panel.variants')}: </span>
            {e.variants!.map((v, i) => (
              <span key={i} className="mr-2" data-testid="design-variant" data-rejected={v.rejected ? 'true' : 'false'}>
                {/* text-ok: whether a variant gives a reason; shown in the window's language (EntryText) */}
                <EntryText holder={e} path={`variants[${i}].text`} /> ({t(v.rejected ? 'design.panel.rejected' : 'design.panel.considered')}{v.reason ? <>; <Worded text={said('design.panel.reason')}><EntryText holder={e} path={`variants[${i}].reason`} /></Worded></> : ''})
              </span>
            ))}
          </div>
        )}
        {(reasons.length > 0 || doorIsReason) && (
          <ul className="mt-1 space-y-0.5" data-testid="design-reasons">
            {/* the worst first: a contradiction leads */}
            {[...reasons].sort((a, b) => NOT_OK_KINDS.indexOf(b.kind) - NOT_OK_KINDS.indexOf(a.kind)).map((x, i) => (
              <li key={i} className={notOkTone(x.kind)} data-testid="design-reason" data-kind={x.kind} data-code={x.code}>
                {t(`design.notOk.${x.kind}`)}: {reasonText(x, words)}
              </li>
            ))}
            {doorIsReason && (
              <li className={notOkTone('uncertain')} data-testid="design-reason" data-kind="uncertain" data-code={doorReason?.code}>
                {t('design.notOk.uncertain')}: {door}
              </li>
            )}
          </ul>
        )}
        {(e.history ?? []).length > 0 && (
          <div className="mt-0.5 text-chrome-muted">
            {t('design.panel.history')}:{' '}
            {/* text-ok: whether a record gives a reason; said in the window's language (entryPrint) */}
            {e.history!.map((h, i) => [t(`design.status.${h.status}`), h.at, h.by, h.agent ? `(${t(`design.agent.${h.agent}`)})` : '', viaWord(h, t), h.reason ? `– ${entryPrint(e, `history[${i}].reason`, lang, tl)}` : ''].filter(Boolean).join(' ')).join(' → ')}
          </div>
        )}
        {/* every text of the entry in both languages, side by side: the other one written and confirmed here; a
            superseded entry is read too, so its texts are translated as well */}
        <div className="mt-1 -ml-2"><BothLanguages holder={e} target={e.id} writable={writable} /></div>
        {edit && relating && (
          <div className="mt-1 flex flex-wrap items-center gap-2" data-testid="design-relate">
            <select className={FIELD_CLASS} value={relating.kind} onChange={(ev) => setRelating({ ...relating, kind: ev.target.value as typeof relating.kind })} aria-label={t('design.form.relationKind')} data-testid="design-relate-kind">
              {RELATION_KINDS.filter((k) => k !== 'supersedes').map((k) => <option key={k} value={k}>{t(`design.relation.${k}`)}</option>)}
            </select>
            <select className={FIELD_CLASS} value={relating.to} onChange={(ev) => setRelating({ ...relating, to: ev.target.value })} aria-label={t('design.form.relationTo')} data-testid="design-relate-to">
              <option value="">—</option>
              {entries.filter((x) => x.id !== e.id && x.status !== 'superseded').map((x) => <option key={x.id} value={x.id}>{`${x.id} ${entryPrint(x, 'statement', lang, tl)}`.slice(0, 60)}</option>)}
            </select>
            <Button size="sm" disabled={!relating.to} data-testid="design-relate-add"
              onClick={() => { void applyInWindow('relate', [e.id, relating.kind, relating.to]).then((ok) => { if (ok) setRelating(null) }) }}>{t('design.form.saveEdit')}</Button>
            <Button size="sm" variant="ghost" onClick={() => setRelating(null)}>{t('design.form.cancel')}</Button>
          </div>
        )}
        {edit && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={onEdit} data-testid="design-edit">{t('design.action.edit')}</Button>
            <Button size="sm" onClick={() => { void linkSelection() }} disabled={!toLink.length} title={t('design.action.linkSelectionTitle')} data-testid="design-link-selection">
              {t('design.action.linkSelection')}{toLink.length ? ` (${toLink.length})` : ''}
            </Button>
            {steps.length > 0 && (
              <select className={FIELD_CLASS} value="" aria-label={t('design.action.linkStep')} title={t('design.action.linkStep')} data-testid="design-link-step"
                onChange={(ev) => { if (ev.target.value) void applyInWindow('link', [e.id, { kind: 'step', id: ev.target.value }]) }}>
                <option value="">{t('design.action.linkStep')}</option>
                {steps.filter((st) => !(e.links ?? []).some((l) => l.kind === 'step' && l.id === st.id)).map((st) => <option key={st.id} value={st.id}>{`${steps.indexOf(st) + 1} · ${stepTitle(st)}`}</option>)}
              </select>
            )}
            {!relating && entries.length > 1 && <Button size="sm" onClick={() => setRelating({ kind: 'dependsOn', to: '' })} data-testid="design-relate-open">{t('design.action.relate')}</Button>}
            <Button size="sm" onClick={() => { void applyInWindow('confirm', [e.id]) }} title={t('design.action.confirmTitle')} data-testid="design-confirm">
              {t('design.action.confirm')}
            </Button>
            <label className="flex items-center gap-1 text-chrome-muted">
              {t('design.action.status')}
              <select
                value={e.status}
                onChange={(ev) => { void applyInWindow('setStatus', [e.id, ev.target.value as EntryStatus]) }}
                className={FIELD_CLASS}
                data-testid="design-set-status"
              >
                {ENTRY_STATUSES.filter((x) => x !== 'superseded').map((x) => <option key={x} value={x}>{t(`design.status.${x}`)}</option>)}
              </select>
            </label>
          </div>
        )}
      </div>
    </details>
  )
}
