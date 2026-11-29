import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Project } from '../../types/furniture'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { staticSimulation } from '../../store/useStaticStore'
import { usePartLabels } from '../../hooks/usePartLabels'
import { partTitle } from '../../utils/partLabel'
import { isDragActive } from '../../utils/transformLock'
import { collectDrillings, type DrillingPlan } from '../../utils/drillings'
import { buildStates } from '../../utils/buildStates'
import { insertionPaths, type PartInsertion } from '../../utils/insertionPaths'
import { insertionBySuggestedOrder } from '../../utils/insertionSuggested'
import { reachProblems } from '../../utils/drillingReach'
import { collectFindings, type CrossCheckFinding, type StepResults } from '../../utils/findings'
import { applyNotes, boardsById, type NotedList } from '../../utils/findingNotes'
import type { StaticSimulation } from '../../services/static-sim'
import type { OutsideLoad } from '../../utils/stability'
import { readCrossChecks } from './crossCheckSource'
import { gradedMaterials } from '../../utils/materialGrades'
import { useDesignFindings } from './designFindings'

/** A moment after the last change the checks that cost a run are worked out (they run on the interface thread) */
const FIRST_MS = 400
/** The checks of every step (a statics run per step) a moment later still, so typing and dragging stay smooth */
const STEPS_MS = 1200

interface Heavy {
  project: Project
  payloadKg: number
  outsideLoad: OutsideLoad
  sim: StaticSimulation
  drillings: DrillingPlan
  cross: CrossCheckFinding[]
  /** undefined: not worked out yet; null: no steps */
  steps?: StepResults | null
  /** without planned steps: what cannot be put in along the suggested order (utils/insertionSuggested) */
  suggested?: PartInsertion[] | null
}

/** The last results, shared by every place that shows the findings (the HUD light, the list, the manufacturing workspace) */
let shared: Heavy | null = null
const sameInputs = (h: Heavy | null, project: Project, payloadKg: number, outsideLoad: OutsideLoad): h is Heavy =>
  !!h && h.project === project && h.payloadKg === payloadKg && h.outsideLoad === outsideLoad

/**
 * The one list of findings of every check (utils/findings, decision 0180) for the window: the statics, the drilling
 * list and the cross-checks are worked out a moment after the last change, the checks of every step a moment later,
 * never during a drag; until then their kinds are pending, never "nothing found". Null before the first run.
 * With where the person stands with each finding, from the project's notes (utils/findingNotes, decision 0211).
 */
export function useFindings(): NotedList | null {
  const { t, i18n } = useTranslation()
  const lang = i18n.language === 'en' ? 'en' : 'de'
  const project = useProjectStore((s) => s.project)
  const payloadKg = useUIStore((s) => s.staticLoadKg)
  const outsideLoad = useUIStore((s) => s.staticOutsideLoad)
  const labels = usePartLabels()
  const design = useDesignFindings()
  const [heavy, setHeavy] = useState<Heavy | null>(() => (sameInputs(shared, project, payloadKg, outsideLoad) ? shared : null))

  useEffect(() => {
    if (sameInputs(shared, project, payloadKg, outsideLoad)) {
      setHeavy(shared)
      if (shared.steps !== undefined) return
    }
    let first: ReturnType<typeof setTimeout> | undefined
    let second: ReturnType<typeof setTimeout> | undefined
    const runSteps = (): void => {
      if (isDragActive()) { second = setTimeout(runSteps, FIRST_MS); return }
      const base = sameInputs(shared, project, payloadKg, outsideLoad) ? shared : null
      if (!base) return
      const hasSteps = (project.assemblySteps?.length ?? 0) > 0
      const steps: StepResults | null = hasSteps ? { states: buildStates(project), insertion: insertionPaths(project), reach: reachProblems(project) } : null
      // no steps planned: the suggested order is asked whether every part can be put in
      shared = { ...base, steps, suggested: hasSteps ? null : insertionBySuggestedOrder(project)?.problems ?? null }
      setHeavy(shared)
    }
    const runFirst = (): void => {
      if (isDragActive()) { first = setTimeout(runFirst, FIRST_MS); return }
      if (!sameInputs(shared, project, payloadKg, outsideLoad)) {
        // graded materials as their grade says (decision 0154), as the statics view and the findings document read them
        const sim = staticSimulation(project.assemblies, payloadKg, gradedMaterials(project), project.customHardware, project.hardwareBridges, outsideLoad)
        shared = { project, payloadKg, outsideLoad, sim, drillings: collectDrillings(project), cross: readCrossChecks(project, (k, v) => t(k, v ?? {}), lang) }
        setHeavy(shared)
      }
      second = setTimeout(runSteps, STEPS_MS - FIRST_MS)
    }
    first = setTimeout(runFirst, sameInputs(shared, project, payloadKg, outsideLoad) ? 0 : FIRST_MS)
    return () => { clearTimeout(first); clearTimeout(second) }
  }, [project, payloadKg, outsideLoad]) // eslint-disable-line react-hooks/exhaustive-deps

  const names = useMemo(() => new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, partTitle(labels.get(b.id), b.name)])), [project.assemblies, labels])
  return useMemo(() => {
    if (!heavy) return null
    // results worked out for an older version of the model are not shown as this one's: those kinds are pending
    const fresh = heavy.project === project && heavy.payloadKg === payloadKg && heavy.outsideLoad === outsideLoad
    const list = collectFindings(project, { t: (k, v) => t(k, v ?? {}), lang, unit: project.displayUnit, part: (id) => names.get(id) ?? id }, {
      statics: fresh ? heavy.sim : undefined,
      drillings: fresh ? heavy.drillings : undefined,
      steps: fresh ? heavy.steps : undefined,
      crossChecks: fresh ? heavy.cross : undefined,
      suggested: fresh ? heavy.suggested : undefined,
      design
    })
    return applyNotes(list, project.findingNotes, boardsById(project))
  }, [heavy, project, payloadKg, outsideLoad, design, names, t, lang])
}
