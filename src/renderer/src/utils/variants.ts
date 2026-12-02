import type { Assembly, Project } from '../types/furniture'
import { activeAssemblies, assemblyCounts, staticInputs } from './activeParts'
import { boardFace, faceAreaSqm } from './boardFace'
import { isSawn } from './cuttingDims'
import { getMaterialById } from '../data/materials'
import { resolvePrice } from '../data/defaultPrices'
import { hardwareCostRows } from './usage'
import { partLabelsIn } from './partLabel'
import { plainShown } from './textMarks'
import { textsOf } from './texts'
import { boardWeightKg, simulateStatics } from '../services/static-sim'
import { projectCollisions } from './collision'
import { keyDimensionChecks } from './keyDims'
import { gradedMaterials } from './materialGrades'
import { sameMaterialFindings, openFindings } from './sameMaterial'

/**
 * Design variants compared side by side (decision 0157): two states of the design — the project with two different sets
 * of assemblies ticked (the variants kept as unticked assemblies, utils/activeParts), or the project and another
 * project file — each summed up as every output counts it: its parts (by label), materials (area per material and
 * thickness), cost (material at its price per m² and hardware, as the cost list counts them; labour and overhead are the
 * project's and left out), weight (as the statics weighs the parts, an unknown weight said apart), and its check results
 * (statics, collisions, key dimensions, same function same material). Read only: comparing changes nothing; choosing a
 * variant is the store's setCountingAssemblies (one undo step).
 */

/** A part of a variant: its label and its name in the summary's language (spec 13) — `name` the text that stands there,
 *  by which the parts of two variants are matched; `shown` the same with its tag and "†", as a person reads it */
export interface VariantPart { id: string; label: string; name: string; shown: string; size: string; materialId: string }

export interface VariantSummary {
  parts: VariantPart[]
  materials: { materialId: string; name: string; thickness: number; areaSqm: number; count: number }[]
  cost: { material: number; hardware: number; total: number; noPrice: boolean; missingHardware: boolean }
  weightKg: number
  /** parts whose weight is not known (a material without a density, or not in the project) */
  unknownWeight: number
  statics: { critical: number; warning: number; ok: number; unsupported: number; notChecked: number; unsure: number; pathBroken: number }
  collisions: number
  keyDims: { ok: number; out: number; other: number }
  sameMaterial: number
}

/** The project with exactly the assemblies `counting` ticked (the others unticked) */
export function withCounting(project: Project, counting: readonly string[]): Project {
  const on = new Set(counting)
  return { ...project, assemblies: project.assemblies.map((a): Assembly => (assemblyCounts(a) === on.has(a.id) ? a : { ...a, visible: on.has(a.id) })) }
}

/** The ids of the assemblies that count now */
export const countingIds = (project: Pick<Project, 'assemblies'>): string[] => project.assemblies.filter(assemblyCounts).map((a) => a.id)

const cents = (v: number): number => Math.round(v * 100) / 100

/** One variant summed up; `payloadKg` the statics' payload per shelf (the window's), `lang` for the material names */
export function summarizeVariant(project: Project, payloadKg: number, lang: 'de' | 'en'): VariantSummary {
  const active = activeAssemblies(project)
  const boards = active.flatMap((a) => a.boards)
  // labels and names in the language of the summary (a file compared is read in it too)
  const tx = textsOf(project, lang)
  const labels = partLabelsIn(project.assemblies, tx)
  const mats = gradedMaterials(project)
  const parts = boards.map((b) => {
    const s = tx.shown('board', b, 'name')
    return { id: b.id, label: labels.get(b.id) ?? '', name: s.text, shown: plainShown(s), size: `${b.width} × ${b.height} × ${b.depth}`, materialId: b.materialId }
  })
  const byMat = new Map<string, VariantSummary['materials'][number]>()
  let material = 0, noPrice = false
  for (const b of boards) {
    if (!isSawn(b)) continue
    const t = boardFace(b).thickness
    const m = getMaterialById(b.materialId, project.customMaterials)
    const key = `${b.materialId}|${t}`
    const e = byMat.get(key) ?? { materialId: b.materialId, name: m ? (lang === 'de' ? m.name : m.nameEn) : b.materialId, thickness: t, areaSqm: 0, count: 0 }
    const area = faceAreaSqm(b)
    byMat.set(key, { ...e, areaSqm: Math.round((e.areaSqm + area) * 1e4) / 1e4, count: e.count + 1 })
    const price = resolvePrice(b.materialId, project.materialPrices)
    if (price.source === 'none') noPrice = true
    material += area * price.price
  }
  const hw = hardwareCostRows(active, project.customHardware, { byRole: false, lang })
  const hardware = hw.reduce((s, r) => s + r.cost, 0)
  let weightKg = 0, unknownWeight = 0
  for (const b of boards) {
    const m = getMaterialById(b.materialId, mats)
    const w = boardWeightKg(b, m)
    if (!m && b.weightKg === undefined) unknownWeight++
    else if (!(w > 0)) unknownWeight++
    weightKg += w > 0 ? w : 0
  }
  const { boards: simBoards, options } = staticInputs(project)
  const sim = simulateStatics(simBoards, { ...options, payloadKg, contacts: false })
  const statics = { critical: 0, warning: 0, ok: 0, unsupported: 0, notChecked: 0, unsure: sim.unsureCount, pathBroken: sim.pathBroken }
  for (const r of sim.results.values()) statics[r.status === 'critical' ? 'critical' : r.status === 'warning' ? 'warning' : r.status === 'ok' ? 'ok' : r.status === 'unsupported' ? 'unsupported' : 'notChecked']++
  const keys = keyDimensionChecks(project)
  return {
    parts, materials: [...byMat.values()].sort((x, y) => x.name.localeCompare(y.name) || x.thickness - y.thickness),
    cost: { material: cents(material), hardware: cents(hardware), total: cents(cents(material) + cents(hardware)), noPrice: noPrice || hw.some((r) => r.noPrice), missingHardware: hw.some((r) => r.missing) },
    weightKg: Math.round(weightKg * 10) / 10, unknownWeight, statics, collisions: projectCollisions(project).length,
    keyDims: { ok: keys.filter((k) => k.state === 'ok').length, out: keys.filter((k) => k.state === 'out').length, other: keys.filter((k) => k.state !== 'ok' && k.state !== 'out').length },
    sameMaterial: openFindings(sameMaterialFindings(project)).length
  }
}

export interface VariantComparison {
  a: VariantSummary
  b: VariantSummary
  /** parts only in A, only in B, and in both but with another size or material (matched by id, else by label and name) */
  onlyA: VariantPart[]
  onlyB: VariantPart[]
  changed: { a: VariantPart; b: VariantPart; what: ('size' | 'material')[] }[]
}

/** Two variants side by side */
export function compareVariants(a: VariantSummary, b: VariantSummary): VariantComparison {
  const key = (p: VariantPart): string => `${p.label}|${p.name}`
  const inB = new Map(b.parts.map((p) => [p.id, p])), inBByKey = new Map(b.parts.map((p) => [key(p), p]))
  const matched = new Set<VariantPart>()
  const onlyA: VariantPart[] = [], changed: VariantComparison['changed'] = []
  for (const p of a.parts) {
    const q = inB.get(p.id) ?? inBByKey.get(key(p))
    if (!q || matched.has(q)) { onlyA.push(p); continue }
    matched.add(q)
    const what: ('size' | 'material')[] = [...(p.size !== q.size ? ['size' as const] : []), ...(p.materialId !== q.materialId ? ['material' as const] : [])]
    if (what.length) changed.push({ a: p, b: q, what })
  }
  return { a, b, onlyA, onlyB: b.parts.filter((p) => !matched.has(p)), changed }
}
