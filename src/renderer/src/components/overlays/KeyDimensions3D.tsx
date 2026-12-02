import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Html, Line } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useViewHidden } from '../../hooks/useViewHidden'
import { useTexts } from '../../hooks/useTexts'
import { partRefs } from '../../utils/partRef'
import { planAssembly } from '../../utils/assemblySteps'
import { boardBox } from '../../utils/snap'
import { keyDimensionChecks, keyDimensionLine, type KeyDimCheck } from '../../utils/keyDims'
import { keyDimShortText, keyDimsInView, labelOrder, ofSelected } from '../../utils/keyDimView'
import { clampCentre, labelAnchor, placeLabels, type Point2D, type Size2D } from '../layout/layoutRules'
import { HTML_Z_RANGE, sceneLabelStyle } from '../canvasTheme'
import type { Board } from '../../types/furniture'
import type { RoomAxis } from '../../utils/cutoutPlace'
import { STATE_COLORS } from '../../utils/stateColors'

/** The state colours (utils/stateColors, decision 0181): within its limits grey (no proof), outside critical, provisional
 *  (to mark) a warning, not checked unknown — never green */
const COLOR = { ok: STATE_COLORS.ok.soft, out: STATE_COLORS.critical.screen, mark: STATE_COLORS.warning.screen, unknown: STATE_COLORS.unknown.screen } as const
const ON_TOP = 11
const AXES: RoomAxis[] = ['x', 'y', 'z']
/** A label keeps this far from the edges of its view (px) */
const EDGE_PX = 6
/** The full line of a label is wrapped at this width (px) */
const FULL_MAX_PX = 320
/** How near the pointer must come to a line to show its label (px either side) */
const HIT_PX = 12

/** The line of a key dimension in the room: along its axis between the two faces, across it in the middle of where
 *  the two parts overlap (or between their middles). */
function dimensionLine(c: KeyDimCheck, a: Board, b: Board): [[number, number, number], [number, number, number]] | null {
  if (!c.axis || !c.at) return null
  const A = boardBox(a), B = boardBox(b)
  const across = (k: RoomAxis): number => {
    const lo = Math.max(A.min[k], B.min[k]), hi = Math.min(A.max[k], B.max[k])
    return lo <= hi ? (lo + hi) / 2 : (A.min[k] + A.max[k] + B.min[k] + B.max[k]) / 4
  }
  const point = (v: number): [number, number, number] => AXES.map((k) => (k === c.axis ? v : across(k))) as [number, number, number]
  return [point(c.at[0]), point(c.at[1])]
}

const world = new THREE.Vector3()
const inCamera = new THREE.Vector3()

/** A point of the room on the view, px from its top left; null behind the camera */
function onView(p: [number, number, number], camera: THREE.Camera, size: { width: number; height: number }): Point2D | null {
  inCamera.set(p[0], p[1], p[2]).applyMatrix4(camera.matrixWorldInverse)
  if (inCamera.z >= 0) return null
  world.set(p[0], p[1], p[2]).project(camera)
  return { x: ((world.x + 1) / 2) * size.width, y: ((1 - world.y) / 2) * size.height }
}

/** The fullscreen layer of the labels sits on the view as it is, whatever the camera does */
const coverView = (_el: THREE.Object3D, _camera: THREE.Camera, size: { width: number; height: number }): number[] => [size.width / 2, size.height / 2]
const stop = (e: React.SyntheticEvent): void => e.stopPropagation()

/**
 * Key dimensions on the parts (utils/keyDims, decision 0102), calm by default (utils/keyDimView, decision 0250): in
 * the design and manufacturing workspaces those the setting asks for (none, only those not within their limits, all)
 * and every one of a selected part; in the assembly workspace those checked at the shown step, as the check of that
 * step. Each is a line between its two faces in its state's colour and a short label — its number, the value in the
 * model, the mark of its state; the full line shows while the pointer is on it or its line, and while a part it names
 * is selected. Each view places its labels itself, once each, inside the view: a label that would cover another moves
 * a row up or down, or gives way and shows on hover. Parts the view hides take their key dimensions with them.
 */
export function KeyDimensions3D() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const project = useProjectStore((s) => s.project)
  const workspace = useUIStore((s) => s.workspace)
  const assemblyStep = useUIStore((s) => s.assemblyStep)
  const shown = useUIStore((s) => s.keyDimsShown)
  const selectedIds = useUIStore((s) => s.selectedBoardIds)
  const hidden = useViewHidden()
  // the parts and the key dimensions' names in the window's language (spec 13): plain text on the model, with a tag
  // where a text stands in the other language
  const tx = useTexts()
  const [hovered, setHovered] = useState<string | null>(null)
  const checks = useMemo(() => keyDimensionChecks(project), [project.assemblies, project.keyDimensions, project.textLanguage]) // eslint-disable-line react-hooks/exhaustive-deps
  const stepId = useMemo(() => {
    if (workspace !== 'assembly') return null
    const plan = planAssembly(project)
    return plan.steps[Math.min(assemblyStep, Math.max(0, plan.steps.length - 1))]?.step.id ?? ''
  }, [workspace, assemblyStep, project.assemblies, project.assemblySteps]) // eslint-disable-line react-hooks/exhaustive-deps
  const selected = useMemo(() => new Set(selectedIds), [selectedIds])

  // what this view draws, each with its line
  const drawn = useMemo(() => {
    const byId = new Map(project.assemblies.flatMap((x) => x.boards).map((b) => [b.id, b]))
    return keyDimsInView(checks, { shown, selected, stepId }).flatMap((c) => {
      const a = byId.get(c.dim.a.boardId), b = byId.get(c.dim.b.boardId)
      if (!a || !b || hidden.has(a.id) || hidden.has(b.id)) return []
      const line = dimensionLine(c, a, b)
      return line ? [{ c, line }] : []
    })
  }, [checks, shown, selected, stepId, hidden, project.assemblies])
  // a label that goes while the pointer is on it (deselected, another setting) leaves nothing open behind it
  useEffect(() => { if (hovered && !drawn.some(({ c }) => c.dim.id === hovered)) setHovered(null) }, [drawn, hovered])
  // in full: those of a selected part (they take their places first), and the one under the pointer
  const ofSelection = useMemo(() => new Set(drawn.filter(({ c }) => ofSelected(c, selected)).map(({ c }) => c.dim.id)), [drawn, selected])
  const order = useMemo(() => labelOrder(drawn.map(({ c }) => c), ofSelection).map((c) => c.dim.id), [drawn, ofSelection])

  // the labels place themselves every frame, as the camera moves (components/layout/layoutRules placeLabels). The
  // label under the pointer keeps the place its short label had and opens in full there, on top: nothing moves
  // away from under the pointer, and the others stay where they were.
  const els = useRef(new Map<string, HTMLSpanElement>())
  const shortSize = useRef(new Map<string, Size2D>())
  const lines = useMemo(() => new Map(drawn.map(({ c, line }) => [c.dim.id, line])), [drawn])
  useFrame(({ camera, size }) => {
    if (order.length === 0) return
    camera.updateMatrixWorld()
    const items = order.map((id) => {
      const el = els.current.get(id), line = lines.get(id)!
      const box = { width: el?.offsetWidth ?? 0, height: el?.offsetHeight ?? 0 }
      const opened = id === hovered && !ofSelection.has(id)
      if (!opened && box.width > 0 && !ofSelection.has(id)) shortSize.current.set(id, box)
      return {
        id, box,
        anchor: labelAnchor(onView(line[0], camera, size), onView(line[1], camera, size), size, EDGE_PX),
        size: opened ? shortSize.current.get(id) ?? box : box
      }
    })
    const at = placeLabels(items, size, { margin: EDGE_PX })
    for (const { id, box, anchor } of items) {
      const el = els.current.get(id)
      if (!el) continue
      let p = at.get(id) ?? null
      const placed = p ? 'true' : 'false'
      // under the pointer: where it is (or at its line, when it gave way), whole inside the view
      if (id === hovered && (p ?? anchor)) { const c = (p ?? anchor)!; const [x, y] = clampCentre(c.x, c.y, box, size, EDGE_PX); p = { x, y } }
      if (el.dataset.placed !== placed) el.dataset.placed = placed
      el.style.visibility = p ? 'visible' : 'hidden'
      if (p) el.style.transform = `translate(${Math.round(p.x - box.width / 2)}px, ${Math.round(p.y - box.height / 2)}px)`
    }
  })
  const keep = useCallback((id: string) => (el: HTMLSpanElement | null) => { if (el) els.current.set(id, el); else els.current.delete(id) }, [])

  if (drawn.length === 0) return null
  const refs = partRefs(project.assemblies, tx)
  const title = (id: string): string => refs.get(id)?.title ?? id
  const leave = (id: string) => () => setHovered((h) => (h === id ? null : h))
  return (
    <group>
      {drawn.map(({ c, line }) => (
        <group key={c.dim.id}>
          <Line points={line} color={COLOR[c.state]} lineWidth={1.5} dashed={c.state !== 'ok' && c.state !== 'out'} dashSize={6} gapSize={4} transparent depthTest={false} renderOrder={ON_TOP} />
          {/* a wider line nobody sees: the pointer near the line shows its label in full */}
          <Line points={line} color={COLOR[c.state]} lineWidth={HIT_PX} transparent opacity={0} depthTest={false} depthWrite={false}
            onPointerOver={() => setHovered(c.dim.id)} onPointerOut={leave(c.dim.id)} />
        </group>
      ))}
      <Html fullscreen calculatePosition={coverView} style={{ pointerEvents: 'none' }} zIndexRange={HTML_Z_RANGE}>
        {drawn.map(({ c }) => {
          const isFull = ofSelection.has(c.dim.id) || c.dim.id === hovered
          const head = stepId !== null ? `${t('keyDims.checkNow')} ` : ''
          return (
            <span
              key={c.dim.id}
              ref={keep(c.dim.id)}
              data-testid="key-dimension-label"
              data-key-dimension={`K${c.n}`}
              data-state={c.state}
              data-full={isFull ? 'true' : 'false'}
              // a label over the model must not hand the pointer to the view underneath (it would hit another place)
              onPointerEnter={() => setHovered(c.dim.id)}
              onPointerLeave={leave(c.dim.id)}
              onPointerDown={stop} onPointerUp={stop} onPointerMove={stop} onClick={stop} onDoubleClick={stop} onContextMenu={stop}
              style={{
                ...sceneLabelStyle(COLOR[c.state], 10),
                position: 'absolute', left: 0, top: 0, visibility: 'hidden', pointerEvents: 'auto', cursor: 'default',
                ...(isFull && { whiteSpace: 'normal', width: 'max-content', maxWidth: FULL_MAX_PX, zIndex: c.dim.id === hovered ? 2 : 1 })
              }}
            >
              {head}{isFull ? keyDimensionLine(c, t, tx, title) : keyDimShortText(c, lang)}
            </span>
          )
        })}
      </Html>
    </group>
  )
}
