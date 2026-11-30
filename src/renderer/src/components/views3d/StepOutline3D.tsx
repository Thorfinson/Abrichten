import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { CANVAS } from '../canvasTheme'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore, shownStep } from '../../store/useUIStore'
import { assemblyCounts } from '../../utils/activeParts'
import { buildStepOutline, outlineRange, type StepOutline } from '../../utils/stepOutline'
import type { Assembly, AssemblyStep } from '../../types/furniture'

/** One line material for the outline, never disposed: a chrome grey, no state's colour and not the workspace's hue.
 *  It writes no depth, so it never hides a part; a part in front of it hides it. */
const MATERIAL = new THREE.LineBasicMaterial({ color: CANVAS.finishedOutline, depthWrite: false })
/** Not to be picked: no ray ever hits it */
const NO_RAY = (): void => {}

/** An outline and the steps it was built for (its ranges are theirs) */
interface Built { outline: StepOutline; steps: AssemblyStep[] | undefined }

/**
 * The outline's buffer for the model and the steps as they are, built in a task of its own after the step view has
 * shown: entering the workspace and loading a project do not wait for it (the step comes first, its context a moment
 * later). While a newer one is being built the one before stays, with the steps it was built for.
 */
function useBuiltOutline(on: boolean, assemblies: Assembly[], steps: AssemblyStep[] | undefined): Built | null {
  const [built, setBuilt] = useState<Built | null>(null)
  useEffect(() => {
    if (!on) { setBuilt(null); return }
    const id = setTimeout(() => setBuilt({ outline: buildStepOutline(assemblies.filter(assemblyCounts).flatMap((a) => a.boards), steps), steps }), 0)
    return () => clearTimeout(id)
  }, [on, assemblies, steps])
  return on ? built : null
}

/**
 * The outline of the finished piece in the step view (decision 0327): what the shown step does not show yet — the
 * parts of later steps and the parts in no step — as faint edges, so an early step is seen where in the piece it works
 * (the step panel's picture does the same, decision 0290). A view only:
 * - not to be picked, and no part of what Ctrl+A, the marquee or any layer takes for shown (store viewHiddenIds keeps
 *   its meaning: these parts are hidden);
 * - while the shown step holds no part, the parts in no step are the view's own, faint and pickable (decision 0186), so
 *   they are left out here;
 * - framing reads the model, not the scene, so it frames the same with or without it.
 * Stepping costs nothing: every part's edges are made once and lie in one geometry in the order in which the parts go
 * in (utils/stepOutline); a step only sets from where on it is drawn.
 */
export function StepOutline3D() {
  const current = useUIStore(shownStep)
  const wanted = useUIStore((s) => s.showFinishedOutline)
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const steps = useProjectStore((s) => s.project.assemblySteps)
  const built = useBuiltOutline(wanted && current >= 0 && !!steps?.length, assemblies, steps)
  const outline = built?.outline ?? null
  const geometry = useMemo(() => {
    if (!outline) return null
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(outline.positions, 3))
    return g
  }, [outline])
  useEffect(() => () => geometry?.dispose(), [geometry])
  const range = built ? outlineRange(built.outline, built.steps, current) : null
  const start = range?.start ?? 0
  const count = range?.count ?? 0
  // the step shown: only what is drawn of the one geometry changes
  useLayoutEffect(() => { geometry?.setDrawRange(start, count) }, [geometry, start, count])
  if (!geometry || count === 0) return null
  return <lineSegments name="step-outline" geometry={geometry} material={MATERIAL} raycast={NO_RAY} frustumCulled={false} />
}
