import { useEffect, useMemo, useState } from 'react'
import { SECTION_LABEL_CLASS, buttonClass } from '../ui/Dialog'
import { useTranslation } from 'react-i18next'
import { useUIStore, type AssemblyFocus } from '../../store/useUIStore'
import { useProjectStore } from '../../store/useProjectStore'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { assemblyOrderLine, assemblyOrderStateOf } from '../../utils/assemblyOrderState'
import { partsAfterTheirLoad } from '../../utils/restingOn'
import { keyCombo } from '../../utils/shortcutKeys'
import type { StepResults } from '../../utils/findings'
import { COMPUTING_DOT } from '../overlays/hudLight'
import type { Project } from '../../types/furniture'
import { fastenerLines, type AssemblyPlan } from '../../utils/assemblySteps'
import { crewParts, stepChecks, type BuildState, type StepChecks } from '../../utils/buildStates'
import { buildStateLines, checkLines, fastenerLabel, goesInBeforeLine, holdPoint, insertionProblemLines, keyDimensionStepLines, lineSummaries, needSupportLine, partsMark, reachLines, stepLine, type LineState, type StepLine, type Translate } from '../../utils/assemblyInstructions'
import { fastenersOfPart, jointsOfLine, overviewCounts, overviewSteps, partsOfLine, stepFacts, OVERVIEW_FILTERS, type OverviewFilter, type StepMarkLevel } from '../../utils/assemblyLevels'
import { tipsFor, type WorkshopTip } from '../../utils/workshopTips'
import { renderStepPicture } from '../../utils/assemblySnapshots'
import { collectDrillings } from '../../utils/drillings'
import { currentRowSettings } from '../../utils/drillingRows'
import { drillingNoteText } from '../../utils/drillingText'
import { drillingSeverity, saysCrossing } from '../../utils/drillingNotes'
import { wayIn, type PartInsertion } from '../../utils/insertionPaths'
import { handMoveSvg } from '../../utils/assemblyLinePictures'
import { drawsFixing, stepFixings } from '../../utils/stepFixings'
import { PartRef } from '../ui/PartRef'
import { ShownText } from '../ui/ShownText'
import { useTexts } from '../../hooks/useTexts'
import type { ReachProblem } from '../../utils/drillingReach'
import type { KeyDimCheck } from '../../utils/keyDims'
import { cuttingDims } from '../../utils/cuttingDims'
import { formatNumber } from '../../utils/units'
import { STATE_CLASSES } from '../../utils/stateColors'
import { WorkshopTips } from './WorkshopTips'
import { StepName } from './AssemblyWorkspace'
import { LineBody, StateDot, StateMark, StepLineList, StepLineView, leadClass } from './StepLines'
import { saidText } from '../../utils/saidText'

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
 * Where the plan's order comes from, said once, where the whole plan is looked at (decision 0338): "Order suggested,
 * not confirmed" with the button that confirms it, or "Order confirmed". A plan whose file says nothing shows
 * nothing. It is information about the plan, not a finding of a check: a marker and words in the text's own colour, no
 * state colour (decision 0323) — a suggestion is no warning, and a person's confirmation is no "ok" of a check.
 * Confirming is the plan's own change, so it works where the plan may be changed (store/designLock: the field belongs
 * to the assembly workspace); elsewhere the button is greyed with the usual hint. Only this button confirms: a script
 * and the assistant cannot (store/projectActions personOnly).
 */
export function OrderStateLine({ project }: { project: Pick<Project, 'assemblySteps' | 'assemblyOrderState'> }) {
  const { t } = useTranslation()
  const locked = useDesignLocked('assemblyOrderState')
  const hint = useDesignHint()
  const state = assemblyOrderStateOf(project)
  if (!state) return null
  return (
    // the words stay on one line; where the button does not fit beside them (German, a narrow column) it goes below
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-meta text-chrome-secondary" data-testid="assembly-order-state" data-order-state={state}>
      <span className="w-2.5 shrink-0 text-center leading-4 text-chrome-hint" aria-hidden="true">{state === 'confirmed' ? '✓' : '○'}</span>
      <span className="whitespace-nowrap" data-testid="assembly-order-words">{assemblyOrderLine(project, t as unknown as Translate)}</span>
      {state === 'suggested' && (
        <button type="button" className={`${BTN} ml-auto`} disabled={locked} onClick={() => useProjectStore.getState().setAssemblyOrderState('confirmed')}
          title={locked ? hint.readOnly : t('montage.order.confirmTitle', { shortcut: keyCombo('Z', ['cmd']) })} data-testid="assembly-order-confirm">
          {t('montage.order.confirm')}
        </button>
      )}
    </div>
  )
}

/**
 * The parts of the plan that are installed after a part resting on them (utils/restingOn, decision 0339), said once
 * where the whole plan is looked at, and only when there are any: nobody builds it so, and until their step what rests
 * on them has nothing to lie on there. A line with its state's marker, its lead and the parts as chips (decision 0323).
 */
export function AfterLoadLine({ project }: { project: Pick<Project, 'assemblies' | 'assemblySteps'> }) {
  const { t } = useTranslation()
  const late = useMemo(() => partsAfterTheirLoad(project, project.assemblySteps), [project.assemblies, project.assemblySteps]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!late.length) return null
  return <ul data-testid="assembly-after-load" data-count={late.length}><StepLineView line={stepLine('restsOnMissing', 'critical', t('montage.lead.afterLoad'), partsMark(late))} /></ul>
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
  // a step's title in the window's language, as running text says it (spec 13)
  const tx = useTexts()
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
      case 'attention': return checks ? lineSummaries([...insertionProblemLines(checks.insertion, i, tr), ...reachLines(checks.reach.filter((r) => !r.sameStep), i, tr)], t('montage.reachTitle')) : []
      case 'support': return checks?.states[i] ? lineSummaries(buildStateLines(checks.states[i], tr).filter((l) => l.kind === 'needSupport' || l.kind === 'pathBroken' || l.kind === 'tips' || l.kind === 'restsOnMissing')) : []
      case 'twoPeople': return checkLines(lists[i], tr, lang).filter((l) => l.kind === 'crew')
      case 'holdPoint': return [stepLine('hold', undefined, undefined, (holdPoint(lists[i], tr)?.reasons ?? []).map((r) => t(`montage.level.reason.${r}`)).join(' · '))]
      case 'all': return []
    }
  }
  return (
    <div className="space-y-2" data-testid="assembly-overview" data-filter={filter}>
      <OrderStateLine project={project} />
      <AfterLoadLine project={project} />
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
                  <StepName title={saidText(tx, 'step', s.step, 'title')} className="flex-1" />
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

/** The hold point of a step that cannot be undone (it glues, sets down stone, ceramic or glass, or installs a part
 *  cut to measure): why, what to do before, who, what to check, what if it does not fit — the lines of the print
 *  (utils/assemblyInstructions holdPoint), with the workshop tips that belong to the step (`tips`). Its box keeps its
 *  rule; its title is the warning's lead, its sentences the body colour, its parts chips (decisions 0322, 0323). What
 *  to do and check before is the tick list; what if it does not fit, and the tips, are one disclosure each, closed as
 *  they start: wanted when it does not fit, and found by their own words. */
export function HoldPoint({ checks, tips }: { checks: StepChecks; tips: readonly WorkshopTip[] }) {
  const { t } = useTranslation()
  const hold = holdPoint(checks, t as unknown as Translate)
  if (!hold) return null
  return (
    <section className={`rounded border p-2 space-y-1 ${STATE_CLASSES.warning.border} ${STATE_CLASSES.warning.bg}`} data-testid="assembly-hold-point" data-reasons={hold.reasons.join(' ')}>
      <h3 className={`text-meta ${leadClass('warning')}`}>{hold.title}</h3>
      {hold.intro.map((x, i) => <p key={i} className="text-meta text-chrome-secondary"><LineBody line={x} /></p>)}
      <StepLineList lines={hold.items} box />
      <details className="text-meta" data-testid="assembly-hold-if-not">
        <summary className="cursor-pointer w-fit text-chrome-secondary hover:text-chrome-text">{t('montage.hold.ifNotLead')}</summary>
        <StepLineList lines={hold.ifNot} className="mt-1" />
      </details>
      {tips.length > 0 && (
        <details className="text-meta" data-testid="assembly-hold-tips-fold">
          <summary className="cursor-pointer w-fit text-chrome-secondary hover:text-chrome-text">{t('tips.title')} <span className="font-mono tabular-nums text-chrome-muted">{tips.length}</span></summary>
          <div className="mt-1"><WorkshopTips tips={tips} tier="hint" testId="assembly-hold-tips" /></div>
        </details>
      )}
    </section>
  )
}

/**
 * Level 3, the hand move (decisions 0183, 0325): one part or one line of fasteners of the step. A part with its number
 * as a chip, its name, its cut size and the way it comes in; a line of fasteners with what it joins, as chips. Its
 * pictures are drawn without asking — they are the point of the level: at once the close-up from the model's geometry
 * (utils/assemblyLinePictures handMoveSvg: what stands after the step around the parts of the hand move, these in
 * colour, the arrow of the way in), and, once the window is idle, the picture as the print draws it (WebGL,
 * utils/assemblySnapshots renderStepPicture: one task of well under 400 ms on a model of the size the app is made for,
 * held by tests/e2e/265-hand-move.spec.ts). Its checks are lines with chips; the workshop tips that belong to it
 * follow.
 */
export function AssemblyHandgrip({ project, plan, index, focus, state, insertion, reach, keyChecks, labelOf }: {
  project: Project; plan: AssemblyPlan; index: number; focus: AssemblyFocus; state: BuildState | null
  insertion: PartInsertion[]; reach: ReachProblem[]; keyChecks: KeyDimCheck[]; labelOf: (id: string) => string
}) {
  const { t, i18n } = useTranslation()
  const tr = t as unknown as Translate
  const lang = i18n.language as 'de' | 'en'
  // the project's texts in the window's language (spec 13)
  const tx = useTexts()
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
  const board = step && focus.kind === 'part' ? step.boards.find((p) => p.board.id === focus.id)?.board : undefined
  const ids = useMemo(() => (!step ? [] : board ? [board.id] : line ? partsOfLine(step, step.joints, line) : []), [step, board, line])
  // the screws and nails of the hand move where the drilling list places them (decision 0454): of a line of fasteners
  // that line's, of a part those of the step's joints at it
  const fixings = useMemo(() => {
    if (!step || (!line && !board)) return []
    const all = stepFixings(project, plan, index)
    if (line) return all.filter((f) => f.line === (focus as { index: number }).index)
    const at = new Set(step.joints.filter((j) => j.boardA === board!.id || j.boardB === board!.id).map((j) => j.id))
    return all.filter((f) => at.has(f.jointId))
  }, [project.assemblies, plan, index, step, line, board, focus]) // eslint-disable-line react-hooks/exhaustive-deps
  const animate = useUIStore((s) => s.showStepMotion)
  // the picture of the hand move, drawn with it (no WebGL): once per hand move and version of the plan
  const map = useMemo(() => (ids.length ? handMoveSvg(project, plan, index, ids, fixings, animate) : undefined), [project.assemblies, plan, index, ids, fixings, animate]) // eslint-disable-line react-hooks/exhaustive-deps
  const key = step && ids.length ? `${index}|${ids.join(',')}|${project.updatedAt}|${JSON.stringify(step.step.view ?? null)}` : ''
  // the picture as the print draws it, drawn when the window is idle after the hand move is shown: never in the way of
  // the click that opened it; again when the plan or the model changed
  useEffect(() => {
    if (!key) return
    let live = true
    const draw = (): void => { if (live) setPicture({ key, src: renderStepPicture(project, plan, index, ids) ?? null }) }
    const idle = typeof window.requestIdleCallback === 'function'
    const id = idle ? window.requestIdleCallback(draw, { timeout: 600 }) : window.setTimeout(draw, 60)
    return () => { live = false; if (idle) window.cancelIdleCallback(id); else window.clearTimeout(id) }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!step || (!board && !line)) return null

  const own = board ? insertion.filter((p) => p.id === board.id && p.step === index) : []
  // the way it comes in: said with the part, and the arrow of its picture
  const way = own[0] ? wayIn(own[0]) : undefined
  const checks: StepLine[] = []
  if (board) {
    checks.push(...insertionProblemLines(own, index, tr))
    // its place in the order within the step
    checks.push(...own.flatMap((p) => { const l = goesInBeforeLine(p, tr); return l ? [l] : [] }))
    const support = state?.needSupport.find((n) => n.id === board.id)
    if (support) checks.push(needSupportLine([board.id], support.until, tr))
    const two = stepChecks(project, plan, index, state ?? undefined)
    if (crewParts(two).includes(board.id)) checks.push(checkLines({ ...two, items: [], weightUnknown: [] }, tr, lang)[0])
    checks.push(...keyDimensionStepLines(keyChecks.filter((c) => c.dim.a.boardId === board.id || c.dim.b.boardId === board.id), step.step.id, tr, tx))
    checks.push(...reachLines(reach.filter((x) => x.throughId === board.id), index, tr))
  } else {
    const jointIds = new Set(joints.map((j) => j.id))
    checks.push(...reachLines(reach.filter((x) => jointIds.has(x.jointId) && (line!.kind !== 'fastener' || x.fastenerType === line!.type)), index, tr))
    // what the drilling list says about these joints: its part as a chip, the reason in the list's words and how much it
    // asks for; two fasteners in each other's way are drilled, so nothing in front says they are not
    for (const n of notes) {
      const line = `${partsMark([n.boardId])}: ${drillingNoteText(n, tr, lang, (id) => partsMark([id]))}`
      checks.push(stepLine(undefined, drillingSeverity(n) === 'critical' ? 'critical' : 'warning', undefined, saysCrossing(n) ? line : t('montage.grip.notDrilled', { line })))
    }
  }
  const glued = line?.kind === 'joint' && ['glued', 'dowel', 'biscuit', 'dovetail', 'lap'].includes(line.jointType)
  const tips = board
    ? tipsFor({ roles: [board.role], fasteners: fastenersOfPart(step.joints, board) })
    : tipsFor({ fasteners: line!.kind === 'fastener' ? [line!.type] : [], traits: glued ? ['glue'] : [] })
  const dims = board ? (() => { const d = cuttingDims(board); return [d.length, d.width, d.thickness].map((v) => formatNumber(v, project.displayUnit, lang)).join(' × ') })() : ''
  // the chip with the part's label stands right before its name, in the window's language with its marks
  const name = board ? <ShownText kind="board" owner={board} path="name" /> : null

  return (
    <div className="space-y-3" data-testid="assembly-handgrip" data-kind={focus.kind}>
      <section>
        <h3 className={`${LABEL} mb-1`}>{board ? t('montage.grip.part') : t('montage.grip.fastener')}</h3>
        {board ? (
          <div className="space-y-1" data-testid="assembly-handgrip-part">
            <h2 className="text-body font-semibold text-chrome-text break-words" title={labelOf(board.id)}><PartRef id={board.id} className="mr-1.5 font-normal" />{name}</h2>
            <p className="text-meta text-chrome-secondary">
              <span className="font-mono" data-testid="assembly-handgrip-size">{dims} {project.displayUnit}</span>
              {way && <> · <span data-testid="assembly-handgrip-way" data-way={way}>{t(`montage.insert.from.${way}`)}</span></>}
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            <p className="text-body text-chrome-text break-words"><span className="font-mono font-bold">{line!.qty} ×</span> {fastenerLabel(line!, tr, lang)}{line!.noteOf ? <span className="text-chrome-muted font-normal">, <ShownText kind="joint" owner={line!.noteOf} path="note" /></span> : null}</p>
            <ul data-testid="assembly-handgrip-joins"><StepLineView line={stepLine(undefined, undefined, t('montage.grip.joins'), partsMark(ids))} /></ul>
          </div>
        )}
      </section>
      <section>
        <h3 className={`${LABEL} mb-1`}>{t('montage.grip.picture')}</h3>
        {map && (
          <img src={`data:image/svg+xml;utf8,${encodeURIComponent(map)}`} alt={t('montage.grip.mapAlt')} title={t('montage.grip.mapAlt')}
            className="w-full rounded border border-chrome-border bg-canvas" data-testid="assembly-handgrip-map" />
        )}
        {/* how many of the line's pieces the picture shows where they go; the rest have no place in the drilling list, and
            the check below says why */}
        {line?.kind === 'fastener' && drawsFixing(line.type) && (
          <p className="mt-1 text-meta text-chrome-secondary" data-testid="assembly-handgrip-fixings" data-shown={fixings.length} data-total={line.qty}>
            {fixings.length >= line.qty ? t('montage.grip.fixingsAll', { count: fixings.length }) : t('montage.grip.fixingsSome', { shown: fixings.length, total: line.qty })}
          </p>
        )}
        {/* the picture as the print draws it (WebGL), drawn by itself; its room is kept, so nothing jumps when it comes */}
        {picture?.key === key && !picture.src
          ? <p className="mt-1 text-meta text-chrome-hint" data-testid="assembly-handgrip-3d">{t('montage.grip.pictureNone')}</p>
          : (
            <div className="mt-1.5 aspect-[3/2] w-full rounded border border-white/10 bg-white/5 grid place-items-center overflow-hidden" data-testid="assembly-handgrip-3d" data-computing={picture?.key !== key || undefined}>
              {picture?.key === key && picture.src
                ? <img src={picture.src} alt={t('montage.grip.pictureAlt')} title={t('montage.grip.pictureAlt')} className="w-full h-full object-contain bg-white" data-testid="assembly-handgrip-picture" />
                : <span className={`text-meta text-chrome-muted ${COMPUTING_DOT}`}>{t('montage.grip.pictureDrawing')}</span>}
            </div>
          )}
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
