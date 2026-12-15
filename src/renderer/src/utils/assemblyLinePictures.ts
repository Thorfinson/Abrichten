import type { Board, Project, StepView } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { boardStepState, type AssemblyPlan, type StepState } from './assemblySteps'
import { boardCorners3D } from './projection'
import { hasEndCuts } from './endCuts'
import { bodyEdges, partBody } from './partBody'
import { escapeHtml } from './textSafety'
import type { InstructionImages } from './assemblyInstructions'
import { stepViewDirection } from './stepView'
import { insertionArrows, type InsertArrow } from './insertionArrows'
import { DASHED_PARTS_MAX, markColor, stepPictureMarks, type PictureMark } from './stepPictureMarks'
import { driveMs, fixingPlay, type Fixing } from './stepFixings'
import { CANVAS } from '../components/canvasTheme'

/**
 * Pictures for the assembly instruction without WebGL: simple line pictures drawn from the model's geometry, for a
 * script (scripts/export-documents.mjs) and wherever the 3D pictures (utils/assemblySnapshots) cannot be drawn. Each
 * part as its box (position, size, rotation as the 3D view places it; cutouts, miters and machining left out), seen
 * from the same direction as the 3D pictures (front right, a little from above, or a step's own view: utils/stepView,
 * decision 0184), in parallel projection; the faces
 * turned to the viewer filled, the far ones first. As in the 3D pictures: the whole model, then each step with the
 * earlier steps grey, the step's own parts in their colour, later parts left out; one frame for all, so the pages read
 * as one sequence. Every picture says what it is (`label`, in the picture itself), so it is never taken for a
 * rendering. A step's picture shows with an arrow how its parts come in (utils/insertionArrows, decision 0212), the
 * edges of its own parts that other parts hide as dashed lines, and a mark where a fastener is out of reach
 * (utils/stepPictureMarks, decision 0217).
 * SVG as a data URL; the same project gives the same bytes.
 */

const WIDTH = 900
const HEIGHT = 600
const MARGIN = 30
const LABEL_PX = 13
/** Where the light comes from, for the shade of a face */
const LIGHT = norm([0.35, 1, 0.55])

type V = [number, number, number]
function norm(v: V): V { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l] }
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]

interface Axes { x: V; y: V; z: V }
/** The camera's axes as three.js lookAt makes them: z toward the viewer, x to the right, y up (looking straight up or
 *  down: up is toward the back, as utils/assemblySnapshots turns it) */
function axesOf(view: StepView | undefined): Axes {
  const z = stepViewDirection(view) as V
  const up: V = Math.abs(z[1]) > 0.999 ? [0, 0, -Math.sign(z[1])] : [0, 1, 0]
  const x = norm(cross(up, z))
  return { x, y: cross(z, x), z }
}

/** The six faces of a box by the corners of utils/projection boardCorners3D (0–3 at −z, 4–7 at +z) */
const FACES = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]]

type Drawn = Exclude<StepState, 'hidden' | 'unplanned'>
const STYLE: Record<Drawn, { fill?: string; edge: string; width: number }> = {
  normal:  { edge: '#374151', width: 0.8 },
  earlier: { fill: '#eceef1', edge: '#a3a9b3', width: 0.6 },   // already in place: light grey
  current: { edge: '#111827', width: 1.3 }                     // this step: in its own colour, dark outline
}

/** How a picture is drawn: on white paper (the instruction, the binder, the export), or on the dark chrome of the
 *  step panel, where it leaves its ground to the panel and shows the parts not standing yet as an outline */
interface Look {
  /** the ground behind the parts; none: the panel's own */
  ground?: string
  style: Record<Drawn, { fill?: string; edge: string; width: number }>
  /** the parts not standing yet (a later step, or none), as an outline; none: left out */
  later?: { edge: string; width: number }
  /** each face says the state of its part (data-state) */
  tagged?: boolean
}
const PAPER: Look = { ground: '#ffffff', style: STYLE }
/** On the chrome (decision 0290): what stands grey, the step's parts in their colour with a light outline, the rest of
 *  the piece as a faint outline */
const CHROME: Look = {
  style: {
    normal:  { edge: '#a1a1aa', width: 0.8 },
    earlier: { fill: '#71717a', edge: '#a1a1aa', width: 0.6 },
    current: { edge: '#f4f4f5', width: 1.3 }
  },
  later: { edge: '#52525b', width: 0.7 },
  tagged: true
}

/** A colour as #rrggbb, darker by `f` (0–1); another notation is kept as it is */
function shade(color: string, f: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color.trim())
  if (!m) return /^#[0-9a-f]{3}$/i.test(color.trim()) ? shade(`#${[...color.trim().slice(1)].map((c) => c + c).join('')}`, f) : '#d9d2c3'
  const n = parseInt(m[1], 16)
  const ch = (s: number): string => Math.round(((n >> s) & 255) * f).toString(16).padStart(2, '0')
  return `#${ch(16)}${ch(8)}${ch(0)}`
}

const r1 = (v: number): string => String(Math.round(v * 10) / 10)

/** Base64 of a text's UTF-8 bytes, the same in the window and in Node */
function base64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text)
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const b = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    out += A[(b >> 18) & 63] + A[(b >> 12) & 63] + (i + 1 < bytes.length ? A[(b >> 6) & 63] : '=') + (i + 2 < bytes.length ? A[b & 63] : '=')
  }
  return out
}

interface Face { pts: [number, number][]; depth: number; light: number; board: Board }

/** The twelve edges of a box by the corners of utils/projection boardCorners3D */
const EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]

/** Every edge of a part in the picture's plane: drawn dashed over the picture, so the edges that are hidden — by
 *  another part or by the part itself — show through, as a drawing shows hidden edges */
function edgesOf(board: Board, axes: Axes): [[number, number], [number, number]][] {
  if (hasEndCuts(board)) {
    // the edges of its real body (utils/partBody, decision 0379)
    const body = partBody(board)
    const q = body.points.map((p): [number, number] => [dot(p, axes.x), dot(p, axes.y)])
    return bodyEdges(body).map(([a, b]) => [q[a], q[b]])
  }
  const c = boardCorners3D(board).map((p): [number, number] => [dot([p.x, p.y, p.z], axes.x), dot([p.x, p.y, p.z], axes.y)])
  return EDGES.map(([a, b]) => [c[a], c[b]])
}

/** A mark of the picture: a disc in the colour of its state with "!" in it, on a white halo */
function markSvg(m: PictureMark, axes: Axes, px: (p: [number, number]) => string): string {
  const [x, y] = px([dot(m.at, axes.x), dot(m.at, axes.y)]).split(',')
  return `<g data-mark="reach" data-severity="${m.severity}"><circle cx="${x}" cy="${y}" r="9" fill="${markColor(m)}" stroke="#ffffff" stroke-width="2"/>`
    + `<text x="${x}" y="${r1(Number(y) + 4.5)}" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" font-weight="bold" fill="#ffffff">!</text></g>`
}

/** The faces of a part turned to the viewer, in camera coordinates (x right, y up, depth toward the viewer) */
function facesOf(board: Board, axes: Axes): Face[] {
  if (hasEndCuts(board)) {
    // a part whose ends are sawn at an angle: the faces of its real body (utils/partBody, decision 0379)
    const body = partBody(board)
    return body.faces.flatMap((f) => {
      if (dot(f.normal, axes.z) <= 1e-6) return []
      const q = f.loop.map((i) => body.points[i])
      const mid: V = [0, 1, 2].map((k) => q.reduce((s, p) => s + p[k], 0) / q.length) as V
      return [{ pts: q.map((p): [number, number] => [dot(p, axes.x), dot(p, axes.y)]), depth: dot(mid, axes.z), light: Math.max(0, dot(f.normal, LIGHT)), board }]
    })
  }
  const c = boardCorners3D(board).map((p): V => [p.x, p.y, p.z])
  const centre: V = [0, 1, 2].map((k) => c.reduce((s, p) => s + p[k], 0) / 8) as V
  return FACES.flatMap((f) => {
    const q = f.map((i) => c[i])
    let n = norm(cross(sub(q[1], q[0]), sub(q[3], q[0])))
    const mid: V = [0, 1, 2].map((k) => q.reduce((s, p) => s + p[k], 0) / 4) as V
    if (dot(n, sub(mid, centre)) < 0) n = [-n[0], -n[1], -n[2]]
    if (dot(n, axes.z) <= 1e-6) return []
    return [{ pts: q.map((p): [number, number] => [dot(p, axes.x), dot(p, axes.y)]), depth: dot(mid, axes.z), light: Math.max(0, dot(n, LIGHT)), board }]
  })
}

/** An arrow of the picture: a dark shaft with a head on a white halo, drawn over the parts so it is never hidden */
function arrowSvg(a: InsertArrow, axes: Axes, px: (p: [number, number]) => string): string {
  const flat = (p: V): [number, number] => [dot(p, axes.x), dot(p, axes.y)]
  const [from, to] = [flat(a.from), flat(a.to)]
  const len = Math.hypot(to[0] - from[0], to[1] - from[1])
  if (len < 1e-6) return ''   // seen along its own way: nothing to draw
  const u: [number, number] = [(to[0] - from[0]) / len, (to[1] - from[1]) / len]
  const head = Math.min(len * 0.45, len * 0.3 + 1)
  const base: [number, number] = [to[0] - u[0] * head, to[1] - u[1] * head]
  const w = head * 0.38
  const wing = (s: 1 | -1): [number, number] => [base[0] - u[1] * w * s, base[1] + u[0] * w * s]
  const shaft = `M${px(from)} L${px(base)}`
  const tip = `${px(to)} ${px(wing(1))} ${px(wing(-1))}`
  return `<g data-arrow="${a.way}"><path d="${shaft}" stroke="#ffffff" stroke-width="7" stroke-linecap="round" fill="none"/>`
    + `<polygon points="${tip}" fill="#111827" stroke="#ffffff" stroke-width="2.5" stroke-linejoin="round"/>`
    + `<path d="${shaft}" stroke="#111827" stroke-width="3" stroke-linecap="round" fill="none"/></g>`
}

/** One picture: the parts in the states given, framed on `frame` (the whole model), with the label at its foot;
 *  `arrows`: how the step's parts come in, seen with `axes`; `look`: on paper (the default) or on the chrome; `over`:
 *  drawn over everything but the arrows and marks (a hand move's fixings) */
function picture(faces: Face[], stateOf: (id: string) => StepState, frame: { x0: number; y0: number; scale: number }, label: string, arrows: InsertArrow[] = [], axes?: Axes, marks: PictureMark[] = [], look: Look = PAPER, over?: (px: (p: [number, number]) => string) => string): string {
  const shown = faces.filter((f) => stateOf(f.board.id) !== 'hidden').sort((a, b) => a.depth - b.depth)
  const px = ([x, y]: [number, number]): string => `${r1(MARGIN + (x - frame.x0) * frame.scale)},${r1(HEIGHT - MARGIN - LABEL_PX - (y - frame.y0) * frame.scale)}`
  const tag = (state: string): string => (look.tagged ? ` data-state="${state}"` : '')
  // the parts not standing yet, as an outline under what stands
  const later = look.later
    ? faces.filter((f) => stateOf(f.board.id) === 'hidden').sort((a, b) => a.depth - b.depth)
      .map((f) => `<polygon points="${f.pts.map(px).join(' ')}" fill="none" stroke="${look.later!.edge}" stroke-width="${look.later!.width}" stroke-linejoin="round"${tag('later')}/>\n`).join('')
    : ''
  const polys = later + shown.map((f) => {
    const state = stateOf(f.board.id) as Drawn
    const st = look.style[state]
    const fill = shade(st.fill ?? f.board.color ?? '#d9d2c3', 0.72 + 0.28 * f.light)
    return `<polygon points="${f.pts.map(px).join(' ')}" fill="${fill}" stroke="${st.edge}" stroke-width="${st.width}" stroke-linejoin="round"${tag(state)}/>`
  }).join('\n')
  // the step's own parts: their edges once more, dashed and over everything, so those another part hides show through
  const current = axes ? [...new Map(shown.filter((f) => stateOf(f.board.id) === 'current').map((f) => [f.board.id, f.board])).values()] : []
  const hidden = current.length && current.length <= DASHED_PARTS_MAX
    ? `\n<g data-hidden-edges="" fill="none" stroke="${STYLE.current.edge}" stroke-width="0.7" stroke-dasharray="5 4" stroke-linecap="round">${current.map((b) => `<path d="${edgesOf(b, axes!).map(([p, q]) => `M${px(p)} L${px(q)}`).join(' ')}"/>`).join('')}</g>`
    : ''
  const ground = look.ground ? `<rect width="${WIDTH}" height="${HEIGHT}" fill="${look.ground}"/>\n` : ''
  const caption = look === PAPER || label ? `\n<text x="${MARGIN}" y="${HEIGHT - 10}" font-family="Arial,sans-serif" font-size="12" fill="#6b7280" data-picture="lines">${escapeHtml(label)}</text>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
${ground}${polys}${hidden}${over ? `\n${over(px)}` : ''}${axes ? arrows.map((a) => `\n${arrowSvg(a, axes, px)}`).join('') : ''}${axes ? marks.map((m) => `\n${markSvg(m, axes, px)}`).join('') : ''}${caption}
</svg>`
}

/** The SVG of the line pictures, by picture: the whole model, then each step (for tests and the data URLs) */
/** The frame that fits these faces, centred in the picture */
function frameOf(faces: Face[]): { x0: number; y0: number; scale: number } {
  const xs = faces.flatMap((f) => f.pts.map((p) => p[0])), ys = faces.flatMap((f) => f.pts.map((p) => p[1]))
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const scale = Math.min((WIDTH - 2 * MARGIN) / Math.max(1, x1 - x0), (HEIGHT - 2 * MARGIN - LABEL_PX) / Math.max(1, y1 - y0))
  // centred in the picture
  return { x0: x0 - ((WIDTH - 2 * MARGIN) / scale - (x1 - x0)) / 2, y0: y0 - ((HEIGHT - 2 * MARGIN - LABEL_PX) / scale - (y1 - y0)) / 2, scale }
}

export function assemblyLinePictureSvgs(project: Project, plan: AssemblyPlan, label: string): { overview?: string; steps: (string | undefined)[] } {
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  const fixed = axesOf(undefined)
  const faces = boards.flatMap((b) => facesOf(b, fixed))
  if (faces.length === 0) return { steps: plan.steps.map(() => undefined) }
  const frame = frameOf(faces)
  const steps = project.assemblySteps
  // a step with a view of its own (decision 0184): seen from there, framed on the model or on what it shows
  const own = (view: StepView, stateOf: (id: string) => StepState, arrows: InsertArrow[], marks: PictureMark[]): string => {
    const axes = axesOf(view)
    const seen = boards.flatMap((b) => facesOf(b, axes))
    const shown = seen.filter((f) => stateOf(f.board.id) !== 'hidden')
    return picture(seen, stateOf, frameOf(view.frame === 'step' && shown.length ? shown : seen), label, arrows, axes, marks)
  }
  return {
    overview: picture(faces, () => 'normal', frame, label),
    steps: plan.steps.map((s) => {
      const stateOf = (id: string): StepState => boardStepState(steps, s.index, id)
      const arrows = insertionArrows(project, plan, s.index)
      const marks = stepPictureMarks(project, plan, s.index)
      return s.step.view ? own(s.step.view, stateOf, arrows, marks) : picture(faces, stateOf, frame, label, arrows, fixed, marks)
    })
  }
}

/**
 * The picture of step `index` in the step panel (decision 0290, superseding the map of 0217 in part): what stands after
 * the step — its own parts in their colour with a light outline, those of the steps before grey — and the rest of the
 * piece, what later steps install and the parts in no step, as a faint outline, so it says where in the piece the step
 * works. For the dark chrome: no ground of its own (the panel's shows), no caption without a label. Seen from the fixed
 * direction whatever the step's own view and framed on the whole piece, so the frame is the same from step to step and
 * only what stands changes. SVG; undefined without the step, without parts in the step or in the model (no picture
 * rather than the one of the step before).
 */
export function stepMapSvg(project: Project, plan: AssemblyPlan, index: number, label: string): string | undefined {
  const step = plan.steps[index]
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  if (!step || !step.boards.length || !boards.length) return undefined
  const axes = axesOf(undefined)
  const faces = boards.flatMap((b) => facesOf(b, axes))
  const steps = project.assemblySteps
  return picture(faces, (id) => boardStepState(steps, step.index, id), frameOf(faces), label, [], undefined, [], CHROME)
}

/** How much of the picture the parts of a hand move take: their own frame, this many times wider */
const HAND_MOVE_ROOM = 3

/**
 * The picture of a hand move in the step panel (decision 0325): what stands after step `index`, the parts of the hand
 * move (`focus`) in their colour with a light outline, everything else that stands grey, the rest of the piece as a
 * faint outline, the arrow of the way each of them comes in (utils/insertionArrows), and `fixings`, the screws and nails
 * of the hand move where they go, going in one after the other where `animate` (decision 0454). Drawn like the step's own
 * picture (stepMapSvg, decision 0290): on the chrome, from the fixed direction, from the model's geometry — no WebGL
 * and no run, so the panel draws it the moment the hand move is shown. Framed on the parts of the hand move with what
 * is around them, never wider than the whole piece. Undefined without the step or without a part of `focus` in the
 * model.
 */
export function handMoveSvg(project: Project, plan: AssemblyPlan, index: number, focus: readonly string[], fixings: readonly Fixing[] = [], animate = false): string | undefined {
  const step = plan.steps[index]
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  const only = new Set(focus)
  if (!step || !boards.some((b) => only.has(b.id))) return undefined
  const axes = axesOf(undefined)
  const faces = boards.flatMap((b) => facesOf(b, axes))
  const steps = project.assemblySteps
  const stateOf = (id: string): StepState => {
    const s = boardStepState(steps, step.index, id)
    return s === 'hidden' || s === 'unplanned' ? 'hidden' : only.has(id) ? 'current' : 'earlier'
  }
  const whole = frameOf(faces)
  const near = frameOf(faces.filter((f) => only.has(f.board.id)))
  const scale = Math.max(whole.scale, near.scale / HAND_MOVE_ROOM)
  const w = WIDTH - 2 * MARGIN, h = HEIGHT - 2 * MARGIN - LABEL_PX
  const frame = scale === whole.scale ? whole : { x0: near.x0 + w / near.scale / 2 - w / scale / 2, y0: near.y0 + h / near.scale / 2 - h / scale / 2, scale }
  return picture(faces, stateOf, frame, '', insertionArrows(project, plan, index, focus), axes, [], CHROME, fixings.length ? (px) => fixingsSvg(fixings, axes, px, animate) : undefined)
}

/** The hue of a hand move's fixings: the assembly workspace's, never a state's; on a dark halo, as the panel is dark */
const FIXING_HUE = CANVAS.wsAssembly
const FIXING_HALO = '#18181b'

/**
 * The fixings of a hand move in its picture (decision 0454): each screw or nail as a line from where it goes in to where
 * its point ends, with a dot for its head, over the parts, so it shows how deep it goes and into which part. Seen along
 * its own axis it is the dot alone. With `animate` each goes in once, one after the other as the step view drives them
 * (utils/stepFixings fixingPlay): it starts out along its axis by its length and slides in — a CSS animation of the
 * picture itself, none where the system asks for less motion.
 */
function fixingsSvg(fixings: readonly Fixing[], axes: Axes, px: (p: [number, number]) => string, animate = false): string {
  const flat = (p: readonly number[]): [number, number] => [dot(p as V, axes.x), dot(p as V, axes.y)]
  const xy = (p: readonly number[]): [number, number] => px(flat(p)).split(',').map(Number) as [number, number]
  const play = animate ? fixingPlay(fixings, 0) : null
  const style = play
    ? `<style>.fx{animation:fx-in var(--t) cubic-bezier(.25,.6,.4,1) both}@keyframes fx-in{from{transform:translate(var(--dx),var(--dy));opacity:0}20%{opacity:1}to{transform:translate(0,0);opacity:1}}@media (prefers-reduced-motion: reduce){.fx{animation:none}}</style>`
    : ''
  const one = (f: Fixing, i: number): string => {
    const [hx, hy] = xy(f.head), [tx, ty] = xy(f.tip)
    const line = Math.hypot(tx - hx, ty - hy) > 0.5 ? `M${r1(hx)},${r1(hy)} L${r1(tx)},${r1(ty)}` : ''
    let anim = ''
    if (play && play.delay[i] !== null) {
      // out along its axis by its length: where its point touches the face it goes in through
      const [ox, oy] = xy([f.head[0] - f.into[0] * f.length, f.head[1] - f.into[1] * f.length, f.head[2] - f.into[2] * f.length])
      anim = ` class="fx" style="animation-delay:${Math.round(play.delay[i]!)}ms;--t:${driveMs(f.type)}ms;--dx:${r1(ox - hx)}px;--dy:${r1(oy - hy)}px"`
    }
    return `<g data-fixing="${f.type}"${anim}>${line ? `<path d="${line}" stroke="${FIXING_HALO}" stroke-width="5" stroke-linecap="round" fill="none"/><path d="${line}" stroke="${FIXING_HUE}" stroke-width="2.4" stroke-linecap="round" fill="none"/>` : ''}`
      + `<circle cx="${r1(hx)}" cy="${r1(hy)}" r="4.2" fill="${FIXING_HUE}" stroke="${FIXING_HALO}" stroke-width="1.6"/></g>`
  }
  return `<g data-fixings="${fixings.length}">${style}${fixings.map(one).join('')}</g>`
}

/** The line pictures as the instruction takes its pictures: SVG data URLs (utils/assemblyInstructions InstructionImages) */
export function assemblyLinePictures(project: Project, plan: AssemblyPlan, label: string): InstructionImages {
  const svgs = assemblyLinePictureSvgs(project, plan, label)
  const url = (svg: string | undefined): string | undefined => (svg ? `data:image/svg+xml;base64,${base64Utf8(svg)}` : undefined)
  return { overview: url(svgs.overview), steps: svgs.steps.map(url), lines: label }
}
