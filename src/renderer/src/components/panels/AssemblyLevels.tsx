import { useMemo, useState } from 'react'
import { SECTION_LABEL_CLASS, buttonClass } from '../ui/Dialog'
import { useTranslation } from 'react-i18next'
import { useUIStore, type AssemblyFocus } from '../../store/useUIStore'
import type { StepResults } from '../../utils/findings'
import { COMPUTING_DOT } from '../overlays/hudLight'
import type { Project } from '../../types/furniture'
import { fastenerLines, type AssemblyPlan } from '../../utils/assemblySteps'
import { stepChecks, type BuildState, type StepChecks } from '../../utils/buildStates'
import { buildStateLines, checkLines, fastenerLabel, goesInBeforeLine, holdPoint, insertionProblemLines, insertionWayLines, keyDimensionStepLines, lineSummary, needSupportLine, partsMark, reachLines, stepLine, type LineState, type StepLine, type Translate } from '../../utils/assemblyInstructions'
import { fastenersOfPart, jointsOfLine, overviewCounts, overviewSteps, partsOfLine, stepFacts, OVERVIEW_FILTERS, type OverviewFilter, type StepMarkLevel } from '../../utils/assemblyLevels'
import { tipsFor, type WorkshopTip } from '../../utils/workshopTips'
import { renderStepPicture } from '../../utils/assemblySnapshots'
import { collectDrillings } from '../../utils/drillings'
import { currentRowSettings } from '../../utils/drillingRows'
import { drillingNoteText } from '../../utils/drillingText'
import type { PartInsertion } from '../../utils/insertionPaths'
import type { ReachProblem } from '../../utils/drillingReach'
import type { KeyDimCheck } from '../../utils/keyDims'
import { cuttingDims } from '../../utils/cuttingDims'
import { formatNumber } from '../../utils/units'
import { STATE_CLASSES } from '../../utils/stateColors'
import { WorkshopTips } from './WorkshopTips'
import { StepName } from './AssemblyWorkspace'
import { LineBody, StateDot, StateMark, StepLineList, leadClass } from './StepLines'

/*
 * The three levels of the assembly workspace's step panel (decision 0183): the overview — the plan's summary as chips
 * that filter, and the steps the chosen one matches (level 1, decision 0324), the step itself (level 2, in AssemblyModePanel), and the hand move — one part or one line of fasteners of
 * the step with its picture, its check and the workshop tips that belong to it (level 3). A step that cannot be undone
 * gets a hold point with more help on level 2 (HoldPoint). Everything here is read from the checks the step panel shows.
 */

/** The label of a section of the step panel, one for its levels and the step's picture view: the one label (decision 0297) */
export const LABEL = SECTION_LABEL_CLASS
/** A button of the step panel: the shared button, compact */
export const BTN = buttonClass('secondary', 'xs')

/** Breadcrumbs of the levels, on one line: Overview › Step › the hand move. The step's number stands in the step's
 *  heading (level 2); the crumb says it only where that heading is not shown, beside a hand move (decision 0324). The
 *  hand move gives way with "…", the levels before it never. */
export function LevelCrumbs({ index, total, grip }: { index: number; total: number; grip?: string }) {
  const { t } = useTranslation()
  const level = useUIStore((s) => s.assemblyLevel)
  const setLevel = useUIStore((s) => s.setAssemblyLevel)
  const crumb = (on: boolean) => `hover:text-white ${on ? 'text-white font-semibold' : 'text-white/50'}`
  return (
    <nav aria-label={t('montage.level.label')} className="flex items-center gap-1 text-meta min-w-0 whitespace-nowrap" data-testid="assembly-levels" data-level={level}>
      <button type="button" className={`shrink-0 ${crumb(level === 1)}`} onClick={() => setLevel(1)} data-testid="assembly-level-1">{t('montage.level.overview')}</button>
      {total > 0 && <>
        <span className="text-chrome-hint">›</span>
        <button type="button" className={`shrink-0 ${crumb(level === 2)}`} onClick={() => setLevel(2)} data-testid="assembly-level-2">{level === 3 ? t('montage.level.step', { n: index + 1 }) : t('montage.level.stepWord')}</button>
      </>}
      {level === 3 && grip && <>
        <span className="text-chrome-hint">›</span>
        <span className="text-white font-semibold truncate min-w-0" title={grip} data-testid="assembly-level-3">{grip}</span>
      </>}
    </nav>
  )
}

/**
 * Level 1, the overview (decision 0324): what the step list beside it does not answer. The plan's summary is a row of
 * chips that filter — the steps with a part or fastener that does not work, with a temporary support, for two people,
 * that cannot be undone, and all — and below them only the steps the chosen chip matches, each with what it is about in
 * one line: the lead of the step's own line and its parts as chips. It starts on what needs attention. A count that is
 * still being worked out says so and is never 0 (the marks come from the checks of every step, worked out in the
 * background). A click on a step shows it.
 */
export function AssemblyOverview({ project, plan, marks, checks, index }: {
  project: Project; plan: AssemblyPlan; marks: StepMarkLevel[][] | null
  /** The checks of every step (utils/findings StepResults, from services/checkJobs) of the model as it is; null while they are worked out */
  checks: StepResults | null; index: number
}) {
  const { t, i18n } = useTranslation()
  const tr = t as unknown as Translate
  const lang = i18n.language as 'de' | 'en'
  const setStep = useUIStore((s) => s.setAssemblyStep)
  const setLevel = useUIStore((s) => s.setAssemblyLevel)
  const filter = useUIStore((s) => s.assemblyOverview)
  const setFilter = useUIStore((s) => s.setAssemblyOverview)
  const lists = useMemo(() => plan.steps.map((s) => stepChecks(project, plan, s.index)), [project, plan])
  const facts = useMemo(() => plan.steps.map((s, i) => stepFacts(lists[i], fastenerLines(s.joints), s.boards.length)), [plan, lists])
  const counts = overviewCounts(facts, marks)
  const matched = overviewSteps(filter, facts, marks)
  /** What a filter marks its chip with, where it counts something that asks for attention */
  const dot: Partial<Record<OverviewFilter, LineState>> = { attention: 'critical', support: 'warning' }
  /** What the chosen filter is about at a step, in one line each: the lead of the step's own line and its parts */
  const about = (i: number): StepLine[] => {
    switch (filter) {
      case 'attention': return checks ? [...insertionProblemLines(checks.insertion, i, tr), ...reachLines(checks.reach.filter((r) => !r.sameStep), i, tr)].map((l) => lineSummary(l, t('montage.reachTitle'))) : []
      case 'support': return checks?.states[i] ? buildStateLines(checks.states[i], tr).filter((l) => l.kind === 'needSupport' || l.kind === 'pathBroken' || l.kind === 'tips').map((l) => lineSummary(l)) : []
      case 'twoPeople': return checkLines(lists[i], tr, lang).filter((l) => l.kind === 'crew')
      case 'holdPoint': return [stepLine('hold', undefined, undefined, (holdPoint(lists[i], tr)?.reasons ?? []).map((r) => t(`montage.level.reason.${r}`)).join(' · '))]
      case 'all': return []
    }
  }
  return (
    <div className="space-y-2" data-testid="assembly-overview" data-filter={filter}>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t('montage.level.filterLabel')} data-testid="assembly-overview-summary">
        {OVERVIEW_FILTERS.map((f) => {
          const n = counts[f]
          const on = f === filter
          return (
            <button key={f} type="button" aria-pressed={on} onClick={() => setFilter(f)} title={t(`montage.level.filterTitle.${f}`)}
              className={`inline-flex items-center gap-1 h-6 px-2 rounded-full border text-meta whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-action ${
                on ? 'border-ws-assembly bg-ws-assembly/25 text-chrome-text' : 'border-chrome-border text-chrome-secondary hover:text-chrome-text hover:bg-white/5'}`}
              data-testid="assembly-overview-filter" data-filter={f} data-count={n ?? undefined} data-computing={n === null || undefined}>
              {n !== null && n > 0 && dot[f] && <StateDot state={dot[f]!} />}
              {/* a count still being worked out says so: never 0 */}
              {n === null
                ? <span className={COMPUTING_DOT} title={t('montage.marksComputing')} aria-label={t('montage.marksComputing')}>…</span>
                : <span className="font-mono tabular-nums">{n}</span>}
              {t(`montage.level.filter.${f}`)}
            </button>
          )
        })}
      </div>
      {matched === null ? (
        <p className={`text-meta text-chrome-muted ${COMPUTING_DOT}`} data-testid="assembly-overview-computing">{t('montage.marksComputing')}</p>
      ) : matched.length === 0 ? (
        <p className="text-meta text-chrome-muted" data-testid="assembly-overview-none">{t(`montage.level.none.${filter}`)}</p>
      ) : (
        <ol className="space-y-0.5" data-testid="assembly-overview-steps">
          {matched.map((i) => {
            const s = plan.steps[i]
            const m = marks?.[i] ?? []
            const lines = about(i)
            return (
              <li key={s.step.id} className={`rounded ${i === index ? 'bg-ws-assembly/20' : ''}`}>
                <button type="button" onClick={() => { setStep(i); setLevel(2) }} data-testid="assembly-overview-step" data-step={i} aria-current={i === index ? 'step' : undefined}
                  className="w-full flex items-center gap-1.5 px-2 py-1 rounded text-left text-meta hover:bg-white/5">
                  <span className="w-5 h-5 shrink-0 rounded-full bg-white/10 grid place-items-center font-mono text-meta">{i + 1}</span>
                  <StepName title={s.step.title} className="flex-1" />
                  {/* every step: its marks, as the step list has them */}
                  {filter === 'all' && m.map((x) => (
                    <StateMark key={x.kind} state={x.severity} mark={x.kind}
                      title={t(x.kind === 'support' ? 'montage.markSupport' : x.kind === 'reach' ? 'montage.markReach' : 'montage.markInsert')}>!</StateMark>
                  ))}
                  {filter === 'all' && facts[i].holdPoint && <StateMark state="warning" mark="glue" title={t('montage.level.glueMark')}>↯</StateMark>}
                  {filter === 'all' && facts[i].twoPeople && <span className="shrink-0 font-mono text-meta leading-4 px-1 rounded bg-ws-assembly/30" title={t('montage.twoPeopleMark')}>2×</span>}
                </button>
                {filter === 'all'
                  ? <div className="pl-9 pr-2 pb-1 text-meta text-chrome-muted">{t('montage.level.partsCount', { count: facts[i].parts })} · {t('montage.level.fastenersCount', { count: facts[i].fasteners })}</div>
                  : <StepLineList lines={lines} className="pl-5 pr-2 pb-1" testId="assembly-overview-about" />}
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

/** The hold point of a step that cannot be undone (it glues, sets a slab of stone or glass, or installs a part cut to
 *  measure): why, what to do before, who, what to check, what if it does not fit — the lines of the print
 *  (utils/assemblyInstructions holdPoint), with the workshop tips that belong to the step (`tips`). Its box keeps its
 *  rule; its title is the warning's lead, its sentences the body colour, its parts chips (decisions 0322, 0323). */
export function HoldPoint({ checks, tips }: { checks: StepChecks; tips: readonly WorkshopTip[] }) {
  const { t } = useTranslation()
  const hold = holdPoint(checks, t as unknown as Translate)
  if (!hold) return null
  return (
    <section className={`rounded border p-2 space-y-1.5 ${STATE_CLASSES.warning.border} ${STATE_CLASSES.warning.bg}`} data-testid="assembly-hold-point" data-reasons={hold.reasons.join(' ')}>
      <h3 className={`text-meta ${leadClass('warning')}`}>{hold.title}</h3>
      {hold.intro.map((x, i) => <p key={i} className="text-meta text-chrome-secondary"><LineBody line={x} /></p>)}
      <StepLineList lines={hold.items} box />
      <WorkshopTips tips={tips} tier="hint" testId="assembly-hold-tips" />
    </section>
  )
}

/** Level 3: one part or one line of fasteners of the step — what it is, its picture, its check, its tips */
export function AssemblyHandgrip({ project, plan, index, focus, state, insertion, reach, keyChecks, labelOf }: {
  project: Project; plan: AssemblyPlan; index: number; focus: AssemblyFocus; state: BuildState | null
  insertion: PartInsertion[]; reach: ReachProblem[]; keyChecks: KeyDimCheck[]; labelOf: (id: string) => string
}) {
  const { t, i18n } = useTranslation()
  const tr = t as unknown as Translate
  const lang = i18n.language as 'de' | 'en'
  const step = plan.steps[index]
  const [picture, setPicture] = useState<{ key: string; src: string | null } | null>(null)
  const lines = step ? fastenerLines(step.joints) : []
  const line = focus.kind === 'fastener' ? lines[focus.index] : undefined
  const joints = useMemo(() => (step && line ? jointsOfLine(step.joints, line) : []), [step, line])
  // what is not drilled for these joints, from the one drilling list (utils/drillings), with the rows of the drilling panel
  const notes = useMemo(() => {
    if (!joints.length) return []
    const ids = new Set(joints.map((j) => j.id))
    return collectDrillings(project, currentRowSettings()).notes.filter((n) => n.jointId && ids.has(n.jointId))
  }, [project, joints])
  if (!step) return null
  const board = focus.kind === 'part' ? step.boards.find((p) => p.board.id === focus.id)?.board : undefined
  if (!board && !line) return null

  const ids = board ? [board.id] : partsOfLine(step, step.joints, line!)
  const key = `${index}|${ids.join(',')}|${project.updatedAt}|${JSON.stringify(step.step.view ?? null)}`
  const checks: StepLine[] = []
  if (board) {
    const own = insertion.filter((p) => p.id === board.id)
    checks.push(...insertionProblemLines(own, index, tr))
    // its place in the order within the step, and the way it comes in: the arrow of its picture
    checks.push(...own.flatMap((p) => { const l = p.step === index ? goesInBeforeLine(p, tr) : null; return l ? [l] : [] }))
    checks.push(...insertionWayLines(own, index, tr))
    const support = state?.needSupport.find((n) => n.id === board.id)
    if (support) checks.push(needSupportLine([board.id], support.until, tr))
    const two = stepChecks(project, plan, index, state ?? undefined)
    if (two.twoPeople?.id === board.id) checks.push(checkLines({ ...two, items: [], weightUnknown: [] }, tr, lang)[0])
    checks.push(...keyDimensionStepLines(keyChecks.filter((c) => c.dim.a.boardId === board.id || c.dim.b.boardId === board.id), step.step.id, tr, lang))
    checks.push(...reachLines(reach.filter((x) => x.throughId === board.id), index, tr))
  } else {
    const jointIds = new Set(joints.map((j) => j.id))
    checks.push(...reachLines(reach.filter((x) => jointIds.has(x.jointId) && (line!.kind !== 'fastener' || x.fastenerType === line!.type)), index, tr))
    // what the drilling list does not drill for these joints: its part as a chip, the reason in the list's words
    for (const n of notes) checks.push(stepLine(undefined, 'warning', undefined, t('montage.grip.notDrilled', { line: `${partsMark([n.boardId])}: ${drillingNoteText(n, tr, lang, (id) => partsMark([id]))}` })))
  }
  const glued = line?.kind === 'joint' && ['glued', 'dowel', 'biscuit', 'dovetail', 'lap'].includes(line.jointType)
  const tips = board
    ? tipsFor({ roles: [board.role], fasteners: fastenersOfPart(step.joints, board) })
    : tipsFor({ fasteners: line!.kind === 'fastener' ? [line!.type] : [], traits: glued ? ['glue'] : [] })
  const dims = board ? (() => { const d = cuttingDims(board); return [d.length, d.width, d.thickness].map((v) => formatNumber(v, project.displayUnit, lang)).join(' × ') })() : ''

  return (
    <div className="space-y-3" data-testid="assembly-handgrip" data-kind={focus.kind}>
      <section>
        <h3 className={`${LABEL} mb-1`}>{board ? t('montage.grip.part') : t('montage.grip.fastener')}</h3>
        {board
          ? <p className="text-[11px]"><span className="font-mono text-white/70">{labelOf(board.id)}</span> <span className="text-chrome-hint font-mono">{dims}</span></p>
          : <p className="text-[11px]"><span className="font-mono font-bold">{line!.qty} ×</span> {fastenerLabel(line!, tr, lang)}{line!.note ? <span className="text-chrome-hint">, {line!.note}</span> : null}</p>}
        {!board && <p className="text-meta text-white/60" data-testid="assembly-handgrip-joins">{t('montage.grip.joins', { parts: ids.map(labelOf).join(', ') })}</p>}
      </section>
      <section>
        <h3 className={`${LABEL} mb-1`}>{t('montage.grip.picture')}</h3>
        <button type="button" className={BTN} onClick={() => setPicture({ key, src: renderStepPicture(project, plan, index, ids) ?? null })} data-testid="assembly-handgrip-draw">{t('montage.grip.pictureShow')}</button>
        {picture?.key === key && (picture.src
          ? <img src={picture.src} alt={t('montage.grip.picture')} className="mt-1 w-full rounded border border-white/10 bg-white" data-testid="assembly-handgrip-picture" />
          : <p className="mt-1 text-meta text-chrome-hint">{t('montage.grip.pictureNone')}</p>)}
      </section>
      <section data-testid="assembly-handgrip-checks">
        <h3 className={`${LABEL} mb-1`}>{t('montage.grip.check')}</h3>
        {checks.length === 0 ? <p className="text-meta text-chrome-muted">{t('montage.grip.nothing')}</p> : <StepLineList lines={checks} />}
      </section>
      {tips.length > 0 && (
        <section>
          <h3 className={`${LABEL} mb-1`}>{t('tips.title')}</h3>
          <WorkshopTips tips={tips} tier="hint" testId="assembly-handgrip-tips" />
        </section>
      )}
    </div>
  )
}
