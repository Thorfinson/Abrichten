import { useCallback, useEffect, useRef, useState } from 'react'
import { Html } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { OVERLAYS } from '../CameraController'
import { HTML_Z_RANGE } from '../canvasTheme'
import { clampCentre, fitInsets, placeLabels, type Insets } from '../layout/layoutRules'
import { STATE_COLORS } from '../../utils/stateColors'
import { leaderStart, type Point, type ScreenPoint, type ScreenSize } from '../../utils/stepCallouts'

/** What the step view writes on the model: a part's number, a mark where something of the step does not work, or the
 *  count of a kind of fastener */
export type StepLabelKind = 'callout' | 'mark' | 'tag'

export interface StepLabel {
  /** Its own in the layer */
  id: string
  kind: StepLabelKind
  /** What it points at, in the room (mm) */
  at: Point
  /** What it shows */
  text: string
  /** What the pointer on it shows, and its name for a screen reader */
  hint: string
  /** Drawn as chosen: the callout of a selected part */
  chosen?: boolean
  /** A mark: the state whose colour it is in (utils/stateColors, decision 0181) */
  state?: 'critical' | 'warning' | 'unknown'
  /** What a click on it does; without one it takes no click */
  pick?: (e: React.MouseEvent) => void
  /** Told when the pointer comes onto it and leaves it */
  hover?: (over: boolean) => void
}

/** A label keeps this far from the edges of what the view leaves free (px) */
const EDGE_PX = 6
/** The dot a leader ends in, on the part (px) */
const DOT_PX = 5
/** Where a label sits from the point it names (px): a callout up and to the right, so its leader reads as one; a
 *  mark on the point itself; a tag up and to the left, away from the callouts */
const LIFT: Record<StepLabelKind, ScreenPoint> = { callout: { x: 18, y: -20 }, mark: { x: 0, y: 0 }, tag: { x: -18, y: -20 } }
/** A callout and a tag have a leader and a dot where they point; a mark stands on its place and needs neither */
const LEADS: Record<StepLabelKind, boolean> = { callout: true, mark: false, tag: true }
/** The leader and the dot of a kind: a callout's in the workspace's hue, a tag's in the chrome's grey */
const LEAD_LOOK: Record<StepLabelKind, { line: string; dot: string }> = {
  callout: { line: 'stroke-ws-assembly/70', dot: 'bg-ws-assembly' },
  mark: { line: '', dot: '' },
  tag: { line: 'stroke-chrome-muted', dot: 'bg-chrome-secondary' }
}
/** How many rows up or down a label may move to find a free place: more than a label without a leader could (the key
 *  dimensions take two), because the leader still says which part it names */
const ROWS = 4
/** The overlays over the view are measured again this often while the labels are placed (ms) */
const INSETS_EVERY_MS = 500

const inCamera = new THREE.Vector3()
const projected = new THREE.Vector3()
/** A point of the room on the view, px from its top left; null behind the camera or outside the view */
function onView(p: Point, camera: THREE.Camera, size: ScreenSize): ScreenPoint | null {
  inCamera.set(p[0], p[1], p[2]).applyMatrix4(camera.matrixWorldInverse)
  if (inCamera.z >= 0 && !(camera as THREE.OrthographicCamera).isOrthographicCamera) return null
  projected.set(p[0], p[1], p[2]).project(camera)
  const x = ((projected.x + 1) / 2) * size.width, y = ((1 - projected.y) / 2) * size.height
  return x >= 0 && x <= size.width && y >= 0 && y <= size.height ? { x, y } : null
}

/** The fullscreen layer of the labels sits on the view as it is, whatever the camera does */
const coverView = (_el: THREE.Object3D, _camera: THREE.Camera, size: ScreenSize): number[] => [size.width / 2, size.height / 2]
const stop = (e: React.SyntheticEvent): void => e.stopPropagation()

const LOOK: Record<StepLabelKind, string> = {
  // the assembly workspace's own hue (decision 0298): no state's colour
  callout: 'font-mono text-meta leading-4 px-1 rounded border border-ws-assembly/60 text-ws-assembly',
  // a disc in its state's colour with the state's own sign, so it reads without the colour
  mark: 'w-4 h-4 rounded-full grid place-items-center font-mono text-meta font-bold leading-none text-chrome-deep',
  // a count is no part and no state: the chrome's own colours
  tag: 'font-mono text-meta leading-4 px-1 rounded border border-chrome-divider text-chrome-text'
}
/** The ground of a label: the canvas' label pill; a mark's is its state's colour, ringed by the canvas' own */
function ground(l: StepLabel): React.CSSProperties {
  if (l.kind !== 'mark') return { background: 'var(--color-canvas-label)' }
  return { background: STATE_COLORS[l.state ?? 'unknown'].screen, boxShadow: '0 0 0 2px var(--color-canvas-label)' }
}
const HINT_LOOK = 'max-w-80 rounded border border-chrome-border bg-chrome-bg/95 px-2 py-1 text-meta leading-4 text-chrome-text shadow-lg'

/**
 * What the step view writes on the model, in one layer over the view (decision 0350): the labels take their places in
 * the order given — the first has the right of way —, each beside the point it names with a short leader, kept whole
 * inside what the overlays of the canvas leave free (the tool strip, the HUD, the timeline; components/layout/layoutRules
 * fitInsets). One that would cover a label placed before it moves a row up or down, or gives way: then its dot stays
 * on the part and the pointer on the dot says what it is (placeLabels, as the key dimensions and the statics do,
 * decisions 0250 and 0285). The pointer on a label shows its hint above it; a click does what the label says.
 *
 * Placed again only when the camera, the view or the labels change: a step change sets the labels once, an orbit moves
 * them with the model, and a still view costs a comparison a frame. No state is written per frame; the places go
 * straight to the elements.
 */
export function StepLabels3D({ labels }: { labels: readonly StepLabel[] }) {
  const gl = useThree((s) => s.gl)
  const [hovered, setHovered] = useState<string | null>(null)
  useEffect(() => { if (hovered && !labels.some((l) => l.id === hovered)) setHovered(null) }, [labels, hovered])
  const labelEls = useRef(new Map<string, HTMLElement>())
  const dotEls = useRef(new Map<string, HTMLElement>())
  const lineEls = useRef(new Map<string, SVGLineElement>())
  const hintEl = useRef<HTMLDivElement>(null)
  // each label's size, measured once per text
  const sizes = useRef(new Map<string, { text: string; size: ScreenSize }>())
  const seen = useRef<{ m: Float64Array; w: number; h: number; labels: readonly StepLabel[] | null; hovered: string | null }>({ m: new Float64Array(32), w: 0, h: 0, labels: null, hovered: null })
  const free = useRef<{ at: number; insets: Insets }>({ at: -Infinity, insets: { left: EDGE_PX, right: EDGE_PX, top: EDGE_PX, bottom: EDGE_PX } })

  useFrame(({ camera, size }) => {
    if (labels.length === 0) return
    camera.updateMatrixWorld()
    const s = seen.current
    const world = camera.matrixWorld.elements, lens = camera.projectionMatrix.elements
    let same = s.labels === labels && s.hovered === hovered && s.w === size.width && s.h === size.height
    for (let i = 0; i < 16; i++) {
      if (s.m[i] !== world[i] || s.m[16 + i] !== lens[i]) same = false
      s.m[i] = world[i]
      s.m[16 + i] = lens[i]
    }
    if (same) return
    const resized = s.w !== size.width || s.h !== size.height || s.labels !== labels
    s.labels = labels; s.hovered = hovered; s.w = size.width; s.h = size.height

    // what the overlays over the view leave free, measured now and then (and when the view or the labels change)
    const now = performance.now()
    if (resized || now - free.current.at > INSETS_EVERY_MS) {
      const rect = gl.domElement.getBoundingClientRect()
      const area = gl.domElement.closest('[data-canvas-area]')
      const over = area ? [...area.querySelectorAll(OVERLAYS)].map((el) => el.getBoundingClientRect()).filter((b) => b.width > 0 && b.height > 0) : []
      free.current = { at: now, insets: fitInsets({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }, over, { gap: 4, margin: EDGE_PX }) }
    }
    const inset = free.current.insets
    const room = { width: Math.max(0, size.width - inset.left - inset.right), height: Math.max(0, size.height - inset.top - inset.bottom) }

    // the layer's elements are rendered a moment after the labels are set (drei's Html has a root of its own): a label
    // whose element is not there yet, or does not say its text yet, is placed in a later frame — and this frame does
    // not count as done
    let waiting = false
    const items = labels.map((l) => {
      const el = labelEls.current.get(l.id)
      const rendered = !!el && el.textContent === l.text
      let known = sizes.current.get(l.id)
      if (el && rendered && (!known || known.text !== l.text || known.size.width === 0)) {
        known = { text: l.text, size: { width: el.offsetWidth, height: el.offsetHeight } }
        sizes.current.set(l.id, known)
      }
      const box = rendered && known?.text === l.text ? known.size : { width: 0, height: 0 }
      if (box.width === 0) waiting = true
      const point = onView(l.at, camera, size)
      const lift = LIFT[l.kind]
      return { id: l.id, size: box, point, anchor: point && box.width > 0 ? { x: point.x + lift.x - inset.left, y: point.y + lift.y - inset.top } : null }
    })
    const places = placeLabels(items, room, { margin: 0, rows: ROWS })
    let hintAt: ScreenPoint | null = null
    for (const { id, size: box, point } of items) {
      const place = places.get(id) ?? null
      const centre = place && { x: place.x + inset.left, y: place.y + inset.top }
      const el = labelEls.current.get(id)
      if (el) {
        el.dataset.placed = centre ? 'true' : 'false'
        el.style.visibility = centre ? 'visible' : 'hidden'
        if (centre) el.style.transform = `translate(${Math.round(centre.x - box.width / 2)}px, ${Math.round(centre.y - box.height / 2)}px)`
      }
      const dot = dotEls.current.get(id)
      if (dot) {
        dot.style.visibility = point ? 'visible' : 'hidden'
        if (point) dot.style.transform = `translate(${Math.round(point.x - DOT_PX / 2)}px, ${Math.round(point.y - DOT_PX / 2)}px)`
      }
      const line = lineEls.current.get(id)
      if (line) {
        const from = centre && point ? leaderStart(centre, box, point) : null
        line.style.visibility = from ? 'visible' : 'hidden'
        if (from && point) {
          line.setAttribute('x1', String(Math.round(from.x))); line.setAttribute('y1', String(Math.round(from.y)))
          line.setAttribute('x2', String(Math.round(point.x))); line.setAttribute('y2', String(Math.round(point.y)))
        }
      }
      // the hint stands above the label, or above the dot of a label that gave way
      if (id === hovered) hintAt = centre ? { x: centre.x, y: centre.y - box.height / 2 } : point
    }
    const card = hintEl.current
    if (card) {
      // the hint's words are rendered a moment after the pointer came: placed once it says them and has its size
      const box = card.dataset.label === (hovered ?? undefined) ? { width: card.offsetWidth, height: card.offsetHeight } : { width: 0, height: 0 }
      const show = !!hintAt && box.width > 0
      if (hintAt && !show) waiting = true
      card.style.visibility = show ? 'visible' : 'hidden'
      if (hintAt && show) {
        const [x, y] = clampCentre(hintAt.x, hintAt.y - 4 - box.height / 2, box, size, EDGE_PX)
        card.style.transform = `translate(${Math.round(x - box.width / 2)}px, ${Math.round(y - box.height / 2)}px)`
      }
    }
    if (waiting) s.labels = null
  })

  const keep = useCallback(<E extends Element>(into: React.RefObject<Map<string, E>>, id: string) => (el: E | null) => {
    if (el) into.current.set(id, el)
    else into.current.delete(id)
  }, [])
  const enter = (l: StepLabel) => () => { setHovered(l.id); l.hover?.(true) }
  const leave = (l: StepLabel) => () => { setHovered((h) => (h === l.id ? null : h)); l.hover?.(false) }
  const shown = hovered ? labels.find((l) => l.id === hovered) : undefined
  if (labels.length === 0) return null
  return (
    <Html fullscreen calculatePosition={coverView} style={{ pointerEvents: 'none' }} zIndexRange={HTML_Z_RANGE}>
      <svg aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' }}>
        {labels.filter((l) => LEADS[l.kind]).map((l) => (
          <line key={l.id} ref={keep(lineEls, l.id)} data-testid="step-leader" data-label={l.id} className={LEAD_LOOK[l.kind].line} strokeWidth={1} style={{ visibility: 'hidden' }} />
        ))}
      </svg>
      {labels.filter((l) => LEADS[l.kind]).map((l) => (
        <span
          key={`dot:${l.id}`}
          ref={keep(dotEls, l.id)}
          data-testid="step-label-dot"
          data-label={l.id}
          // the dot of a label that gave way says what the label would have said
          onPointerEnter={enter(l)}
          onPointerLeave={leave(l)}
          onClick={(e) => { e.stopPropagation(); l.pick?.(e) }}
          onPointerDown={stop} onPointerUp={stop} onPointerMove={stop} onDoubleClick={stop} onContextMenu={stop}
          className={`rounded-full ${LEAD_LOOK[l.kind].dot}`}
          style={{ position: 'absolute', left: 0, top: 0, visibility: 'hidden', width: DOT_PX, height: DOT_PX, pointerEvents: 'auto', cursor: l.pick ? 'pointer' : 'default' }}
        />
      ))}
      {labels.map((l) => (
        <span
          key={l.id}
          ref={keep(labelEls, l.id)}
          role={l.pick ? 'button' : undefined}
          aria-label={l.hint}
          aria-pressed={l.pick ? !!l.chosen : undefined}
          data-testid={`step-${l.kind}`}
          data-label={l.id}
          data-chosen={l.chosen ? 'true' : undefined}
          data-state={l.state}
          onPointerEnter={enter(l)}
          onPointerLeave={leave(l)}
          // a label over the model must not hand the pointer to the view underneath (it would hit another place)
          onClick={(e) => { e.stopPropagation(); l.pick?.(e) }}
          onPointerDown={stop} onPointerUp={stop} onPointerMove={stop} onDoubleClick={stop} onContextMenu={stop}
          className={`${LOOK[l.kind]} ${l.chosen ? 'ring-1 ring-action' : ''}`}
          style={{ position: 'absolute', left: 0, top: 0, visibility: 'hidden', whiteSpace: 'nowrap', ...ground(l), pointerEvents: 'auto', cursor: l.pick ? 'pointer' : 'default', zIndex: 1 }}
        >
          {l.text}
        </span>
      ))}
      <div
        ref={hintEl}
        data-testid="step-label-hint"
        data-label={shown?.id}
        className={HINT_LOOK}
        style={{ position: 'absolute', left: 0, top: 0, width: 'max-content', zIndex: 2, pointerEvents: 'none', visibility: 'hidden', display: shown ? 'block' : 'none' }}
      >
        {shown?.hint}
      </div>
    </Html>
  )
}
