import type { ApplianceInstallation, Board, CustomHardwareItem, Project, ValueBasis } from '../types/furniture'
import { assemblyCounts } from './activeParts'
import { cleanName } from './validateProject'

/**
 * Values of the model that are estimated until a person confirms them (spec 11 part 5, decision 0364): an appliance's
 * installation requirements, a part's weight, and a hardware item of the project's own. The assistant fills such a
 * value in from a source — a page read on the web, a data sheet handed over — and a value nobody has compared with its
 * source is not known: it is estimated, in the one key for how a value is known (decision 0218, utils/stateColors
 * knownKind). The mark sits with the value, so a copy of the part keeps it:
 *
 *   Board.installation.status     'estimated'; the source is the installation's own line
 *   Board.weightBasis             { status?: 'estimated', source? } beside Board.weightKg
 *   CustomHardwareItem.basis      { status?: 'estimated', source? }
 *
 * No status: the value is as a person entered or confirmed it, as before; its source line may stay. This file is the one place of the rule: what is marked
 * (estimatedValues), how a mark is set and taken off (withEstimated, withConfirmed), and which values a run of the
 * assistant leaves to be marked (assistantMarks). Only a person takes a mark off, in the window (the store's
 * confirmEstimated; store/projectActions personOnly refuses it to a script and to the assistant). The checks that use
 * a marked value say so (utils/findings; utils/installationText; the assistant's readings).
 */

export const ESTIMATED_KINDS = ['installation', 'weight', 'hardware'] as const
export type EstimatedKind = (typeof ESTIMATED_KINDS)[number]

/**
 * Where the source line of each kind of value stands as a text of the project (spec 13): its owner's kind and its path.
 * A view says it in a language through the resolver, from the part or item `id` names; EstimatedValue.source is the line
 * as the file holds it, for the record.
 */
export const ESTIMATED_SOURCE: Readonly<Record<EstimatedKind, { owner: 'board' | 'hardware'; path: string }>> = {
  installation: { owner: 'board', path: 'installation.source' },
  weight: { owner: 'board', path: 'weightBasis.source' },
  hardware: { owner: 'hardware', path: 'basis.source' }
}

/** One value that is marked as estimated */
export interface EstimatedValue {
  kind: EstimatedKind
  /** the part's id (installation, weight) or the hardware item's id */
  id: string
  /** where the value comes from, one line, as the file holds it (in a language: ESTIMATED_SOURCE); missing: not said */
  source?: string
  /** a part: its assembly counts; a hardware item: a part that counts carries it. Else no list or check reads it now */
  counts: boolean
  /** a hardware item: the gap it bridges is read by the statics */
  bridges?: boolean
}

/** A mark to set: which value, and where it comes from */
export interface EstimatedMark {
  kind: EstimatedKind
  id: string
  source?: string
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The basis of a value from a file or the store: its source as one line, and "estimated" or no status (any other
 *  status is dropped: it would read as a word the key does not know). Nothing usable: none */
export function cleanValueBasis(v: unknown): ValueBasis | undefined {
  if (!isRecord(v)) return undefined
  const { status, source, ...rest } = v
  const line = cleanName(source, '')
  const out = { ...rest, ...(status === 'estimated' ? { status: 'estimated' as const } : {}), ...(line ? { source: line } : {}) }
  return Object.keys(out).length ? out : undefined
}

/** A mark of a request: a known kind and an id; a source is one line. Else null */
export function cleanEstimatedMark(v: unknown): EstimatedMark | null {
  if (!isRecord(v) || !(ESTIMATED_KINDS as readonly unknown[]).includes(v.kind) || typeof v.id !== 'string' || !v.id) return null
  const source = cleanName(v.source, '')
  return { kind: v.kind as EstimatedKind, id: v.id, ...(source ? { source } : {}) }
}

/** Every value of the project that is marked as estimated: the parts in the order of the model, then the hardware */
export function estimatedValues(project: Pick<Project, 'assemblies' | 'customHardware'>): EstimatedValue[] {
  const out: EstimatedValue[] = []
  const used = new Set<string>()
  for (const a of project.assemblies) {
    const counts = assemblyCounts(a)
    for (const b of a.boards) {
      if (counts) for (const h of b.hardware ?? []) used.add(h.hardwareId)
      // text-ok: the source line as the file holds it, for the record (ESTIMATED_SOURCE says where it is, for a view)
      if (b.installation?.status === 'estimated') out.push({ kind: 'installation', id: b.id, counts, ...(b.installation.source ? { source: b.installation.source } : {}) })
      // text-ok: as above
      if (b.weightKg !== undefined && b.weightBasis?.status === 'estimated') out.push({ kind: 'weight', id: b.id, counts, ...(b.weightBasis.source ? { source: b.weightBasis.source } : {}) })
    }
  }
  for (const h of project.customHardware ?? []) {
    // text-ok: the source line as the file holds it, for the record (ESTIMATED_SOURCE)
    if (h.basis?.status === 'estimated') out.push({ kind: 'hardware', id: h.id, counts: used.has(h.id), ...(h.bridgesMm ? { bridges: true } : {}), ...(h.basis.source ? { source: h.basis.source } : {}) })
  }
  return out
}

const mapBoard = (project: Project, id: string, change: (b: Board) => Board): Project => {
  let moved = false
  const assemblies = project.assemblies.map((a) => {
    if (!a.boards.some((b) => b.id === id)) return a
    const boards = a.boards.map((b) => { if (b.id !== id) return b; const next = change(b); if (next !== b) moved = true; return next })
    return moved ? { ...a, boards } : a
  })
  return moved ? { ...project, assemblies } : project
}

const mapHardware = (project: Project, id: string, change: (h: CustomHardwareItem) => CustomHardwareItem): Project => {
  let moved = false
  const customHardware = (project.customHardware ?? []).map((h) => { if (h.id !== id) return h; const next = change(h); if (next !== h) moved = true; return next })
  return moved ? { ...project, customHardware } : project
}

const basisOf = (source: string | undefined): ValueBasis => ({ status: 'estimated', ...(source ? { source } : {}) })
// text-ok: whether a mark changes the field it writes (the source line as the file holds it)
const sameBasis = (a: ValueBasis | undefined, b: ValueBasis): boolean => a?.status === b.status && (a?.source ?? '') === (b.source ?? '')

/**
 * The project with these values marked as estimated. A mark names a value that is there: a part without installation
 * requirements or without a weight of its own, and a hardware item that is not the project's, are passed over. A
 * source given replaces the value's source line; none given leaves it. The same project when nothing changes.
 */
export function withEstimated(project: Project, marks: readonly EstimatedMark[]): Project {
  let next = project
  for (const m of marks) {
    if (m.kind === 'installation') {
      next = mapBoard(next, m.id, (b) => {
        if (!b.installation) return b
        // text-ok: the field the mark writes: a source given replaces the line, none leaves it as the file holds it
        const source = m.source ?? b.installation.source
        // text-ok: as above
        if (b.installation.status === 'estimated' && (b.installation.source ?? '') === (source ?? '')) return b
        return { ...b, installation: { ...b.installation, ...(source ? { source } : {}), status: 'estimated' } }
      })
    } else if (m.kind === 'weight') {
      next = mapBoard(next, m.id, (b) => {
        if (b.weightKg === undefined) return b
        // text-ok: the field the mark writes, as above
        const basis = basisOf(m.source ?? b.weightBasis?.source)
        return sameBasis(b.weightBasis, basis) ? b : { ...b, weightBasis: basis }
      })
    } else {
      next = mapHardware(next, m.id, (h) => {
        // text-ok: the field the mark writes, as above
        const basis = basisOf(m.source ?? h.basis?.source)
        return sameBasis(h.basis, basis) ? h : { ...h, basis }
      })
    }
  }
  return next
}

/**
 * The project with one value confirmed: its mark is taken off, and the value reads as known. Where it comes from
 * stays said: the source line is kept. The same project when the value is not marked.
 */
export function withConfirmed(project: Project, kind: EstimatedKind, id: string): Project {
  if (kind === 'installation') {
    return mapBoard(project, id, (b) => {
      if (b.installation?.status !== 'estimated') return b
      const { status: _status, ...installation } = b.installation
      return { ...b, installation }
    })
  }
  if (kind === 'weight') {
    return mapBoard(project, id, (b) => {
      if (b.weightBasis?.status !== 'estimated') return b
      const { weightBasis: { status: _status, ...basis }, ...rest } = b
      return Object.keys(basis).length ? { ...rest, weightBasis: basis } : rest
    })
  }
  return mapHardware(project, id, (h) => {
    if (h.basis?.status !== 'estimated') return h
    const { basis: { status: _status, ...basis }, ...rest } = h
    return Object.keys(basis).length ? { ...rest, basis } : rest
  })
}

const json = (v: unknown): string => JSON.stringify(v ?? null)
const requirements = (i: ApplianceInstallation | undefined): string => { if (!i) return 'null'; const { status: _status, ...rest } = i; return json(rest) }
// text-ok: a change detector of the item as the file holds it (its translations a run made are marked by the door)
const itemData = (h: CustomHardwareItem): string => { const { basis, ...rest } = h; return json({ ...rest, source: basis?.source }) }

/**
 * The values a run of the assistant filled in or changed and left unmarked: what the door marks as estimated before
 * the proposal is shown (assistant/propose.ts), so the assistant never makes a value that reads as known.
 *  - installation requirements that are new or differ from before, and requirements that were marked and no longer are;
 *  - a weight that is new or differs, and one that was marked and no longer is;
 *  - a hardware item of the project's own that is new or differs, and one that was marked and no longer is.
 * A copy keeps what its original has (the mark travels with the value): a new part with the same requirements and
 * the same weight as an unmarked part of before is a copy of a known value, and is not marked.
 */
export function assistantMarks(before: Pick<Project, 'assemblies' | 'customHardware'>, after: Pick<Project, 'assemblies' | 'customHardware'>): EstimatedMark[] {
  const was = new Map(before.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  const knownRequirements = new Set([...was.values()].filter((b) => b.installation && b.installation.status !== 'estimated').map((b) => requirements(b.installation)))
  const knownWeights = new Set([...was.values()].filter((b) => b.weightKg !== undefined && b.weightBasis?.status !== 'estimated').map((b) => `${b.weightKg}|${b.width}|${b.height}|${b.depth}|${b.materialId}`))
  const out: EstimatedMark[] = []
  for (const b of after.assemblies.flatMap((a) => a.boards)) {
    const old = was.get(b.id)
    if (b.installation && b.installation.status !== 'estimated') {
      const changed = old ? requirements(old.installation) !== requirements(b.installation) || old.installation?.status === 'estimated' : !knownRequirements.has(requirements(b.installation))
      if (changed) out.push({ kind: 'installation', id: b.id })
    }
    if (b.weightKg !== undefined && b.weightBasis?.status !== 'estimated') {
      const changed = old ? old.weightKg !== b.weightKg || old.weightBasis?.status === 'estimated' : !knownWeights.has(`${b.weightKg}|${b.width}|${b.height}|${b.depth}|${b.materialId}`)
      if (changed) out.push({ kind: 'weight', id: b.id })
    }
  }
  const items = new Map((before.customHardware ?? []).map((h) => [h.id, h]))
  for (const h of after.customHardware ?? []) {
    if (h.basis?.status === 'estimated') continue
    const old = items.get(h.id)
    if (!old || itemData(old) !== itemData(h) || old.basis?.status === 'estimated') out.push({ kind: 'hardware', id: h.id })
  }
  return out
}
