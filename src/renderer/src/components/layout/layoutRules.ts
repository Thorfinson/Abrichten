/** Pure layout rules of the canvas chrome — kept free of React so unit tests can import them. */

/** Below this canvas width (px) the shortcut HUD shows only its overlay row. */
export const HUD_COMPACT_BELOW_PX = 1200

/** The HUD is compact in the quad layout and on narrow canvases. */
export function isHudAutoCompact(canvasWidth: number, layout: 'single' | 'quad'): boolean {
  return layout === 'quad' || canvasWidth < HUD_COMPACT_BELOW_PX
}

/**
 * The shortcut lines of the HUD (decision 0284): folded to the light row unless the person unfolded them (the choice is
 * remembered) or the project is still empty, where they say how to start; in the quad layout and on a narrow canvas
 * only while the person peeks.
 */
export function hudExpanded({ autoCompact, peek, collapsed, empty, emptyFolded }: {
  autoCompact: boolean; peek: boolean; collapsed: boolean; empty: boolean; emptyFolded: boolean
}): boolean {
  if (autoCompact) return peek
  return !collapsed || (empty && !emptyFolded)
}

// ── The bottom bar (decision 0286) ──────────────────────────────────────────────────────────────────────────────────

/** How far the bottom bar keeps from the canvas' edges (px) */
export const BAR_INSET_PX = 12
/**
 * The assembly timeline's band at the bottom of the canvas (components/panels/AssemblyWorkspace AssemblyTimeline: it
 * places itself 56 px from the bottom, about 46 px high, centred), with room above it (px): in the assembly workspace
 * the bottom bar stands above this band, so the timeline keeps its place whatever the HUD and the legend do.
 */
export const TIMELINE_BAND_PX = 112

// ── Docking (decision 0287) ─────────────────────────────────────────────────────────────────────────────────────────

/** The canvas keeps at least this width (px) beside the columns docked next to it */
export const MIN_CANVAS_PX = 560
/** The right column: the findings, the properties card when it docks, the assistant (px) */
export const RIGHT_COLUMN_PX = 320
/** Below this window width (px) the properties card docks into the right column as a tab instead of floating */
export const CARD_DOCK_BELOW_PX = 1400
/** What the floating properties card takes at the canvas' right edge (px): its width and its margin. The bottom bar
 *  ends left of it, and framing leaves it free. */
export const CARD_FLOAT_PX = 240 + 16

/**
 * Where the properties card goes: into the right column as a tab while that column is open (the findings, the
 * assistant) and the window is narrower than CARD_DOCK_BELOW_PX or the column lies over the canvas; else it floats over
 * the canvas' right edge. With the column closed it floats in every window: a selection never makes the canvas
 * narrower under the pointer.
 */
export function cardDocks(windowWidth: number, column: 'docked' | 'overlay' | 'closed'): boolean {
  return column !== 'closed' && (windowWidth < CARD_DOCK_BELOW_PX || column === 'overlay')
}

/**
 * How the right column sits: docked beside the canvas while the canvas keeps MIN_CANVAS_PX, else laid over the
 * canvas' right edge. `space` is the width the canvas has without the column (what canvas and column share), so the
 * answer does not change with the answer.
 */
export function rightColumnMode(space: number): 'docked' | 'overlay' {
  return space - RIGHT_COLUMN_PX >= MIN_CANVAS_PX ? 'docked' : 'overlay'
}

/** What the right column can show, one at a time, as tabs: the docked properties card, the findings, the assistant */
export const RIGHT_PANES = ['card', 'findings', 'chat'] as const
export type RightPane = typeof RIGHT_PANES[number]

/**
 * Which pane the right column shows after a change. A pane the person opens (the findings, the assistant) comes
 * forward. The card comes forward when a part is chosen anywhere but in the list of findings (`cardAsked`), so a click
 * on a finding, which selects its part, keeps the findings in front, while a click on the model shows the part. When
 * the pane in front closes, the next open one takes its place.
 */
export function nextRightPane(before: readonly RightPane[], open: readonly RightPane[], current: RightPane | null, cardAsked = false): RightPane | null {
  const opened = open.filter((p) => !before.includes(p))
  const asked = [...opened].reverse().find((p) => p !== 'card')
  if (asked) return asked
  if (open.includes('card') && cardAsked) return 'card'
  if (current && open.includes(current)) return current
  return RIGHT_PANES.find((p) => open.includes(p)) ?? null
}

// ── Framing (decision 0288) ─────────────────────────────────────────────────────────────────────────────────────────

export interface Rect { left: number; top: number; right: number; bottom: number }
export interface Insets { left: number; right: number; top: number; bottom: number }

/**
 * How far framing keeps the model from each side of a view (px), so no overlay covers its edge: each overlay that lies
 * over the view takes the side where it costs the least of the view (the tool strip the left, the HUD row the bottom,
 * the floating card the right), `gap` beyond its edge; at least `margin` on every side. Each axis keeps at least
 * `minShare` of the view: past that, its two insets shrink in proportion.
 */
export function fitInsets(view: Rect, overlays: readonly Rect[], { gap = 8, margin = 16, minShare = 0.5 } = {}): Insets {
  const w = view.right - view.left, h = view.bottom - view.top
  const out: Insets = { left: margin, right: margin, top: margin, bottom: margin }
  if (!(w > 0 && h > 0)) return out
  for (const o of overlays) {
    const l = Math.max(o.left, view.left), r = Math.min(o.right, view.right)
    const t = Math.max(o.top, view.top), b = Math.min(o.bottom, view.bottom)
    if (r <= l || b <= t) continue
    const sides: [keyof Insets, number, number][] = [
      ['left', r - view.left, h], ['right', view.right - l, h], ['top', b - view.top, w], ['bottom', view.bottom - t, w]
    ]
    // the side where clearing it loses the least of the view; ties keep the order left, right, top, bottom
    const [side, depth] = sides.reduce((best, s) => (s[1] * s[2] < best[1] * best[2] ? s : best))
    out[side] = Math.max(out[side], depth + gap)
  }
  const keep = (a: keyof Insets, b: keyof Insets, extent: number): void => {
    const most = extent * (1 - minShare)
    const sum = out[a] + out[b]
    if (sum > most && sum > 0) { out[a] *= most / sum; out[b] *= most / sum }
  }
  keep('left', 'right', w)
  keep('top', 'bottom', h)
  return out
}

/** Snap grid sizes offered in the status bar (mm). */
export const SNAP_SIZES = [1, 5, 10, 25, 50, 100] as const

export interface Size2D { width: number; height: number }

/**
 * Clamps the centre of a `box`-sized element so the whole element stays
 * `margin` px inside `area`. When the element is larger than the area it is
 * centred on that axis.
 */
export function clampCentre(
  x: number, y: number, box: Size2D, area: Size2D, margin = 8
): [number, number] {
  const clampAxis = (v: number, half: number, extent: number): number => {
    const lo = half + margin
    const hi = extent - half - margin
    return lo > hi ? extent / 2 : Math.min(hi, Math.max(lo, v))
  }
  return [clampAxis(x, box.width / 2, area.width), clampAxis(y, box.height / 2, area.height)]
}

export interface Point2D { x: number; y: number }

/**
 * Where the label of a line sits in a view (px from the top left): the middle of the part of the line that lies
 * inside the view, `margin` px in from its edges. Null when no part of it is inside. An end that lies behind the
 * camera is null: the label then sits at the other end if that is inside.
 */
export function labelAnchor(p: Point2D | null, q: Point2D | null, area: Size2D, margin = 0): Point2D | null {
  const x0 = margin, y0 = margin, x1 = area.width - margin, y1 = area.height - margin
  const inside = (r: Point2D): boolean => r.x >= x0 && r.x <= x1 && r.y >= y0 && r.y <= y1
  if (!p || !q) { const r = p ?? q; return r && inside(r) ? r : null }
  // Liang–Barsky: the part of p→q inside the rectangle, as t from 0 (p) to 1 (q)
  const dx = q.x - p.x, dy = q.y - p.y
  let lo = 0, hi = 1
  for (const [step, room] of [[-dx, p.x - x0], [dx, x1 - p.x], [-dy, p.y - y0], [dy, y1 - p.y]] as const) {
    if (step === 0) { if (room < 0) return null; continue }
    const t = room / step
    if (step < 0) lo = Math.max(lo, t)
    else hi = Math.min(hi, t)
    if (lo > hi) return null
  }
  const mid = (lo + hi) / 2
  return { x: p.x + dx * mid, y: p.y + dy * mid }
}

export interface LabelToPlace { id: string; anchor: Point2D | null; size: Size2D }

/**
 * Labels that give way to each other, deterministically: taken in the order given (the first has the right of way),
 * each is centred on its anchor and kept whole inside the area (clampCentre); where it would overlap a label placed
 * before it, it tries one row above, one below, two above, two below. When every place overlaps, or it has no
 * anchor, it gives way: null (its line is drawn, its label shows on hover). Returns each label's centre.
 */
export function placeLabels(items: readonly LabelToPlace[], area: Size2D, { margin = 4, gap = 2, rows = 2 } = {}): Map<string, Point2D | null> {
  const placed: { x0: number; y0: number; x1: number; y1: number }[] = []
  const out = new Map<string, Point2D | null>()
  const offsets = [0, ...Array.from({ length: rows }, (_, i) => [-(i + 1), i + 1]).flat()]
  for (const item of items) {
    out.set(item.id, null)
    if (!item.anchor) continue
    const { width: w, height: h } = item.size
    for (const k of offsets) {
      const [x, y] = clampCentre(item.anchor.x, item.anchor.y + k * (h + gap), item.size, area, margin)
      const box = { x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 }
      if (placed.some((o) => box.x0 < o.x1 + gap && o.x0 < box.x1 + gap && box.y0 < o.y1 + gap && o.y0 < box.y1 + gap)) continue
      placed.push(box)
      out.set(item.id, { x, y })
      break
    }
  }
  return out
}

export interface Bounds3D {
  minX: number; maxX: number
  minY: number; maxY: number
  minZ: number; maxZ: number
}

interface BoxLike {
  position: { x: number; y: number; z: number }
  width: number; height: number; depth: number
}

/** What "fit view" frames in an empty project: one metre from the origin. */
export const EMPTY_FIT_BOUNDS: Bounds3D = { minX: 0, maxX: 1000, minY: 0, maxY: 1000, minZ: 0, maxZ: 1000 }

/** Bounding box of the given boards (unrotated extents), or EMPTY_FIT_BOUNDS for none. */
export function fitBounds(boards: readonly BoxLike[]): Bounds3D {
  if (boards.length === 0) return EMPTY_FIT_BOUNDS
  const b: Bounds3D = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity }
  for (const { position: p, width, height, depth } of boards) {
    b.minX = Math.min(b.minX, p.x); b.maxX = Math.max(b.maxX, p.x + width)
    b.minY = Math.min(b.minY, p.y); b.maxY = Math.max(b.maxY, p.y + height)
    b.minZ = Math.min(b.minZ, p.z); b.maxZ = Math.max(b.maxZ, p.z + depth)
  }
  return b
}
