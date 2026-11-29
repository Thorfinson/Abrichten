import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { STATE_CLASSES } from '../../utils/stateColors'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore, topModal } from '../../store/useUIStore'
import { planAssembly, fastenerLines, stepsOfOrder, hardwareLines, splitStep, mergeWithNext, carryStepIds, type Joining, type PlacedBoard, type StepTitle } from '../../utils/assemblySteps'
import { buildStateLines, checkLines, fastenerLabel, hardwareLabel, insertionLines, insertionWayLines, keyDimensionStepLines, phaseLines, wallFixingLines, type StepLine, type Translate } from '../../utils/assemblyInstructions'
import { assemblyInstructionDocument } from '../../utils/instructionDocument'
import { releaseMarkOf } from '../../utils/releaseText'
import { insertionPaths } from '../../utils/insertionPaths'
import { DesignStepSection, useDesignStepLines } from '../../design/DesignMarks'
import { CompensationStepSection } from '../modelling/CompensationStepSection'
import { stepChecks } from '../../utils/buildStates'
import { keyDimensionChecks } from '../../utils/keyDims'
import { renderAssemblySnapshots } from '../../utils/assemblySnapshots'
import { stepMapSvg } from '../../utils/assemblyLinePictures'
import { assemblyPath } from '../../utils/assemblyTree'
import { cuttingDims } from '../../utils/cuttingDims'
import { partTitle } from '../../utils/partLabel'
import { usePartLabels } from '../../hooks/usePartLabels'
import { formatNumber } from '../../utils/units'
import { printHtml } from '../../utils/printHtml'
import { keyCombo } from '../../utils/shortcutKeys'
import { reachProblems, TOOL_DIAMETER_MM, TOOL_REACH_MM, type ReachProblem } from '../../utils/drillingReach'
import { stepIsEmpty } from '../../utils/assemblySteps'
import { cannotBeUndone, stepTraits } from '../../utils/assemblyLevels'
import { tipsFor } from '../../utils/workshopTips'
import { useStepMarks } from './AssemblyWorkspace'
import { useSteps } from '../../store/useCheckRuns'
import { runInBackground } from '../../services/checkWorker'
import { stepsProject } from '../../services/checkJobs'
import { COMPUTING_DOT } from '../overlays/hudLight'
import { AssemblyHandgrip, AssemblyOverview, HoldPoint, LevelCrumbs } from './AssemblyLevels'
import { StepViewPicker } from './StepViewPicker'
import { WorkshopTips } from './WorkshopTips'

const OPTION_DARK = 'bg-gray-800 text-white'
const BTN = 'text-[10px] font-medium px-2 py-1 rounded bg-white/8 text-white/75 hover:bg-white/15 hover:text-white transition-colors disabled:opacity-35 disabled:pointer-events-none'
const LABEL = 'text-[9px] font-bold text-white/35 uppercase tracking-widest'
/** The heading of a phase of the step's fixed form (before, do, check, after): above the labels of its blocks */
const PHASE = 'text-[10px] font-bold text-white/85 uppercase tracking-widest border-t border-white/10 pt-2'
const UNPLANNED = '__unplanned'

/** Text field that commits once, on blur or Enter (Esc puts the stored value back): one undo step per edit. */
function CommitField({ value, onCommit, multiline = false, ...rest }: {
  value: string
  onCommit: (v: string) => void
  multiline?: boolean
  placeholder?: string
  className?: string
  'aria-label': string
}) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const commit = (): void => { if (draft !== value) onCommit(draft) }
  const props = {
    ...rest,
    value: draft,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
    onBlur: commit,
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === 'Escape') { e.preventDefault(); setDraft(value); (e.target as HTMLElement).blur() }
      if (e.key === 'Enter' && !multiline) (e.target as HTMLElement).blur()
    }
  }
  return multiline ? <textarea rows={2} {...props} /> : <input type="text" {...props} />
}

/**
 * Assembly mode (Montage): the 3D view shows one step at a time — earlier steps
 * ghosted, this step highlighted, later parts hidden (views3d/Board3D). The panel
 * plans the steps (order, title, note, which parts), lists the fixings each step
 * needs (derived from the joints) and prints the IKEA-style instruction.
 * ←/→ (and ↑/↓) step through while no field has focus and no dialog is open.
 */
export function AssemblyModePanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const tr = t as unknown as Translate

  const on = useUIStore((s) => s.workspace === 'assembly')
  const stepIndex = useUIStore((s) => s.assemblyStep)
  const setAssemblyMode = useUIStore((s) => s.setAssemblyMode)
  const setAssemblyStep = useUIStore((s) => s.setAssemblyStep)
  const selectedBoardIds = useUIStore((s) => s.selectedBoardIds)
  const selectBoard = useUIStore((s) => s.selectBoard)
  // the three levels (decision 0183): 1 the overview, 2 the step, 3 a hand move of it
  const level = useUIStore((s) => s.assemblyLevel)
  const focus = useUIStore((s) => s.assemblyFocus)
  const setLevel = useUIStore((s) => s.setAssemblyLevel)
  const project = useProjectStore((s) => s.project)
  const store = useProjectStore.getState

  const plan = useMemo(() => planAssembly(project), [project.assemblies, project.assemblySteps])
  // fasteners whose tool path a part installed before crosses (spec 05, utils/drillingReach)
  const reach = useMemo(() => reachProblems(project), [project.assemblies, project.assemblySteps]) // eslint-disable-line react-hooks/exhaustive-deps
  // how each part of each step can be put in, past what is installed before (utils/insertionPaths)
  const insertion = useMemo(() => (on ? insertionPaths(project) : []), [on, project.assemblies, project.assemblySteps]) // eslint-disable-line react-hooks/exhaustive-deps
  // the steps a key dimension is checked at (utils/keyDims): splitting, merging and suggesting keep those ids where they can
  const keyChecks = useMemo(() => keyDimensionChecks(project), [project.assemblies, project.keyDimensions, project.assemblySteps]) // eslint-disable-line react-hooks/exhaustive-deps
  const named = useMemo(() => new Set(keyChecks.flatMap((c) => (c.dim.checkStepId ? [c.dim.checkStepId] : []))), [keyChecks])
  // what the optional design module says at each step (design/DesignMarks): null without an entries file
  const designLines = useDesignStepLines()
  const labels = usePartLabels()
  const total = plan.steps.length
  const index = Math.min(stepIndex, Math.max(0, total - 1))
  // the build state of every step against the finished piece (utils/buildStates, decision 0093): the statics of the
  // parts installed so far, empty, worked out in the background once per version of the design and the steps
  // (store/useCheckRuns, decision 0260); a step shown reads its own and the one before, so stepping through costs nothing
  const stepRun = useSteps(on)
  const states = stepRun.fresh ? stepRun.result?.steps?.states : undefined
  const statesComputing = !states && stepRun.computing
  const state = states && index < total ? states[index] ?? null : null
  // the build state of the step before: what was propped then and stands now can lose its support after this step
  const stateBefore = states && index > 0 && index < total ? states[index - 1] ?? null : null
  // the suggested order is worked out in the background too: the buttons wait while it is
  const [suggesting, setSuggesting] = useState(false)

  // where in the piece the shown step works: a small map from the model's geometry (decision 0217), no WebGL
  const stepMap = useMemo(() => (on && level === 2 && index < total ? stepMapSvg(project, plan, index, '') : undefined), // eslint-disable-line react-hooks/exhaustive-deps
    [on, level, plan, index, total])
  // the marks of every step, a moment after the last change (shared with the step list on the left)
  const marks = useStepMarks(on)

  // keep the shown step inside the list (after deleting the last one, loading another project …)
  useEffect(() => { if (on && stepIndex !== index) setAssemblyStep(index) }, [on, stepIndex, index, setAssemblyStep])

  // ←/→ step through; captured before the global shortcuts, which would nudge the selection
  useEffect(() => {
    if (!on) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (topModal(useUIStore.getState()) || document.querySelector('[aria-modal="true"]')) return
      // Esc goes back one level: from a hand move to its step, from a step with nothing selected to the overview
      if (e.key === 'Escape') {
        const ui = useUIStore.getState()
        if (ui.assemblyLevel === 3 || (ui.assemblyLevel === 2 && ui.selectedBoardIds.length === 0)) {
          e.preventDefault()
          e.stopPropagation()
          ui.setAssemblyLevel(ui.assemblyLevel === 3 ? 2 : 1)
        }
        return
      }
      const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
      if (!dir) return
      e.preventDefault()
      e.stopPropagation()
      const ui = useUIStore.getState()
      const count = useProjectStore.getState().project.assemblySteps?.length ?? 0
      if (count) ui.setAssemblyStep(Math.max(0, Math.min(count - 1, ui.assemblyStep + dir)))
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [on])

  if (!on) return null

  const unit = project.displayUnit
  const dims = (p: PlacedBoard): string => {
    const d = cuttingDims(p.board)
    return [d.length, d.width, d.thickness].map((v) => formatNumber(v, unit, lang)).join(' × ')
  }
  const current = plan.steps[index]

  // what the step installs, and how it joins it where its joints say (utils/assemblySteps joiningOf, decision 0214):
  // "Korpus: Regal – verschrauben"; at most two ways, the one most joints use first
  const stepTitle: StepTitle = (kind, path?: string, bay?: number, joining: Joining[] = []): string => {
    const what = t(`montage.s_${kind}`, { path, bay })
    return joining.length ? t('montage.titleJoined', { what, how: joining.slice(0, 2).map((j) => t(`montage.join.${j}`)).join(t('montage.joinAnd')) }) : what
  }
  // bottom-up along what carries what in the finished piece (utils/assemblySteps supportGraph), the roles as tie-breaker;
  // `keep`: the steps before stay ("suggest from here"); a step a key dimension names keeps its id where it can
  // (utils/assemblySteps suggestOrder in the background, named here as suggestSteps names it); taken only when the parts
  // and the steps are still those it was worked out for
  const suggest = (keep = 0): void => {
    if (suggesting) return
    const asked = useProjectStore.getState().project
    setSuggesting(true)
    void runInBackground({ kind: 'suggest', project: stepsProject(asked), keep }).then((o) => {
      setSuggesting(false)
      if (!('result' in o)) return
      const now = useProjectStore.getState().project
      if (now.assemblies !== asked.assemblies || now.assemblySteps !== asked.assemblySteps) return
      const kept = (asked.assemblySteps ?? []).slice(0, Math.max(0, keep))
      const steps = [...kept, ...stepsOfOrder(o.result, stepTitle, () => crypto.randomUUID())]
      store().setAssemblySteps(carryStepIds(asked.assemblySteps ?? [], steps, named))
      setAssemblyStep(keep)
    })
  }
  // the selected parts of the shown step into a new step right after it; this step and the next as one
  const inStep = current ? selectedBoardIds.filter((id) => current.step.boardIds.includes(id)) : []
  const canSplit = !!current && inStep.length > 0 && inStep.length < current.step.boardIds.length
  const split = (): void => {
    if (!current || !canSplit) return
    store().setAssemblySteps(splitStep(project.assemblySteps ?? [], current.step.id, inStep, { id: crypto.randomUUID(), title: t('montage.splitStepTitle', { title: current.step.title }) }))
  }
  const merge = (): void => {
    if (!current || index >= total - 1) return
    store().setAssemblySteps(mergeWithNext(project.assemblySteps ?? [], current.step.id, named))
  }
  const addStep = (): void => {
    store().addAssemblyStep(t('montage.newStep'), total ? index + 1 : 0)
    setAssemblyStep(total ? index + 1 : 0)
  }
  const move = (to: number): void => {
    if (!current) return
    store().moveAssemblyStep(current.step.id, to)
    setAssemblyStep(to)
  }
  const print = (): void => {
    const images = renderAssemblySnapshots(project, plan)
    // every step's build state, check list and key dimensions on its page (the checks the binder prints too), and the
    // release mark of the project, as on every workshop document: the document a script writes too (utils/instructionDocument);
    // with an entries file beside the project, what the design module says at each step
    // the build states of the background run where they are of the model now (else the document works them out)
    printHtml(assemblyInstructionDocument(project, { t: tr, lang, release: releaseMarkOf(project, tr, lang), images, ...(designLines ? { design: designLines } : {}), ...(states ? { states } : {}) }))
  }

  const stepOptions = (
    <>
      {plan.steps.map((s, i) => (
        <option key={s.step.id} value={s.step.id} className={OPTION_DARK}>{`${i + 1} · ${s.step.title}`}</option>
      ))}
      <option value={UNPLANNED} className={OPTION_DARK}>{t('montage.unplan')}</option>
    </>
  )
  const toAdd = current ? selectedBoardIds.filter((id) => !current.step.boardIds.includes(id)) : []
  const fasteners = current ? fastenerLines(current.joints) : []
  // the hardware the step fits: what is on its parts (a drawer's runner), with its accessories
  const hardware = current ? hardwareLines(current.boards.map((p) => p.board), project.customHardware) : []
  const blocked = current ? reach.filter((r) => r.step === current.index) : []
  const partName = (id: string): string => { const b = project.assemblies.flatMap((a) => a.boards).find((x) => x.id === id); return b ? partTitle(labels.get(id), b.name) : id }
  const stateLines: StepLine[] = state ? buildStateLines(state, tr, partName) : []
  const checks: StepLine[] = current ? checkLines(stepChecks(project, plan, current.index, state ?? undefined, stateBefore ?? undefined), tr, partName, lang) : []
  const fixings = current ? wallFixingLines(current.boards.map((p) => p.board), tr, partName, lang) : []
  // the key dimensions checked at this step (utils/keyDims, decision 0102), in the words the print and the binder use
  const keyDims = current ? keyDimensionStepLines(keyChecks, current.step.id, tr, lang, partName) : []
  // key dimensions whose check step is gone (a step deleted, merged away, or a suggestion that could not keep it)
  const stepIds = new Set(plan.steps.map((s) => s.step.id))
  const keysGone = keyChecks.filter((c) => c.dim.checkStepId && !stepIds.has(c.dim.checkStepId)).map((c) => `K${c.n}`)
  // how the parts of this step can be put in (utils/insertionPaths), in the words the print uses
  const insertLines: StepLine[] = current ? insertionLines(insertion, current.index, tr, partName) : []
  // the way each part comes in, the one the arrow in the step's picture shows (decision 0212)
  const wayLines: StepLine[] = current ? insertionWayLines(insertion, current.index, tr, partName) : []
  const lineClass = (l: StepLine): string => (l.warn ? STATE_CLASSES.warning.soft : 'text-white/70')
  // what the step does, for its hold point and the workshop tips that belong to it (utils/assemblyLevels, utils/workshopTips)
  const traits = current ? stepTraits(stepChecks(project, plan, current.index, state ?? undefined), fasteners, state ?? undefined) : []
  const stepTips = tipsFor({ traits, roles: current?.boards.map((p) => p.board.role) ?? [] })
  // the check list in the step's fixed form (utils/assemblyInstructions phaseLines, decision 0215), as the print has it;
  // the compensating parts are the section below the checks (components/modelling CompensationStepSection)
  const beforeLines = phaseLines(checks, 'before'), doLines = phaseLines(checks, 'do'), afterLines = phaseLines(checks, 'after')
  const checkLinesShown = phaseLines(checks, 'check').filter((l) => l.kind !== 'adjust')
  const irreversible = cannotBeUndone(traits)
  // the name of the hand move shown (level 3), for the breadcrumbs
  const gripName = level === 3 && focus && current
    ? focus.kind === 'part' ? partName(focus.id) : (fasteners[focus.index] ? fastenerLabel(fasteners[focus.index], tr, lang) : undefined)
    : undefined
  const open = (f: { kind: 'part'; id: string } | { kind: 'fastener'; index: number }): void => setLevel(3, f)
  const GRIP = 'shrink-0 text-white/40 hover:text-white w-4 text-center'
  const reachText = (r: ReachProblem): string => {
    const name = (id: string): string => { const b = project.assemblies.flatMap((a) => a.boards).find((x) => x.id === id); return b ? partTitle(labels.get(id), b.name) : id }
    return t(r.sameStep ? 'montage.reachSameStep' : 'montage.reachBlocked', {
      fastener: t(`joints.f_${r.fastenerType}`), part: name(r.throughId), blocker: name(r.blockerId), step: r.blockerStep + 1, count: r.count
    })
  }

  return (
    <div
      className="w-80 shrink-0 min-h-0 border-l border-chrome-border bg-chrome-bg text-white flex flex-col"
      onPointerDown={(e) => e.stopPropagation()}
      role="region"
      aria-label={t('montage.modeTitle')}
      data-testid="assembly-panel"
    >
      {/* Header: title, step navigation, close */}
      <div className="flex items-center gap-1.5 px-3 py-2 border-b border-white/8 shrink-0">
        <div className="flex-1 min-w-0"><LevelCrumbs index={index} total={total} grip={gripName} /></div>
        {total > 0 && (
          <>
            <button type="button" className={BTN} onClick={() => setAssemblyStep(index - 1)} disabled={index === 0}
              title={t('montage.prev')} aria-label={t('montage.prev')}>‹</button>
            <span className="text-[10px] text-white/70 tabular-nums" data-testid="assembly-step-label">
              {t('montage.stepOf', { n: index + 1, total })}
            </span>
            <button type="button" className={BTN} onClick={() => setAssemblyStep(index + 1)} disabled={index >= total - 1}
              title={t('montage.next')} aria-label={t('montage.next')}>›</button>
          </>
        )}
        <button
          type="button"
          onClick={() => setAssemblyMode(false)}
          className="ml-1 text-white/40 hover:text-white/80 text-sm leading-none w-5 h-5 flex items-center justify-center rounded hover:bg-white/10"
          title={t('montage.close')}
          aria-label={t('montage.close')}
        >×</button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2 space-y-3">
        {level === 1 && total > 0 ? (
          <AssemblyOverview project={project} plan={plan} marks={marks} index={index} />
        ) : level === 3 && current && focus ? (
          <AssemblyHandgrip project={project} plan={plan} index={index} focus={focus} state={state} insertion={insertion} reach={reach} keyChecks={keyChecks} labelOf={partName} />
        ) : !current ? (
          <div className="space-y-2">
            <p className="text-[11px] text-white/60">{t('montage.noSteps')}</p>
            <div className="flex gap-1.5">
              <button type="button" className={`${BTN} bg-action! text-action-text!`} onClick={() => suggest()} disabled={suggesting} data-computing={suggesting || undefined} title={t('montage.suggestTitle', { shortcut: keyCombo('Z', ['cmd']) })}>
                {suggesting ? t('montage.suggesting') : t('montage.suggest')}
              </button>
              <button type="button" className={BTN} onClick={addStep}>{t('montage.addStep')}</button>
            </div>
          </div>
        ) : (
          <div className="space-y-3" data-testid="assembly-panel-form">
            {/* Title, note, order */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="w-6 h-6 shrink-0 rounded-full bg-white text-gray-900 text-[11px] font-bold flex items-center justify-center">{index + 1}</span>
                <CommitField
                  key={`t-${current.step.id}`}
                  value={current.step.title}
                  onCommit={(title) => store().updateAssemblyStep(current.step.id, { title })}
                  aria-label={t('montage.stepTitle')}
                  className="flex-1 min-w-0 bg-white/8 border border-white/15 rounded px-1.5 py-1 text-[11px] font-medium outline-none focus:border-action"
                />
              </div>
              <CommitField
                key={`n-${current.step.id}`}
                multiline
                value={current.step.note ?? ''}
                onCommit={(note) => store().updateAssemblyStep(current.step.id, { note })}
                placeholder={t('montage.notePlaceholder')}
                aria-label={t('montage.stepNote')}
                className="w-full resize-y bg-white/8 border border-white/15 rounded px-1.5 py-1 text-[10px] outline-none focus:border-action placeholder:text-white/30"
              />
              <div className="flex flex-wrap gap-1">
                <button type="button" className={BTN} onClick={() => move(index - 1)} disabled={index === 0} title={t('montage.moveEarlier')} aria-label={t('montage.moveEarlier')}>↑</button>
                <button type="button" className={BTN} onClick={() => move(index + 1)} disabled={index >= total - 1} title={t('montage.moveLater')} aria-label={t('montage.moveLater')}>↓</button>
                <button type="button" className={BTN} onClick={addStep} title={t('montage.addStepTitle')}>{t('montage.addStep')}</button>
                <button type="button" className={`${BTN} text-danger!`} onClick={() => store().removeAssemblyStep(current.step.id)} title={t('montage.removeStepTitle')}>
                  {t('montage.removeStep')}
                </button>
                <button type="button" className={BTN} onClick={split} disabled={!canSplit} title={canSplit ? t('montage.splitTitle') : t('montage.splitNone')} data-testid="assembly-split">
                  {t('montage.split')}
                </button>
                <button type="button" className={BTN} onClick={merge} disabled={index >= total - 1} title={t('montage.mergeTitle')} data-testid="assembly-merge">
                  {t('montage.merge')}
                </button>
              </div>
              {keysGone.length > 0 && (
                <p className={`text-[10px] ${STATE_CLASSES.warning.soft}`} data-testid="assembly-keydims-gone">{t('montage.keyDimsGone', { list: keysGone.join(', ') })}</p>
              )}
            </div>

            {/* What stands after the step (decision 0290): its parts in colour, those before grey, the rest of the piece as an
                outline, on the canvas's colour; no picture for a step without parts */}
            {stepMap && current.boards.length > 0 && (
              <img src={`data:image/svg+xml;utf8,${encodeURIComponent(stepMap)}`} alt={t('montage.stepMap', { n: index + 1 })} title={t('montage.stepMap', { n: index + 1 })}
                className="w-full h-28 object-contain rounded border border-chrome-border bg-canvas" data-testid="assembly-step-map" data-step={index} />
            )}

            {/* The fixed form of a step (decision 0215): what must hold before, what to do, what to check, the state after */}
            {(beforeLines.length > 0 || irreversible) && (
              <>
                <h3 className={PHASE} data-testid="assembly-phase" data-phase="before">{t('montage.phase.before')}</h3>
                {beforeLines.length > 0 && (
                  <ul className="space-y-0.5 text-[10px]" data-testid="assembly-step-before">{beforeLines.map((l, i) => <li key={i} className={lineClass(l)} data-warn={l.warn || undefined} data-kind={l.kind}>{l.text}</li>)}</ul>
                )}
                {/* A step that cannot be undone gets a hold point with more help (decisions 0183, 0215) */}
                <HoldPoint project={project} plan={plan} index={index} state={state} labelOf={partName} />
              </>
            )}

            <h3 className={PHASE} data-testid="assembly-phase" data-phase="do">{t('montage.phase.do')}</h3>
            {/* Parts of this step */}
            <section>
              <div className="flex items-center justify-between mb-1">
                <h4 className={LABEL}>{t('montage.parts')}</h4>
                {toAdd.length > 0 && (
                  <button type="button" className={BTN} onClick={() => store().assignBoardsToStep(toAdd, current.step.id)}>
                    {t('montage.addSelection', { count: toAdd.length })}
                  </button>
                )}
              </div>
              {current.boards.length === 0 ? (
                <>
                  <p className="text-[10px] italic text-white/40">{t('montage.noParts')}</p>
                  {/* E30: an empty step shows the parts not planned yet faint in the view, to be picked and added */}
                  {plan.unplanned.length > 0 && stepIsEmpty(project.assemblySteps, index) && (
                    <p className="mt-1 text-[10px] text-white/55" data-testid="assembly-unplanned-shown">{t('montage.unplannedShown')}</p>
                  )}
                </>
              ) : (
                <ul className="space-y-0.5" data-testid="assembly-step-parts">
                  {current.boards.map((p) => (
                    <li key={p.board.id} className="flex items-center gap-1.5 text-[10px]">
                      <button
                        type="button"
                        className="flex-1 min-w-0 text-left truncate hover:text-action"
                        onClick={() => selectBoard(p.assemblyId, p.board.id)}
                        title={assemblyPath(project.assemblies, p.assemblyId)}
                      >
                        <span className="font-mono text-white/70">{labels.get(p.board.id)}</span> {p.board.name} <span className="text-white/40 font-mono">{dims(p)}</span>
                      </button>
                      <button type="button" className={GRIP} onClick={() => open({ kind: 'part', id: p.board.id })}
                        title={t('montage.level.open')} aria-label={`${t('montage.level.open')}: ${partTitle(labels.get(p.board.id), p.board.name)}`} data-testid="assembly-open-part">›</button>
                      <select
                        value={current.step.id}
                        onChange={(e) => store().assignBoardsToStep([p.board.id], e.target.value === UNPLANNED ? null : e.target.value)}
                        className="w-20 shrink-0 text-[9px] bg-white/8 border border-white/15 text-white rounded px-1 py-0.5 outline-none"
                        aria-label={`${t('montage.moveTo')}: ${partTitle(labels.get(p.board.id), p.board.name)}`}
                        title={t('montage.moveTo')}
                      >
                        {stepOptions}
                      </select>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Can the parts of this step be put in, past what is installed before (utils/insertionPaths, decision 0141) */}
            {current.boards.length > 0 && (
              <section data-testid="assembly-step-insert">
                <h4 className={`${LABEL} mb-1`}>{t('montage.insert.title')}</h4>
                <ul className="space-y-0.5 text-[10px]">
                  {insertLines.length === 0
                    ? <li className="text-white/70">{t('montage.insert.free')}</li>
                    : insertLines.map((l, i) => <li key={i} className={lineClass(l)} data-warn={l.warn || undefined}>{l.text}</li>)}
                  {wayLines.map((l, i) => <li key={`w${i}`} className="text-white/70" data-testid="assembly-step-way">{l.text}</li>)}
                </ul>
                <p className="mt-1 text-[9px] text-white/35">{t('montage.insert.limits')}</p>
              </section>
            )}

            {/* Fixings of this step, from its joints */}
            <section>
              <h4 className={`${LABEL} mb-1`}>{t('montage.fasteners')}</h4>
              {fasteners.length === 0 ? (
                <p className="text-[10px] italic text-white/40">{t('montage.noFasteners')}</p>
              ) : (
                <ul className="space-y-0.5 text-[10px]" data-testid="assembly-step-fasteners">
                  {fasteners.map((l, i) => (
                    <li key={i} className="flex items-start gap-1">
                      <span className="flex-1 min-w-0">
                        <span className="font-mono font-bold tabular-nums">{l.qty} ×</span> {fastenerLabel(l, tr, lang)}
                        {l.note && <span className="text-white/45">, {l.note}</span>}
                      </span>
                      <button type="button" className={GRIP} onClick={() => open({ kind: 'fastener', index: i })}
                        title={t('montage.level.open')} aria-label={`${t('montage.level.open')}: ${fastenerLabel(l, tr, lang)}`} data-testid="assembly-open-fastener">›</button>
                    </li>
                  ))}
                </ul>
              )}
              {/* what the tool cannot reach at this step: a part installed before is in its path */}
              {blocked.length > 0 && (
                <div className="mt-1.5" data-testid="assembly-step-reach">
                  <h4 className={`text-[9px] font-bold uppercase tracking-widest ${STATE_CLASSES.critical.soft}`}>{t('montage.reachTitle')}</h4>
                  <ul className="space-y-0.5 text-[10px]">
                    {blocked.map((r, i) => <li key={i} className={r.sameStep ? STATE_CLASSES.warning.soft : STATE_CLASSES.critical.soft}>{reachText(r)}</li>)}
                  </ul>
                </div>
              )}
              {fasteners.length > 0 && (
                <p className="mt-1 text-[9px] text-white/35">{t('montage.reachLimits', { reach: TOOL_REACH_MM, diameter: TOOL_DIAMETER_MM })}</p>
              )}
            </section>

            {/* Hardware of this step, from its parts (utils/assemblySteps hardwareLines) */}
            <section>
              <h4 className={`${LABEL} mb-1`}>{t('montage.hardware')}</h4>
              {hardware.length === 0 ? (
                <p className="text-[10px] italic text-white/40">{t('montage.noHardware')}</p>
              ) : (
                <ul className="space-y-0.5 text-[10px]" data-testid="assembly-step-hardware">
                  {hardware.map((l) => (
                    <li key={l.hardwareId}>
                      <span className="font-mono font-bold tabular-nums">{l.qty} ×</span> {hardwareLabel(l, tr, lang)}
                      {l.accessories.map((a, i) => (
                        <div key={i} className="pl-4 text-white/60">+ <span className="font-mono tabular-nums">{a.qty.toLocaleString(lang)} ×</span> {a.name}{a.articleNo ? ` (${tr('montage.articleNo', { no: a.articleNo })})` : ''}</div>
                      ))}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Wall fixings made with the parts of this step (decision 0091) */}
            {fixings.length > 0 && (
              <section data-testid="assembly-step-wall">
                <h4 className={`${LABEL} mb-1`}>{t('montage.wallFixings')}</h4>
                <ul className="space-y-0.5 text-[10px]">{fixings.map((f, i) => <li key={i}>{f}</li>)}</ul>
              </section>
            )}

            {doLines.length > 0 && (
              <ul className="space-y-0.5 text-[10px]" data-testid="assembly-step-do">{doLines.map((l, i) => <li key={i} className={lineClass(l)} data-warn={l.warn || undefined} data-kind={l.kind}>{l.text}</li>)}</ul>
            )}

            <h3 className={PHASE} data-testid="assembly-phase" data-phase="check">{t('montage.phase.check')}</h3>
            {/* What must be right at this step: the joints, plumb, level, square, the wall, where there is play */}
            {checkLinesShown.length > 0 && (
              <ul className="space-y-0.5 text-[10px]" data-testid="assembly-step-checks">{checkLinesShown.map((l, i) => <li key={i} className={lineClass(l)} data-warn={l.warn || undefined} data-kind={l.kind}>{l.text}</li>)}</ul>
            )}


            {/* The key dimensions to check at this step: measured here, against their limits */}
            {keyDims.length > 0 && (
              <section data-testid="assembly-step-keydims">
                <h4 className={`${LABEL} mb-1`}>{t('keyDims.stepChecks')}</h4>
                <ul className="space-y-0.5 text-[10px]">{keyDims.map((l, i) => <li key={i} className={lineClass(l)} data-warn={l.warn || undefined}>{l.text}</li>)}</ul>
              </section>
            )}

            {/* where compensation is planned: the compensating parts of this step (decision 0153) */}
            <CompensationStepSection stepId={current.step.id} />

            {/* The design entries that name this step, checked as built after it (only with an entries file) */}
            <DesignStepSection stepId={current.step.id} />

            <h3 className={PHASE} data-testid="assembly-phase" data-phase="after">{t('montage.phase.after')}</h3>
            {/* Does what stands so far stand on its own (utils/buildStates, decision 0093) */}
            <section data-testid="assembly-step-state" data-computing={statesComputing || undefined}>
              {statesComputing
                ? <p className={`text-[10px] text-white/55 ${COMPUTING_DOT}`} data-testid="assembly-step-state-computing">{t('montage.state.computing')}</p>
                : <ul className="space-y-0.5 text-[10px]">{stateLines.map((l, i) => <li key={i} className={lineClass(l)} data-warn={l.warn || undefined}>{l.text}</li>)}</ul>}
            </section>
            {afterLines.length > 0 && (
              <ul className="space-y-0.5 text-[10px]" data-testid="assembly-step-after">{afterLines.map((l, i) => <li key={i} className={lineClass(l)} data-warn={l.warn || undefined} data-kind={l.kind}>{l.text}</li>)}</ul>
            )}
            <p className="text-[9px] text-white/35">{t('montage.state.limits')}</p>


            <div className="border-t border-white/10" />
            {/* Workshop tips that belong to this step, each with its source (utils/workshopTips, decision 0185) */}
            {stepTips.length > 0 && (
              <section>
                <h3 className={`${LABEL} mb-1`}>{t('tips.title')}</h3>
                <WorkshopTips tips={stepTips} tier="short" />
              </section>
            )}

            {/* Where the picture of this step in the instruction and the binder looks from (decision 0184) */}
            <StepViewPicker project={project} plan={plan} index={index} />
          </div>
        )}

        {/* Parts in no step */}
        {plan.unplanned.length > 0 && (
          <details className="text-[10px]" data-testid="assembly-unplanned">
            <summary className={`cursor-pointer select-none ${STATE_CLASSES.warning.soft}`}>
              {t('montage.unplannedCount', { count: plan.unplanned.length })}
            </summary>
            {current && (
              <button type="button" className={`${BTN} mt-1`} onClick={() => store().assignBoardsToStep(plan.unplanned.map((p) => p.board.id), current.step.id)}>
                {t('montage.addAllHere')}
              </button>
            )}
            <ul className="mt-1 space-y-0.5">
              {plan.unplanned.map((p) => (
                <li key={p.board.id} className="flex items-center gap-1.5">
                  <span className="flex-1 min-w-0 truncate" title={assemblyPath(project.assemblies, p.assemblyId)}>
                    <span className="font-mono text-white/70">{labels.get(p.board.id)}</span> {p.board.name} <span className="text-white/40 font-mono">{dims(p)}</span>
                  </span>
                  {current && (
                    <button type="button" className={BTN} onClick={() => store().assignBoardsToStep([p.board.id], current.step.id)}>
                      {t('montage.addHere')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      {/* Footer: re-suggest, print */}
      <div className="flex items-center gap-1.5 px-3 py-2 border-t border-white/8 shrink-0">
        {total > 0 && (
          <button type="button" className={BTN} onClick={() => suggest()} disabled={suggesting} data-computing={suggesting || undefined} title={t('montage.suggestTitle', { shortcut: keyCombo('Z', ['cmd']) })}>{suggesting ? t('montage.suggesting') : t('montage.suggest')}</button>
        )}
        {total > 0 && index > 0 && (
          <button type="button" className={BTN} onClick={() => suggest(index)} disabled={suggesting} title={t('montage.suggestHereTitle', { shortcut: keyCombo('Z', ['cmd']) })} data-testid="assembly-suggest-here">{t('montage.suggestHere')}</button>
        )}
        <span className="flex-1 text-[9px] text-white/35">{total > 0 ? t('montage.keysHint') : ''}</span>
        <button
          type="button"
          className={`${BTN} bg-action! text-action-text! hover:brightness-110`}
          onClick={print}
          disabled={total === 0}
          title={t('montage.printTitle')}
        >
          {t('montage.print')}
        </button>
      </div>
    </div>
  )
}
