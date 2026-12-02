import { useMemo, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useStatics } from '../../store/useCheckRuns'
import { SEVERITY_STATE, type Finding } from '../../utils/findings'
import { findingLine } from '../../utils/findingLine'
import { partRefs } from '../../utils/partRef'
import { useTexts } from '../../hooks/useTexts'
import { ratedText } from '../../utils/staticReason'
import { STATE_CLASSES } from '../../utils/stateColors'
import type { Translate } from '../../services/contactText'
import { PartRef, PartRefs } from '../ui/PartRef'
import { StateDot, leadClass } from '../panels/StepLines'
import { SeverityDot } from './FindingMarks'
import { FINDING_ACTION_CLASS, FindingActions } from './FindingActions'
import { openFindingDetail } from './findingJump'

/** The left inset of a row by its level in the tree: a group, what stands under it, a part's findings */
export const ROW_INSET = ['pl-3', 'pl-3', 'pl-6', 'pl-9'] as const

export interface FindingRowProps {
  finding: Finding
  /** The row's id in its tree, and its level there (1: it stands in no group) */
  rowId: string
  level: number
  /** The list is on this row: it shows the whole sentence and what can be done with the finding */
  opened: boolean
  /** The part the row above names already (a part with several findings): the line does not name it again */
  under?: string
  /** How many lines the sentence takes before it is cut at its end */
  lines: 1 | 2
  /** The line says the finding's step and that its check is unsure of it (the list of findings, decision 0216); a
   *  narrower place keeps its line for the sentence and says both in the opened row */
  hints?: boolean
  /** The line says the finding's check: where no group above it does (the properties card) */
  showCheck?: boolean
  testId: string
  /** The keys of every finding the list holds now (the window's seen marks drop the others) */
  present?: () => string[]
  /** A click on the row's line: the list goes onto it and shows its part; on the row it is on, the view of its check */
  onPick: () => void
}

/**
 * Why a part is rated as it is, in one line (utils/staticReason, decision 0317): for the statics' finding about a part
 * rated warning or critical, from the window's one run of the statics. Nothing while that run is not the model's.
 */
function RatedWhy({ boardId }: { boardId: string }) {
  const { t, i18n } = useTranslation()
  const statics = useStatics()
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const tx = useTexts()
  const r = statics.fresh ? statics.result?.results.get(boardId) : undefined
  const why = r ? ratedText(r, t as unknown as Translate, i18n.language === 'en' ? 'en' : 'de', (id) => partRefs(assemblies, tx).get(id)?.title ?? id) : null
  return why ? <p className="break-words text-chrome-muted" data-testid="finding-why">{why}</p> : null
}

/**
 * A finding as one line (decision 0334), the same in the list of findings, in the manufacturing workspace's column and
 * in the properties card: the dot of its severity, its parts as chips (components/ui/PartRef: the number, the full
 * name on hover, a click shows the part) and its sentence, cut at the end of the line — of the second line in the list
 * of findings and in the card, which are narrow. The sentence is the check's own, with the parts it names as chips (utils/findingLine); the whole of it
 * is the row's tooltip.
 *
 * The row is the control. A click shows the finding's part in the model and opens the row: the whole sentence in the
 * check's words, why a part is rated as it is, every part, the entry that accepts it — and, in one place, what can be
 * done with it (FindingActions). A click on the opened row, or Enter, goes to the view of its check; a row that is not
 * opened shows "Open" while the pointer or the keyboard is on it. No state paints a sentence: the severity is the dot,
 * and its word in the opened row (decision 0323).
 */
export function FindingRow({ finding: f, rowId, level, opened, under, lines, hints = false, showCheck = false, testId, present, onPick }: FindingRowProps) {
  const { t } = useTranslation()
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const tx = useTexts()
  const st = f.state ?? 'open'
  const line = useMemo(() => {
    const refs = partRefs(assemblies, tx)
    return findingLine(f, (id) => { const r = refs.get(id); return r ? { title: r.title, label: r.label } : undefined }, { under })
  }, [f, assemblies, tx, under])
  // the parts of the finding the line shows no chip for (more than three, or names written as numbers): the opened
  // row lists every part then
  const parts = useMemo(() => {
    const all = [...new Set(f.partIds)]
    const chips = new Set([...line.lead, ...line.segments.flatMap((s) => (typeof s === 'string' ? [] : [s.part])), ...(under ? [under] : [])])
    return all.some((id) => !chips.has(id)) ? all : []
  }, [f.partIds, line, under])
  // what the line says before the sentence, in the hint grey: its check where no group names it, where the person
  // stands with it, that it changed since an entry accepted it — and, in the list of findings (`hints`), its step and
  // that its check is unsure of it (decision 0216). A narrower place says those two in the opened row.
  const words = [
    ...(showCheck ? [<span key="check">{t(`findings.kind.${f.kind}`)}</span>] : []),
    ...(hints && f.step !== undefined ? [<span key="step">{t('findings.step', { n: f.step + 1 })}</span>] : []),
    ...(hints && f.certainty === 'unsure' ? [<span key="unsure" title={t('findings.certainty.unsureTitle')} data-testid="finding-certainty">{t('findings.certainty.unsure')}</span>] : []),
    ...(st !== 'open' ? [<span key="state" data-testid="finding-state">{t(`findings.state.${st}`)}</span>] : []),
    ...(f.changed ? [<span key="changed" data-testid="finding-changed-mark">{t('findings.accept.changedMark', { entry: f.changed.entryId })}</span>] : [])
  ]
  const meta = words.length > 0 && <span className="text-chrome-muted" data-testid="finding-meta">{words.flatMap((w, i) => (i ? [' · ', w] : [w]))} · </span>
  // the row takes the click; a chip or a button in it keeps its own
  const click = (e: MouseEvent): void => { if (!(e.target as HTMLElement).closest('button, input, a')) onPick() }
  const state = SEVERITY_STATE[f.severity]
  return (
    <li role="treeitem" aria-level={level} aria-current={opened || undefined} data-row-id={rowId} data-row-type="finding" data-opened={opened || undefined}
      data-finding-key={f.key} data-testid={testId} data-kind={f.kind} data-severity={f.severity} data-certainty={f.certainty} data-state={st}
      className={`group ${ROW_INSET[level] ?? 'pl-9'} pr-3 py-1 text-meta leading-4 border-l-2 outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-action ${
        opened ? `bg-chrome-surface ${STATE_CLASSES[state].border}` : 'border-transparent hover:bg-chrome-surface/60'} ${st === 'accepted' ? 'opacity-70' : ''}`}>
      <div className="relative flex cursor-pointer items-start gap-1.5" data-row-main onClick={click}>
        <SeverityDot severity={f.severity} accepted={st === 'accepted'} className="mt-[5px]" />
        <span className={`min-w-0 flex-1 text-chrome-secondary ${lines === 1 ? 'truncate' : 'line-clamp-2 break-words'}`} title={f.text} data-testid="finding-line">
          {line.lead.map((id) => <span key={id}><PartRef id={id} />{' '}</span>)}
          {line.more > 0 && <span className="font-mono text-chrome-muted" title={t('partRef.more', { count: line.more })}>+{line.more} </span>}
          {meta}
          {line.segments.map((s, i) => (typeof s === 'string' ? <span key={i}>{s}</span> : <PartRef key={i} id={s.part} />))}
        </span>
        {/* one small "Open" per row at most: while the pointer or the keyboard is on a row that is not opened */}
        {!opened && (
          <button type="button" onClick={() => openFindingDetail(f)} data-testid="finding-open" data-row-open title={t(`findings.detail.${f.detail.view}`)}
            className={`${FINDING_ACTION_CLASS} absolute right-0 -top-1 border border-chrome-border bg-chrome-surface! opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-visible:opacity-100 group-focus-visible:pointer-events-auto`}>
            {t('findings.toDetail')}
          </button>
        )}
      </div>
      {opened && (
        <div className="mt-1 ml-3 space-y-1" data-row-detail>
          <p className="section-label text-chrome-hint">
            <span className={leadClass(f.severity === 'info' ? undefined : f.severity)}>{t(`findings.severity.${f.severity}`)}</span>
            {' · '}{t(`findings.kind.${f.kind}`)}{f.step !== undefined ? ` · ${t('findings.step', { n: f.step + 1 })}` : ''}
            {f.certainty === 'unsure' ? ` · ${t('findings.certainty.unsure')}` : ''}{st !== 'open' ? ` · ${t(`findings.state.${st}`)}` : ''}
          </p>
          {/* the whole sentence, in the words of its check */}
          <p className="break-words text-chrome-secondary" data-testid="finding-text">{f.text}</p>
          {f.detail.view === 'statics' && f.key === `statics:${f.detail.boardId}` && <RatedWhy boardId={f.detail.boardId} />}
          {parts.length > 0 && <p data-testid="finding-parts"><PartRefs ids={parts} /></p>}
          {/* the entry that accepts it with its reason, or accepted it before it changed */}
          {f.acceptance && (
            <p className="break-words text-chrome-muted" data-testid="finding-reason" data-entry={f.acceptance.entryId}>
              <span className="font-mono">{f.acceptance.entryId}</span> · {t('findings.note.reason')}: {f.acceptance.reason}
            </p>
          )}
          {f.changed && (
            <p className="flex items-baseline gap-1.5 break-words text-chrome-secondary" data-testid="finding-changed" data-entry={f.changed.entryId}>
              <StateDot state="warning" className="shrink-0 -translate-y-px" />
              <span className="min-w-0">{t('findings.accept.changed', { entry: f.changed.entryId })} · {t('findings.note.reason')}: {f.changed.reason}</span>
            </p>
          )}
          <FindingActions finding={f} present={present} />
        </div>
      )}
    </li>
  )
}
