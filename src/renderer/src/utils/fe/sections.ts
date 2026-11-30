/*
 * The forces in the cross-sections of a slender standing member (a batten on edge, a rail, a post), from the forces on
 * it: its loads, its weight and the reactions of its supports (services/static-fe, decision 0314). Plain statics, as a
 * hand calculation cuts a beam: every force on one side of the cut. It does not depend on a grid: the plane-stress model
 * gives where the member rests and what each support carries, and these give what each section has to hold.
 *
 * All forces are vertical (the model has no others). `F` is downward positive; a support's reaction is negative.
 */

/** A vertical force on a member lying along a: spread evenly from a0 to a1 (a point where they are equal) */
export interface SpanForce { a0: number; a1: number; F: number }

/** The shear force and the bending moment at each cut of a member lying along a (N, N·mm; magnitudes) */
export interface AlongSections { V: Float64Array; M: Float64Array }

/**
 * The cuts `xs` across a member of length `L` that lies along a, under the forces on it and its own weight `weightN`,
 * spread evenly along it. At a cut through a point force the shear is the larger of the two sides.
 */
export function alongSections(xs: number[], L: number, forces: SpanForce[], weightN: number): AlongSections {
  const V = new Float64Array(xs.length), M = new Float64Array(xs.length)
  const w = L > 0 ? weightN / L : 0
  xs.forEach((x, k) => {
    // everything left of the cut: the shear just left and just right of it, the moment about it
    let before = w * x, after = w * x, moment = (w * x * x) / 2
    for (const f of forces) {
      const p0 = Math.min(f.a0, f.a1), p1 = Math.max(f.a0, f.a1)
      if (p1 - p0 < 1e-9) {
        if (p0 < x) { before += f.F; moment += f.F * (x - p0) }
        if (p0 <= x) after += f.F
        continue
      }
      const share = Math.min(1, Math.max(0, (x - p0) / (p1 - p0)))
      if (share <= 0) continue
      const part = f.F * share
      before += part; after += part
      moment += part * (x - (p0 + Math.min(x, p1)) / 2)
    }
    V[k] = Math.max(Math.abs(before), Math.abs(after))
    M[k] = Math.abs(moment)
  })
  return { V, M }
}

/** A vertical force on an upright member: at `a` across it, entering at height `b` */
export interface LevelForce { a: number; b: number; F: number }

/** The normal force (compression positive) and the bending moment at each level of an upright member (N, N·mm), just
 *  below and just above it: a force entering at the level counts in the cut below it */
export interface UprightSections { N: [Float64Array, Float64Array]; M: [Float64Array, Float64Array] }

/**
 * The cuts at the heights `ys` through an upright member of height `H` whose axis is at `centre` across it, under the
 * forces on it and its own weight `weightN`, spread evenly over its height: everything above the cut.
 */
export function uprightSections(ys: number[], H: number, centre: number, forces: LevelForce[], weightN: number): UprightSections {
  const N: [Float64Array, Float64Array] = [new Float64Array(ys.length), new Float64Array(ys.length)]
  const M: [Float64Array, Float64Array] = [new Float64Array(ys.length), new Float64Array(ys.length)]
  const w = H > 0 ? weightN / H : 0
  ys.forEach((y, k) => {
    const own = w * Math.max(0, H - y)
    let below = own, above = own, mBelow = 0, mAbove = 0
    for (const f of forces) {
      if (f.b >= y) { below += f.F; mBelow += f.F * (f.a - centre) }
      if (f.b > y) { above += f.F; mAbove += f.F * (f.a - centre) }
    }
    N[0][k] = below; N[1][k] = above
    M[0][k] = Math.abs(mBelow); M[1][k] = Math.abs(mAbove)
  })
  return { N, M }
}
