#!/usr/bin/env node
/*
 * Hand check cases run against the app's structural check (spec 10, decision 0196). A hand calculation is a check case
 * that tests the app (docs/intent.md); the format of a case is in docs/dev/check-cases.md.
 *
 *   node scripts/check-cases.mjs [--json] CASES PROJECT
 *
 * For every case two things, reported apart:
 *  1. the case in itself: its formula recomputed from its inputs and compared with its expected values within their
 *     tolerances (consistent, inconsistent, or not checked with the reason);
 *  2. the case against the app: the structural check run on PROJECT by the app's own code, and the app's value for each
 *     named part compared with the expected value, where the app has a comparable quantity (agrees, deviates). Where it
 *     has none, the part is not in the project, or the case's loads cannot be set: "not comparable" with the reason,
 *     never "ok".
 * Nothing is written: the loads of a case are put on a copy of the project in memory.
 *
 * Output: a table (with --json one JSON object). Exit code 0: no comparable value deviates and no case contradicts
 * itself; 1: a deviation or an inconsistent case; 2: wrong use, or a file that does not read.
 * As a module: import { checkCases, checkCase, evaluateFormula, appValuesPerPart } from './scripts/check-cases.mjs'.
 */
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, packageVersion } from './lib/app.mjs'
// the one door through which a script runs the app's structural check (decision 0224)
import { runStatics } from './evaluate-project.mjs'

globalThis.performance ??= { now: () => Date.now() }
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { assemblyCounts } = await app('renderer/src/utils/activeParts.ts')
const { permanentMaterial, grainDependent } = await app('renderer/src/data/materials.ts')

export const SCHEMA = 'abrichten-check-cases/1'
const G = 9.81

// ── The formula: a chain of arithmetic assignments ──────────────────────────────────────────────────────────────

/**
 * The values of a formula: assignments separated by ";" (or a line break), each `name = expression` of numbers, names,
 * + - * / ^ and brackets ("I=b*h^3/12; W=b*h^2/6; sigma=M/W"). Names are the inputs and what was assigned before. A small
 * parser of exactly that; no code is run. Returns every name with its value; throws with the place where it cannot read.
 */
export function evaluateFormula(formula, inputs = {}) {
  const values = new Map()
  for (const [k, v] of Object.entries(inputs)) {
    if (typeof v === 'number' && Number.isFinite(v)) values.set(k, v)
  }
  const statements = String(formula).split(/[;\n]/).map((s) => s.trim()).filter(Boolean)
  if (!statements.length) throw new Error('the formula is empty')
  for (const st of statements) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)(.*)$/s.exec(st)
    if (!m) throw new Error(`"${st}" is no assignment (name = expression)`)
    values.set(m[1], expression(m[2], values, st))
  }
  return values
}

function expression(text, values, statement) {
  const tokens = []
  const re = /\s*(?:(\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|([-+*/^()]))/y
  let at = 0
  while (at < text.length) {
    if (/^\s*$/.test(text.slice(at))) break
    re.lastIndex = at
    const m = re.exec(text)
    if (!m) throw new Error(`"${statement}": cannot read "${text.slice(at).trim().slice(0, 12)}" (numbers, names, + - * / ^ and brackets only)`)
    tokens.push(m[1] !== undefined ? { num: Number(m[1]) } : m[2] !== undefined ? { name: m[2] } : { op: m[3] })
    at = re.lastIndex
  }
  let i = 0
  const peek = () => tokens[i]
  const fail = (what) => { throw new Error(`"${statement}": ${what}`) }
  // sum → product → sign → power → atom; a power binds tighter than a sign in front of it (-2^2 = -4) and to the right
  const sum = () => { let v = product(); while (peek()?.op === '+' || peek()?.op === '-') { const op = tokens[i++].op; const r = product(); v = op === '+' ? v + r : v - r } return v }
  const product = () => {
    let v = signed()
    while (peek()?.op === '*' || peek()?.op === '/') {
      const op = tokens[i++].op
      const r = signed()
      if (op === '/' && r === 0) fail('division by zero')
      v = op === '*' ? v * r : v / r
    }
    return v
  }
  const signed = () => { if (peek()?.op === '-') { i++; return -signed() } if (peek()?.op === '+') { i++; return signed() } return power() }
  const power = () => { const base = atom(); if (peek()?.op === '^') { i++; return Math.pow(base, signed()) } return base }
  const atom = () => {
    const t = tokens[i++]
    if (!t) fail('the expression ends too early')
    if (t.num !== undefined) return t.num
    if (t.name !== undefined) {
      if (peek()?.op === '(') fail(`"${t.name}(…)": functions are not part of a formula (arithmetic only)`)
      if (!values.has(t.name)) fail(`the value "${t.name}" is not given`)
      return values.get(t.name)
    }
    if (t.op === '(') { const v = sum(); if (tokens[i++]?.op !== ')') fail('a bracket is not closed'); return v }
    return fail(`"${t.op}" where a value is expected`)
  }
  if (!tokens.length) fail('nothing after "="')
  const v = sum()
  if (i < tokens.length) fail(`"${tokens[i].op ?? tokens[i].name ?? tokens[i].num}" where the expression should end`)
  if (!Number.isFinite(v)) fail('the result is no number')
  return v
}

// ── Tolerances ──────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The tolerance of one expected value for one of the two comparisons ('formula', 'app'): a number (absolute, in the
 * value's unit), "5%" (of the expected value), or { formula, app } with one of those each. Null: none is stated.
 */
export function toleranceOf(tolerance, name, expected, which) {
  let t = tolerance?.[name]
  if (t && typeof t === 'object') t = t[which]
  if (typeof t === 'number' && Number.isFinite(t) && t >= 0) return { abs: t, text: `± ${fmt(t)}` }
  const m = typeof t === 'string' ? /^\s*(\d+(?:\.\d+)?)\s*%\s*$/.exec(t) : null
  if (m) return { abs: Math.abs(expected) * Number(m[1]) / 100, text: `± ${m[1]} %` }
  return null
}

const fmt = (v) => (typeof v !== 'number' || !Number.isFinite(v) ? String(v) : Math.abs(v) >= 1000 ? v.toFixed(0) : Math.abs(v) >= 1 ? String(Math.round(v * 1000) / 1000) : String(Number(v.toPrecision(4))))

// ── 1. The case in itself ───────────────────────────────────────────────────────────────────────────────────────

/** The case's formula recomputed from its inputs against its expected values: { status, reason?, values[] } */
export function checkSelf(c) {
  const expected = Object.entries(c.expected ?? {})
  if (typeof c.formula !== 'string' || !c.formula.trim()) return { status: 'notChecked', reason: 'the case gives no formula', values: [] }
  if (!expected.length) return { status: 'notChecked', reason: 'the case gives no expected values', values: [] }
  let computed
  try {
    computed = evaluateFormula(c.formula, c.inputs)
  } catch (err) {
    return { status: 'notChecked', reason: `the formula does not read: ${err.message}`, values: [] }
  }
  const values = expected.map(([name, want]) => {
    if (typeof want !== 'number' || !Number.isFinite(want)) return { name, expected: want, status: 'notChecked', reason: 'the expected value is no number' }
    if (!computed.has(name)) return { name, expected: want, status: 'notChecked', reason: 'the formula does not compute it' }
    const tol = toleranceOf(c.tolerance, name, want, 'formula')
    const got = computed.get(name)
    if (!tol) return { name, expected: want, computed: got, status: 'notChecked', reason: 'no tolerance is stated for it' }
    const deviation = got - want
    return { name, expected: want, computed: got, tolerance: tol.text, deviation, status: Math.abs(deviation) <= tol.abs + 1e-12 ? 'ok' : 'deviates' }
  })
  const bad = values.filter((v) => v.status === 'deviates'), open = values.filter((v) => v.status === 'notChecked')
  if (bad.length) return { status: 'inconsistent', reason: `${bad.map((v) => v.name).join(', ')}: the formula gives another value than the case expects`, values }
  if (open.length) return { status: 'notChecked', reason: `${open.map((v) => `${v.name} (${v.reason})`).join('; ')}`, values }
  return { status: 'consistent', values }
}

// ── The app's values per part ───────────────────────────────────────────────────────────────────────────────────

/**
 * The app's structural check run on a project, and its values per part: THE one function of this script that asks the
 * app, through the interface for outside evaluations (scripts/evaluate-project.mjs runStatics: the window's file check,
 * scope and inputs, one run). `project`: a project as the file holds it (never changed).
 * `payloadKg`: the payload per shelf of the run (the legend's value in the window; 0 where nothing is said).
 * `loads`: loads of a case put on parts for this run only: { part, payloadKg } (the part's own Payload field) or
 * { part, placedKg, x, z, w, d } (a placed load, mm from the part's left and back edge).
 * Returns { parts: Map(id → values), missing: Map(id → why a named part has no values), stability, loadsNotSet[] }.
 */
export function appValuesPerPart(project, { payloadKg = 0, loads = [] } = {}) {
  const raw = structuredClone(project)
  const rawBoards = new Map((raw.assemblies ?? []).flatMap((a) => (a.boards ?? []).map((b) => [b.id, b])))
  const loadsNotSet = []
  for (const l of loads) {
    const b = rawBoards.get(l?.part)
    if (!b) { loadsNotSet.push({ part: l?.part, reason: 'the part is not in the project' }); continue }
    if (typeof l.payloadKg === 'number') b.loadKg = l.payloadKg
    else if (typeof l.placedKg === 'number') b.loads = [...(Array.isArray(b.loads) ? b.loads : []), { id: `check-case-${(b.loads ?? []).length}`, x: l.x, z: l.z, w: l.w, d: l.d, kg: l.placedKg }]
    else loadsNotSet.push({ part: l.part, reason: 'a load gives payloadKg, or placedKg with x, z, w and d' })
  }
  const { loaded: checked, boards, sim } = runStatics(raw, { payloadKg })
  // what the app took of the loads asked for (its own rules: a placed load outside the part is dropped on loading, and
  // counts only on a lying part whose height is its thickness)
  const asked = new Map()
  for (const l of loads) if (rawBoards.has(l?.part)) {
    const a = asked.get(l.part) ?? { payloadKg: undefined, placedKg: 0 }
    if (typeof l.payloadKg === 'number') a.payloadKg = l.payloadKg
    if (typeof l.placedKg === 'number') a.placedKg += l.placedKg
    asked.set(l.part, a)
  }
  for (const [part, a] of asked) {
    const r = sim.results.get(part)
    if (!r) { loadsNotSet.push({ part, reason: 'the app computes no result for the part' }); continue }
    if (a.payloadKg !== undefined && Math.abs(r.payloadKg - a.payloadKg) > 1e-6) loadsNotSet.push({ part, reason: `the app put ${fmt(r.payloadKg)} kg of payload on it, not the ${fmt(a.payloadKg)} kg of the case` })
    if (Math.abs(r.placedKg - a.placedKg) > 1e-6) loadsNotSet.push({ part, reason: `the app took ${fmt(r.placedKg)} kg of the ${fmt(a.placedKg)} kg placed on it (a placed load counts only on a lying part whose height is its thickness, and inside the part)` })
  }
  const parts = new Map(), missing = new Map()
  const counting = new Set(boards.map((b) => b.id))
  const inFile = new Set((checked.assemblies ?? []).flatMap((a) => a.boards.map((b) => b.id)))
  const unticked = new Set((checked.assemblies ?? []).filter((a) => !assemblyCounts(a)).flatMap((a) => a.boards.map((b) => b.id)))
  for (const id of new Set([...inFile, ...loads.map((l) => l?.part)])) {
    if (!inFile.has(id)) missing.set(id, 'the part is not in the project')
    else if (!counting.has(id)) missing.set(id, unticked.has(id) ? 'the part is in an assembly that is not ticked: it is out of the check' : 'the part is out of the check')
    else if (!sim.results.has(id)) missing.set(id, 'the app gives this part no rating (an appliance placeholder carries and is not rated)')
  }
  for (const [id, r] of sim.results) parts.set(id, partValues(r, sim))
  return { parts, missing, stability: sim.stability, loadsNotSet, payloadKg }
}

/** One part's values, in the units of the check cases: N, mm, N/mm², kg */
function partValues(r, sim) {
  const long = r.material ? permanentMaterial(r.material) : null
  const creep = r.material && long && long.eModul > 0 ? r.material.eModul / long.eModul : null
  const reactions = new Map()
  for (const x of r.reactions) { const k = x.wall ? '@wall' : x.to ?? '@floor'; reactions.set(k, (reactions.get(k) ?? 0) + x.F) }
  const piece = sim.stability.pieces.find((p) => p.ids.includes(r.boardId))
  return {
    status: r.status, model: r.model, loadN: r.totalLoadN, ownKg: r.ownKg, payloadKg: r.payloadKg, placedKg: r.placedKg,
    spanMm: r.spanMm, cantilever: r.cantilever, deflectionMm: r.deflectionMm, creepFactor: creep,
    utilisation: r.uMax, governing: r.governing,
    strengthNmm2: long ? long.bendingStrength : null, grainDependent: r.material ? grainDependent(r.material) : null, materialId: r.material?.id ?? null,
    reactions: [...reactions].map(([to, N]) => ({ to, N })),
    unsure: (r.unsure ?? []).map((u) => u.reason), notChecked: r.notChecked?.reason ?? null, unsupported: r.unsupported ?? null, loadPathBroken: !!r.loadPath,
    tipping: piece ? Object.fromEntries(piece.directions.map((d) => [d.dir, d.factor])) : null
  }
}

/**
 * The app quantities a case may name (case.app.compare[name].quantity), each from one part's values: { value } or
 * { reason } where the app has none for this part; `info`: a number given for information that is not compared.
 */
export const QUANTITIES = {
  load: { unit: 'N', what: 'everything the part carries, its own weight included', of: (p) => ({ value: p.loadN }) },
  ownWeight: { unit: 'N', what: 'the part\'s own weight', of: (p) => ({ value: p.ownKg * G }) },
  span: { unit: 'mm', what: 'the free span the deflection is measured against',
    of: (p) => (p.spanMm > 0 ? (p.cantilever ? { reason: `the app reads the part as a cantilever of ${fmt(p.spanMm)} mm, not as a span between two supports`, info: p.spanMm } : { value: p.spanMm })
      : { reason: 'the app finds no free span for the part (it lies on its supports, is not bent, or the span is shorter than four thicknesses)' }) },
  deflection: { unit: 'mm', what: 'the final deflection, creep included (what the window shows)',
    of: (p) => (p.spanMm > 0 ? { value: p.deflectionMm } : { reason: 'the app checks no deflection for the part (no free span)' }) },
  deflectionInstant: { unit: 'mm', what: 'the deflection without creep: the app\'s final deflection divided by its creep factor 1 + k_def',
    of: (p) => (!(p.spanMm > 0) ? { reason: 'the app checks no deflection for the part (no free span)' } : p.creepFactor === null ? { reason: 'the part\'s material is not known' }
      : { value: p.deflectionMm / p.creepFactor, note: `the app's final ${fmt(p.deflectionMm)} mm ÷ ${fmt(p.creepFactor)} (1 + k_def)` }) },
  utilisation: { unit: '–', what: 'the highest utilisation (stress over the strength under permanent load; 1 = breaks)', of: (p) => ({ value: p.utilisation, ...(p.governing === 'buckling' ? { note: 'buckling governs' } : {}) }) },
  stress: { unit: 'N/mm²', what: 'the highest stress: utilisation × the strength under permanent load (f_m,k × k_mod)',
    of: (p) => {
      if (p.strengthNmm2 === null) return { reason: 'the part\'s material is not known' }
      const value = p.utilisation * p.strengthNmm2
      if (p.governing !== 'stress') return { reason: 'buckling governs the part\'s utilisation, not a stress', info: value }
      if (p.grainDependent) return { reason: 'the app rates a material that differs along and across the grain by an interaction of its stresses and gives no single stress; for information: utilisation × strength along the grain', info: value }
      return { value, note: `utilisation ${fmt(p.utilisation)} × ${fmt(p.strengthNmm2)} N/mm²` }
    } },
  reaction: { unit: 'N', what: 'what the part hands to one support (to: a part id, "floor" or "wall"); without "to": to its most loaded support',
    of: (p, m) => {
      const key = m.to === undefined ? null : m.to === 'floor' ? '@floor' : m.to === 'wall' ? '@wall' : m.to
      if (key === null) return p.reactions.length ? { value: Math.max(...p.reactions.map((x) => x.N)), note: `to ${p.reactions.reduce((a, b) => (b.N > a.N ? b : a)).to.replace('@', 'the ')}` } : { reason: 'the part hands no load to a support in the app' }
      const hit = p.reactions.find((x) => x.to === key)
      return hit ? { value: hit.N } : { reason: `the part hands nothing to "${m.to}" in the app (it hands to: ${p.reactions.map((x) => x.to.replace('@', 'the ')).join(', ') || 'nothing'})` }
    } },
  tippingFactor: { unit: '–', what: 'the safety factor against tipping of the piece the part belongs to (direction: front, back, left, right), with the app\'s outside load',
    of: (p, m) => (!p.tipping ? { reason: 'the part belongs to no free-standing piece' } : !(m.direction in p.tipping) ? { reason: 'the direction is front, back, left or right' }
      : Number.isFinite(p.tipping[m.direction]) ? { value: p.tipping[m.direction] } : { reason: 'nothing tips the piece that way' }) }
}

// ── 2. The case against the app ─────────────────────────────────────────────────────────────────────────────────

/** One case against the app's values: { status: 'agrees' | 'deviates' | 'notComparable', reason?, compared, rows[] } */
export function checkAgainstApp(c, project) {
  const none = (reason) => ({ status: 'notComparable', reason, compared: 0, rows: [] })
  if (c.app?.comparable === false) return none(c.app.reason ? `the case says: ${c.app.reason}` : 'the case says the app has nothing to compare with')
  const compare = c.app?.compare
  if (!compare || !Object.keys(compare).length) return none('the case names no quantity of the app to compare with (app.compare)')
  const partIds = Array.isArray(c.parts) ? c.parts.filter((p) => typeof p === 'string') : []
  if (!partIds.length) return none('the case names no part')
  let app
  try {
    app = appValuesPerPart(project, { payloadKg: typeof c.app.payloadKg === 'number' ? c.app.payloadKg : 0, loads: Array.isArray(c.app.loads) ? c.app.loads : [] })
  } catch (err) {
    return none(`the app's check did not run: ${err.message}`)
  }
  if (app.loadsNotSet.length) return none(`the case's loads cannot be set: ${app.loadsNotSet.map((l) => `${l.part}: ${l.reason}`).join('; ')}`)
  const rows = []
  for (const part of partIds) {
    const p = app.parts.get(part)
    const whole = !p ? (app.missing.get(part) ?? 'the part is not in the project')
      : p.status === 'unsupported' ? `the app rates the part "no adequate support" (${p.unsupported ?? 'no reason'}): it has no values to compare`
        : p.status === 'notChecked' ? `the app does not check the part (${p.notChecked ?? 'no reason'})` : null
    // every expected value gets its answer, also one the case names no quantity for
    for (const name of new Set([...Object.keys(c.expected ?? {}), ...Object.keys(compare)])) {
      const map = compare[name], want = c.expected?.[name]
      const row = { part, name, quantity: map?.quantity, expected: want }
      const q = QUANTITIES[map?.quantity]
      if (whole) { rows.push({ ...row, status: 'notComparable', reason: whole }); continue }
      if (!map) { rows.push({ ...row, status: 'notComparable', reason: 'the case names no quantity of the app for it' }); continue }
      if (typeof want !== 'number' || !Number.isFinite(want)) { rows.push({ ...row, status: 'notComparable', reason: 'the case gives no expected number for it' }); continue }
      if (!q) { rows.push({ ...row, status: 'notComparable', reason: `the app has no quantity "${map?.quantity}" (it has: ${Object.keys(QUANTITIES).join(', ')})` }); continue }
      const got = q.of(p, map ?? {})
      if (got.value === undefined) { rows.push({ ...row, unit: q.unit, status: 'notComparable', reason: got.reason, ...(got.info !== undefined ? { appValue: got.info } : {}) }); continue }
      const tol = toleranceOf(c.tolerance, name, want, 'app')
      if (!tol) { rows.push({ ...row, unit: q.unit, appValue: got.value, status: 'notComparable', reason: 'no tolerance is stated for it' }); continue }
      const deviation = got.value - want
      rows.push({ ...row, unit: q.unit, appValue: got.value, tolerance: tol.text, deviation, status: Math.abs(deviation) <= tol.abs + 1e-12 ? 'agrees' : 'deviates',
        ...(got.note ? { note: got.note } : {}), ...(p.unsure.length ? { unsure: p.unsure } : {}) })
    }
  }
  const compared = rows.filter((r) => r.status !== 'notComparable').length
  const deviating = rows.filter((r) => r.status === 'deviates')
  if (deviating.length) return { status: 'deviates', reason: `${deviating.map((r) => `${r.part} ${r.name}`).join(', ')}: the app's value lies outside the tolerance`, compared, rows, payloadKg: app.payloadKg }
  if (!compared) return { status: 'notComparable', reason: [...new Set(rows.map((r) => r.reason))].join('; '), compared, rows, payloadKg: app.payloadKg }
  return { status: 'agrees', compared, rows, payloadKg: app.payloadKg }
}

/** One case: itself, and against the app */
export function checkCase(c, project) {
  return { id: String(c?.id ?? ''), source: c?.source, parts: c?.parts ?? [], loadCase: c?.loadCase, limit: c?.limit, self: checkSelf(c ?? {}), app: checkAgainstApp(c ?? {}, project) }
}

/** A cases file against a project file: { ok, cases[], counts, lines[] }; the files are read, never written */
export async function checkCases(casesFile, projectFile) {
  const result = { ok: false, cases: [], casesFile: resolve(casesFile), projectFile: resolve(projectFile), version: packageVersion }
  let doc, project
  try {
    doc = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(await readFile(resolve(casesFile))))
    if (doc?.schema !== SCHEMA || !Array.isArray(doc.cases)) throw new Error(`a cases file has "schema": "${SCHEMA}" and a list "cases"`)
  } catch (err) {
    return { ...result, error: { code: 'invalid-cases', message: `The cases file does not read: ${err.message}` } }
  }
  try {
    const bytes = await readFile(resolve(projectFile))
    result.projectSha256 = createHash('sha256').update(bytes).digest('hex')
    project = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes))
    validateProject(structuredClone(project))
  } catch (err) {
    return { ...result, error: { code: 'invalid-project', message: `The project file does not read: ${err.message}` } }
  }
  result.cases = doc.cases.map((c) => checkCase(c, project))
  const count = (f) => result.cases.filter(f).length
  result.counts = {
    cases: result.cases.length,
    consistent: count((c) => c.self.status === 'consistent'), inconsistent: count((c) => c.self.status === 'inconsistent'), selfNotChecked: count((c) => c.self.status === 'notChecked'),
    agree: count((c) => c.app.status === 'agrees'), deviate: count((c) => c.app.status === 'deviates'), notComparable: count((c) => c.app.status === 'notComparable')
  }
  result.ok = result.counts.inconsistent === 0 && result.counts.deviate === 0
  result.lines = tableLines(result)
  return result
}

const SELF_WORDS = { consistent: 'consistent', inconsistent: 'INCONSISTENT', notChecked: 'not checked' }
const APP_WORDS = { agrees: 'agrees', deviates: 'DEVIATES', notComparable: 'not comparable' }

/** The result as the lines of a table a person reads */
export function tableLines(result) {
  const pad = (s, n) => String(s ?? '').padEnd(n)
  const out = [`Check cases ${result.casesFile}`, `against ${result.projectFile} (sha256 ${String(result.projectSha256).slice(0, 12)}…), app ${result.version}`, '']
  for (const c of result.cases) {
    out.push(`${c.id}  ${c.loadCase ?? ''}`.trimEnd())
    out.push(`  in itself: ${SELF_WORDS[c.self.status]}${c.self.reason ? ` – ${c.self.reason}` : ''}`)
    for (const v of c.self.values) {
      out.push(`    ${pad(v.name, 12)} expected ${pad(fmt(v.expected), 10)} ${pad(v.tolerance ?? '', 9)} formula ${pad(v.computed === undefined ? '–' : fmt(v.computed), 10)} ${v.status === 'ok' ? 'ok' : v.status === 'deviates' ? 'DEVIATES' : 'not checked'}`)
    }
    out.push(`  against the app: ${APP_WORDS[c.app.status]}${c.app.status === 'agrees' ? ` (${c.app.compared} of ${c.app.rows.length} values compared)` : ''}${c.app.reason ? ` – ${c.app.reason}` : ''}`)
    for (const r of c.app.rows) {
      const tail = r.status === 'notComparable' ? `not comparable: ${r.reason}` : `${APP_WORDS[r.status]}${r.note ? ` (${r.note})` : ''}${r.unsure ? ` [the app marks the part unsure: ${r.unsure.join(', ')}]` : ''}`
      out.push(`    ${pad(r.part, 12)} ${pad(r.name, 10)} ${pad(r.quantity ?? '–', 18)} expected ${pad(fmt(r.expected), 10)} ${pad(r.tolerance ?? '', 9)} app ${pad(r.appValue === undefined ? '–' : fmt(r.appValue), 10)} ${r.unit ?? ''}  ${tail}`.trimEnd())
    }
    if (c.limit) out.push(`  judged against: ${c.limit}`)
    out.push('')
  }
  const n = result.counts
  out.push(`${n.cases} cases. In themselves: ${n.consistent} consistent, ${n.inconsistent} inconsistent, ${n.selfNotChecked} not checked. Against the app: ${n.agree} agree, ${n.deviate} deviate, ${n.notComparable} not comparable.`)
  out.push('A case that agrees is no proof: the app\'s check is a planning aid, and "not comparable" is not "ok".')
  return out
}

const USAGE = 'Usage: node scripts/check-cases.mjs [--json] CASES PROJECT'

async function main(argv) {
  const rest = argv.filter((a) => !a.startsWith('--'))
  const unknown = argv.filter((a) => a.startsWith('--') && a !== '--json')
  if (unknown.length || rest.length !== 2) { process.stderr.write(`${unknown.length ? `unknown option ${unknown[0]}\n` : ''}${USAGE}\n`); return 2 }
  const result = await checkCases(rest[0], rest[1])
  if (result.error) { process.stderr.write(`${result.error.message}\n`); if (argv.includes('--json')) process.stdout.write(JSON.stringify(result, null, 2) + '\n'); return 2 }
  process.stdout.write(argv.includes('--json') ? JSON.stringify(result, null, 2) + '\n' : result.lines.join('\n') + '\n')
  return result.ok ? 0 : 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2))
}
