import type { BoardStatic, ContactClass, StaticContact, StaticSimulation, StaticUnsure } from './static-sim'
import { STABILITY_REQUIRED, type StabilityResult } from '../utils/stability'

/** A translation: the app's i18n t, or one over the same files (translateFrom) */
export type Translate = (key: string, params?: Record<string, string | number>) => string

/**
 * A translation over the app's words (i18n/de.json or en.json) without the i18n runtime: for the AI context in
 * tests and for an outside script, so the sentences stay in the i18n files only. A counted sentence is found by its
 * plural key, as the runtime finds it in both languages: `_one` for 1, else `_other`.
 */
export function translateFrom(words: unknown): Translate {
  return (key, params = {}) => {
    const at = (path: string): unknown => path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), words)
    const v = at(key) ?? (params.count === undefined ? undefined : at(`${key}_${params.count === 1 ? 'one' : 'other'}`))
    return String(v ?? key).replace(/\{\{(\w+)\}\}/g, (_, n: string) => String(params[n] ?? ''))
  }
}

/**
 * One report per contact (services/static-sim StaticContact) in words: what it means, why, and what to do.
 * The same sentences for the statics window and the AI context; the words stay in the i18n files only.
 */
export function contactText(c: StaticContact, t: Translate, titleOf: (id: string) => string): { line: string; advice: string | null } {
  const w = c.why
  const params: Record<string, string> = { part: 'board' in w ? titleOf(w.board) : '' }
  if (w.code === 'joinHelps' || w.code === 'stillFails' || w.code === 'noScrew') {
    params.without = t(`sim.contact.status.${w.without}`)
    params.with = t(`sim.contact.status.${w.with}`)
  }
  if (w.code === 'moves' || w.code === 'onFitting') params.by = t(`sim.contact.by.${w.by}`)
  const line = t('sim.contact.line', {
    a: titleOf(c.a), b: titleOf(c.b), class: t(`sim.contact.class.${c.class}`), kind: t(`sim.contact.kind.${c.kind}`), why: t(`sim.contact.why.${w.code}`, params)
  })
  const name = (x: StaticContact['remedies'][number], used: boolean): string =>
    used && x.inUse ? t('sim.remedyInUse', { name: t(`sim.remedy.${x.remedy}`) }) : t(`sim.remedy.${x.remedy}`)
  let advice: string | null = null
  if (w.code === 'joinHelps' || w.code === 'onFitting') {
    // connections: only what the dimensions allow, among them first what the boards already use; the others only when none fits
    const fits = c.remedies.filter((x) => x.fits)
    advice = fits.length ? t('sim.unprovenFits', { list: fits.map((x) => name(x, true)).join(', ') })
      : c.remedies.length ? t('sim.unprovenCheck', { list: c.remedies.map((x) => name(x, true)).join(', ') }) : ''
  } else if (c.remedies.length) {
    advice = t('sim.contact.recommend', { list: c.remedies.map((x) => name(x, false)).join(', ') })
    if (c.class === 'movable') advice += ` ${t('sim.contact.noFastener')}`
  }
  return { line, advice: advice || null }
}

/**
 * Why a board's numbers cannot be trusted (services/static-sim StaticUnsure), in words: the same sentence in the
 * statics window and the AI context. `kg` formats a mass for the reader (locale).
 */
export function unsureText(u: StaticUnsure, t: Translate, titleOf: (id: string) => string, kg: (v: number) => string = String): string {
  const params = {
    part: u.withId ? titleOf(u.withId) : '', kg: kg(Math.abs(u.kg)), count: u.count ?? 1, u: Math.round((u.uOther ?? 0) * 100),
    // a block on its screws (decision 0313): what each holds, and how far off the face the load acts
    each: kg(Math.round((Math.abs(u.kg) / (u.count || 1)) * 10) / 10), mm: Math.round(u.leverMm ?? 0),
    // a share statics does not fix (decision 0411): the most that could come there
    max: kg(u.maxKg ?? 0),
    // a pressure across a part's plane (decision 0412)
    p: pressureText(u.pressure ?? 0)
  }
  const key = u.reason === 'kreis' ? (u.role === 'fehlt' ? 'unsureMissing' : 'unsureLoop')
    : u.reason === 'wahl' ? 'unsureChoice' : u.reason === 'folge' ? 'unsureDownstream' : `unsure.${u.reason}`
  return t(`sim.${key}`, params)
}

/** The pull a board's joints carry (services/static-sim BoardStatic.pulls), in words: the window and the AI context. */
export function pullText(p: NonNullable<BoardStatic['pulls']>[number], t: Translate, titleOf: (id: string) => string, kg: (v: number) => string = String): string {
  if (p.wall) return t('sim.pullWall', { kg: kg(p.kg) })
  return p.to === null ? t('sim.pullFloor', { kg: kg(p.kg) }) : t('sim.pullNote', { part: titleOf(p.to), kg: kg(p.kg) })
}

/**
 * What a part's wall fixings carry (services/static-sim BoardStatic.wallLoad, decision 0091), in words: the window and
 * the AI context. Null for a part not held by a wall fixing.
 */
export function wallLoadText(r: Pick<BoardStatic, 'wallLoad'>, t: Translate, kg: (v: number) => string = String): string | null {
  const w = r.wallLoad
  if (!w) return null
  return w.capacityKg === undefined
    ? t('sim.wallLoadUnknown', { count: w.quantity, kg: kg(w.kg) })
    : t('sim.wallLoadNote', { count: w.quantity, kg: kg(w.kg), cap: kg(w.capacityKg) })
}

/**
 * What a part's runner pair carries (services/static-sim BoardStatic.runner, decision 0121), in words: the window and the AI
 * context. Null for a part without a runner. The sides are named in the room across the drawer's travel.
 */
export function runnerText(r: Pick<BoardStatic, 'runner'>, t: Translate, titleOf: (id: string) => string, kg: (v: number) => string = String): string | null {
  const p = r.runner
  if (!p) return null
  if (p.state === 'noAxis') return t('sim.runnerNoAxis')
  const [low, high] = p.axis === 'z' ? ['left', 'right'] : ['back', 'front']
  if (p.state === 'noSide') {
    const where = !p.sides?.[0] && !p.sides?.[1] ? 'both' : !p.sides?.[0] ? low : high
    const range = p.bridgesMm ? `${kg(p.bridgesMm[0])}–${kg(p.bridgesMm[1])} mm` : t('sim.runnerRangeOpen', { mm: 30 })
    return t('sim.runnerNoSide', { where: t(`sim.runnerSides.${where}`), range })
  }
  const sides = (p.sides ?? []).map((ids) => (ids ?? []).map(titleOf).join(' + ')).join(' / ')
  const gaps = (p.gapsMm ?? []).map((g) => (g === null ? '?' : kg(g))).join(' / ')
  const params = { count: p.parts.length, sides, gaps, kg: kg(p.kg ?? 0) }
  return p.capacityKg === undefined ? t('sim.runnerCarriedUnknown', params) : t('sim.runnerCarried', { ...params, cap: kg(p.capacityKg) })
}

/**
 * The fittings on a part nothing holds that the statics reads no connection from (services/static-sim
 * BoardStatic.fittingsNotRead), in words: the window and the AI context. Null when there are none. `hardwareOf` names an item.
 */
export function fittingsText(r: Pick<BoardStatic, 'fittingsNotRead'>, t: Translate, hardwareOf: (id: string) => string = String): string | null {
  return r.fittingsNotRead?.length ? t('sim.fittingsNotRead', { names: r.fittingsNotRead.map(hardwareOf).join(', ') }) : null
}

/** A pressure in N/mm² as the notes give it: three significant digits, at least two decimals */
const pressureText = (p: number): string => (p >= 1 ? p.toFixed(2) : p.toPrecision(2))

/**
 * What presses a part that lies on the parts below over its whole face (services/static-sim BoardStatic.bearing, decision
 * 0306), in words: the window, the AI context and a script's evaluation. Null when it is not bedded, or not checked
 * (then notCheckedText says it).
 */
export function bearingText(r: Pick<BoardStatic, 'bearing' | 'status'>, t: Translate, titleOf: (id: string) => string): string | null {
  const b = r.bearing
  if (!b || r.status === 'notChecked') return null
  const parts = b.on.map(titleOf).join(', ')
  return b.strength ? t('sim.bearingNote', { parts, p: pressureText(b.pressure), f: pressureText(b.strength) }) : t('sim.bearingOpen', { parts, p: pressureText(b.pressure) })
}

/**
 * What presses a lying part across its plane where that bearing governs its utilisation (services/static-sim
 * BoardStatic.pressed, decision 0412), in words: the window, the AI context. Null where it does not, or its strength is not
 * given (then its unsure note 'druck' says it).
 */
export function pressedText(r: Pick<BoardStatic, 'pressed'>, t: Translate, titleOf: (id: string) => string): string | null {
  const p = r.pressed
  if (!p || !p.strength) return null
  return t('sim.pressedNote', { part: titleOf(p.by), p: pressureText(p.pressure), f: pressureText(p.strength) })
}

/**
 * The parts a part is computed with as one section (services/static-sim BoardStatic.section, decision 0305), in words:
 * the window, the AI context and a script's evaluation. Null when it is computed alone.
 */
export function sectionText(r: Pick<BoardStatic, 'section'>, t: Translate, titleOf: (id: string) => string): string | null {
  return r.section?.length ? t('sim.sectionNote', { parts: r.section.map(titleOf).join(', ') }) : null
}

/**
 * Why a part has no adequate support (services/static-sim BoardStatic.unsupported, decision 0164), in words: the window and
 * the AI context. Null when it has one.
 */
export function unsupportedText(r: Pick<BoardStatic, 'boardId' | 'unsupported' | 'status'>, t: Translate, titleOf: (id: string) => string): string | null {
  if (r.status !== 'unsupported' || !r.unsupported) return null
  return t('sim.unsupportedNote', { why: t(`sim.unsupportedWhy.${r.unsupported}`, { part: titleOf(r.boardId) }) })
}

/**
 * Where a part's load ends when it does not reach the floor (services/static-sim BoardStatic.loadPath, decision 0164), in
 * words: the chain it goes through and why the last part of it carries it no further. The window and the AI context.
 */
export function loadPathText(r: Pick<BoardStatic, 'loadPath'>, t: Translate, titleOf: (id: string) => string): string | null {
  const p = r.loadPath
  if (!p) return null
  if (!p.chain?.length) return t('sim.loadPathNote', { parts: p.endsIn.map(titleOf).join(', ') })
  const end = p.chain[p.chain.length - 1]
  return t('sim.loadPathChain', { chain: p.chain.map(titleOf).join(' → '), why: t(`sim.unsupportedWhy.${p.why}`, { part: titleOf(end) }) })
}

/**
 * That a rated standing part is computed as a free post, as nothing in the model holds its top (services/static-sim
 * BoardStatic.freeTop, decision 0471), in words: the window, the AI context and a script's evaluation. Null where its top is
 * held, and where its rating is not known for it (notCheckedText says that).
 */
export function freeTopText(r: Pick<BoardStatic, 'freeTop' | 'status'>, t: Translate): string | null {
  return r.freeTop && r.status !== 'notChecked' ? t('sim.freeTopNote', { mm: r.freeTop.lengthMm, held: Math.round(r.freeTop.uHeld * 100) }) : null
}

/**
 * Why a board is not checked in a few words, where there is no room for the sentence: its label on the model and the papers
 * ("nothing holds its top"). notCheckedText says it whole, with what to do.
 */
export function notCheckedShort(r: Pick<BoardStatic, 'notChecked'>, t: Translate): string | null {
  const n = r.notChecked
  return n ? t(`sim.notCheckedFew.${n.reason === 'grain' && n.grain === 'thickness' ? 'grainThickness' : n.reason}`) : null
}

/**
 * Why a board is not checked (services/static-sim BoardStatic.notChecked), in words: the window and the AI context. `kg`
 * formats a mass for the reader (locale).
 */
export function notCheckedText(r: Pick<BoardStatic, 'notChecked'>, t: Translate, kg: (v: number) => string = String): string {
  const n = r.notChecked
  if (!n) return t('sim.notChecked')
  if (n.reason === 'material') return t('sim.notCheckedWhy.material', { id: n.materialId })
  if (n.reason === 'bearing') return t('sim.notCheckedWhy.bearing', { p: pressureText(n.pressure) })
  if (n.reason === 'turned') return t('sim.notCheckedWhy.turned')
  if (n.reason === 'onItsLoad') return t('sim.notCheckedWhy.onItsLoad')
  if (n.reason === 'thickMetal') return t('sim.notCheckedWhy.thickMetal', { kg: kg(n.solidKg) })
  if (n.reason === 'freeTop') return t('sim.notCheckedWhy.freeTop', { free: Math.round(n.uFree * 100), held: Math.round(n.uHeld * 100) })
  if (n.reason === 'loop') {
    // the rating with the loop broken one way and the other (services/static-sim simulateStatics): "critical at 328 %; ok at 3 %"
    const ways = n.ways.map((w) => t(w.status === 'unsupported' ? 'sim.notCheckedWhy.loopWayUnsupported' : 'sim.notCheckedWhy.loopWay', { status: t(`sim.contact.status.${w.status}`), u: Math.round(w.uMax * 100) })).join('; ')
    return t('sim.notCheckedWhy.loop', { ways })
  }
  if (n.reason === 'grain') {
    // the rating one way and the other (services/static-sim grainWays): "grain along 564 mm: ok; along 300 mm: critical"
    const ways = n.ways.map((w) => t('sim.notCheckedWhy.grainWay', { mm: Math.round(w.mm * 10) / 10, status: t(`sim.contact.status.${w.status}`) })).join('; ')
    return t(n.grain === 'thickness' ? 'sim.notCheckedWhy.grainThickness' : 'sim.notCheckedWhy.grain', { ways })
  }
  return t('sim.notCheckedWhy.materialValues', { list: n.missing.map((k) => t(`sim.materialValue.${k}`)).join(', ') })
}

/**
 * The stability of each free-standing piece (utils/stability, decision 0092) in words: the same lines in the statics
 * window and the AI context. `name` names a piece by its parts; `num` formats a number for the reader (locale).
 */
export function stabilityLines(
  s: StabilityResult, t: Translate, name: (ids: string[]) => string, titleOf: (id: string) => string,
  num: (v: number, digits?: number) => string = (v, d = 0) => v.toFixed(d)
): string[] {
  const out: string[] = []
  if (!s.pieces.length && !s.onWall.length) return [t('sim.stability.none')]
  for (const p of s.pieces) {
    out.push(t('sim.stability.piece', {
      name: name(p.ids), kg: num(p.weightKg, 1), loaded: num(p.loadedKg, 1), x: num(p.centre.x), y: num(p.centre.y), z: num(p.centre.z),
      w: num(p.footprint.x1 - p.footprint.x0), d: num(p.footprint.z1 - p.footprint.z0)
    }))
    out.push(t(`sim.stability.alone.${p.alone}`))
    const dirs = p.directions.map((d) => {
      const fix = !d.fixings ? '' : 'unknown' in d.fixings ? t('sim.stability.fixingsUnknown', { count: d.fixings.count })
        : t('sim.stability.fixings', { kgf: num(d.fixings.kgf), at: num(d.fixings.heightMm) })
      return t('sim.stability.line', {
        dir: t(`sim.stability.dir.${d.dir}`), factor: Number.isFinite(d.factor) ? num(d.factor, 2) : '∞', status: t(`sim.stability.status.${d.status}`)
      }) + fix
    })
    const o = s.outsideLoad
    out.push(`${t('sim.stability.load', { v: num(o.verticalKg, 1), h: num(o.horizontalKg, 1), at: num(Math.min(o.heightMm, p.topMm)), req: num(STABILITY_REQUIRED, 2) })} ${dirs.join(', ')}`)
    for (const u of p.uncertain) out.push(t(`sim.stability.uncertain.${u.reason}`, { parts: u.ids.map(titleOf).join(', ') }))
    // racking, a first indicator per vertical plane: braced by what, or not checked (never "ok")
    for (const r of p.racking) {
      out.push(t(`sim.stability.racking.${r.status}`, { plane: t(`sim.stability.racking.${r.plane}`), parts: r.by.map(titleOf).join(', ') }))
    }
  }
  for (const ids of s.onWall) out.push(t('sim.stability.onWall', { name: name(ids) }))
  out.push(t('sim.stability.limits'))
  return out
}

/** A piece named by its first part and how many more it has: "Regal 1 Seite links + 5" */
export function pieceName(ids: string[], titleOf: (id: string) => string): string {
  return ids.length > 1 ? `${titleOf(ids[0])} + ${ids.length - 1}` : titleOf(ids[0] ?? '')
}

/** The counts by class, worst first, the classes with none left out: "1 statisches Problem, 4 unkritischer Kontakt" */
export function contactCountList(sim: Pick<StaticSimulation, 'contactCounts'>, t: Translate): string {
  return (Object.entries(sim.contactCounts) as [ContactClass, number][]).filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${t(`sim.contact.class.${k}`)}`).join(', ')
}

/**
 * Whether a contact is shown under "Nur Probleme" (statics window, an outside script): all but a harmless one.
 * The harmless ones stay in the full list and in the counts.
 */
export function needsLook(c: Pick<StaticContact, 'class'>): boolean {
  return c.class !== 'harmless'
}

/**
 * What carries a part and how each support's capacity is known (services/static-sim BoardStatic.carriedBy, decision
 * 0162), one line per support: "on Seite links: 5.6 kg, on shelf pins – proven: the most loaded 1.4 kg of 20 kg". The
 * window's level 3 and the AI context. `onlyOpen`: only the supports whose capacity is not known or is exceeded.
 */
export function carriedByLines(r: Pick<BoardStatic, 'carriedBy'>, t: Translate, titleOf: (id: string) => string, kg: (v: number) => string = String, onlyOpen = false): string[] {
  return (r.carriedBy ?? []).filter((c) => !onlyOpen || c.proof === 'unknown' || c.proof === 'exceeded').map((c) => t('sim.proof.line', {
    to: c.wall ? t('sim.proof.to.wall') : c.to === null ? t('sim.proof.to.floor') : t('sim.proof.to.part', { part: titleOf(c.to) }),
    // held there by a couple (decision 0405): what it carries net, and the couple the joint holds besides
    kg: kg(c.kg), by: t(`sim.proof.by.${c.by}`) + (c.couple ? t('sim.proof.couple', { kg: kg(c.couple) }) : ''),
    proof: t(`sim.proof.status.${c.proof}`, { basis: t(`sim.proof.basis.${c.basis}`), kg: kg(c.comparedKg ?? 0), cap: kg(c.capacityKg ?? 0), what: c.comparedKg === undefined ? '' : t(`sim.proof.compared.${c.by}`) })
  }))
}

/**
 * The deflection limit a part is checked against (services/static-sim BoardStatic.deflectionLimit, decision 0163), in
 * words: "span/400 (shelf under load for years, set on the part)". The window's level 3.
 */
export function deflectionLimitText(r: Pick<BoardStatic, 'deflectionLimit' | 'deflectionCase' | 'deflectionFrom'>, t: Translate): string {
  const name = t(`sim.deflectionCaseName.${r.deflectionCase}`)
  return t('sim.deflectionLimitIs', { n: Math.round(r.deflectionLimit), case: r.deflectionFrom === 'part' ? `${name}, ${t('sim.deflectionFromPart')}` : name })
}
