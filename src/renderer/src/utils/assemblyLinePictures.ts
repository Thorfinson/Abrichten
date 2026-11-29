import type { Board, Project } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { boardStepState, type AssemblyPlan, type StepState } from './assemblySteps'
import { boardCorners3D } from './projection'
import { escapeHtml } from './textSafety'
import type { InstructionImages } from './assemblyInstructions'

/**
 * Pictures for the assembly instruction without WebGL: simple line pictures drawn from the model's geometry, for a
 * script (scripts/export-documents.mjs) and wherever the 3D pictures (utils/assemblySnapshots) cannot be drawn. Each
 * part as its box (position, size, rotation as the 3D view places it; cutouts, miters and machining left out), seen
 * from the same direction as the 3D pictures (front right, a little from above), in parallel projection; the faces
 * turned to the viewer filled, the far ones first. As in the 3D pictures: the whole model, then each step with the
 * earlier steps grey, the step's own parts in their colour, later parts left out; one frame for all, so the pages read
 * as one sequence. Every picture says what it is (`label`, in the picture itself), so it is never taken for a
 * rendering. SVG as a data URL; the same project gives the same bytes.
 */

const WIDTH = 900
const HEIGHT = 600
const MARGIN = 30
const LABEL_PX = 13
/** The 3D pictures' direction of view (utils/assemblySnapshots VIEW_DIR) */
const VIEW = norm([1, 0.8, 1.35])
/** Where the light comes from, for the shade of a face */
const LIGHT = norm([0.35, 1, 0.55])

type V = [number, number, number]
function norm(v: V): V { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l] }
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]

// the camera's axes as three.js lookAt makes them: z toward the viewer, x to the right, y up
const AXIS_Z = VIEW
const AXIS_X = norm(cross([0, 1, 0], AXIS_Z))
const AXIS_Y = cross(AXIS_Z, AXIS_X)

/** The six faces of a box by the corners of utils/projection boardCorners3D (0–3 at −z, 4–7 at +z) */
const FACES = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]]

const STYLE: Record<Exclude<StepState, 'hidden'>, { fill?: string; edge: string; width: number }> = {
  normal:  { edge: '#374151', width: 0.8 },
  earlier: { fill: '#eceef1', edge: '#a3a9b3', width: 0.6 },   // already in place: light grey
  current: { edge: '#111827', width: 1.3 }                     // this step: in its own colour, dark outline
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

/** The faces of a part turned to the viewer, in camera coordinates (x right, y up, depth toward the viewer) */
function facesOf(board: Board): Face[] {
  const c = boardCorners3D(board).map((p): V => [p.x, p.y, p.z])
  const centre: V = [0, 1, 2].map((k) => c.reduce((s, p) => s + p[k], 0) / 8) as V
  return FACES.flatMap((f) => {
    const q = f.map((i) => c[i])
    let n = norm(cross(sub(q[1], q[0]), sub(q[3], q[0])))
    const mid: V = [0, 1, 2].map((k) => q.reduce((s, p) => s + p[k], 0) / 4) as V
    if (dot(n, sub(mid, centre)) < 0) n = [-n[0], -n[1], -n[2]]
    if (dot(n, AXIS_Z) <= 1e-6) return []
    return [{ pts: q.map((p): [number, number] => [dot(p, AXIS_X), dot(p, AXIS_Y)]), depth: dot(mid, AXIS_Z), light: Math.max(0, dot(n, LIGHT)), board }]
  })
}

/** One picture: the parts in the states given, framed on `frame` (the whole model), with the label at its foot */
function picture(faces: Face[], stateOf: (id: string) => StepState, frame: { x0: number; y0: number; scale: number }, label: string): string {
  const shown = faces.filter((f) => stateOf(f.board.id) !== 'hidden').sort((a, b) => a.depth - b.depth)
  const px = ([x, y]: [number, number]): string => `${r1(MARGIN + (x - frame.x0) * frame.scale)},${r1(HEIGHT - MARGIN - LABEL_PX - (y - frame.y0) * frame.scale)}`
  const polys = shown.map((f) => {
    const st = STYLE[stateOf(f.board.id) as Exclude<StepState, 'hidden'>]
    const fill = shade(st.fill ?? f.board.color ?? '#d9d2c3', 0.72 + 0.28 * f.light)
    return `<polygon points="${f.pts.map(px).join(' ')}" fill="${fill}" stroke="${st.edge}" stroke-width="${st.width}" stroke-linejoin="round"/>`
  }).join('\n')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
<rect width="${WIDTH}" height="${HEIGHT}" fill="#ffffff"/>
${polys}
<text x="${MARGIN}" y="${HEIGHT - 10}" font-family="Arial,sans-serif" font-size="12" fill="#6b7280" data-picture="lines">${escapeHtml(label)}</text>
</svg>`
}

/** The SVG of the line pictures, by picture: the whole model, then each step (for tests and the data URLs) */
export function assemblyLinePictureSvgs(project: Project, plan: AssemblyPlan, label: string): { overview?: string; steps: (string | undefined)[] } {
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  const faces = boards.flatMap(facesOf)
  if (faces.length === 0) return { steps: plan.steps.map(() => undefined) }
  const xs = faces.flatMap((f) => f.pts.map((p) => p[0])), ys = faces.flatMap((f) => f.pts.map((p) => p[1]))
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const scale = Math.min((WIDTH - 2 * MARGIN) / Math.max(1, x1 - x0), (HEIGHT - 2 * MARGIN - LABEL_PX) / Math.max(1, y1 - y0))
  // centred in the picture
  const frame = { x0: x0 - ((WIDTH - 2 * MARGIN) / scale - (x1 - x0)) / 2, y0: y0 - ((HEIGHT - 2 * MARGIN - LABEL_PX) / scale - (y1 - y0)) / 2, scale }
  const steps = project.assemblySteps
  return {
    overview: picture(faces, () => 'normal', frame, label),
    steps: plan.steps.map((s) => picture(faces, (id) => boardStepState(steps, s.index, id), frame, label))
  }
}

/** The line pictures as the instruction takes its pictures: SVG data URLs (utils/assemblyInstructions InstructionImages) */
export function assemblyLinePictures(project: Project, plan: AssemblyPlan, label: string): InstructionImages {
  const svgs = assemblyLinePictureSvgs(project, plan, label)
  const url = (svg: string | undefined): string | undefined => (svg ? `data:image/svg+xml;base64,${base64Utf8(svg)}` : undefined)
  return { overview: url(svgs.overview), steps: svgs.steps.map(url), lines: label }
}
