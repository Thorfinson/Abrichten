import type { Project } from '../types/furniture'
import { activeAssemblies, staticInputs } from './activeParts'
import { cutList, DEFAULT_CUT_LIST_VIEW, type T } from './cutListDocument'
import { barPlan } from './barPlanDocument'
import { barSectionKey } from './barCutting'
import { profileText } from './pieces'
import { nestingLayout } from './nestingDocument'
import { orderList } from './orderList'
import { dxfDocument } from './dxfDocument'
import { collectDrillings } from './drillings'
import { partLabelsIn, partTitle } from './partLabel'
import { printTextsOf } from './textMarks'
import { getMaterialById } from '../data/materials'
import type { Board } from '../types/furniture'
import { releaseMarkOf } from './releaseText'
import { releaseState } from './release'
import { projectCollisions } from './collision'
import { keyDimensionChecks, keyDimName } from './keyDims'
import { crossCheckLines, crossCheckOutputs, dxfParts, DEFAULT_CROSS_CHECK_SETTINGS, type CrossCheckSettings } from './outputCrossCheck'
import { isSawn } from './cuttingDims'
import { describeEdit, formatLoadChange } from './loadChanges'
import { simulateStatics } from '../services/static-sim'

/*
 * What a change does to the outputs and the checks (decision 0172): two versions of a project (before and after an
 * edit, the saved file and the window's state, two files), each output made from both by its own builder and compared
 * part by part, and each check run on both. The release mark is left out of the comparison (both are made as a draft),
 * so an output counts as changed only when what it says about the parts changes; whether the release still holds is a
 * check of its own. One function for the window (the file checks dialog) and a script (scripts/check-project.mjs).
 */

export type ImpactOutput = 'cutList' | 'barPlan' | 'nesting' | 'orderList' | 'dxf' | 'drillings' | 'assembly'
export type ImpactCheck = 'statics' | 'collisions' | 'keyDimensions' | 'release' | 'crossChecks'

/** An output: whether it changes, and what in it (parts by label, groups, lines), each "added", "removed" or "changed" */
export interface OutputImpact { output: ImpactOutput; changed: boolean; items: ImpactItem[] }
export interface ImpactItem { what: 'added' | 'removed' | 'changed'; name: string; before?: string; after?: string }
/** A check: its summary before and after, and what in it changes */
export interface CheckImpact { check: ImpactCheck; changed: boolean; before: string; after: string; items: ImpactItem[] }

export interface ImpactReport {
  /** The changes to the design itself, in the words of the load report */
  design: string[]
  outputs: OutputImpact[]
  checks: CheckImpact[]
}

export interface ImpactOptions {
  settings?: CrossCheckSettings
  /** The payload per shelf for the statics (the window's start value, 20 kg) */
  payloadKg?: number
}

type Keyed = Map<string, { name: string; value: string }>

/** Two keyed versions compared: added, removed, changed (with both values) */
function diff(a: Keyed, b: Keyed): ImpactItem[] {
  const out: ImpactItem[] = []
  for (const [k, x] of a) {
    const y = b.get(k)
    if (!y) out.push({ what: 'removed', name: x.name, before: x.value })
    else if (y.value !== x.value) out.push({ what: 'changed', name: y.name, before: x.value, after: y.value })
  }
  for (const [k, y] of b) if (!a.has(k)) out.push({ what: 'added', name: y.name, after: y.value })
  return out
}

const json = (v: unknown): string => JSON.stringify(v)
const draft = (p: Project): Project => ({ ...p, release: undefined })

/** The outputs of one version, each keyed by what it lists (a part by its id, a group, a line) */
function outputsOf(project: Project, t: T, lang: 'de' | 'en', settings: CrossCheckSettings): Record<ImpactOutput, Keyed> {
  // the project's texts in the report's language, as the outputs print them (spec 13, the print rule: an older side
  // never as current): labels, names, the steps' texts
  const tx = printTextsOf(project, lang)
  const labels = partLabelsIn(project.assemblies, tx)
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  const title = (id: string, b: Board): string => partTitle(labels.get(id), tx('board', b, 'name'))
  const o = settings.order
  const list = cutList(project, DEFAULT_CUT_LIST_VIEW, t, lang)
  const cut: Keyed = new Map()
  for (const r of [...list.rawRows]) {
    const label = r.labels[0]
    // a row by the part it names, never by its label: the label's word follows the list's language (spec 13)
    const id = r.ids[0]
    const { nr: _nr, ...row } = r
    cut.set(id, { name: partTitle(label, r.name), value: `${r.length} × ${r.width} × ${r.thickness} ${r.material}${r.ebLabel ? ` · ${r.ebLabel}` : ''}${r.cutLabel ? ` · ${r.cutLabel}` : ''}${r.machLabel ? ` · ${r.machLabel}` : ''}|${json(row)}` })
  }
  for (const r of list.itemRows) cut.set(`item:${r.id}`, { name: partTitle(r.label, r.name), value: `${r.width} × ${r.height} × ${r.depth}` })
  // a group of the bar plan and of the sheet layout by its material's name in the report's language (two names of
  // their own: its tag where it has none there), never its id
  const materialOf = (id: string): string => { const m = getMaterialById(id, project.customMaterials); return m ? tx.printPair(m) : id }
  const bars: Keyed = new Map(barPlan(project, o.bars, t).groups.map((g) => [`${g.fromStock ? 'stock:' : ''}${g.materialId}:${barSectionKey(g)}`, {
    name: `${materialOf(g.materialId)} ${profileText(g.width, g.thickness, g.profile)} mm`,
    value: `${g.bars.length}|${json(g.bars.map((b) => b.pieces.map((p) => [p.labels, p.length])))}|${json(g.tooLong.map((p) => p.labels))}`
  }]))
  const nest = nestingLayout(project, { widthMm: o.sheetWidthMm, heightMm: o.sheetHeightMm, kerfMm: o.kerfMm, allowRotation: o.allowRotation, grain: o.sheetGrain })
  const nesting: Keyed = new Map((nest?.groups ?? []).map((g) => [`${g.fromStock ? 'stock:' : ''}${g.materialId}:${g.thickness}`, {
    name: `${materialOf(g.materialId)} ${g.thickness} mm`,
    value: `${g.sheets.length}|${json(g.sheets.map((s) => s.placed.map((p) => [p.boardId, p.x, p.y, p.w, p.h])))}|${json(g.unplaced.map((p) => p.boardId))}`
  }]))
  const orders: Keyed = new Map(orderList(project, o, lang).lines.map((l) => [l.key, { name: l.name, value: `${l.qty}${l.total !== undefined ? ` · ${l.total}` : ''}|${json(l.parts ?? [])}` }]))
  const plan = collectDrillings(project, settings.rows)
  const drillings: Keyed = new Map(boards.filter((b) => plan.byBoard.get(b.id)?.length).map((b) => [b.id, {
    name: title(b.id, b), value: `${plan.byBoard.get(b.id)!.length}|${json(plan.byBoard.get(b.id))}`
  }]))
  // the DXF: each part's own entities, by the part's label line
  const dxfLaid = dxfParts(dxfDocument(project, { t, lang, release: releaseMarkOf(draft(project), t, lang), rows: settings.rows }))
  const dxf: Keyed = new Map()
  boards.filter(isSawn).forEach((b, i) => {
    const part = dxfLaid[i]
    if (part) dxf.set(b.id, { name: title(b.id, b), value: `${part.text}|${hash(part.shape)}` })
  })
  // a step by its title and what it says, in the report's language: what the instruction prints in it
  const steps: Keyed = new Map((project.assemblySteps ?? []).map((s, i) => [s.id, { name: `${i + 1}. ${tx('step', s, 'title')}`, value: `${i}|${json(s.boardIds)}|${tx('step', s, 'note')}` }]))
  return { cutList: cut, barPlan: bars, nesting, orderList: orders, dxf, drillings, assembly: steps }
}

/** A short change detector for long texts (cyrb53, as utils/release hashText) */
function hash(s: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16)
}

/** The checks of one version */
function checksOf(project: Project, t: T, lang: 'de' | 'en', settings: CrossCheckSettings, payloadKg: number): Record<ImpactCheck, { summary: string; items: Keyed }> {
  // the parts and key dimensions in the report's language, by the print rule as the outputs (spec 13)
  const tx = printTextsOf(project, lang)
  const labels = partLabelsIn(project.assemblies, tx)
  const all = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  const title = (id: string): string => { const b = all.get(id); return b ? partTitle(labels.get(id), tx('board', b, 'name')) : id }
  // statics: the window's scope (utils/activeParts staticInputs) and its start payload
  const { boards, options } = staticInputs(project)
  const sim = simulateStatics(boards, { payloadKg, ...options })
  const statics: Keyed = new Map([...sim.results].map(([id, r]) => [id, { name: title(id), value: `${t(`crossCheck.status.${r.status}`, { defaultValue: r.status })}${r.unsure?.length ? ` (${t('crossCheck.unsure')})` : ''}` }]))
  const collisions: Keyed = new Map(projectCollisions(project).map((c) => {
    const pair = [c.boardIdA, c.boardIdB].sort()
    return [pair.join('|'), { name: `${title(pair[0])} / ${title(pair[1])}`, value: t('crossCheck.collision') }]
  }))
  const keys: Keyed = new Map(keyDimensionChecks(project).map((k) => [k.dim.id, { name: `K${k.n} ${keyDimName(k, tx)}`, value: `${k.state}${k.actual !== null ? ` ${Math.round(k.actual * 10) / 10} mm` : ''}` }]))
  const rel = releaseState(project)
  const release: Keyed = new Map([['release', { name: t('crossCheck.releaseName'), value: rel.state }]])
  const cross = crossCheckOutputs(project, t, lang, settings)
  const crossItems: Keyed = new Map(crossCheckLines({ ...cross, checks: cross.checks.filter((c) => c.differences.length) }, t).filter((l) => l.startsWith('  ')).map((l) => [l.trim(), { name: l.trim(), value: '1' }]))
  const counts = `${sim.critical} ${t('crossCheck.critical')}, ${sim.warning} ${t('crossCheck.warning')}, ${sim.unsupported} ${t('crossCheck.unsupported')}`
  return {
    statics: { summary: counts, items: statics },
    collisions: { summary: String(collisions.size), items: collisions },
    keyDimensions: { summary: [...keys.values()].map((k) => `${k.name}: ${k.value}`).join('; ') || '–', items: keys },
    release: { summary: rel.state, items: release },
    crossChecks: { summary: String(cross.differences), items: crossItems }
  }
}

/** What changes from `before` to `after`: the design in words, every output, every check */
export function impactReport(before: Project, after: Project, t: T, lang: 'de' | 'en', options: ImpactOptions = {}): ImpactReport {
  const settings = options.settings ?? DEFAULT_CROSS_CHECK_SETTINGS
  const payloadKg = options.payloadKg ?? 20
  const strip = (p: Project): Omit<Project, 'updatedAt'> => { const { updatedAt: _u, ...rest } = p; return rest }
  // what was added counts as a change of the design too (a field set for the first time)
  const design = describeEdit(strip(before), strip(after)).map((c) => formatLoadChange(c, lang))
  const oa = outputsOf(before, t, lang, settings), ob = outputsOf(after, t, lang, settings)
  const outputs = (Object.keys(oa) as ImpactOutput[]).map((output) => {
    const items = diff(oa[output], ob[output]).map((i) => ({ ...i, before: i.before?.split('|')[0], after: i.after?.split('|')[0] }))
    return { output, changed: items.length > 0, items }
  })
  const ca = checksOf(before, t, lang, settings, payloadKg), cb = checksOf(after, t, lang, settings, payloadKg)
  const checks = (Object.keys(ca) as ImpactCheck[]).map((check) => {
    const items = diff(ca[check].items, cb[check].items)
    return { check, changed: items.length > 0 || ca[check].summary !== cb[check].summary, before: ca[check].summary, after: cb[check].summary, items }
  })
  return { design, outputs, checks }
}

/** The report in words, for the window and the command line */
export function impactLines(report: ImpactReport, t: T): string[] {
  const out: string[] = []
  const item = (i: ImpactItem): string => `  ${t(`impact.item.${i.what}`, { name: i.name, before: i.before ?? '', after: i.after ?? '' })}`
  out.push(report.design.length ? t('impact.design', { count: report.design.length }) : t('impact.noDesign'))
  for (const l of report.design) out.push(`  ${l}`)
  for (const o of report.outputs) {
    out.push(o.changed ? t('impact.outputChanged', { output: t(`impact.output.${o.output}`), count: o.items.length }) : t('impact.outputSame', { output: t(`impact.output.${o.output}`) }))
    for (const i of o.items) out.push(item(i))
  }
  for (const c of report.checks) {
    out.push(c.changed ? t('impact.checkChanged', { check: t(`impact.check.${c.check}`), before: c.before, after: c.after }) : t('impact.checkSame', { check: t(`impact.check.${c.check}`), value: c.after }))
    for (const i of c.items) out.push(item(i))
  }
  return out
}
