import { useContext, useEffect, useMemo, useState } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useProjectStore } from '../../store/useProjectStore'
import { CanvasViewContext, shownStep, useUIStore } from '../../store/useUIStore'
import { planAssembly, type PlacedBoard } from '../../utils/assemblySteps'
import { partLabel, partTitle } from '../../utils/partLabel'
import { CALLOUTS_MAX, calloutIds, partMiddle } from '../../utils/stepCallouts'
import { StepLabels3D, type StepLabel } from './StepLabels3D'

const NO_PARTS: PlacedBoard[] = []
const NO_LABELS: StepLabel[] = []

/**
 * The part of the shown step under the pointer, while `on`: the nearest of the step's own parts on the ray through the
 * pointer, asked once a frame at most while the pointer moves over the view, and written only when it changes. It
 * goes when the pointer leaves the view (not when it moves onto a label of the view).
 */
function usePointedPart(ids: readonly string[], on: boolean): string | null {
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  const [pointed, setPointed] = useState<string | null>(null)
  useEffect(() => {
    if (!on) { setPointed(null); return }
    const el = gl.domElement
    const wanted = new Set(ids)
    const caster = new THREE.Raycaster()
    const at = new THREE.Vector2()
    let frame = 0, x = 0, y = 0
    const look = (): void => {
      frame = 0
      const rect = el.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      at.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1)
      caster.setFromCamera(at, camera)
      const meshes: THREE.Object3D[] = []
      scene.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh && wanted.has(o.name)) meshes.push(o) })
      const id = caster.intersectObjects(meshes, false)[0]?.object.name ?? null
      setPointed((p) => (p === id ? p : id))
    }
    const onMove = (e: PointerEvent): void => {
      if (e.buttons !== 0) return
      x = e.clientX; y = e.clientY
      if (!frame) frame = requestAnimationFrame(look)
    }
    const onLeave = (): void => setPointed(null)
    // the labels of the view lie in the canvas' own box: leaving the canvas for one of them is not leaving the view
    const box = el.parentElement
    el.addEventListener('pointermove', onMove)
    box?.addEventListener('pointerleave', onLeave)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      el.removeEventListener('pointermove', onMove)
      box?.removeEventListener('pointerleave', onLeave)
    }
  }, [on, ids, gl, camera, scene])
  return on ? pointed : null
}

/**
 * The step's picture in the step view (decision 0350): what a printed instruction draws into a step's picture, on the
 * live model — here the numbers of the step's parts. Only for the shown step: the parts of earlier steps carry nothing.
 * A view only, like the outline of the finished piece (decision 0327): it changes nothing of what is selected, hidden
 * or framed, and no printed or drawn picture reads it.
 */
export function StepPicture3D() {
  const current = useUIStore(shownStep)
  const planned = useProjectStore((s) => (s.project.assemblySteps?.length ?? 0) > 0)
  return current >= 0 && planned ? <ShownStep index={current} /> : null
}

function ShownStep({ index }: { index: number }) {
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const steps = useProjectStore((s) => s.project.assemblySteps)
  const numbers = useUIStore((s) => s.showStepNumbers)
  const selectedIds = useUIStore((s) => s.selectedBoardIds)
  // in the four-view layout the labels are written in the 3D quadrant only, so each shows once
  const forcedView = useContext(CanvasViewContext)
  const labelsHere = forcedView === null || forcedView === '3d'

  // the parts of the shown step as the plan has them: of the assemblies that count, each part in its first step
  const plan = useMemo(() => planAssembly(useProjectStore.getState().project), [assemblies, steps]) // eslint-disable-line react-hooks/exhaustive-deps
  const parts = plan.steps[index]?.boards ?? NO_PARTS
  const ids = useMemo(() => parts.map((p) => p.board.id), [parts])
  const selected = useMemo(() => new Set(selectedIds), [selectedIds])
  // a step of many parts shows a number where it is asked for: under the pointer, and on what is selected
  const pointed = usePointedPart(ids, numbers && labelsHere && ids.length > CALLOUTS_MAX)

  const callouts = useMemo((): StepLabel[] => {
    if (!numbers || !labelsHere || parts.length === 0) return NO_LABELS
    const byId = new Map(parts.map((p) => [p.board.id, p]))
    const assemblyOf = new Map(assemblies.map((a) => [a.id, a]))
    return calloutIds(ids, selected, pointed).flatMap((id) => {
      const { board, assemblyId } = byId.get(id)!
      const assembly = assemblyOf.get(assemblyId)
      if (!assembly) return []
      // the label the cutting list and the print call the part by (utils/partLabel)
      const label = partLabel(assembly, board)
      return [{
        id: `part:${id}`, kind: 'callout' as const, at: partMiddle(board), text: label, hint: partTitle(label, board.name), chosen: selected.has(id),
        // a click selects the part, as a click on the part does (views3d/Board3D)
        pick: (e: React.MouseEvent) => {
          const ui = useUIStore.getState()
          if (e.ctrlKey || e.metaKey) ui.toggleBoardSelection(assemblyId, id)
          else ui.selectBoard(assemblyId, id)
        }
      }]
    })
  }, [numbers, labelsHere, parts, ids, selected, pointed, assemblies])

  return <StepLabels3D labels={callouts} />
}
