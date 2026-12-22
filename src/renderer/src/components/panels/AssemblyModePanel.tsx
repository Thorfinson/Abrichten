import { useEffect, useMemo, useState } from 'react'
import { CloseButton, FIELD_SM_CLASS } from '../ui/Dialog'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore, topModal } from '../../store/useUIStore'
import { partsAtStep, planAssembly, fastenerLines, stepsOfOrderIn, hardwareLines, splitStep, splitTitle, mergeWithNext, carryStepIds, type Joining } from '../../utils/assemblySteps'
import { appWords } from '../../services/appWords'
import { buildStateLines, checkLines, fastenerLabel, hardwareLabel, insertionLines, insertionWayLines, keyDimensionStepLines, phaseLines, reachLines, stepLine, wallFixingLines, type StepLine, type Translate } from '../../utils/assemblyInstructions'
import { assemblyInstructionDocument } from '../../utils/instructionDocument'
import { releaseMarkOf } from '../../utils/releaseText'
import { insertionPaths, WAY_ROOM_MM, wayIn } from '../../utils/insertionPaths'
import { DesignStepSection } from '../../design/DesignMarks'
import { designStepLines } from '../../design/designOutputs'
import { useDesignReport, useDesignWords } from '../../design/designUi'
import { useDesignStore } from '../../design/useDesignStore'
import { CompensationStepSection } from '../modelling/CompensationStepSection'
import { crewParts, stepChecks } from '../../utils/buildStates'
import { suggestionCounts, suggestionLine } from '../../utils/assemblyOrderState'
import { partsAfterTheirLoad } from '../../utils/restingOn'
import { keyDimensionChecks } from '../../utils/keyDims'
import { renderAssemblySnapshots } from '../../utils/assemblySnapshots'
import { stepMapSvg } from '../../utils/assemblyLinePictures'
import { assemblyPath } from '../../utils/assemblyTree'
import { partRefs } from '../../utils/partRef'
import { useTexts } from '../../hooks/useTexts'
import { isTextLocked } from '../../store/designLock'
import { ShownText } from '../ui/ShownText'
import { TextField } from '../ui/TextField'
import { OutputLanguageSwitch } from '../manufacturing/OutputLanguageSwitch'
import { outputT, useOutputLang } from '../manufacturing/outputWords'
import { formatPlain } from '../../utils/units'
import { printHtml } from '../../utils/printHtml'
import { keyCombo } from '../../utils/shortcutKeys'
import { reachProblems, REACH_LIMITS } from '../../utils/drillingReach'
import { cannotBeUndone, stepTraits } from '../../utils/assemblyLevels'
import { tipsFor } from '../../utils/workshopTips'
import { useStepMarks } from './AssemblyWorkspace'
import { useSteps } from '../../store/useCheckRuns'
import { runInBackground } from '../../services/checkWorker'
import { stepsProject } from '../../services/checkJobs'
import { COMPUTING_DOT } from '../overlays/hudLight'
import { AssemblyHandgrip, AssemblyOverview, BTN, HoldPoint, LABEL, LevelCrumbs } from './AssemblyLevels'
import { AssemblyStepParts, type PartRowFacts } from './AssemblyStepParts'
import { HeadWithMethod, StateDot, StepLineList, StepLineView, leadClass } from './StepLines'
import { StepFasteners } from './StepFasteners'
import { PartRef } from '../ui/PartRef'
import { StepViewPicker } from './StepViewPicker'
import { WorkshopTips } from './WorkshopTips'

/** The heading of a phase of the step's fixed form (before, do, check, after): above the labels of its blocks */
const PHASE = 'text-[11px] font-bold text-white/85 uppercase tracking-widest border-t border-white/10 pt-2'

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
  // the three levels (decision 0183): 1 the overview, 2 the step, 3 a hand move of it
  const level = useUIStore((s) => s.assemblyLevel)
  const focus = useUIStore((s) => s.assemblyFocus)
  const setLevel = useUIStore((s) => s.setAssemblyLevel)
  const project = useProjectStore((s) => s.project)
  // the project's texts in the window's language (spec 13); the print is in the outputs' language (outputWords)
  const tx = useTexts()
  const printLang = useOutputLang()
  const store = useProjectStore.getState

  // (which plates are one part hangs on how the materials are bought, utils/supplyUnits onePartOf)
  const plan = useMemo(() => planAssembly(project), [project.assemblies, project.assemblySteps, project.customMaterials, project.materialStock])
  // fasteners whose tool path a part installed before crosses (spec 05, utils/drillingReach)
  const reach = useMemo(() => reachProblems(project), [project.assemblies, project.assemblySteps, project.customMaterials, project.materialStock]) // eslint-disable-line react-hooks/exhaustive-deps
  // how each part of each step can be put in, past what is installed before (utils/insertionPaths)
  const insertion = useMemo(() => (on ? insertionPaths(project) : []), [on, project.assemblies, project.assemblySteps, project.customMaterials, project.materialStock]) // eslint-disable-line react-hooks/exhaustive-deps
  // the steps a key dimension is checked at (utils/keyDims): splitting, merging and suggesting keep those ids where they can
  const keyChecks = useMemo(() => keyDimensionChecks(project), [project.assemblies, project.keyDimensions, project.assemblySteps, project.textLanguage]) // eslint-disable-line react-hooks/exhaustive-deps
  const named = useMemo(() => new Set(keyChecks.flatMap((c) => (c.dim.checkStepId ? [c.dim.checkStepId] : []))), [keyChecks])
  // what the optional design module says at each step (design/designOutputs), for the print in its language: null
  // without an entries file
  const designStatus = useDesignStore((s) => s.status)
  const designReport = useDesignReport()
  const designWords = useDesignWords()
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
  // the checked rows of the step's parts (AssemblyStepParts), of the step they were checked in
  const [checkedIn, setCheckedIn] = useState<{ step: string; ids: string[] }>({ step: '', ids: [] })
  // the planning tools of a step are shown on request (decision 0324); a step without parts starts with them, until
  // they are closed for it
  const edit = useUIStore((s) => s.assemblyEdit)
  const setEdit = useUIStore((s) => s.setAssemblyEdit)
  const [closedEmpty, setClosedEmpty] = useState<string | null>(null)
  // the step shown that had no parts when it was shown: its tools stay while it is shown, also once parts are added
  const [openedEmpty, setOpenedEmpty] = useState<string | null>(null)
  // "delete step" asks twice (decision 0292): the step whose delete waits for its confirmation
  const [removing, setRemoving] = useState<string | null>(null)

  // what stands after the shown step, in the frame of the whole piece: a small picture from the model's geometry
  // (decisions 0217, 0290), no WebGL
  const stepMap = useMemo(() => (on && level === 2 && index < total ? stepMapSvg(project, plan, index, '') : undefined), // eslint-disable-line react-hooks/exhaustive-deps
    [on, level, plan, index, total])
  // the marks of every step, a moment after the last change (shared with the step list on the left)
  const marks = useStepMarks(on)

  const shownId = plan.steps[index]?.step.id ?? null
  const shownEmpty = !!plan.steps[index] && partsAtStep(plan.steps[index]).length === 0
  useEffect(() => { setOpenedEmpty((was) => (shownEmpty ? shownId : was === shownId ? was : null)) }, [shownId, shownEmpty])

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
        // a confirmation or a row's menu takes its Esc back itself
        if ((e.target as HTMLElement | null)?.closest?.('[data-escape-own]')) return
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

  const current = plan.steps[index]
  // every part by id, with its label and name in the window's language (utils/partRef)
  const refs = partRefs(project.assemblies, tx)

  // a suggested step's title says what the step installs, and how it joins it where its joints say (utils/assemblySteps
  // joiningOf, decision 0214): "Korpus: Regal – verschrauben"; at most two ways, the one most joints use first; and which
  // of its group's parts it installs where the group comes in parts (stepTitleWith, decision 0337)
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
      // each title in both languages at once, the app's words around the texts it names as they stand in each
      // (utils/assemblySteps stepsOfOrderIn, decision 0427); one title in the window's where the project states no language
      const steps = [...kept, ...stepsOfOrderIn(o.result.order, now, outputT, () => crypto.randomUUID(), tx.lang)]
      // the order is a suggestion until a person confirms it (decision 0338); what the suggestion did is said in one
      // line, against the plan it replaced (decision 0337). It never blocks, and one undo takes it back
      store().applySuggestedSteps(carryStepIds(asked.assemblySteps ?? [], steps, named))
      setAssemblyStep(keep)
      const told = suggestionCounts(asked.assemblySteps?.length ?? 0, keep, o.result, { states, insertion })
      // the parts installed after a part that rests on them (decision 0339), of the plan taken and of the one before
      const lateNow = partsAfterTheirLoad(asked, steps).length, lateBefore = partsAfterTheirLoad(asked, asked.assemblySteps).length
      useUIStore.getState().setExportStatus(suggestionLine(tr, { ...told.now, partsAfterTheirLoad: lateNow }, told.before && { ...told.before, partsAfterTheirLoad: lateBefore }))
    })
  }
  // the checked rows of the shown step, those still in it
  const checked = current && checkedIn.step === current.step.id ? checkedIn.ids.filter((id) => current.step.boardIds.includes(id)) : []
  const setChecked = (ids: string[]): void => { if (current) setCheckedIn({ step: current.step.id, ids }) }
  // the checked parts of the shown step (else the parts of it selected in the model) into a new step right after it;
  // this step and the next as one
  const inStep = checked.length ? checked : current ? selectedBoardIds.filter((id) => current.step.boardIds.includes(id)) : []
  const canSplit = !!current && inStep.length > 0 && inStep.length < current.step.boardIds.length
  // the new step's title in both languages where the step's is (utils/assemblySteps splitTitle); merged notes in both
  // (mergeWithNext): what was translated stays translated
  const split = (): void => {
    if (!current || !canSplit) return
    const title = splitTitle(current.step, (l, words) => outputT(l)('montage.splitStepTitle', { title: words }), project.textLanguage, tx.lang)
    store().setAssemblySteps(splitStep(project.assemblySteps ?? [], current.step.id, inStep, { id: crypto.randomUUID(), ...title }))
  }
  const merge = (): void => {
    if (!current || index >= total - 1) return
    store().setAssemblySteps(mergeWithNext(project.assemblySteps ?? [], current.step.id, named, project.textLanguage))
  }
  const addStep = (): void => {
    // the app's word for a new step, in both languages (decision 0427)
    store().addAssemblyStep(t('montage.newStep'), total ? index + 1 : 0, appWords('montage.newStep'))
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
    // in the outputs' language (spec 13, decision 0431): its words, the project's texts with their tags (the document)
    const pt = outputT(printLang) as unknown as Translate
    const designLines = designStepLines({ status: designStatus }, designReport, { ...designWords, t: pt, lang: printLang })
    // the piece's strength, on the cover, for the loads set in the statics view
    const { staticLoadKg: payloadKg, staticOutsideLoad: outsideLoad } = useUIStore.getState()
    printHtml(assemblyInstructionDocument(project, { t: pt, lang: printLang, release: releaseMarkOf(project, pt, printLang), images, load: { payloadKg, outsideLoad }, ...(designLines ? { design: designLines } : {}), ...(states ? { states } : {}) }))
  }

  // a piece glued here goes in at its later step (decision 0466): picked, it is not offered to be moved into this one
  const toAdd = current ? selectedBoardIds.filter((id) => !current.step.boardIds.includes(id) && !current.glued.some((piece) => piece.some((p) => p.board.id === id))) : []
  const fasteners = current ? fastenerLines(current.joints) : []
  // the hardware the step fits: what is on its parts (a drawer's runner), with its accessories
  const hardware = current ? hardwareLines(current.boards.map((p) => p.board), project.customHardware) : []
  const partName = (id: string): string => refs.get(id)?.title ?? id
  // the step's check list and crew (utils/buildStates stepChecks), worked out once for its lines, its hold point, its
  // tips and the marks of its parts
  const list = current ? stepChecks(project, plan, current.index, state ?? undefined, stateBefore ?? undefined) : null
  const stateLines: StepLine[] = state ? buildStateLines(state, tr) : []
  const checks: StepLine[] = list ? checkLines(list, tr, lang) : []
  const fixings = current ? wallFixingLines(current.boards.map((p) => p.board), tr, lang, tx) : []
  // the key dimensions checked at this step (utils/keyDims, decision 0102), the lines the print and the binder have
  const keyDims = current ? keyDimensionStepLines(keyChecks, current.step.id, tr, tx) : []
  // key dimensions whose check step is gone (a step deleted, merged away, or a suggestion that could not keep it)
  const stepIds = new Set(plan.steps.map((s) => s.step.id))
  const keysGone = keyChecks.filter((c) => c.dim.checkStepId && !stepIds.has(c.dim.checkStepId)).map((c) => `K${c.n}`)
  // how the parts of this step can be put in (utils/insertionPaths): what is wrong, the order within the step, and the
  // way each part comes in, the one the arrow in the step's picture shows (decision 0212)
  const insertLines: StepLine[] = current ? insertionLines(insertion, current.index, tr) : []
  const wayLines: StepLine[] = current ? insertionWayLines(insertion, current.index, tr) : []
  // the fasteners of this step the tool cannot reach (utils/assemblyInstructions reachLines)
  const blockedLines = current ? reachLines(reach, current.index, tr) : []
  // what the step does, for its hold point and the workshop tips that belong to it (utils/assemblyLevels, utils/workshopTips)
  const traits = list ? stepTraits(list, fasteners, state ?? undefined) : []
  const irreversible = cannotBeUndone(traits)
  // a tip stands once: in the hold point where the step has one, else in the step's own list
  const holdTips = irreversible ? tipsFor({ traits }) : []
  const stepTips = tipsFor({ traits, roles: current?.boards.map((p) => p.board.role) ?? [] }).filter((tip) => !holdTips.includes(tip))
  // the check list in the step's fixed form (utils/assemblyInstructions phaseLines, decision 0215), as the print has it;
  // the compensating parts are the section below the checks (components/modelling CompensationStepSection)
  const beforeLines = phaseLines(checks, 'before'), doLines = phaseLines(checks, 'do'), afterLines = phaseLines(checks, 'after')
  const checkLinesShown = phaseLines(checks, 'check').filter((l) => l.kind !== 'adjust')
  // what each row of the parts list says about its part: the way it comes in, and what the check list names it for
  const facts = new Map<string, PartRowFacts>()
  if (current && list) {
    const fact = (id: string): PartRowFacts => { const f = facts.get(id) ?? {}; facts.set(id, f); return f }
    for (const p of insertion) if (p.step === current.index) { const f = fact(p.id); f.way = wayIn(p); if (p.state !== 'free') f.insert = p.state }
    for (const id of crewParts(list)) fact(id).twoPeople = true
    for (const i of list.items) {
      if (i.kind === 'toMeasure') for (const id of i.ids) fact(id).toMeasure = true
      if (i.kind === 'adjust') for (const p of i.parts) fact(p.id).compensates = true
    }
  }
  // the name of the hand move shown (level 3), for the breadcrumbs
  const gripName = level === 3 && focus && current
    ? focus.kind === 'part' ? refs.get(focus.id)?.label ?? focus.id : (fasteners[focus.index] ? fastenerLabel(fasteners[focus.index], tr, lang) : undefined)
    : undefined
  const open = (f: { kind: 'part'; id: string } | { kind: 'fastener'; index: number }): void => setLevel(3, f)
  const editing = !!current && (edit || ((shownEmpty || openedEmpty === current.step.id) && closedEmpty !== current.step.id))
  const toggleEdit = (): void => {
    if (!current) return
    if (editing) { setEdit(false); setClosedEmpty(current.step.id) } else { setEdit(true); setClosedEmpty(null) }
  }

  return (
    <div
      className="w-80 shrink-0 min-h-0 border-l border-chrome-border bg-chrome-bg text-white flex flex-col"
      onPointerDown={(e) => e.stopPropagation()}
      role="region"
      aria-label={t('montage.modeTitle')}
      data-testid="assembly-panel"
    >
      {/* Header: where you are, paging, close. The step's number and the count stand once, in the step's heading
          (decision 0324); the band above the canvas keeps its own line */}
      <div className="flex items-center gap-1.5 px-3 py-2 border-b border-white/8 shrink-0">
        <div className="flex-1 min-w-0"><LevelCrumbs index={index} total={total} grip={gripName} /></div>
        {total > 0 && (
          <>
            <button type="button" className={BTN} onClick={() => setAssemblyStep(index - 1)} disabled={index === 0}
              title={t('montage.prev')} aria-label={t('montage.prev')}>‹</button>
            <button type="button" className={BTN} onClick={() => setAssemblyStep(index + 1)} disabled={index >= total - 1}
              title={t('montage.next')} aria-label={t('montage.next')}>›</button>
          </>
        )}
        <span className="ml-1" />
        <CloseButton onClose={() => setAssemblyMode(false)} label={t('montage.close')} size="sm" />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2 space-y-3">
        {level === 1 && total > 0 ? (
          <AssemblyOverview project={project} plan={plan} marks={marks} checks={stepRun.fresh ? stepRun.result?.steps ?? null : null} index={index} />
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
          <div className="space-y-2" data-testid="assembly-panel-form">
            {/* The step: its number and title as a heading, its note as text. Reading comes first; "Edit" shows the
                planning tools — title and note as fields, order, add, split, merge, delete, suggest from here — and
                they are open as a step without parts starts (decision 0324) */}
            <div className="space-y-1.5">
              <div className="flow-root">
                <button type="button" className={`${BTN} float-right ml-2 ${editing ? 'bg-white/15! text-chrome-text!' : ''}`} onClick={toggleEdit}
                  aria-expanded={editing} aria-controls="assembly-edit-row" title={t('montage.editTitle')} data-testid="assembly-edit">{t('montage.edit')}</button>
                <h2 className="text-title font-semibold leading-snug break-words" data-testid="assembly-step-title">
                  <span className="mr-1.5 inline-block align-middle font-mono text-meta font-normal leading-4 px-1.5 rounded bg-white/10 text-chrome-text tabular-nums whitespace-nowrap"
                    title={t('montage.stepOf', { n: index + 1, total })} data-testid="assembly-step-label">{index + 1} / {total}</span>
                  {' '}{!editing && <ShownText kind="step" owner={current.step} path="title" testId="assembly-step-title-text" />}
                </h2>
              </div>
              {/* the step's title and note in the window's language, with their marks (spec 13) */}
              {!editing && tx('step', current.step, 'note').trim() && (
                <p className="text-meta text-chrome-secondary whitespace-pre-line break-words" data-testid="assembly-step-note"><ShownText kind="step" owner={current.step} path="note" /></p>
              )}
              {editing && (
                <div className="space-y-1.5" id="assembly-edit-row" data-testid="assembly-edit-row">
                  {/* edited in the window's language, the other's a click away (components/ui/TextField); one undo step per edit */}
                  <TextField
                    key={`t-${current.step.id}`}
                    target={{ step: current.step.id }} owner={current.step} path="title" required
                    onPlain={(title) => store().updateAssemblyStep(current.step.id, { title })}
                    label={t('montage.stepTitle')} disabled={isTextLocked('step', 'title')}
                    className={`${FIELD_SM_CLASS} w-full font-medium`} testId="assembly-step-title-field"
                  />
                  <TextField
                    key={`n-${current.step.id}`}
                    target={{ step: current.step.id }} owner={current.step} path="note" multiline
                    onPlain={(note) => store().updateAssemblyStep(current.step.id, { note })}
                    placeholder={t('montage.notePlaceholder')}
                    label={t('montage.stepNote')} disabled={isTextLocked('step', 'note')}
                    className={`${FIELD_SM_CLASS} w-full resize-y placeholder:text-white/30`} testId="assembly-step-note-field"
                  />
                  {/* built on the bench: the step's joined parts go in as one piece (utils/stepPieces, decision 0457) */}
                  <label className="flex items-start gap-1.5 text-[11px] text-chrome-secondary" title={t('montage.bench.hint')}>
                    <input type="checkbox" className="mt-0.5" checked={current.step.bench === true} data-testid="assembly-step-bench"
                      onChange={(e) => store().setAssemblyStepBench(current.step.id, e.target.checked)} />
                    {t('montage.bench.label')}
                  </label>
                  {/* two rows that never wrap, also in German at 1280 × 720: the step's place and shape, then what
                      reaches further */}
                  <div className="flex items-center gap-1 whitespace-nowrap">
                    <button type="button" className={BTN} onClick={() => move(index - 1)} disabled={index === 0} title={t('montage.moveEarlier')} aria-label={t('montage.moveEarlier')}>↑</button>
                    <button type="button" className={BTN} onClick={() => move(index + 1)} disabled={index >= total - 1} title={t('montage.moveLater')} aria-label={t('montage.moveLater')}>↓</button>
                    <button type="button" className={BTN} onClick={addStep} title={t('montage.addStepTitle')}>{t('montage.addStep')}</button>
                    <button type="button" className={BTN} onClick={split} disabled={!canSplit} title={canSplit ? t('montage.splitTitle') : t('montage.splitNone')} data-testid="assembly-split">
                      {t('montage.split')}
                    </button>
                    <button type="button" className={BTN} onClick={merge} disabled={index >= total - 1} title={t('montage.mergeTitle')} data-testid="assembly-merge">
                      {t('montage.merge')}
                    </button>
                  </div>
                  <div className="flex items-center gap-1 whitespace-nowrap">
                    {/* the steps before stay, the rest is suggested anew: it belongs to this step, not to the whole plan */}
                    {index > 0 && (
                      <button type="button" className={BTN} onClick={() => suggest(index)} disabled={suggesting} data-computing={suggesting || undefined}
                        title={t('montage.suggestHereTitle', { shortcut: keyCombo('Z', ['cmd']) })} data-testid="assembly-suggest-here">{t('montage.suggestHere')}</button>
                    )}
                    {/* deleting a step is the last of the row and asks twice (decision 0292); its parts become "not planned" */}
                    {removing === current.step.id
                      ? <button type="button" autoFocus className={`${BTN} ml-auto bg-danger! text-white! hover:brightness-110`} data-escape-own
                          onClick={() => { setRemoving(null); store().removeAssemblyStep(current.step.id) }}
                          onBlur={() => setRemoving(null)}
                          onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setRemoving(null) } }}
                          title={t('montage.removeStepTitle')} data-testid="assembly-remove-step-confirm">
                          {t('montage.removeStepConfirm')}
                        </button>
                      : <button type="button" className={`${BTN} ml-auto`} onClick={() => setRemoving(current.step.id)} title={t('montage.removeStepTitle')} data-testid="assembly-remove-step">
                          {t('montage.removeStep')}
                        </button>}
                  </div>
                </div>
              )}
              {/* a key dimension whose check step is gone: a marker and its number, the sentence in the body colour */}
              {keysGone.length > 0 && (
                <ul data-testid="assembly-keydims-gone"><StepLineView line={stepLine('keyDim', 'warning', keysGone.join(', '), t('montage.keyDimsGone'))} /></ul>
              )}
            </div>

            {/* What stands after the step (decision 0290): its parts in colour, those before grey, the rest of the piece as an
                outline, on the canvas's colour; no picture for a step without parts */}
            {stepMap && (
              <img src={`data:image/svg+xml;utf8,${encodeURIComponent(stepMap)}`} alt={t('montage.stepMap', { n: index + 1 })} title={t('montage.stepMap', { n: index + 1 })}
                className="w-full h-28 object-contain rounded border border-chrome-border bg-canvas" data-testid="assembly-step-map" data-step={index} />
            )}

            {/* The fixed form of a step (decision 0215): what must hold before, what to do, what to check, the state after.
                Every line is a marker, a lead and a sentence with its parts as chips (StepLines, decisions 0322, 0323) */}
            {(beforeLines.length > 0 || irreversible) && (
              <>
                <h3 className={PHASE} data-testid="assembly-phase" data-phase="before">{t('montage.phase.before')}</h3>
                <StepLineList lines={beforeLines} testId="assembly-step-before" />
                {/* A step that cannot be undone gets a hold point with more help (decisions 0183, 0215) */}
                {list && <HoldPoint checks={list} tips={holdTips} />}
              </>
            )}

            <h3 className={PHASE} data-testid="assembly-phase" data-phase="do">{t('montage.phase.do')}</h3>
            {/* The parts of this step, once: every other line names a part by its chip (decisions 0292, 0322) */}
            <AssemblyStepParts project={project} plan={plan} index={index} checked={checked} setChecked={setChecked} toAdd={toAdd}
              facts={facts} editing={editing} onOpen={(id) => open({ kind: 'part', id })} />

            {/* Can the parts of this step be put in, past what is installed before (utils/insertionPaths, decision 0141) */}
            {current.boards.length > 0 && (
              <section className="space-y-1" data-testid="assembly-step-insert">
                <HeadWithMethod method={t('montage.insert.limits', { room: WAY_ROOM_MM })}><h4 className={LABEL}>{t('montage.insert.title')}</h4></HeadWithMethod>
                {insertLines.length === 0 && <p className="text-meta text-chrome-secondary pl-4">{t('montage.insert.free')}</p>}
                <StepLineList lines={insertLines} />
                <StepLineList lines={wayLines} lineTestId="assembly-step-way" />
              </section>
            )}

            {/* Fixings of this step, from its joints */}
            <section className="space-y-1">
              <HeadWithMethod method={fasteners.length > 0 && t('montage.reachLimits', REACH_LIMITS)}><h4 className={LABEL}>{t('montage.fasteners')}</h4></HeadWithMethod>
              {fasteners.length === 0
                ? <p className="text-meta italic text-chrome-hint">{t('montage.noFasteners')}</p>
                : <StepFasteners lines={fasteners} onOpen={(i) => open({ kind: 'fastener', index: i })} />}
              {/* what the tool cannot reach at this step: a part installed before is in its path */}
              {blockedLines.length > 0 && (
                <div className="space-y-1" data-testid="assembly-step-reach">
                  <h4 className={`text-meta ${leadClass('critical')}`}>{t('montage.reachTitle')}</h4>
                  <StepLineList lines={blockedLines} />
                </div>
              )}
            </section>

            {/* Hardware of this step, from its parts (utils/assemblySteps hardwareLines) */}
            <section>
              <h4 className={`${LABEL} mb-1`}>{t('montage.hardware')}</h4>
              {hardware.length === 0 ? (
                <p className="text-meta italic text-chrome-hint">{t('montage.noHardware')}</p>
              ) : (
                <ul className="space-y-0.5 text-meta text-chrome-secondary" data-testid="assembly-step-hardware">
                  {hardware.map((l) => (
                    <li key={l.hardwareId}>
                      <span className="font-mono font-bold tabular-nums text-chrome-text">{l.qty} ×</span> {hardwareLabel(l, tr, lang)}
                      {l.accessories.map((a, i) => (
                        <div key={i} className="pl-4 text-chrome-muted">+ <span className="font-mono tabular-nums">{formatPlain(a.qty, lang, { digits: 3 })} ×</span>{' '}
                          {/* an item of the project's own names its accessories in the window's language, with their marks */}
                          {l.own ? <ShownText kind="hardware" owner={l.own} path={`accessories[${i}].name`} /> : a.name}
                          {a.articleNo ? ` (${tr('montage.articleNo', { no: a.articleNo })})` : ''}</div>
                      ))}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Wall fixings made with the parts of this step (decision 0091) */}
            {fixings.length > 0 && (
              <section className="space-y-1" data-testid="assembly-step-wall">
                <h4 className={LABEL}>{t('montage.wallFixings')}</h4>
                <StepLineList lines={fixings} />
              </section>
            )}

            <StepLineList lines={doLines} testId="assembly-step-do" />

            <h3 className={PHASE} data-testid="assembly-phase" data-phase="check">{t('montage.phase.check')}</h3>
            {/* What must be right at this step: the joints, plumb, level, square, the wall, where there is play */}
            <StepLineList lines={checkLinesShown} testId="assembly-step-checks" />

            {/* The key dimensions to check at this step: measured here, against their limits */}
            {keyDims.length > 0 && (
              <section className="space-y-1" data-testid="assembly-step-keydims">
                <h4 className={LABEL}>{t('keyDims.stepChecks')}</h4>
                <StepLineList lines={keyDims} />
              </section>
            )}

            {/* where compensation is planned: the compensating parts of this step (decision 0153) */}
            <CompensationStepSection stepId={current.step.id} />

            {/* The design entries that name this step, checked as built after it (only with an entries file) */}
            <DesignStepSection stepId={current.step.id} />

            <HeadWithMethod method={t('montage.state.limits')} top="top-2"><h3 className={PHASE} data-testid="assembly-phase" data-phase="after">{t('montage.phase.after')}</h3></HeadWithMethod>
            {/* Does what stands so far stand on its own (utils/buildStates, decision 0093) */}
            <section data-testid="assembly-step-state" data-computing={statesComputing || undefined}>
              {statesComputing
                ? <p className={`text-meta text-chrome-muted ${COMPUTING_DOT}`} data-testid="assembly-step-state-computing">{t('montage.state.computing')}</p>
                : <StepLineList lines={stateLines} />}
            </section>
            <StepLineList lines={afterLines} testId="assembly-step-after" />

            {/* Workshop tips that belong to this step and are not said in its hold point, each with its source
                (utils/workshopTips, decision 0185) */}
            {stepTips.length > 0 && (
              <section className="border-t border-white/10 pt-2">
                <h3 className={`${LABEL} mb-1`}>{t('tips.title')}</h3>
                <WorkshopTips tips={stepTips} tier="short" />
              </section>
            )}

            {/* Where the picture of this step in the instruction and the binder looks from (decision 0184): a planning
                tool, shown with the others */}
            {editing && <StepViewPicker project={project} plan={plan} index={index} />}
          </div>
        )}

        {/* Parts in no step: a marker and their count; each by its chip and its name in short */}
        {plan.unplanned.length > 0 && (
          <details className="text-meta" data-testid="assembly-unplanned">
            <summary className="cursor-pointer">
              <StateDot state="warning" className="align-middle mr-1.5" />
              <span className={leadClass('warning')}>{t('montage.unplannedCount', { count: plan.unplanned.length })}</span>
            </summary>
            {current && (
              <button type="button" className={`${BTN} mt-1`} onClick={() => store().assignBoardsToStep(plan.unplanned.map((p) => p.board.id), current.step.id)}>
                {t('montage.addAllHere')}
              </button>
            )}
            <ul className="mt-1 space-y-0.5">
              {plan.unplanned.map((p) => (
                <li key={p.board.id} className="flex items-center gap-1.5">
                  <PartRef id={p.board.id} className="shrink-0" />
                  {/* the chip with the part's label stands right before the name, in the window's language with its marks */}
                  <span className="flex-1 min-w-0 truncate text-chrome-secondary" title={`${partName(p.board.id)} · ${assemblyPath(project.assemblies, p.assemblyId)}`}><ShownText kind="board" owner={p.board} path="name" /></span>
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

      {/* Footer: the instruction. "Suggest an order" replaces the whole plan, so it stands with the overview (level 1);
          "suggest from here" is in the step's edit row (decision 0324). The instruction prints in the outputs' language,
          chosen here as in every output's frame (spec 13, decision 0431) */}
      <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 border-t border-white/8 shrink-0">
        {total > 0 && level === 1 && (
          <button type="button" className={BTN} onClick={() => suggest()} disabled={suggesting} data-computing={suggesting || undefined} title={t('montage.suggestTitle', { shortcut: keyCombo('Z', ['cmd']) })} data-testid="assembly-suggest">{suggesting ? t('montage.suggesting') : t('montage.suggest')}</button>
        )}
        <span className="flex-1" />
        {total > 0 && <OutputLanguageSwitch />}
        <button
          type="button"
          className={`${BTN} bg-action! text-action-text! hover:brightness-110`}
          onClick={print}
          disabled={total === 0}
          title={t('montage.printTitle')}
          data-testid="assembly-print"
        >
          {t('montage.print')}
        </button>
      </div>
    </div>
  )
}
