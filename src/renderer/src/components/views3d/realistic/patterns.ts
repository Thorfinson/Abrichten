import { rgbOf, type Pattern, type Surface } from '../../../utils/realisticLooks'

/**
 * The patterns of the realistic look (spec 12, part 2), made in code: wood with growth rings in glued staves, end
 * grain, the plies of a plywood's edge, the fibre of an MDF, the chips and strands of particle boards, stone, brushed
 * metal. Each is a small picture of pixels that repeats without a seam, with the size in millimetres one repeat
 * covers. Nothing is loaded from a file, and the same surface gives the same picture every time (no random source but
 * the numbers below).
 *
 * In every picture **u runs along the pattern's direction** (the grain of a wood, the brush of a metal, the length of
 * an edge whose plies show) and v across it. The scene lays u along the part's grain (partGeometry.ts).
 *
 * Plain numbers and typed arrays only, no three.js and no canvas: the unit tests run this in Node.
 */
export interface PatternPicture {
  /** Pixels along u and v */
  width: number
  height: number
  /** What one repeat covers, mm */
  mmU: number
  mmV: number
  /** RGBA, sRGB, row by row from v = 0 */
  data: Uint8Array
}

// ─── noise that repeats ─────────────────────────────────────────────────────────────────────────────────────

function hash(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed + 1, 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}
const wrap = (i: number, n: number): number => ((i % n) + n) % n
const smooth = (t: number): number => t * t * (3 - 2 * t)
const step = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return smooth(t) }

/** Value noise on a lattice of px × py cells that repeats; x and y in cells */
function noise(x: number, y: number, px: number, py: number, seed: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y)
  const fx = smooth(x - x0), fy = smooth(y - y0)
  const xa = wrap(x0, px), xb = wrap(x0 + 1, px), ya = wrap(y0, py), yb = wrap(y0 + 1, py)
  const a = hash(xa, ya, seed), b = hash(xb, ya, seed), c = hash(xa, yb, seed), d = hash(xb, yb, seed)
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}

/** A few octaves of it, 0 to 1 */
function clouds(x: number, y: number, px: number, py: number, seed: number, octaves = 3): number {
  let sum = 0, amp = 0.5, total = 0
  for (let o = 0; o < octaves; o++) {
    const k = 1 << o
    sum += amp * noise(x * k, y * k, px * k, py * k, seed + o * 17)
    total += amp
    amp *= 0.5
  }
  return sum / total
}

// ─── colour ────────────────────────────────────────────────────────────────────────────────────────────────

type Rgb = [number, number, number]
const byte = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v))

function picture(width: number, height: number, mmU: number, mmV: number, at: (x: number, y: number, out: Rgb) => void): PatternPicture {
  const data = new Uint8Array(width * height * 4)
  const out: Rgb = [0, 0, 0]
  for (let j = 0; j < height; j++) {
    const y = ((j + 0.5) / height) * mmV
    for (let i = 0; i < width; i++) {
      at(((i + 0.5) / width) * mmU, y, out)
      const k = (j * width + i) * 4
      data[k] = byte(out[0]); data[k + 1] = byte(out[1]); data[k + 2] = byte(out[2]); data[k + 3] = 255
    }
  }
  return { width, height, mmU, mmV, data }
}

/** The darker, redder brown a wood's late wood, pores and knots go towards: darkness d (0 to 1) of a colour */
function darken(base: Rgb, d: number, out: Rgb, tone = 1): void {
  out[0] = base[0] * tone * (1 - 0.3 * d)
  out[1] = base[1] * tone * (1 - 0.42 * d)
  out[2] = base[2] * tone * (1 - 0.55 * d)
}

// ─── wood ──────────────────────────────────────────────────────────────────────────────────────────────────

const WOOD_MM_U = 1600
const WOOD_MM_V = 480
const TWO_PI = Math.PI * 2

interface Stave { pith: number; depth: number; tone: number; shift: number; phase: number }

/** The staves a glued panel (or the leaves a veneer) is made of across v: each a board of its own cut from its own
 *  place in the log. `staveMm` 0: one leaf. They fill the repeat exactly, so the picture has no seam. */
function staves(staveMm: number, seed: number): { width: number; list: Stave[] } {
  const n = staveMm > 0 ? Math.max(1, Math.round(WOOD_MM_V / staveMm)) : 1
  const width = WOOD_MM_V / n
  const list: Stave[] = []
  for (let s = 0; s < n; s++) {
    list.push({
      // where the log's heart lies beside the stave, and how deep under its face: for most staves outside it (rings
      // that cross the stave as arcs and straight grain), for one in four under it (flat-sawn arches)
      pith: n === 1 ? (hash(s, 1, seed) - 0.5) * width * 0.6
        : hash(s, 6, seed) < 0.25 ? (hash(s, 1, seed) - 0.5) * width * 0.7
          : (hash(s, 1, seed) < 0.5 ? -1 : 1) * (0.6 + hash(s, 7, seed) * 1.3) * width,
      depth: n === 1 ? 260 + hash(s, 2, seed) * 120 : 14 + hash(s, 2, seed) * 80,
      tone: 1 + (hash(s, 3, seed) - 0.5) * 0.09,
      shift: hash(s, 4, seed) * WOOD_MM_U,
      phase: hash(s, 5, seed) * TWO_PI
    })
  }
  return { width, list }
}

interface Knot { x: number; y: number; r: number }

function knotsOf(perSqm: number, seed: number): Knot[] {
  const n = Math.round(perSqm * (WOOD_MM_U / 1000) * (WOOD_MM_V / 1000))
  const out: Knot[] = []
  for (let k = 0; k < n; k++) out.push({ x: hash(k, 11, seed) * WOOD_MM_U, y: hash(k, 12, seed) * WOOD_MM_V, r: 5 + hash(k, 13, seed) * 8 })
  return out
}

/** The distance along a repeat, the short way round */
const around = (d: number, period: number): number => { const m = wrap2(d, period); return m > period / 2 ? m - period : m }
const wrap2 = (v: number, n: number): number => ((v % n) + n) % n

function wood(s: Surface, seed: number): PatternPicture {
  const base = rgbOf(s.color)
  const ring = Math.max(1, s.ringMm || 3)
  const { width: staveW, list } = staves(s.staveMm, seed)
  const knots = knotsOf(s.knots, seed)
  const glued = list.length > 1
  return picture(512, 512, WOOD_MM_U, WOOD_MM_V, (x, y, out) => {
    const si = Math.min(list.length - 1, Math.floor(y / staveW))
    const st = list[si]
    const yl = y - (si + 0.5) * staveW
    const xs = x + st.shift
    // the face cuts through the rings at a depth that wanders along the board: arches that open and close
    const depth = st.depth + ring * 2.4 * Math.sin((TWO_PI * xs) / WOOD_MM_U + st.phase) + ring * 1.1 * Math.sin((TWO_PI * 2 * xs) / WOOD_MM_U + st.phase * 1.7)
    let r = Math.hypot(yl - st.pith, depth)
    r += (clouds((x / WOOD_MM_U) * 10, (y / WOOD_MM_V) * 8, 10, 8, seed + si) - 0.5) * ring * 2.2
    // a knot bends the rings round itself and is dark inside
    let knot = 0
    for (const k of knots) {
      const dx = around(x - k.x, WOOD_MM_U) / 1.7, dy = around(y - k.y, WOOD_MM_V)
      const d = Math.hypot(dx, dy)
      if (d > k.r * 5) continue
      r += k.r * 2.4 * Math.exp(-((d / (k.r * 1.8)) ** 2))
      knot = Math.max(knot, 1 - step(k.r * 0.55, k.r, d))
    }
    const t = r / ring
    const f = t - Math.floor(t)
    // late wood: darker towards the end of a ring, then the next ring starts light
    const late = step(0.5, 0.96, f) * (1 - step(0.96, 1, f)) * (0.55 + 0.9 * hash(Math.floor(t), si, seed + 3))
    // fibres: fine streaks along u
    const fibre = noise((x / WOOD_MM_U) * 22, (y / WOOD_MM_V) * 400, 22, 400, seed + 5) - 0.5
    const band = noise((x / WOOD_MM_U) * 5, (y / WOOD_MM_V) * 56, 5, 56, seed + 6) - 0.5
    // pores and rays: short dark dashes, more of them in the early wood
    const pore = s.pores > 0 && noise((x / WOOD_MM_U) * 150, (y / WOOD_MM_V) * 520, 150, 520, seed + 7) > 1 - 0.16 * s.pores * (1.3 - f) ? 1 : 0
    const dark = Math.min(1, s.figure * (0.85 * late + 0.35 * pore) + 0.9 * knot)
    darken(base, dark, out, st.tone * (1 + 0.07 * fibre + 0.06 * band))
    // the glue line between two staves
    if (glued && staveW / 2 - Math.abs(yl) < 0.7) { out[0] *= 0.93; out[1] *= 0.92; out[2] *= 0.9 }
  })
}

/** End grain: every stave shows the arcs of its rings; darker, as end grain is. u across the staves, v through the part */
function endGrain(s: Surface, seed: number): PatternPicture {
  const base = rgbOf(s.color)
  const ring = Math.max(1, s.ringMm || 3)
  const { width: staveW, list } = staves(s.staveMm > 0 ? s.staveMm : 96, seed)
  return picture(512, 128, WOOD_MM_V, 120, (x, y, out) => {
    const si = Math.min(list.length - 1, Math.floor(x / staveW))
    const st = list[si]
    const xl = x - (si + 0.5) * staveW
    // the heart of the log lies above or below the stave
    const cy = (hash(si, 21, seed) > 0.5 ? 1 : -1) * (40 + st.depth)
    const r = Math.hypot(xl - st.pith * 0.4, y - 60 - cy) + (clouds((x / WOOD_MM_V) * 24, (y / 120) * 6, 24, 6, seed + 9) - 0.5) * ring
    const t = r / ring
    const f = t - Math.floor(t)
    const late = step(0.45, 0.95, f) * (1 - step(0.95, 1, f))
    const pore = s.pores > 0 && hash(Math.floor(x * 1.6), Math.floor(y * 1.6), seed + 8) > 1 - 0.1 * s.pores ? 1 : 0
    darken(base, Math.min(1, s.figure * (0.8 * late + 0.3 * pore)), out, st.tone * 0.76)
    if (list.length > 1 && staveW / 2 - Math.abs(xl) < 0.7) { out[0] *= 0.9; out[1] *= 0.89; out[2] *= 0.87 }
  })
}

// ─── boards ────────────────────────────────────────────────────────────────────────────────────────────────

/** One ply, mm: an 18 mm birch plywood has 13 */
export const PLY_MM = 1.4
const PLIES = 16

/** The cut edge of a plywood: plies across v (the thickness), alternately along the edge (light) and end on (dark),
 *  with the glue line between them. The same along u but for the wood's own unevenness. */
function plies(s: Surface, seed: number): PatternPicture {
  const base = rgbOf(s.color)
  const mmV = PLIES * PLY_MM
  return picture(256, PLIES * 8, 400, mmV, (x, y, out) => {
    const p = y / PLY_MM
    const ply = Math.floor(p)
    const inPly = p - ply
    const endOn = ply % 2 === 1
    const streak = noise((x / 400) * (endOn ? 180 : 12), ply * 3.7, endOn ? 180 : 12, PLIES * 4, seed + ply) - 0.5
    const tone = (endOn ? 0.66 : 0.97) * (1 + (endOn ? 0.16 : 0.07) * streak) * (1 + (hash(ply, 31, seed) - 0.5) * 0.08)
    darken(base, endOn ? 0.35 : 0.05, out, tone)
    if (inPly < 0.11) { out[0] *= 0.62; out[1] *= 0.58; out[2] *= 0.52 }
  })
}

/** Fibre board: even, with a faint cloud */
function fibre(s: Surface, seed: number): PatternPicture {
  const base = rgbOf(s.color)
  const k = s.figure
  return picture(256, 256, 200, 200, (x, y, out) => {
    const cloud = clouds((x / 200) * 8, (y / 200) * 8, 8, 8, seed) - 0.5
    const grain = hash(Math.floor(x * 1.28), Math.floor(y * 1.28), seed + 2) - 0.5
    const tone = 1 + k * (0.22 * cloud + 0.16 * grain)
    out[0] = base[0] * tone; out[1] = base[1] * tone; out[2] = base[2] * tone
  })
}

/** Particle board: small chips, lighter and darker */
function chips(s: Surface, seed: number): PatternPicture {
  const base = rgbOf(s.color)
  const k = s.figure
  return picture(256, 256, 120, 120, (x, y, out) => {
    const a = noise((x / 120) * 40, (y / 120) * 60, 40, 60, seed) - 0.5
    const b = noise((x / 120) * 90, (y / 120) * 70, 90, 70, seed + 1) - 0.5
    const speck = hash(Math.floor(x * 2.1), Math.floor(y * 2.1), seed + 2)
    const tone = 1 + k * (0.34 * a + 0.26 * b) + (speck > 0.94 ? -0.2 * k : speck < 0.05 ? 0.12 * k : 0)
    darken(base, Math.max(0, -a) * k * 0.5, out, tone)
  })
}

/** Oriented strand board: long strands, most of them along u, laid over each other */
function strands(s: Surface, seed: number): PatternPicture {
  const base = rgbOf(s.color)
  const W = 512, H = 512, MM = 400
  const tone = new Float32Array(W * H).fill(0.72)
  const warm = new Float32Array(W * H)
  const n = 1100
  for (let k = 0; k < n; k++) {
    const cx = hash(k, 41, seed) * W, cy = hash(k, 42, seed) * H
    const len = (45 + hash(k, 43, seed) * 70) * (W / MM), wid = (6 + hash(k, 44, seed) * 16) * (H / MM)
    const turn = (hash(k, 45, seed) - 0.5) * (hash(k, 46, seed) > 0.8 ? 3 : 1.1)
    const c = Math.cos(turn), sn = Math.sin(turn)
    const t = 0.8 + hash(k, 47, seed) * 0.36, w = hash(k, 48, seed)
    const reach = Math.ceil(Math.hypot(len, wid) / 2)
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const a = dx * c + dy * sn, b = -dx * sn + dy * c
        if (Math.abs(a) > len / 2 || Math.abs(b) > wid / 2) continue
        const i = wrap(Math.round(cx) + dx, W), j = wrap(Math.round(cy) + dy, H)
        // a strand's own grain runs along it
        tone[j * W + i] = t * (1 + 0.05 * Math.sin(b * 2.3 + k))
        warm[j * W + i] = w
      }
    }
  }
  const k = s.figure
  return picture(W, H, MM, MM, (x, y, out) => {
    const i = Math.min(W - 1, Math.floor((x / MM) * W)), j = Math.min(H - 1, Math.floor((y / MM) * H))
    const t = 1 + (tone[j * W + i] - 1) * (k / 0.8)
    darken(base, warm[j * W + i] * 0.35 * k, out, t)
  })
}

// ─── stone, metal, plain ───────────────────────────────────────────────────────────────────────────────────

/** A fine, even grain: a honed stone, a ceramic */
function grains(s: Surface, seed: number): PatternPicture {
  const base = rgbOf(s.color)
  const k = s.figure
  return picture(256, 256, 160, 160, (x, y, out) => {
    const cloud = clouds((x / 160) * 6, (y / 160) * 6, 6, 6, seed) - 0.5
    const fine = hash(Math.floor(x * 1.6), Math.floor(y * 1.6), seed + 2) - 0.5
    const tone = 1 + k * (0.3 * cloud + 0.4 * fine)
    out[0] = base[0] * tone; out[1] = base[1] * tone; out[2] = base[2] * tone
  })
}

/** Granite: crystals of a few millimetres in three minerals — dark mica, grey quartz, light feldspar */
function speckle(s: Surface, seed: number): PatternPicture {
  const base = rgbOf(s.color)
  const k = s.figure
  const MM = 560
  return picture(512, 512, MM, MM, (x, y, out) => {
    const u = x / MM, v = y / MM
    const a = noise(u * 150, v * 150, 150, 150, seed)
    const b = noise(u * 300, v * 300, 300, 300, seed + 1)
    const c = clouds(u * 5, v * 5, 5, 5, seed + 2) - 0.5
    const m = 0.7 * a + 0.3 * b + 0.06 * c
    const tone = m < 0.34 ? 0.6 : m < 0.5 ? 0.86 : m < 0.68 ? 1.03 : 1.26
    const t = 1 + (tone - 1) * k
    out[0] = base[0] * t; out[1] = base[1] * t; out[2] = base[2] * (t + (m > 0.68 ? 0.015 : 0))
  })
}

/** Marble: a calm, cloudy ground with veins that run one way, fade in and out, and a finer set across them */
function veins(s: Surface, seed: number): PatternPicture {
  const base = rgbOf(s.color)
  const k = s.figure
  const MM = 1100
  /** A set of wavy lines `count` to the repeat along the direction (a, b): 1 on a line, 0 between */
  const lines = (u: number, v: number, a: number, b: number, wave: number, width: number, n: number): number => {
    const w = clouds(u * 3, v * 3, 3, 3, n, 4) - 0.5
    const w2 = clouds(u * 9, v * 9, 9, 9, n + 5, 2) - 0.5
    const phase = u * a + v * b + wave * w + wave * 0.25 * w2
    const d = Math.abs(phase - Math.round(phase))
    return 1 - step(0, width, d)
  }
  return picture(512, 512, MM, MM, (x, y, out) => {
    const u = x / MM, v = y / MM
    const strong = lines(u, v, 2, 3, 1.5, 0.05, seed) * step(0.42, 0.62, clouds(u * 2, v * 2, 2, 2, seed + 1))
    const fine = lines(u, v, -5, 3, 1.2, 0.035, seed + 2) * step(0.45, 0.7, clouds(u * 4, v * 4, 4, 4, seed + 3))
    const cloud = clouds(u * 4, v * 4, 4, 4, seed + 4, 4) - 0.5
    const vein = Math.min(1, 0.8 * strong + 0.4 * fine)
    const t = 1 + 0.12 * k * cloud - 0.4 * k * vein
    out[0] = base[0] * t; out[1] = base[1] * t; out[2] = base[2] * (t + 0.014 * vein)
  })
}

/** Slate: layers along u, with the edges of the cleft */
function cleft(s: Surface, seed: number): PatternPicture {
  const base = rgbOf(s.color)
  const k = s.figure
  return picture(512, 512, 500, 500, (x, y, out) => {
    const u = x / 500, v = y / 500
    const layer = clouds(u * 3, v * 12, 3, 12, seed, 4)
    const lines = 1 - step(0, 0.06, Math.abs(((layer * 7) % 1) - 0.5))
    const mottle = clouds(u * 14, v * 14, 14, 14, seed + 1) - 0.5
    const t = 1 + k * (0.34 * (layer - 0.5) + 0.2 * mottle - 0.16 * lines)
    out[0] = base[0] * t; out[1] = base[1] * t; out[2] = base[2] * t
  })
}

/** Brushed metal: fine lines along u */
function brushed(s: Surface, seed: number): PatternPicture {
  const base = rgbOf(s.color)
  const k = s.figure
  return picture(256, 512, 300, 150, (x, y, out) => {
    const fine = noise((x / 300) * 5, (y / 150) * 500, 5, 500, seed) - 0.5
    const band = noise((x / 300) * 2, (y / 150) * 40, 2, 40, seed + 1) - 0.5
    const t = 1 + k * (0.3 * fine + 0.12 * band)
    out[0] = base[0] * t; out[1] = base[1] * t; out[2] = base[2] * t
  })
}

function plain(s: Surface): PatternPicture {
  const base = rgbOf(s.color)
  return picture(2, 2, 100, 100, (_x, _y, out) => { out[0] = base[0]; out[1] = base[1]; out[2] = base[2] })
}

/** A seed from a colour and a look's figure: two materials of one look do not share their staves and knots */
function seedOf(s: Surface): number {
  let h = 2166136261
  for (const c of `${s.color}|${s.ringMm}|${s.staveMm}|${s.knots}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return (h >>> 0) % 100000
}

const MAKERS: Record<Pattern, (s: Surface, seed: number) => PatternPicture> = {
  wood, endGrain, plies, fibre, chips, strands, plain, grains, speckle, veins, cleft, brushed
}

/** The picture of a surface's pattern in its colour (the finish's tint and sheen are the material's, not the picture's) */
export function patternPicture(s: Surface): PatternPicture {
  return (MAKERS[s.pattern] ?? plain)(s, seedOf(s))
}
