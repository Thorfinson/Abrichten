import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { useProjectStore } from '../../store/useProjectStore'
import { printHtml } from '../../utils/printHtml'
import {
  ATTENTION, FINDING_KINDS, SEVERITIES, filterFindings, findingCounts,
  type Finding, type FindingKind, type FindingState, type Severity
} from '../../utils/findings'
import { FINDING_STATES, boardsById, needsAttention, stateCounts } from '../../utils/findingStates'
import { groupFindings } from '../../utils/findingGroups'
import { oldNotes, type OldNote } from '../../utils/findingNotes'
import { findingsHtml } from '../../utils/findingsDocument'
import { releaseMarkOf } from '../../utils/releaseText'
import { printTextsOf } from '../../utils/textMarks'
import { recordingTexts, sayAgain, type SaidText } from '../../utils/cutListDocument'
import { outputT, useOutputLang } from '../manufacturing/outputWords'
import { FIELD_CLASS, CHECK_CLASS, CloseButton, segmentClass } from '../ui/Dialog'
import { findingsIn, useFindings } from './useFindings'
import { acceptFinding, designFindingsIn, useAcceptBlocked } from './designFindings'
import { StateDot } from '../panels/StepLines'
import { SeverityDot } from './FindingMarks'
import { FindingTree, type FindingTreeHandle, type TreeGroup } from './FindingTree'

type SeverityChoice = 'attention' | 'all' | Severity
/** Which findings by where the person stands with them: any, one state, or the notes an earlier version left in the file */
type StateChoice = 'any' | FindingState | 'earlier'

const NOTE_BTN = 'rounded px-1.5 py-0.5 text-meta text-chrome-muted hover:bg-chrome-hover hover:text-chrome-text'

/** A list of at most this many findings opens unfolded: it fits without its summary level */
const SHORT_LIST = 8

/**
 * The one list of findings (decision 0180), docked beside the model: every check's findings with their severity, their
 * parts, a short reason and the step they belong to. Calm by default: only what needs attention (info, such as the
 * draft mark, under "All"). Filters by check and severity, and to the selected part.
 *
 * It opens as a summary (decision 0334): one row per check with how many findings of each severity it has, the worst
 * check first, folded. A check unfolds to its findings, and to a row per part where a part has several of them
 * (utils/findingGroups); a filter that leaves one check unfolds it, and so does a list short enough to be read at once.
 * A check that is still being worked out says so in its row. Only what is unfolded is in the page (FindingTree).
 *
 * A finding is one line — its dot, its parts as chips, its sentence cut at the end of the second line (FindingRow). A
 * click on it shows its part in every view (the list stays open) and opens its row: the whole sentence and, in one
 * place, what can be done with the finding (FindingActions). A click on the opened row, or "Open", goes to the view of
 * its check. The list is a tree for the keyboard: ↑/↓ walk, →/← unfold and fold, Enter opens, Esc closes. A severity
 * is a dot, in a row, in a check's counts and in the filters; no sentence is painted in a state's colour (decision
 * 0323). The views of the checks stay as they are.
 *
 * Where the person stands with a finding (decision 0233): "Seen" marks one as looked at — it still counts, and the mark
 * is the window's, kept in no file —, "Accept …" asks for the reason and writes a decision into the entries file beside
 * the project file, which points at the finding (the first one makes that file); the finding then leaves what needs
 * attention and names its entry and the reason. An acceptance is taken back at its entry. A finding that changed since
 * it was accepted is open again and says so; one the checks no longer give needs no entry any more, and the design
 * module says that at the entry. Notes an earlier version kept in the project file are listed apart: an accepted one
 * can be turned into an entry, each can be taken away (decision 0234).
 */
export function FindingsPanel() {
  const { t, i18n } = useTranslation()
  const show = useUIStore((s) => s.showFindingsPanel)
  const presetPart = useUIStore((s) => s.findingsPart)
  const setShow = useUIStore((s) => s.setShowFindingsPanel)
  const selected = useUIStore((s) => s.selectedBoardIds)
  const project = useProjectStore((s) => s.project)
  const list = useFindings()
  // the print is an output: in the outputs' language, chosen in an output's frame, else the window's (spec 13)
  const printLang = useOutputLang()

  const [severity, setSeverity] = useState<SeverityChoice>('attention')
  const [state, setState] = useState<StateChoice>('any')
  const [kind, setKind] = useState<FindingKind | 'all'>('all')
  const [onlyPart, setOnlyPart] = useState(false)
  // only the findings whose check says they are unsure (decision 0216)
  const [onlyUnsure, setOnlyUnsure] = useState(false)
  const tree = useRef<FindingTreeHandle>(null)
  // why the window cannot accept a finding now (no project file held, entries it may not write, another workspace)
  const blocked = useAcceptBlocked()
  // opened for a part (from its card): only its findings, all severities
  useEffect(() => { if (show && presetPart) { setOnlyPart(true); setSeverity('all'); setState('any') } }, [show, presetPart])

  const partId = onlyPart ? (presetPart ?? selected[0] ?? null) : null
  const all = list?.findings ?? []
  const counts = useMemo(() => findingCounts(all), [all])
  const states = useMemo(() => stateCounts(all), [all])
  // the notes of an earlier version, against the list as it is
  const earlier = useMemo(() => (list ? oldNotes(list, project.findingNotes, boardsById(project)) : []), [list, project])
  useEffect(() => { if (state === 'earlier' && earlier.length === 0) setState('any') }, [state, earlier.length])
  const shown = useMemo(() => {
    if (state === 'earlier') return []
    const some = filterFindings(all, {
      kinds: kind === 'all' ? undefined : [kind],
      severities: severity === 'attention' ? ATTENTION : severity === 'all' ? undefined : [severity],
      states: state === 'any' ? undefined : [state],
      certainties: onlyUnsure ? ['unsure'] : undefined,
      partId
    })
    // what needs attention: not what the person accepted with a reason (it waits under "accepted")
    return severity === 'attention' && state === 'any' ? some.filter(needsAttention) : some
  }, [all, kind, severity, state, partId, onlyUnsure])
  const unsureCount = useMemo(() => all.filter((f) => f.certainty === 'unsure').length, [all])
  const kindsPresent = useMemo(() => FINDING_KINDS.filter((k) => all.some((f) => f.kind === k)), [all])
  // the list as its checks, worst first; a check not worked out yet has its row too, also without a finding
  const groups = useMemo((): TreeGroup[] => {
    if (!list || state === 'earlier') return []
    const pending = list.pending.filter((k) => kind === 'all' || k === kind)
    return groupFindings(shown, pending).map((g) => ({ ...g, id: g.kind, label: t(`findings.kind.${g.kind}`) }))
  }, [list, shown, state, kind, t])
  // one check left by the filters, or a list short enough to read at once: unfolded as it opens
  const unfolded = shown.length <= SHORT_LIST || groups.filter((g) => g.findings.length > 0).length === 1
  const groupOpen = useCallback(() => unfolded, [unfolded])
  const present = useCallback(() => all.map((f) => f.key), [all])

  if (!show) return null

  const print = (): void => {
    if (!list) return
    // with the project's release mark, as every workshop document (utils/findingsDocument): the export command's page,
    // in the outputs' language
    const lang = printLang
    const tr = outputT(lang)
    // what the filters of the checks show — check, severity, certainty, part — wherever the person stands with a
    // finding: one marked seen or accepted is printed like any other, so neither takes a finding off the page
    const printed = filterFindings(all, {
      kinds: kind === 'all' ? undefined : [kind],
      severities: severity === 'attention' ? ATTENTION : severity === 'all' ? undefined : [severity],
      certainties: onlyUnsure ? ['unsure'] : undefined,
      partId
    })
    // the same findings said as a print says the texts a person wrote (spec 13): the newer side of an older text with
    // its tag, "†" where no person read one; the entries' findings in the same language. Their keys are the window's
    // (no key reads a text), so the filters' findings are picked by key; each finding notes what it said, and the page
    // says again those of the findings it prints, so its head line counts what it printed and no more
    const rec = recordingTexts(printTextsOf(project, lang))
    const heard = { take: rec.take, by: new Map<string, SaidText[]>() }
    const inPrint = findingsIn(project, lang, tr, rec.say, list, { heard, design: designFindingsIn(lang, tr) }) ?? list
    const keys = new Set(printed.map((f) => f.key))
    const onPage = inPrint.findings.filter((f) => keys.has(f.key))
    const page = printTextsOf(project, lang)
    sayAgain(onPage.flatMap((f) => heard.by.get(f.key) ?? []), page)
    printHtml(findingsHtml(project, inPrint, onPage, { t: tr, lang, release: releaseMarkOf(project, tr, lang), tx: page }))
  }
  // what an acceptance says, without a value: the finding's own words are read from the list, live
  const statement = (f: Pick<Finding, 'kind'>): string => t('findings.accept.statement', { kind: t(`findings.kind.${f.kind}`) })
  // why a finding an earlier note was written on cannot be accepted at all, or now; null: it can
  const notAcceptable = (f: Finding): string | null => (f.kind === 'design' ? t('findings.accept.notForEntry') : f.byPlace ? t('findings.accept.byPlace') : blocked)
  // an accepted note of an earlier version becomes an entry, and then leaves the project file: one place for it
  const convert = (o: OldNote): void => {
    if (!o.finding || !o.note.reason) return
    void acceptFinding(o.finding.key, statement(o.finding), o.note.reason).then((ok) => { if (ok) useProjectStore.getState().setFindingNote(o.note.key, null) })
  }
  const attention = all.filter(needsAttention).length
  const chip = (c: SeverityChoice, label: string, n: number, sev?: Severity) => (
    <button key={c} type="button" onClick={() => { setSeverity(c); if (state === 'earlier') setState('any') }} aria-pressed={severity === c && state !== 'earlier'} data-testid={`findings-severity-${c}`}
      className={`${segmentClass(severity === c && state !== 'earlier')} inline-flex items-center gap-1 px-1.5! py-0.5! text-meta!`}>
      {/* the severity's dot, as a row and a check's counts have it; the words stay in the body colour */}
      {sev && <SeverityDot severity={sev} />}{label} <span className="font-mono tabular-nums">{n}</span>
    </button>
  )
  // a state shows every finding in it, whatever its severity
  const stateChip = (c: StateChoice, n: number) => (
    <button key={c} type="button" onClick={() => { const next = state === c ? 'any' : c; setState(next); if (next !== 'any') setSeverity('all') }}
      aria-pressed={state === c} data-testid={`findings-state-${c}`} className={`${segmentClass(state === c)} px-1.5! py-0.5! text-meta!`}>
      {c === 'earlier' ? t('findings.earlier.chip') : t(`findings.state.${c}`)} <span className="font-mono tabular-nums">{n}</span>
    </button>
  )
  const waiting = list?.waiting ?? []
  const total = state === 'earlier' ? earlier.length : shown.length

  return (
    <aside
      role="complementary"
      aria-label={t('findings.title')}
      data-testid="findings-panel"
      // it fills its pane of the right column, which gives it its width (components/layout/RightColumn, decision 0287)
      className="w-full flex-1 min-h-0 bg-chrome-bg text-chrome-text flex flex-col"
      onPointerDown={(e) => e.stopPropagation()}
      // Esc anywhere in the pane closes the list (a reason being typed takes its own Esc, components/findings/FindingActions)
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setShow(false) } }}
    >
      <div className="flex items-center gap-1.5 h-9 px-3 border-b border-chrome-border shrink-0">
        <h2 className="text-xs font-semibold flex-1">{t('findings.title')}</h2>
        <span className="text-meta text-chrome-muted tabular-nums" data-testid="findings-shown">{t('findings.shownOf', { shown: total, total: all.length })}</span>
        <button type="button" onClick={() => tree.current?.step(-1)} disabled={!shown.length} aria-label={t('findings.prev')} title={t('findings.prev')}
          className="w-6 h-6 rounded text-chrome-secondary hover:bg-chrome-hover disabled:opacity-30">‹</button>
        <button type="button" onClick={() => tree.current?.step(1)} disabled={!shown.length} aria-label={t('findings.next')} title={t('findings.next')}
          className="w-6 h-6 rounded text-chrome-secondary hover:bg-chrome-hover disabled:opacity-30">›</button>
        <CloseButton onClose={() => setShow(false)} size="sm" />
      </div>

      {/* Filters: severity (calm by default), where the person stands, check, part */}
      <div className="px-3 py-2 border-b border-chrome-border space-y-1.5 shrink-0">
        <div className="flex flex-wrap gap-1" role="group" aria-label={t('findings.severityLabel')}>
          {chip('attention', t('findings.attention'), attention)}
          {chip('all', t('findings.all'), all.length)}
          {SEVERITIES.filter((s) => counts[s] > 0).map((s) => chip(s, t(`findings.severity.${s}`), counts[s], s))}
        </div>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t('findings.stateLabel')} data-testid="findings-states">
          <span className="text-meta text-chrome-muted mr-0.5">{t('findings.stateLabel')}</span>
          {FINDING_STATES.map((s) => stateChip(s, states[s]))}
          {earlier.length > 0 && stateChip('earlier', earlier.length)}
          {(unsureCount > 0 || onlyUnsure) && (
            <button type="button" onClick={() => setOnlyUnsure(!onlyUnsure)} aria-pressed={onlyUnsure} title={t('findings.certainty.unsureTitle')} data-testid="findings-unsure"
              className={`${segmentClass(onlyUnsure)} px-1.5! py-0.5! text-meta! ml-auto`}>
              {t('findings.certainty.unsure')} <span className="font-mono tabular-nums">{unsureCount}</span>
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <select value={kind} onChange={(e) => setKind(e.target.value as FindingKind | 'all')} aria-label={t('findings.kindLabel')}
            className={`${FIELD_CLASS} flex-1 min-w-0`} data-testid="findings-kind">
            <option value="all">{t('findings.kindAll')}</option>
            {kindsPresent.map((k) => <option key={k} value={k}>{`${t(`findings.kind.${k}`)} (${all.filter((f) => f.kind === k).length})`}</option>)}
          </select>
          <label className="flex items-center gap-1 text-meta text-chrome-muted shrink-0">
            <input type="checkbox" className={CHECK_CLASS} checked={onlyPart} onChange={(e) => setOnlyPart(e.target.checked)}
              disabled={!presetPart && selected.length === 0} data-testid="findings-only-part" />
            {t('findings.onlyPart')}
          </label>
        </div>
      </div>

      {/* The findings by check, worst check first — or the notes an earlier version left in the project file */}
      <div className="flex-1 min-h-0 overflow-y-auto py-1" data-testid="findings-scroll">
        {!list && <p className="px-3 py-2 text-xs text-chrome-muted" data-testid="findings-computing">{t('findings.hudPending')}</p>}
        {/* nothing found is said only once every check of the list is worked out: until then its rows say what is not */}
        {list && state !== 'earlier' && shown.length === 0 && groups.length === 0 && <p className="px-3 py-2 text-xs text-chrome-muted" data-testid="findings-empty">{t('findings.empty')}</p>}
        {state === 'earlier' && (
          <ul data-testid="findings-earlier">
            <li className="px-3 py-1.5 text-meta text-chrome-muted flex items-start gap-2">
              <span className="flex-1">{t('findings.earlier.intro')}</span>
              <button type="button" className={NOTE_BTN} data-testid="findings-earlier-clear"
                onClick={() => { for (const o of earlier) useProjectStore.getState().setFindingNote(o.note.key, null) }}>{t('findings.note.removeAll')}</button>
            </li>
            {earlier.map((o) => {
              const n = o.note
              // an accepted note can become an entry while its finding is there; why not, where it cannot
              const turn = n.state === 'accepted' && o.finding && o.finding.state !== 'accepted'
              const why = turn ? notAcceptable(o.finding!) : null
              return (
                <li key={n.key} className="flex items-start gap-2 px-3 py-1.5 text-[11px]" data-testid="finding-earlier" data-state={n.state}
                  data-finding={o.finding ? (o.same ? 'same' : 'changed') : o.unknown ? 'unknown' : 'gone'}>
                  <span className="flex-1 min-w-0">
                    <span className="block section-label text-chrome-hint">
                      {t(`findings.kind.${n.kind}`)} · {t(`findings.state.${n.state}`)}
                    </span>
                    <span className="block text-chrome-secondary break-words">{o.finding?.text ?? n.text ?? n.key}</span>
                    {n.reason && <span className="block text-chrome-muted break-words">{t('findings.note.reason')}: {n.reason}</span>}
                    <span className="flex items-baseline gap-1.5 break-words text-chrome-muted">
                      {!(o.finding && o.same) && <StateDot state="unknown" className="shrink-0 -translate-y-px" />}
                      <span className="min-w-0">{t(o.finding ? (o.same ? 'findings.earlier.same' : 'findings.earlier.changed') : o.unknown ? 'findings.earlier.unknown' : 'findings.earlier.gone')}</span>
                    </span>
                  </span>
                  <span className="flex flex-col items-end gap-0.5 shrink-0">
                    {turn && <button type="button" className={`${NOTE_BTN} disabled:opacity-40`} disabled={!!why} title={why ?? t('findings.earlier.toEntryTitle')} onClick={() => convert(o)} data-testid="finding-earlier-to-entry">{t('findings.earlier.toEntry')}</button>}
                    <button type="button" className={NOTE_BTN} onClick={() => useProjectStore.getState().setFindingNote(n.key, null)} data-testid="finding-earlier-remove">{t('findings.note.remove')}</button>
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        {/* always there, also while the list is worked out anew after a change: what was unfolded stays unfolded */}
        <FindingTree ref={tree} label={t('findings.title')} groups={groups} groupOpen={groupOpen} partsOpen={unfolded} lines={2} hints present={present}
          testId="findings-list" groupTestId="findings-check" findingTestId="finding" onEscape={() => setShow(false)} />
      </div>

      <div className="px-3 py-2 border-t border-chrome-border space-y-1 shrink-0 text-meta text-chrome-hint">
        {list && list.absent.length > 0 && <p data-testid="findings-absent">{t('findings.absent', { kinds: list.absent.map((k) => t(`findings.kind.${k}`)).join(', ') })}</p>}
        {waiting.length > 0 && (
          <p className="flex items-baseline gap-1.5" data-testid="findings-waiting">
            <StateDot state="unknown" className="shrink-0 -translate-y-px" /><span>{t('findings.accept.waiting', { count: waiting.length })}</span>
          </p>
        )}
        <p>{t('findings.limits')}</p>
        <div className="flex justify-end">
          <button type="button" onClick={print} disabled={!list} className="rounded px-2 py-1 bg-chrome-surface text-chrome-text hover:bg-chrome-hover disabled:opacity-40">{t('findings.print')}</button>
        </div>
      </div>
    </aside>
  )
}
