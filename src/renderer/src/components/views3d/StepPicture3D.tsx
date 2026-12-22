import { useContext, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useProjectStore } from '../../store/useProjectStore'
import { useWays } from '../../store/useCheckRuns'
import { CanvasViewContext, shownStep, useUIStore } from '../../store/useUIStore'
import { partsAtStep, planAssembly } from '../../utils/assemblySteps'
import { computeJointPosition } from '../../utils/geometry'
import { partOnModel, partRefs } from '../../utils/partRef'
import { useTexts } from '../../hooks/useTexts'
import { CALLOUTS_MAX, calloutIds, partMiddle } from '../../utils/stepCallouts'
import { fastenersByKind, fastenerTags } from '../../utils/stepFasteners'
import { benchBuild, orderInStep, stepMotion, type StepMotion } from '../../utils/stepMotion'
import { fixingPlay, stepBodies, stepFixings } from '../../utils/stepFixings'
import { piecesOf, stepPieces } from '../../utils/stepPieces'
import { markRadius } from '../../utils/stepPictureMarks'
import { partWays, stepArrows, stepMarks, type StepArrow } from '../../utils/stepWays'
import { formatPlain } from '../../utils/units'
import { CANVAS } from '../canvasTheme'
import { StepArrows3D } from './StepArrows3D'
import { StepLabels3D, type StepLabel } from './StepLabels3D'
import { StepMotion3D } from './StepMotion3D'
import { StepFixings3D } from './StepFixings3D'

const NO_LABELS: StepLabel[] = []
const NO_ARROWS: StepArrow[] = []
const NO_MOTION: StepMotion = { parts: [], total: 0 }
/** A joint lit while the pointer is on its fasteners' count: one shape made once, in the workspace's hue, over the
 *  model and never picked */
const LIGHT_SHAPE = new THREE.SphereGeometry(1, 16, 12)
const LIGHT = new THREE.MeshBasicMaterial({ color: CANVAS.wsAssembly, depthTest: false, depthWrite: false, transparent: true, opacity: 0.85 })
const NO_RAY = (): void => {}
/** The sign of a mark, one per state, so it reads without its colour: out of reach, no way in, not known */
const MARK_SIGN = { reach: '!', blocked: '✕', unknown: '?' } as const

/**
 * The part of the shown step under the pointer, while `on`: the nearest of the step's own parts on the ray through the
 * pointer, asked once a frame at most while the pointer moves over the view, and written only when it changes. It
 * goes when the pointer leaves the view (not when it moves onto a label of the view).
 */
function usePointedPart(ids: readonly string[], on: boolean): string | null {
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  // the box the view's own labels lie in, over the canvas (where the view's events are connected, and drei's Html goes)
  const connected = useThree((s) => s.events.connected) as HTMLElement | undefined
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
    // the labels of the view lie in the view's box, over the canvas: leaving the canvas for one of them is not leaving
    // the view
    const box = connected ?? el.parentElement
    el.addEventListener('pointermove', onMove)
    box?.addEventListener('pointerleave', onLeave)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      el.removeEventListener('pointermove', onMove)
      box?.removeEventListener('pointerleave', onLeave)
    }
  }, [on, ids, gl, camera, scene, connected])
  return on ? pointed : null
}

/**
 * The step's picture in the step view (decision 0350): what a printed instruction draws into a step's picture, on the
 * live model — the numbers of the step's parts, an arrow for the way each comes in, a mark where a part has no free
 * way or a fastener is out of the tool's reach, and the count of each kind of fastener the step drives. Only for the
 * shown step: the parts of earlier steps carry nothing.
 * The ways and the reach are worked out in the background (store/useCheckRuns useWays, decisions 0260, 0465): until those of the model as it is are there, no arrow and no mark is drawn — a way is never shown
 * that the check did not find. A view only, like the outline of the finished piece (decision 0327): it changes nothing
 * of what is selected, hidden or framed, and no printed or drawn picture reads it.
 *
 * The step first, its picture a moment later: the picture is mounted in a task of its own after the step view has
 * shown, so entering the workspace does not wait for it (as for the outline). Stepping through does not wait either:
 * once mounted, the picture follows the shown step in the same render.
 */
export function StepPicture3D() {
  const current = useUIStore(shownStep)
  const planned = useProjectStore((s) => (s.project.assemblySteps?.length ?? 0) > 0)
  const on = current >= 0 && planned
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    if (!on) { setMounted(false); return }
    const id = setTimeout(() => setMounted(true), 0)
    return () => clearTimeout(id)
  }, [on])
  return on && mounted ? <ShownStep index={current} /> : null
}

function ShownStep({ index }: { index: number }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const tx = useTexts()
  const steps = useProjectStore((s) => s.project.assemblySteps)
  // how the materials are bought says which plates are one part (utils/supplyUnits onePartOf)
  const customMaterials = useProjectStore((s) => s.project.customMaterials)
  const materialStock = useProjectStore((s) => s.project.materialStock)
  const numbers = useUIStore((s) => s.showStepNumbers)
  const waysOn = useUIStore((s) => s.showStepWays)
  const selectedIds = useUIStore((s) => s.selectedBoardIds)
  // in the four-view layout the labels are written in the 3D quadrant only, so each shows once
  const forcedView = useContext(CanvasViewContext)
  const labelsHere = forcedView === null || forcedView === '3d'

  // the parts of the shown step as the plan has them: of the assemblies that count, each part in its first step, or the
  // pieces it glues for later steps (decision 0466)
  const plan = useMemo(() => planAssembly(useProjectStore.getState().project), [assemblies, steps, customMaterials, materialStock]) // eslint-disable-line react-hooks/exhaustive-deps
  const parts = useMemo(() => (plan.steps[index] ? partsAtStep(plan.steps[index]) : []), [plan, index])
  const ids = useMemo(() => parts.map((p) => p.board.id), [parts])
  const selected = useMemo(() => new Set(selectedIds), [selectedIds])
  // a step of many parts shows a number where it is asked for: under the pointer, and on what is selected
  const pointed = usePointedPart(ids, numbers && labelsHere && ids.length > CALLOUTS_MAX)

  const callouts = useMemo((): StepLabel[] => {
    if (!numbers || !labelsHere || parts.length === 0) return NO_LABELS
    // the label the cutting list and the print call the part by, from the one place a reference to a part takes it
    // from (utils/partRef): the number on the model is the number of the step panel's chip
    const refs = partRefs(assemblies, tx)
    return calloutIds(ids, selected, pointed).flatMap((id) => {
      const ref = refs.get(id)
      if (!ref) return []
      return [{
        id: `part:${id}`, kind: 'callout' as const, at: partMiddle(ref.board), chosen: selected.has(id),
        // what is written on the cut piece, where something is, else the number (decision 0467)
        text: partOnModel(ref), hint: ref.mark ? `${ref.title} · ${t('partRef.mark', { mark: ref.mark })}` : ref.title,
        // a click selects the part, as a click on the part does (views3d/Board3D): the view stays where it is
        pick: (e: React.MouseEvent) => {
          const ui = useUIStore.getState()
          if (e.ctrlKey || e.metaKey) ui.toggleBoardSelection(ref.assemblyId, id)
          else ui.selectBoard(ref.assemblyId, id)
        }
      }]
    })
  }, [numbers, labelsHere, parts, ids, selected, pointed, assemblies, tx, t])

  // how the parts come in and what is out of reach, worked out in the background for the model as it is, ahead of the
  // build states of every step (decision 0465)
  const checks = useWays()
  const ways = useMemo(() => (checks ? partWays(checks.insertion, index) : null), [checks, index])
  // every arrow of the step, drawn or not: the motion starts where the free ones start
  const allArrows = useMemo(() => (ways ? stepArrows(plan, index, ways) : NO_ARROWS), [ways, plan, index])
  const arrows = waysOn ? allArrows : NO_ARROWS
  const marks = useMemo((): StepLabel[] => {
    if (!waysOn || !labelsHere || !ways || !checks) return NO_LABELS
    const refs = partRefs(assemblies, tx)
    const named = (id: string | undefined): string => (id ? refs.get(id)?.title ?? '' : '')
    return stepMarks(plan, index, ways, checks.reach).map((m) => ({
      id: m.id, kind: 'mark' as const, at: m.at, state: m.state,
      text: m.kind === 'reach' ? MARK_SIGN.reach : m.state === 'critical' ? MARK_SIGN.blocked : MARK_SIGN.unknown,
      hint: m.kind === 'reach' ? t(m.state === 'critical' ? 'montage.stepMarkReach' : 'montage.stepMarkReachOrder')
        : t(m.state === 'critical' ? 'montage.stepMarkBlocked' : 'montage.stepMarkUnknown', { part: named(m.partId) })
    }))
  }, [waysOn, labelsHere, ways, checks, plan, index, assemblies, tx, t])

  // the fasteners the step drives, by kind and size (the step panel's own counts): a tag each while they are few
  const joints = plan.steps[index]?.joints
  const groups = useMemo(() => {
    if (!numbers || !joints?.length) return []
    const boards = new Map(assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
    return fastenersByKind(joints, (id) => boards.get(id))
  }, [numbers, joints, assemblies])
  const tags = useMemo((): StepLabel[] => {
    if (!labelsHere) return NO_LABELS
    const n = (v: number): string => formatPlain(v, lang, { grouping: false })
    return fastenerTags(groups).map((g) => ({
      id: `fasteners:${g.key}`, kind: 'tag' as const, at: g.at, text: `${n(g.qty)}× ${n(g.diameter)} × ${n(g.length)}`,
      hint: t('montage.stepFasteners', { count: g.jointIds.length, qty: n(g.qty), fastener: t(`joints.f_${g.type}`), size: `${n(g.diameter)} × ${n(g.length)}` }),
      // the pointer on a count lights its joints, here and wherever the step's fasteners are listed (the UI store)
      hover: (over: boolean) => {
        const ui = useUIStore.getState()
        if (over) ui.setHoveredFasteners({ key: g.key, jointIds: g.jointIds })
        else if (ui.hoveredFasteners?.key === g.key) ui.setHoveredFasteners(null)
      }
    }))
  }, [labelsHere, groups, lang, t])
  // another step, or leaving the view: what the pointer was on is gone with it
  useEffect(() => () => useUIStore.getState().setHoveredFasteners(null), [index])
  // the joints of the group the pointer is on — set here or by a list of the step's fasteners
  const hovered = useUIStore((s) => s.hoveredFasteners)
  const lit = useMemo(() => {
    if (!hovered || !joints?.length) return []
    const wanted = new Set(hovered.jointIds)
    const boards = new Map(assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
    return joints.flatMap((j) => {
      const a = boards.get(j.boardA), b = boards.get(j.boardB)
      if (!wanted.has(j.id) || !a || !b) return []
      const p = computeJointPosition(a, b)
      return [{ id: j.id, at: [p.x, p.y, p.z] as [number, number, number] }]
    })
  }, [hovered, joints, assemblies])
  const lightRadius = useMemo(() => (lit.length ? markRadius(plan) : 0), [lit, plan])

  // the screws and nails of the step where the drilling list places them, driven in after the parts and after its
  // angles and plates have come on (decisions 0454, 0456); what is done on the bench is done before the piece goes in
  // (decision 0457). The hand move of a line of fasteners lights that line
  const fixings = useMemo(() => stepFixings({ assemblies }, plan, index), [assemblies, plan, index])
  const bodies = useMemo(() => stepBodies({ assemblies }, plan, index), [assemblies, plan, index])
  const onBench = plan.steps[index]?.step.bench === true
  // a piece built on the bench is put together part by part, then its own fixings are driven (decision 0464)
  const build = useMemo(() => benchBuild({ assemblies }, plan, index), [assemblies, plan, index])
  const bench = useMemo(() => (onBench ? fixingPlay(fixings, build?.total ?? 0, null, bodies.filter((b) => b.bench !== null).length, true) : null), [onBench, build, fixings, bodies])

  // the step's parts on their way in: along the free ways the check found, in the order it gives; a part the check
  // found no free way for fades in where it stands. While the check has not arrived nothing is known and nothing
  // plays: the step shows as it stands (decision 0351), and plays once it has (decision 0465)
  const motion = useMemo(
    () => (ways && checks ? stepMotion(orderInStep(ids, checks.insertion, ways), allArrows.filter((a) => a.known), piecesOf(stepPieces({ assemblies }, plan)).map((p) => p.ids), Math.max(bench?.total ?? 0, build?.total ?? 0), build) : NO_MOTION),
    [ids, checks, ways, allArrows, assemblies, plan, bench, build]
  )

  const focus = useUIStore((s) => (s.assemblyLevel === 3 && s.assemblyFocus?.kind === 'fastener' ? s.assemblyFocus.index : null))

  // what fails has the right of way, then the counts, then the numbers
  const labels = useMemo(() => (marks.length || tags.length ? [...marks, ...tags, ...callouts] : callouts), [marks, tags, callouts])
  return (
    <>
      <StepArrows3D arrows={arrows} />
      {lit.map((j) => (
        <mesh key={j.id} name="step-joint-light" userData={{ jointId: j.id }} position={j.at} scale={lightRadius} geometry={LIGHT_SHAPE} material={LIGHT} renderOrder={1002} raycast={NO_RAY} />
      ))}
      <StepLabels3D labels={labels} />
      <StepMotion3D index={index} motion={motion} known={checks !== null} />
      <StepFixings3D index={index} fixings={fixings} bodies={bodies} bench={bench} motion={motion} known={checks !== null} focusLine={focus} />
    </>
  )
}
