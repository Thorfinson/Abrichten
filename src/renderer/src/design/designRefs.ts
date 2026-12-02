import type { AssemblyStep, Board, BoardCutout, Joint, Project, RoomElement } from '../types/furniture'
import { boardFace } from '../utils/boardFace'
import { partLabels, partLabelsIn, partTitle } from '../utils/partLabel'
import { textsOf, withoutTranslations, type Lang, type Texts } from '../utils/texts'
import { saidText } from '../utils/saidText'
import type { FindingsNow } from '../utils/findingStates'
import type { FindingKind } from '../utils/findings'
import type { DesignLink, LinkKind, PartField } from './designModel'

/*
 * Where an entry's pointers lead in the model (decision 0071): a part, a joint, a cutout or a room element by
 * its id, wherever it is stored and whether its assembly is ticked or not (a variant's part is still the part).
 * What an entry keeps of the model is a fingerprint per aspect — a short hash that tells a change but holds no
 * number — and what it shows it reads here, live. Nothing here counts: the tick and the lists are not read.
 *
 * A pointer at a finding of the checks leads into the list of findings by the finding's key (decision 0233). The module
 * runs no check: the caller hands the findings as they are now (utils/findingStates FindingsNow). Without them, and
 * for a finding whose check was not worked out, the pointer is not known: neither there nor gone.
 */

export interface ModelIndex {
  project: Project
  boards: Map<string, { board: Board; assemblyId: string }>
  joints: Map<string, Joint>
  /** joints by the parts they join, wherever they are stored */
  jointsOf: Map<string, Joint[]>
  /** cutouts by id, with every part that holds one of that id (two parts may use the same cutout id) */
  cutouts: Map<string, { cutout: BoardCutout; boardId: string }[]>
  elements: Map<string, RoomElement>
  /** the assembly steps by id, with their place in the order (0-based) */
  steps: Map<string, { step: AssemblyStep; index: number }>
  labels: Map<string, string>
  /** the findings of the checks as they are now, when the caller handed them in for this version of the model */
  findings?: FindingsNow
}

const cache = new WeakMap<Project, ModelIndex>()
const withFindings = new WeakMap<FindingsNow, ModelIndex>()

/**
 * The model's objects by id, worked out once per version of the project. `findings`: the findings of the checks as
 * they are now; those worked out for another version of the model say nothing about this one and are left out.
 */
export function modelIndex(project: Project, findings?: FindingsNow | null): ModelIndex {
  const base = baseIndex(project)
  if (!findings || findings.project !== project) return base
  let hit = withFindings.get(findings)
  if (!hit) { hit = { ...base, findings }; withFindings.set(findings, hit) }
  return hit
}

function baseIndex(project: Project): ModelIndex {
  const hit = cache.get(project)
  if (hit) return hit
  const boards = new Map<string, { board: Board; assemblyId: string }>()
  const joints = new Map<string, Joint>()
  const jointsOf = new Map<string, Joint[]>()
  const cutouts = new Map<string, { cutout: BoardCutout; boardId: string }[]>()
  const push = <T>(m: Map<string, T[]>, k: string, v: T): void => { m.set(k, [...(m.get(k) ?? []), v]) }
  for (const a of project.assemblies) {
    for (const b of a.boards) {
      boards.set(b.id, { board: b, assemblyId: a.id })
      for (const c of b.cutouts ?? []) push(cutouts, c.id, { cutout: c, boardId: b.id })
    }
    // an entry may point at any joint, wherever it is stored; which joints count is utils/activeParts.ts
    for (const j of a.joints) {
      joints.set(j.id, j)
      push(jointsOf, j.boardA, j)
      if (j.boardB !== j.boardA) push(jointsOf, j.boardB, j)
    }
  }
  // the room is reference geometry (spec 07): an entry may point at an element; nothing here counts it
  const elements = new Map((project.room?.elements ?? []).map((e) => [e.id, e]))
  // a step is a pointer into the assembly plan: an entry checked as built after it (designChecks.ts)
  const steps = new Map((project.assemblySteps ?? []).map((step, i) => [step.id, { step, index: i }]))
  // text-ok: the labels as the file holds them: a key, and a part named without a language (partTitleOf)
  const index: ModelIndex = { project, boards, joints, jointsOf, cutouts, elements, steps, labels: partLabels(project.assemblies) }
  cache.set(project, index)
  return index
}

export interface ResolvedLink {
  kind: LinkKind
  id: string
  exists: boolean
  /** a cutout id that several parts use: the pointer cannot tell which one */
  ambiguous?: boolean
  board?: Board
  assemblyId?: string
  joint?: Joint
  cutout?: BoardCutout
  /** the part a cutout is on */
  host?: Board
  element?: RoomElement
  /** a step, and its place in the order (0-based) */
  step?: AssemblyStep
  stepIndex?: number
  /** a finding of the checks as it is now: its check, its words and its mark */
  finding?: { kind: FindingKind; text: string; mark: string }
  /** a finding that is not known: no findings were handed in, or its check was not worked out. Not there, and not gone */
  unknown?: boolean
}

export function resolveLink(index: ModelIndex, link: Pick<DesignLink, 'kind' | 'id'>): ResolvedLink {
  const base = { kind: link.kind, id: link.id }
  switch (link.kind) {
    case 'part': {
      const hit = index.boards.get(link.id)
      return hit ? { ...base, exists: true, board: hit.board, assemblyId: hit.assemblyId } : { ...base, exists: false }
    }
    case 'joint': {
      const j = index.joints.get(link.id)
      return j ? { ...base, exists: true, joint: j } : { ...base, exists: false }
    }
    case 'cutout': {
      const hits = index.cutouts.get(link.id) ?? []
      if (hits.length > 1) return { ...base, exists: false, ambiguous: true }
      if (!hits.length) return { ...base, exists: false }
      return { ...base, exists: true, cutout: hits[0].cutout, host: index.boards.get(hits[0].boardId)?.board }
    }
    case 'roomElement': {
      const e = index.elements.get(link.id)
      return e ? { ...base, exists: true, element: e } : { ...base, exists: false }
    }
    case 'step': {
      const s = index.steps.get(link.id)
      return s ? { ...base, exists: true, step: s.step, stepIndex: s.index } : { ...base, exists: false }
    }
    case 'finding': {
      const finding = index.findings?.get(link.id)
      if (finding) return { ...base, exists: true, finding }
      // gone only when its check ran and no longer gives it; anything else is not known, never "gone"
      return index.findings?.presence(link.id) === 'gone' ? { ...base, exists: false } : { ...base, exists: false, unknown: true }
    }
  }
}

/** The project's texts and the parts' labels in a language, made once per index (partTitleOf) */
const inLang = new WeakMap<ModelIndex, Map<Lang, { tx: Texts; labels: Map<string, string> }>>()

/** A part's title as every list shows it ("Regal 2 Boden"), or its id when it is gone. In `lang` (spec 13): its label's
 *  word and its name in that language, the name with its tag and "†" where it stands so (utils/saidText) — every
 *  sentence of the design module that names a part; without a language as the file holds them (a key) */
export function partTitleOf(index: ModelIndex, id: string, lang?: Lang): string {
  const b = index.boards.get(id)?.board
  if (!b) return id
  // text-ok: without a language, the label and the name as the file holds them
  if (!lang) return partTitle(index.labels.get(id), b.name)
  let byLang = inLang.get(index)
  if (!byLang) inLang.set(index, (byLang = new Map()))
  let w = byLang.get(lang)
  if (!w) {
    const tx = textsOf(index.project, lang)
    w = { tx, labels: partLabelsIn(index.project.assemblies, tx) }
    byLang.set(lang, w)
  }
  return partTitle(w.labels.get(id), saidText(w.tx, 'board', b, 'name'))
}

// ── Fingerprints ────────────────────────────────────────────────────────────────

/** JSON with sorted keys: the same object gives the same text whatever order its fields were written in */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`
  }
  return JSON.stringify(v ?? null)
}

/** A 53-bit hash of a value's canonical text, as 14 hex digits (cyrb53): tells a change, holds no number */
export function fingerprint(v: unknown): string {
  const s = canonical(v)
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0')
}

/** The aspects of a part an entry about the whole part follows: a change to one makes the entry "to check" */
export const PART_ASPECTS = ['size', 'position', 'material', 'role', 'joints', 'machining'] as const
export type PartAspect = (typeof PART_ASPECTS)[number]

const jointShape = (j: Joint): unknown =>
  [j.type, j.boardA, j.boardB, j.fastenFrom ?? null, j.fasteners.map((f) => [f.type, f.diameter, f.length, f.quantity])]

function partAspect(index: ModelIndex, b: Board, aspect: PartAspect): unknown {
  switch (aspect) {
    case 'size': return [b.width, b.height, b.depth, b.thicknessAxis ?? null]
    case 'position': return [b.position, b.rotation]
    case 'material': return [b.materialId, b.grainDirection ?? null]
    case 'role': return b.role ?? null
    // the joint's stored position is read nowhere (where the parts touch counts), so it is left out
    case 'joints': return (index.jointsOf.get(b.id) ?? []).map((j) => [j.id, jointShape(j)]).sort((x, y) => String(x[0]).localeCompare(String(y[0])))
    // the ends sawn at an angle too (decision 0379); only when stated, so an entry made before them keeps its state
    case 'machining': return [b.machining ?? [], b.cutouts ?? [], b.edgeBanding ?? null, ...(b.endCuts?.length ? [b.endCuts] : [])]
  }
}

/** The value of one field of a part, as the model has it now */
export function partFieldValue(b: Board, field: PartField): number | string | null {
  switch (field) {
    case 'width': case 'height': case 'depth': return b[field]
    case 'thickness': return boardFace(b).thickness
    case 'material': return b.materialId
    case 'role': return b.role ?? null
    case 'grain': return b.grainDirection ?? null
    case 'x': case 'y': case 'z': return b.position[field]
  }
}

/**
 * The fingerprints of what a link points at, by aspect: for a part every aspect (PART_ASPECTS), for one field of
 * a part that field alone, for a joint, a cutout or a room element the object itself ('self'), for a finding its
 * mark ('self': utils/findingStates findingMark). null when the object is not in the model, and for a finding that is
 * gone or not known.
 */
export function fingerprints(index: ModelIndex, link: Pick<DesignLink, 'kind' | 'id' | 'field'>): Record<string, string> | null {
  const r = resolveLink(index, link)
  if (!r.exists) return null
  if (r.board) {
    if (link.field) return { [link.field]: fingerprint(partFieldValue(r.board, link.field)) }
    return Object.fromEntries(PART_ASPECTS.map((a) => [a, fingerprint(partAspect(index, r.board!, a))]))
  }
  if (r.joint) return { self: fingerprint(jointShape(r.joint)) }
  if (r.cutout) {
    const { id: _id, ...rest } = r.cutout
    return { self: fingerprint(rest) }
  }
  if (r.element) {
    // its texts in the other language are in no fingerprint (decision 0419)
    // text-ok: the fields a room element's fingerprint leaves out (decision 0419)
    const { id: _id, name: _name, note: _note, ...rest } = withoutTranslations(r.element)
    return { self: fingerprint(rest) }
  }
  if (r.step) {
    // what is built after it: its parts and every part installed before it; its title and note are words only
    const before = (index.project.assemblySteps ?? []).slice(0, r.stepIndex).flatMap((s) => s.boardIds)
    return { self: fingerprint([r.step.boardIds, [...before].sort()]) }
  }
  if (r.finding) return { self: r.finding.mark }
  return null
}

/**
 * The aspects that changed since the link was written or last checked: those its fingerprints name and the model
 * now gives otherwise. An aspect this build does not know is not compared. Empty: nothing changed (or the
 * link was never fingerprinted). null: the object is not in the model.
 */
export function changedAspects(index: ModelIndex, link: DesignLink): string[] | null {
  const now = fingerprints(index, link)
  if (!now) return null
  return Object.entries(link.seen ?? {}).filter(([k, v]) => k in now && now[k] !== v).map(([k]) => k)
}
