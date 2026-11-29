import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Project } from '../../types/furniture'
import { useProjectStore } from '../../store/useProjectStore'
import { useStatics, useSteps, useStepsWanted } from '../../store/useCheckRuns'
import { usePartLabels } from '../../hooks/usePartLabels'
import { partTitle } from '../../utils/partLabel'
import { isDragActive } from '../../utils/transformLock'
import { collectDrillings, type DrillingPlan } from '../../utils/drillings'
import { collectFindings, withDesignFindings, type CrossCheckFinding, type FindingList } from '../../utils/findings'
import { applyStates, boardsById, type StatedList } from '../../utils/findingStates'
import type { StaticSimulation } from '../../services/static-sim'
import type { StepsResult } from '../../services/checkJobs'
import { readCrossChecks } from './crossCheckSource'
import { useDesignLayer } from './designFindings'
import { seenOf, useSeenFindings } from './seenFindings'

/** A moment after the last change the drilling list and the cross-checks of the outputs are worked out (on this thread) */
const FIRST_MS = 400

/** The checks of the list worked out on this thread: the drilling list and the cross-checks of the outputs */
interface Light {
  project: Project
  lang: string
  drillings: DrillingPlan
  cross: CrossCheckFinding[]
}

/** The last ones, shared by every place that shows the findings (the HUD light, the list, the manufacturing workspace) */
let shared: Light | null = null
/** The list of the checks made from them (without the design module's entries), shared the same way: one list object
 *  for every place, so the design module is handed one reading of it (./designFindings useDesignLayer) */
let sharedList: { project: Project; lang: string; light: Light | null; sim: StaticSimulation | undefined; steps: StepsResult | undefined; list: FindingList } | null = null
const sameLight = (h: Light | null, project: Project, lang: string): h is Light => !!h && h.project === project && h.lang === lang

/**
 * The one list of findings of every check (utils/findings, decision 0180) for the window. The statics and the checks of
 * every assembly step are worked out in the background (store/useCheckRuns, decision 0260), the drilling list and the
 * cross-checks a moment after the last change, never during a drag; until a check's result for the model now is there,
 * its kinds are pending, never "nothing found". The checks of the steps are worked out only while something looks at
 * them (useStepsWanted: the assembly or manufacturing workspace, this list, the assistant); else they stay pending.
 * Null before the first result. The design module's entries are read after the other checks, against their findings
 * (an entry may point at one), and with them where the person stands with each finding (utils/findingStates, decision
 * 0233): accepted by an entry of the design module, seen as the window remembers it (./seenFindings), else open.
 */
export function useFindings(): StatedList | null {
  const { t, i18n } = useTranslation()
  const lang = i18n.language === 'en' ? 'en' : 'de'
  const project = useProjectStore((s) => s.project)
  const labels = usePartLabels()
  const seen = useSeenFindings((s) => seenOf(s, project.id))
  const statics = useStatics()
  const steps = useSteps(useStepsWanted())
  const [light, setLight] = useState<Light | null>(() => (sameLight(shared, project, lang) ? shared : null))

  useEffect(() => {
    if (sameLight(shared, project, lang)) { setLight(shared); return }
    let timer: ReturnType<typeof setTimeout> | undefined
    const run = (): void => {
      if (isDragActive()) { timer = setTimeout(run, FIRST_MS); return }
      if (!sameLight(shared, project, lang)) shared = { project, lang, drillings: collectDrillings(project), cross: readCrossChecks(project, (k, v) => t(k, v ?? {}), lang) }
      setLight(shared)
    }
    timer = setTimeout(run, FIRST_MS)
    return () => clearTimeout(timer)
  }, [project, lang]) // eslint-disable-line react-hooks/exhaustive-deps

  const names = useMemo(() => new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, partTitle(labels.get(b.id), b.name)])), [project.assemblies, labels])
  // the list of every check but the design module's entries; results worked out for an older version of the model are
  // not shown as this one's: those kinds are pending
  const base = useMemo(() => {
    const fresh = sameLight(light, project, lang) ? light : null
    const sim = statics.fresh ? statics.result! : undefined
    const stepResults = steps.fresh ? steps.result! : undefined
    if (!fresh && !sim && !stepResults) return null
    if (sharedList && sharedList.project === project && sharedList.lang === lang && sharedList.light === fresh && sharedList.sim === sim && sharedList.steps === stepResults) return sharedList.list
    const list = collectFindings(project, { t: (k, v) => t(k, v ?? {}), lang, unit: project.displayUnit, part: (id) => names.get(id) ?? id }, {
      statics: sim,
      drillings: fresh?.drillings,
      steps: stepResults?.steps,
      crossChecks: fresh?.cross,
      suggested: stepResults?.suggested,
      design: null
    })
    sharedList = { project, lang, light: fresh, sim, steps: stepResults, list }
    return list
  }, [light, project, statics, steps, names, t, lang])
  // the entries: those not OK yet as findings, and those that accept a finding of the list (null without an entries file)
  const design = useDesignLayer(base)
  return useMemo(
    () => (base ? applyStates(withDesignFindings(base, design.findings), boardsById(project), { acceptances: design.acceptances, seen }) : null),
    [base, design, project, seen]
  )
}

/**
 * What the findings' light says beside its counts (decision 0260): a check of the list is being worked out in the
 * background (the counts are those of what is there), and whether the checks of the assembly steps wait until
 * something looks at them (useStepsWanted) — they are pending then, and the light names them so.
 */
export function useFindingsRuns(): { computing: boolean; stepsWaiting: boolean } {
  const statics = useStatics()
  const wanted = useStepsWanted()
  const steps = useSteps(wanted)
  return { computing: statics.computing || steps.computing, stepsWaiting: !wanted && !steps.fresh }
}
