import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { STATE_CLASSES, type UiState } from '../../utils/stateColors'
import { useProjectStore } from '../../store/useProjectStore'
import { assemblyOrderStateOf } from '../../utils/assemblyOrderState'
import { useUIStore } from '../../store/useUIStore'
import { partsAtStep, planAssembly } from '../../utils/assemblySteps'
import { stepChecks } from '../../utils/buildStates'
import { stepMarksOf, type StepMarkLevel } from '../../utils/assemblyLevels'
import { stepNameParts, timelineNumbered } from '../../utils/assemblyFrame'
import { useSteps } from '../../store/useCheckRuns'
import { COMPUTING_DOT } from '../overlays/hudLight'
import { SEVERITY_STATE } from '../../utils/findings'
import { leadLabel, rowName, runOf, stepRuns, titleKind } from '../../utils/stepNames'
import { treeStep } from '../../utils/treeKeys'
import { CALLOUTS_MAX } from '../../utils/stepCallouts'
import { FASTENER_TAGS_MAX } from '../../utils/stepFasteners'
import { Icon } from '../layout/Icon'
import { useTexts } from '../../hooks/useTexts'
import { saidText } from '../../utils/saidText'

/*
 * The frame of the assembly workspace around the step panel (AssemblyModePanel):
 * a band under the toolbar that says which step is shown, the list of all
 * steps in the left column, and a step timeline at the bottom of the canvas.
 */

function usePlan() {
  const project = useProjectStore((s) => s.project)
  return useMemo(() => planAssembly(project), [project.assemblies, project.assemblySteps, project.customMaterials, project.materialStock])
}

/** What a step asks attention for: a temporary support (utils/buildStates), a fastener out of reach (utils/drillingReach), a
 *  part that cannot be put in or may not (utils/insertionPaths); with how much (utils/assemblyLevels stepMarksOf) */
export type StepMark = StepMarkLevel['kind']
/** The kinds of mark in the order a row names them */
const MARK_KINDS: readonly StepMark[] = ['support', 'reach', 'insert']

/**
 * The marks of every step, from the checks of every step worked out in the background (store/useCheckRuns, decision
 * 0260): one run for the step list and the step panel's overview. Null while the steps they were worked out for are
 * not the steps shown (the parts of a step changed); `computing` says that they are being worked out.
 */
export function useStepMarks(on: boolean): StepMarkLevel[][] | null {
  return useStepMarksRun(on).marks
}

const marksOf = new WeakMap<object, StepMarkLevel[][]>()
/** The marks of every step and whether they are being worked out */
export function useStepMarksRun(on: boolean): { marks: StepMarkLevel[][] | null; computing: boolean } {
  const run = useSteps(on)
  const steps = run.fresh ? run.result?.steps ?? null : null
  return useMemo(() => {
    if (!steps) return { marks: null, computing: run.computing }
    let marks = marksOf.get(steps)
    if (!marks) {
      marks = steps.states.map((_, i) => stepMarksOf(i, steps.states, steps.reach, steps.insertion))
      marksOf.set(steps, marks)
    }
    return { marks, computing: false }
  }, [steps, run.computing])
}

/** The worst of a step's marks, for its colour */
export function worstMark(marks: readonly StepMarkLevel[]): StepMarkLevel['severity'] | null {
  return marks.some((m) => m.severity === 'critical') ? 'critical' : marks.some((m) => m.severity === 'warning') ? 'warning' : marks.length ? 'unknown' : null
}

/** The state a step is shown in where it has marks (utils/stateColors, decision 0181); null without a mark */
function markState(marks: readonly StepMarkLevel[] | undefined): UiState | null {
  const worst = marks?.length ? worstMark(marks) : null
  return worst ? SEVERITY_STATE[worst] : null
}

/**
 * A step's name on one line, where it has no room to wrap (the band, the overview): its head gives way with "…", its
 * end — what tells the steps apart — stays (utils/assemblyFrame stepNameParts, decision 0291); the whole name is the
 * tooltip. The step list does not cut a name at all (ListName, decision 0326).
 */
export function StepName({ title, className = '' }: { title: string; className?: string }) {
  const { head, tail } = stepNameParts(title)
  return (
    <span className={`flex min-w-0 gap-[0.3em] ${className}`} title={title} data-step-name={title}>
      {head && <span className="truncate min-w-[2.5em] shrink-[1000]" data-part="head">{head}</span>}
      <span className="truncate" data-part="tail">{tail}</span>
    </span>
  )
}

/**
 * A switch of the step view in the band: a preference of the view, remembered, that changes nothing of the plan. On the
 * band's light hue the box is the light scheme's: empty when off, the band's dark with a tick when on. A click with the
 * pointer gives the keys back to the workspace, so ← → go on stepping (a field would keep them).
 */
function BandSwitch({ label, title, checked, onChange, testId }: { label: string; title: string; checked: boolean; onChange: (on: boolean) => void; testId: string }) {
  return (
    <label className="flex items-center gap-1.5 cursor-pointer" title={title}>
      <input
        type="checkbox"
        className="h-3.5 w-3.5 accent-ws-assembly-text [color-scheme:light]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        onClick={(e) => { if (e.detail > 0) e.currentTarget.blur() }}
        data-testid={testId}
      />
      {label}
    </label>
  )
}

/**
 * Band under the toolbar, in the workspace's own hue: the assembly workspace is on, which step is shown, what the step
 * view draws beside it (its switches, each a view preference), how to step through, how to leave
 */
export function AssemblyBand() {
  const { t } = useTranslation()
  const on = useUIStore((s) => s.workspace === 'assembly')
  const stepIndex = useUIStore((s) => s.assemblyStep)
  const setWorkspace = useUIStore((s) => s.setWorkspace)
  const outline = useUIStore((s) => s.showFinishedOutline)
  const setOutline = useUIStore((s) => s.setShowFinishedOutline)
  const numbers = useUIStore((s) => s.showStepNumbers)
  const setNumbers = useUIStore((s) => s.setShowStepNumbers)
  const ways = useUIStore((s) => s.showStepWays)
  const setWays = useUIStore((s) => s.setShowStepWays)
  const motion = useUIStore((s) => s.showStepMotion)
  const setMotion = useUIStore((s) => s.setShowStepMotion)
  const plan = usePlan()
  // a step's title in the window's language, as running text says it (spec 13: its tag where it stands in the other)
  const tx = useTexts()
  // the plan's order is a suggestion nobody has confirmed (decision 0338): said in two words after the step's title,
  // only while that is so; the whole line and the button to confirm it are in the overview
  const suggested = useProjectStore((s) => assemblyOrderStateOf(s.project) === 'suggested')
  if (!on) return null
  const total = plan.steps.length
  const index = Math.min(stepIndex, Math.max(0, total - 1))
  const parts = plan.steps[index] ? partsAtStep(plan.steps[index]).length : 0
  return (
    <div
      className="h-8 shrink-0 flex items-center gap-3 px-3 bg-ws-assembly text-ws-assembly-text text-xs select-none"
      role="status"
      data-testid="assembly-band"
    >
      <strong className="font-semibold">{t('montage.title')}</strong>
      {total > 0
        ? <span className="flex min-w-0 gap-[0.3em]"><span className="shrink-0">{t('montage.stepOf', { n: index + 1, total })} ·</span><StepName title={saidText(tx, 'step', plan.steps[index].step, 'title')} /></span>
        : <span className="truncate">{t('montage.noSteps')}</span>}
      {total > 0 && suggested && <span className="shrink-0" title={t('montage.order.suggested')} data-testid="assembly-band-order">· {t('montage.order.suggestedShort')}</span>}
      {/* what the step view draws beside the step: switches of the view, remembered, none of them changes the plan */}
      {total > 0 && (
        <div className="ml-auto shrink-0 flex items-center gap-3" data-testid="assembly-view-switches">
          <BandSwitch label={t('montage.finishedOutline')} title={t('montage.finishedOutlineTitle')} checked={outline} onChange={setOutline} testId="assembly-finished-outline" />
          {/* a step of many parts shows a number only where it is asked for: the band says how many parts it has — in a
              narrow window, where the note has no room, the switch's own tooltip says it */}
          <BandSwitch
            label={t('montage.stepNumbers')}
            title={parts > CALLOUTS_MAX ? t('montage.stepNumbersManyTitle', { parts, max: CALLOUTS_MAX }) : t('montage.stepNumbersTitle', { max: CALLOUTS_MAX, tags: FASTENER_TAGS_MAX })}
            checked={numbers}
            onChange={setNumbers}
            testId="assembly-step-numbers"
          />
          {numbers && parts > CALLOUTS_MAX && (
            <span className="opacity-80 hidden lg:inline" title={t('montage.stepNumbersManyTitle', { parts, max: CALLOUTS_MAX })} data-testid="assembly-step-many-parts">
              {t('montage.stepNumbersMany', { count: parts })}
            </span>
          )}
          <BandSwitch label={t('montage.stepWays')} title={t('montage.stepWaysTitle')} checked={ways} onChange={setWays} testId="assembly-step-ways" />
          <BandSwitch label={t('montage.stepMotion')} title={t('montage.stepMotionTitle')} checked={motion} onChange={setMotion} testId="assembly-step-motion" />
        </div>
      )}
      {/* the one paging hint of the workspace (decision 0292): the step panel's arrows say their key in their tooltip */}
      {total > 0 && <span className="shrink-0 opacity-80 hidden md:inline" data-testid="assembly-keys-hint">{t('montage.keysHint')}</span>}
      <button
        type="button"
        onClick={() => setWorkspace('design')}
        className={`${total > 0 ? '' : 'ml-auto '}shrink-0 h-6 px-2.5 rounded border border-ws-assembly-text/60 font-semibold hover:bg-ws-assembly-text/10`}
      >
        {t('workspace.leave')}
      </button>
    </div>
  )
}

/**
 * A step's title in the step list, or what a row of a run says of it (decision 0326): whole, wrapping where the column
 * is narrow, never cut; the kind — what stands before ": " — in the muted colour.
 */
function ListName({ text, kindClass }: { text: string; kindClass: string }) {
  const { kind, rest } = titleKind(text)
  return <>{kind && <span className={kindClass} data-part="kind">{kind} </span>}{rest}</>
}

/**
 * The columns of a row of the step list (decision 0326): the step's number, its name, then three fixed slots that line
 * up down the list — what the step asks attention for ("!"), two people ("2×"), and the number of its parts,
 * right-aligned under the heading "Parts". A run's header has the same columns.
 */
const ROW_GRID = 'grid grid-cols-[1.25rem_minmax(0,1fr)_0.875rem_1.25rem_1.5rem] gap-x-1.5 items-start'
/** What stands in a slot: one line, on the row's first line */
const SLOT = 'mt-0.5 font-mono text-meta leading-4'

/**
 * Scrolls the list's box so that `row` shows whole under the list's heading: by as little as that takes, or into the
 * middle where it lies more than half a view away (a step shown from the far end of the timeline).
 */
function bringIntoView(box: HTMLElement, row: HTMLElement): void {
  const b = box.getBoundingClientRect()
  const r = row.getBoundingClientRect()
  const head = box.querySelector<HTMLElement>('[data-step-list-head]')?.offsetHeight ?? 0
  const top = b.top + head + 4
  const bottom = b.bottom - 4
  const off = r.top < top ? r.top - top : r.bottom > bottom ? r.bottom - bottom : 0
  if (!off) return
  box.scrollTop += Math.abs(off) > (bottom - top) / 2 ? r.top + r.height / 2 - (top + bottom) / 2 : off
}

/**
 * The step list's keys, as the parts tree has them (utils/treeKeys, decisions 0297 and 0326): ↑ ↓ Home End move, → ←
 * unfold and fold a run or move into and out of it, Enter and Space do what a click on the row does — show the step,
 * fold the run. Moving shows no step.
 *
 * Taken where the window's keys start: the workspace's own stepping keys (the step panel) and the global shortcuts
 * listen on the window, the first of them before any element sees a key. So the list listens there too, from the
 * moment this module loads and so before every listener a component adds, and a key it takes goes no further. It takes
 * a key only while a row of the list has the focus: everywhere else ← → ↑ ↓ go on stepping through the plan.
 */
function onStepListKey(e: KeyboardEvent): void {
  if (e.altKey || e.ctrlKey || e.metaKey) return
  const row = e.target instanceof HTMLElement && e.target.getAttribute('role') === 'treeitem' ? e.target : null
  const tree = row?.closest<HTMLElement>('[data-step-tree]')
  if (!row || !tree) return
  const rows = [...tree.querySelectorAll<HTMLElement>('[role="treeitem"]')]
  const expanded = (r: HTMLElement): boolean | undefined => (r.hasAttribute('aria-expanded') ? r.getAttribute('aria-expanded') === 'true' : undefined)
  const step = treeStep(rows.map((r) => ({ level: +(r.getAttribute('aria-level') ?? '1') || 1, expanded: expanded(r) })), rows.indexOf(row), e.key)
  if (!step) return
  e.preventDefault()
  e.stopImmediatePropagation()
  const to = step.focus !== undefined ? rows[step.focus] : undefined
  if (to) {
    to.focus({ preventScroll: true })
    const box = tree.closest<HTMLElement>('[data-step-scroll]')
    if (box) bringIntoView(box, to)
  }
  // a click made by a key (detail 0): the row keeps the focus, see the rows' onClick
  if (step.toggle || step.choose) row.click()
}
if (typeof window !== 'undefined') window.addEventListener('keydown', onStepListKey, true)

/**
 * Left column in the assembly workspace: every step, the shown one highlighted. Steps that follow each other and share
 * a leading part of their titles are a run (utils/stepNames, decision 0326): its header says that part once, with how
 * many steps it holds, which they are and the worst of their marks, and its rows say only what differs. A run folds to
 * its header — but not the one that holds the shown step: showing a step opens its run.
 *
 * The list is a tree for the keyboard, with one tab stop (onStepListKey): the row the keyboard is on, else the shown
 * step. A click with the pointer shows a step or folds a run and leaves the keys with the workspace, so ← → go on
 * stepping. The shown step is brought into view whenever it changes.
 */
export function AssemblyStepList() {
  const { t } = useTranslation()
  const on = useUIStore((s) => s.workspace === 'assembly')
  const stepIndex = useUIStore((s) => s.assemblyStep)
  const setAssemblyStep = useUIStore((s) => s.setAssemblyStep)
  const folded = useUIStore((s) => s.foldedStepRuns)
  const setStepRunFolded = useUIStore((s) => s.setStepRunFolded)
  const plan = usePlan()
  const project = useProjectStore((s) => s.project)
  // which steps need two people (utils/buildStates stepChecks: by weight or size), marked in the list
  const twoPeople = useMemo(() => (on ? plan.steps.map((s) => !!stepChecks(project, plan, s.index).twoPeople) : []), [on, plan, project])
  // what each step asks attention for, worked out in the background: support, reach, putting in
  const { marks, computing } = useStepMarksRun(on)
  // the titles in the window's language, as running text says them (spec 13: with its tag where one stands in the other
  // language); the runs of the titles as they are now: renaming a step regroups the list
  const tx = useTexts()
  const titles = useMemo(() => plan.steps.map((s) => saidText(tx, 'step', s.step, 'title')), [plan, tx])
  const runs = useMemo(() => stepRuns(titles), [titles])
  const total = plan.steps.length
  const index = Math.min(stepIndex, Math.max(0, total - 1))
  // a run is known by its first step (store foldedStepRuns)
  const runKey = (from: number): string => plan.steps[from].step.id
  // the run that holds the shown step is open: a step shown from anywhere — the timeline, a key, a finding — unfolds it
  const shown = runOf(runs, index)
  const shownRun = shown?.lead ? runKey(shown.from) : null
  useEffect(() => {
    if (on && shownRun && folded.includes(shownRun)) setStepRunFolded(shownRun, false)
  }, [on, shownRun, folded, setStepRunFolded])

  const scroller = useRef<HTMLDivElement>(null)
  const tree = useRef<HTMLOListElement>(null)
  // the shown step in view whenever it changes — by the timeline, a key, a finding, the step panel — and on entering;
  // not when the person scrolls or folds: the list is theirs to look through
  useEffect(() => {
    const row = tree.current?.querySelector<HTMLElement>('[aria-current="step"]')
    if (on && scroller.current && row) bringIntoView(scroller.current, row)
  }, [on, index, total])
  // one tab stop: the row the keyboard is on while it is in the list, else the shown step's row
  const keyRow = useRef<string | null>(null)
  const setTabStop = (): void => {
    const rows = [...(tree.current?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [])]
    const stop = rows.find((r) => r.dataset.treeKey === keyRow.current) ?? rows.find((r) => r.getAttribute('aria-current') === 'step') ?? rows[0]
    for (const r of rows) r.tabIndex = r === stop ? 0 : -1
  }
  useLayoutEffect(setTabStop)
  const onTreeFocus = (e: React.FocusEvent): void => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[role="treeitem"]')
    if (!row) return
    keyRow.current = row.dataset.treeKey ?? null
    setTabStop()
  }
  const onTreeBlur = (e: React.FocusEvent): void => {
    if (e.relatedTarget instanceof Node && tree.current?.contains(e.relatedTarget)) return
    keyRow.current = null
    setTabStop()
  }
  /** A click with the pointer (detail > 0) gives the keys back to the workspace; one made by a key keeps the row */
  const afterClick = (e: React.MouseEvent<HTMLElement>): void => { if (e.detail > 0) e.currentTarget.blur() }

  if (!on) return null
  const kindWord = (kind: StepMark): string => (kind === 'support' ? t('montage.markSupport') : kind === 'reach' ? t('montage.markReach') : t('montage.markInsert'))
  const kindsOf = (of: readonly StepMarkLevel[]): StepMark[] => MARK_KINDS.filter((k) => of.some((m) => m.kind === k))
  /**
   * The slot of the mark: "!" in the colour of the worst mark, empty where the checks found nothing — and never empty
   * while they have no result for the steps as they are: "…" while they are worked out, "?" where they were not
   * (never a false OK: an empty slot reads as "nothing found").
   */
  const markSlot = (of: readonly StepMarkLevel[] | null, words: string, testId: string) => {
    if (!of) {
      return (
        <span className={`${SLOT} text-center ${computing ? 'text-chrome-hint' : STATE_CLASSES.unknown.soft}`} title={words} data-testid="assembly-step-mark-open" data-open={computing ? 'computing' : 'unknown'}>
          {computing ? '…' : '?'}
        </span>
      )
    }
    const state = markState(of)
    if (!state) return <span aria-hidden="true" />
    return (
      <span className={`${SLOT} text-center rounded ${STATE_CLASSES[state].bg} ${STATE_CLASSES[state].soft}`} title={words} aria-label={words} data-testid={testId} data-marks={kindsOf(of).join(' ')}>!</span>
    )
  }
  /** The mark's slot in words: what is asked attention for, '' where the checks found nothing, and that there is no
   *  result where there is none */
  const markWords = (of: readonly StepMarkLevel[] | null, label: (kinds: StepMark[]) => string): string =>
    !of ? (computing ? t('montage.marksComputing') : t('montage.list.marksUnknown')) : of.length ? label(kindsOf(of)) : ''
  /** The last column: how many parts, a bare number under its heading; the row's name says it in words, and its tooltip */
  const partsSlot = (count: number) => (
    <span className={`${SLOT} text-right text-chrome-muted tabular-nums`} title={t('montage.list.parts', { count })} data-testid="assembly-step-parts">{count}</span>
  )
  /** A row in words, for a screen reader: every column said, none left to a sign */
  const rowLabel = (...said: string[]): string => said.filter(Boolean).join(' – ')
  /** A row of a step: `level` 2 in a run, `at` of `of` among its neighbours */
  const stepRow = (i: number, lead: string, level: 1 | 2, at: number, of: number) => {
    const s = plan.steps[i]
    const current = i === index
    const done = i < index
    const own = marks ? marks[i] ?? [] : null
    const attention = markWords(own, (kinds) => t('montage.attentionMark', { what: kinds.map(kindWord).join(', ') }))
    return (
      <li key={s.step.id} role="none">
        <div
          role="treeitem"
          aria-level={level}
          aria-posinset={at}
          aria-setsize={of}
          data-tree-key={`s:${s.step.id}`}
          onClick={(e) => { setAssemblyStep(i); afterClick(e) }}
          aria-current={current ? 'step' : undefined}
          aria-label={rowLabel(`${t('montage.step', { n: i + 1 })}: ${titles[i]}`, t('montage.list.parts', { count: s.boards.length }), twoPeople[i] ? t('montage.twoPeopleMark') : '', attention)}
          title={titles[i]}
          data-testid="assembly-step-row"
          data-step={i + 1}
          className={`${ROW_GRID} px-2 py-1 rounded text-xs cursor-pointer ${
            current ? 'bg-ws-assembly/20 text-chrome-text' : done ? 'text-chrome-muted hover:bg-chrome-surface' : 'text-chrome-secondary hover:bg-chrome-surface'
          }`}
        >
          <span className={`w-5 h-5 rounded-full grid place-items-center font-mono text-meta ${
            current ? 'bg-ws-assembly text-ws-assembly-text' : done ? 'bg-chrome-surface text-chrome-secondary' : 'border border-chrome-divider'
          }`}>{i + 1}</span>
          {/* what differs, whole: it wraps and is not cut; the whole title is the row's tooltip */}
          <span className="min-w-0 py-0.5 leading-4 [overflow-wrap:anywhere]" data-step-name={titles[i]}>
            <ListName text={rowName(titles[i], lead)} kindClass={done ? 'text-chrome-hint' : 'text-chrome-muted'} />
          </span>
          {markSlot(own, attention, 'assembly-step-mark')}
          {twoPeople[i]
            ? <span className={`${SLOT} text-center rounded bg-ws-assembly/30 text-chrome-text`} title={t('montage.twoPeopleMark')} aria-label={t('montage.twoPeopleMark')} data-testid="assembly-two-people">2×</span>
            : <span aria-hidden="true" />}
          {partsSlot(s.boards.length)}
        </div>
      </li>
    )
  }
  return (
    <aside
      aria-label={t('montage.instruction')}
      data-testid="assembly-step-list"
      className="w-64 shrink-0 bg-chrome-bg text-chrome-text border-r border-chrome-border flex flex-col min-h-0 select-none"
    >
      {/* the heading scrolls with nothing but stands in the scrolling box, so "Parts" stays over its column whatever
          the scroll bar takes */}
      <div ref={scroller} className="flex-1 min-h-0 overflow-y-auto [scrollbar-width:thin]" data-step-scroll="" data-testid="assembly-step-scroll">
        <div className="sticky top-0 z-10 flex items-center gap-2 h-8 px-4 border-b border-chrome-border bg-chrome-bg" data-step-list-head="" data-testid="assembly-step-list-head">
          <h3 className="section-label text-chrome-hint">{t('montage.steps')}</h3>
          <span className="font-mono text-meta text-chrome-muted tabular-nums" data-testid="assembly-step-count">{total}</span>
          {computing && total > 0 && <span className={`text-meta text-chrome-muted ${COMPUTING_DOT}`} data-testid="assembly-marks-computing" title={t('montage.marksComputing')}>…</span>}
          {!computing && !marks && total > 0 && <span className={`font-mono text-meta ${STATE_CLASSES.unknown.soft}`} data-testid="assembly-marks-unknown" title={t('montage.list.marksUnknown')}>?</span>}
          {total > 0 && <span className="ml-auto section-label text-chrome-hint" data-testid="assembly-step-parts-head">{t('montage.list.partsHead')}</span>}
        </div>
        {total === 0 && <p className="px-4 py-3 text-xs text-chrome-muted">{t('montage.noStepsHint')}</p>}
        {total > 0 && (
          <ol ref={tree} role="tree" aria-label={t('montage.steps')} data-step-tree="" onFocus={onTreeFocus} onBlur={onTreeBlur} className="p-2 space-y-0.5">
            {runs.map((run, r) => {
              if (!run.lead) return stepRow(run.from, '', 1, r + 1, runs.length)
              const key = runKey(run.from)
              // the run of the shown step stays open, whatever was folded
              const holdsShown = index >= run.from && index <= run.to
              const open = holdsShown || !folded.includes(key)
              const steps = Array.from({ length: run.to - run.from + 1 }, (_, k) => run.from + k)
              // the worst mark of its steps, with how many of them carry one
              const runMarks = marks ? steps.map((i) => marks[i] ?? []) : null
              const attention = markWords(runMarks ? runMarks.flat() : null, (kinds) => t('montage.list.runMarks', { count: runMarks!.filter((m) => m.length).length, what: kinds.map(kindWord).join(', ') }))
              const summary = t('montage.list.run', { count: steps.length, from: run.from + 1, to: run.to + 1 })
              const parts = steps.reduce((n, i) => n + plan.steps[i].boards.length, 0)
              const { kind, rest } = titleKind(leadLabel(run.lead))
              return (
                <li key={`run:${key}`} role="none" data-testid="assembly-step-run" data-open={open} data-lead={run.lead}>
                  <div
                    role="treeitem"
                    aria-level={1}
                    aria-posinset={r + 1}
                    aria-setsize={runs.length}
                    data-tree-key={`r:${key}`}
                    onClick={(e) => { if (!holdsShown) setStepRunFolded(key, open); afterClick(e) }}
                    aria-expanded={open}
                    aria-disabled={holdsShown || undefined}
                    aria-label={rowLabel(leadLabel(run.lead), summary, t('montage.list.parts', { count: parts }), attention)}
                    title={holdsShown ? t('montage.list.foldShown') : open ? t('montage.list.fold') : t('montage.list.unfold')}
                    data-testid="assembly-step-run-head"
                    className={`${ROW_GRID} px-2 py-1 rounded text-xs text-chrome-text ${holdsShown ? '' : 'cursor-pointer hover:bg-chrome-surface'}`}
                  >
                    <span className={`w-5 h-5 grid place-items-center ${holdsShown ? 'text-chrome-hint' : 'text-chrome-muted'}`}>
                      <Icon name={open ? 'chevronDown' : 'chevronRight'} className="w-3 h-3" strokeWidth={2.25} />
                    </span>
                    <span className="min-w-0">
                      <span className="block py-0.5 leading-4 font-medium [overflow-wrap:anywhere]">
                        {kind && <span className="text-chrome-muted font-normal" data-part="kind">{kind} </span>}{rest}
                      </span>
                      <span className="block text-meta leading-4 text-chrome-muted tabular-nums" data-testid="assembly-step-run-range">
                        {summary}
                      </span>
                    </span>
                    {markSlot(runMarks ? runMarks.flat() : null, attention, 'assembly-run-mark')}
                    <span aria-hidden="true" />
                    {partsSlot(parts)}
                  </div>
                  {/* its rows, under a rule that stands in the list's own margin: they keep the columns of the other rows */}
                  {open && (
                    <ol role="none" className="mt-0.5 -ml-1.5 pl-1 border-l-2 border-chrome-divider space-y-0.5">
                      {steps.map((i, k) => stepRow(i, run.lead, 2, k + 1, steps.length))}
                    </ol>
                  )}
                </li>
              )
            })}
          </ol>
        )}
      </div>
      {/* the parts in no step are listed once, in the step panel on the right (AssemblyModePanel) */}
    </aside>
  )
}

/**
 * Step timeline at the bottom of the canvas (decision 0291): one pill per step — its number on every pill while they
 * fit, else on every fifth or tenth, the first, the last and the shown one (utils/assemblyFrame); the shown step taller,
 * with a ring and its number; a step with a mark in the colour of its worst mark (the step list's marks, decision 0181),
 * the others neutral, those before the shown one a shade lighter. Wider than the canvas, the strip of pills scrolls and
 * keeps the shown one in sight; the ‹ › buttons never leave the box.
 */
export function AssemblyTimeline() {
  const { t } = useTranslation()
  const on = useUIStore((s) => s.workspace === 'assembly')
  const stepIndex = useUIStore((s) => s.assemblyStep)
  const setAssemblyStep = useUIStore((s) => s.setAssemblyStep)
  const replayStep = useUIStore((s) => s.replayStep)
  const plan = usePlan()
  // a step's title in the window's language, as running text says it (spec 13)
  const tx = useTexts()
  const { marks, computing } = useStepMarksRun(on)
  const strip = useRef<HTMLOListElement>(null)
  const total = plan.steps.length
  const index = Math.min(stepIndex, Math.max(0, total - 1))
  // the shown step's pill in sight, in the middle once it comes near an end: the strip scrolls, never the canvas around it
  useEffect(() => {
    const box = strip.current
    const pill = box?.querySelector<HTMLElement>('[aria-current="step"]')
    if (!box || !pill) return
    const left = pill.offsetLeft, right = left + pill.offsetWidth, margin = 32
    if (left < box.scrollLeft + margin || right > box.scrollLeft + box.clientWidth - margin) box.scrollLeft = Math.max(0, left - (box.clientWidth - pill.offsetWidth) / 2)
  }, [index, total, on])
  if (!on || total === 0) return null
  const markWord = (m: StepMarkLevel): string => (m.kind === 'support' ? t('montage.markSupport') : m.kind === 'reach' ? t('montage.markReach') : t('montage.markInsert'))
  const nav = 'shrink-0 w-7 h-7 rounded bg-chrome-surface text-chrome-text hover:bg-chrome-hover disabled:opacity-30 disabled:pointer-events-none'
  return (
    <div
      className="absolute bottom-14 inset-x-3 mx-auto w-fit max-w-[calc(100%-1.5rem)] z-30 flex items-center gap-2 px-2 py-1.5 rounded-lg border border-chrome-border bg-chrome-bg/90 backdrop-blur"
      onPointerDown={(e) => e.stopPropagation()}
      data-testid="assembly-timeline"
      data-computing={computing || undefined}
    >
      <button type="button" className={nav} onClick={() => setAssemblyStep(index - 1)} disabled={index === 0} aria-label={t('montage.prev')} title={t('montage.prev')} data-testid="assembly-timeline-prev">‹</button>
      <ol
        ref={strip}
        className="relative min-w-0 flex items-center gap-0.5 overflow-x-auto px-1 py-1 [scrollbar-width:thin]"
        aria-label={t('montage.steps')}
        onWheel={(e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY }}
        data-testid="assembly-timeline-steps"
      >
        {plan.steps.map((s, i) => {
          const current = i === index
          const numbered = timelineNumbered(i, total, index)
          const state = marks ? markState(marks[i]) : null
          const attention = state ? t('montage.attentionMark', { what: marks![i].map((m) => markWord(m)).join(', ') }) : ''
          const fill = state ? `${STATE_CLASSES[state].dot} text-chrome-deep`
            : current ? 'bg-chrome-text text-chrome-deep'
              : i < index ? 'bg-chrome-hover text-chrome-text' : 'bg-chrome-surface text-chrome-secondary'
          const label = `${t('montage.step', { n: i + 1 })}: ${saidText(tx, 'step', s.step, 'title')}${attention ? ` – ${attention}` : ''}`
          return (
            <li key={s.step.id} className="shrink-0 flex">
              <button
                type="button"
                onClick={() => setAssemblyStep(i)}
                title={label}
                aria-label={label}
                aria-current={current ? 'step' : undefined}
                data-testid="assembly-timeline-step"
                data-state={state ?? undefined}
                className={`rounded font-mono text-[11px] leading-none tabular-nums grid place-items-center transition-colors ${numbered ? 'min-w-5 px-1' : 'w-2'} ${
                  current ? 'h-6 font-bold ring-2 ring-chrome-text ring-offset-1 ring-offset-chrome-bg' : 'h-4 hover:brightness-125'} ${fill}`}
              >
                {numbered ? i + 1 : ''}
              </button>
            </li>
          )
        })}
      </ol>
      <button type="button" className={nav} onClick={() => setAssemblyStep(index + 1)} disabled={index >= total - 1} aria-label={t('montage.next')} title={t('montage.next')} data-testid="assembly-timeline-next">›</button>
      {/* plays the shown step's parts into place once more (decision 0351), whatever the band's switch says; a click
          with the pointer gives the keys back to the workspace */}
      <button
        type="button"
        className={`${nav} grid place-items-center`}
        onClick={(e) => { replayStep(); if (e.detail > 0) e.currentTarget.blur() }}
        disabled={!plan.steps[index] || partsAtStep(plan.steps[index]).length === 0}
        aria-label={t('montage.stepReplay')}
        title={t('montage.stepReplay')}
        data-testid="assembly-step-replay"
      >
        <Icon name="rotate" className="w-3.5 h-3.5" strokeWidth={2.25} />
      </button>
      {computing && <span className={`shrink-0 text-[11px] text-chrome-muted ${COMPUTING_DOT}`} title={t('montage.marksComputing')} data-testid="assembly-timeline-computing">…</span>}
    </div>
  )
}
