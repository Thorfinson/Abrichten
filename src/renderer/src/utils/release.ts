import type { Board, Joint, Lang, Project, ProjectRelease, ReleaseTexts, ReleaseTextsHash } from '../types/furniture'
import { activeAssemblies, countingJoints } from './activeParts'
import { partLabels } from './partLabel'
import { assemblyPath } from './assemblyTree'
import { resolvedWorkshop, workshopDiffers } from './workshopSettings'
import { cleanRecordedIn, isLang, recordedIn, TEXT_LANGS, textAt, textOwners, textPattern, textSides, withoutTranslations, type TextHolder, type TextOwner } from './texts'

/**
 * The release gate of the workshop outputs (decision 0080): cut list, nesting, drilling list, shop drawings, DXF
 * and order list are a draft until the designer releases them for cutting. A release keeps a fingerprint of what
 * the outputs read of the parts that count (utils/activeParts): per part its label and name and a hash per group
 * of its fields (its wall fixings too, decision 0085), per joint a hash (its fasteners with their stated positions), a
 * hash of the project's own materials and hardware, and one of its key dimensions (decision 0085). While the project gives
 * the same fingerprint, the outputs read as released; after any change to it the release is void, and the outputs
 * say so and name what changed (releaseState). The one rule; the words are in utils/releaseText.
 *
 * The workshop's settings (the sheet size, kerf, rotation and grain of the sheet layout, the bar length, kerf and trim of
 * the bar plan; Project.workshopSettings, decision 0265) are held too, as one hash, but only while they differ from the
 * start values, so a release made before them still holds.
 * Not frozen, because the project does not hold it: what a panel keeps for itself (the 32 mm rows of the drilling
 * list). Not read at all: what
 * only the statics reads (payloads, placed loads, weights, bridged gaps), prices and labour, the room, the assembly
 * plan, colours, and the record of the printed plan sets (printing one must not void the release it prints, decision 0085).
 *
 * Nor the translations of the texts (decision 0419): the parts and sizes are what is released. A release keeps a hash of
 * them apart from its fingerprint (releaseTexts, decision 0428), and says beside the release when they changed since and
 * how many no person has read (releaseTextsNotes); that never voids it.
 */

/** The groups of a part's fields a release keeps apart, so a change can be named ("Maße", "Lage") */
export const RELEASE_GROUPS = ['name', 'size', 'place', 'material', 'edges', 'cutouts', 'machining', 'hardware', 'wallFixings'] as const
export type ReleaseGroup = (typeof RELEASE_GROUPS)[number]

/** What of a part each group holds */
const GROUP_FIELDS: Record<ReleaseGroup, (b: Board, label: string, assembly: string) => unknown> = {
  // the label and the name are printed on the part, the assembly heads its group in the lists
  // part-name-ok and text-ok: a fingerprint, of the name as its field holds it (decision 0419)
  name: (b, label, assembly) => [label, b.name, b.role ?? null, assembly],
  size: (b) => [b.width, b.height, b.depth, b.thicknessAxis ?? null],
  place: (b) => [b.position, b.rotation],
  // where the part comes from decides the sheet layout and the order list (decision 0135); only when set
  // and its surface finish, printed in the lists and drawings (decision 0136)
  // and the piece it is a leg of, which its row in the cut list says (decision 0223); each only when set
  material: (b) => (b.origin || b.finish || b.pieceOf ? [b.materialId, b.grainDirection ?? null, b.origin ?? null, b.finish ?? null, ...(b.pieceOf ? [b.pieceOf] : [])] : [b.materialId, b.grainDirection ?? null]),
  // where the part's front faces names its edges in every output (decision 0131); only when set, so an older release holds
  edges: (b) => (b.front ? [b.edgeBanding ?? null, b.front] : b.edgeBanding ?? null),
  cutouts: (b) => b.cutouts ?? [],
  // the ends sawn at an angle are machining of the part (decision 0379); only when stated, so an older release holds
  machining: (b) => (b.endCuts?.length ? [b.machining ?? [], b.endCuts] : b.machining ?? []),
  hardware: (b) => b.hardware ?? [],
  // design data the binder prints with the assembly steps (decision 0085)
  wallFixings: (b) => b.wallFixings ?? []
}

/**
 * Groups kept only where the part has something in them, as the project's key dimensions are: a part without wall fixings
 * gives the fingerprint it gave before they existed, so a release made then still holds (decision 0085).
 */
const ONLY_WHEN_SET: ReadonlySet<ReleaseGroup> = new Set(['wallFixings'])
const isEmptyList = (v: unknown): boolean => Array.isArray(v) && v.length === 0

/** The same value as the same text, whatever the order of its keys; undefined is left out */
export function canonical(v: unknown): string {
  if (v === undefined) return 'null'
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null'
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`
  const entries = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).sort(([p], [q]) => (p < q ? -1 : p > q ? 1 : 0))
  return `{${entries.map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`).join(',')}}`
}

/** A short hash of a text (cyrb53): a change detector, not a seal. 14 hex digits; `short` gives the first 8. */
export function hashText(s: string, short = false): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  const hex = (2097152 * (h2 >>> 0) + (h1 >>> 0)).toString(16).padStart(14, '0')
  return short ? hex.slice(0, 8) : hex
}
const hashOf = (v: unknown): string => hashText(canonical(v), true)

/** What a joint holds that the outputs read (its drillings, grooves, fasteners, the note on the drawings) */
// text-ok: a fingerprint, of the note as its field holds it (decision 0419)
const jointFields = (j: Joint): unknown => [j.type, j.boardA, j.boardB, j.position, j.fasteners, j.fastenFrom ?? null, j.note ?? null]

/** The snapshot of the parts that count, as a release keeps it (without its time) */
export function releaseSnapshot(project: Pick<Project, 'assemblies' | 'customMaterials' | 'customHardware' | 'keyDimensions'> & Partial<Pick<Project, 'materialStock' | 'roleFinishes' | 'workshopSettings'>>): Omit<ProjectRelease, 'at'> {
  // text-ok: a record, the labels as the fields' language makes them (decision 0428 names the parts in a language)
  const labels = partLabels(project.assemblies)
  const parts: ProjectRelease['parts'] = {}
  for (const a of activeAssemblies(project)) {
    const path = assemblyPath(project.assemblies, a.id)
    for (const b of a.boards) {
      const label = labels.get(b.id) ?? ''
      const groups = Object.fromEntries(RELEASE_GROUPS.flatMap((g) => {
        const v = GROUP_FIELDS[g](b, label, path)
        return ONLY_WHEN_SET.has(g) && isEmptyList(v) ? [] : [[g, hashOf(v)]]
      }))
      // kept with its label, both are named when the part changes
      // part-name-ok and text-ok: a record of the release, kept as the field holds it
      parts[b.id] = { label, name: b.name, groups }
    }
  }
  const joints: ProjectRelease['joints'] = {}
  for (const j of countingJoints(project.assemblies)) joints[j.id] = { a: j.boardA, b: j.boardB, hash: hashOf(jointFields(j)) }
  // the key dimensions are drawn on the shop drawings and the plan set and checked in the binder (decision 0085); kept only
  // when there are any, so a release made before them still holds
  // the stock forms (sheet sizes, bar lengths, supplier cuts, decision 0134) and the finishes per role (decision 0136)
  // belong to the materials; only when set, so a release made before them still holds
  // the niche sizes the appliances state are key dimensions too (decision 0222): their limits, and the source printed
  // with them; only when there are any, so a release of a project without them still holds
  // text-ok: a fingerprint, of the source as its field holds it (decision 0419)
  const niches = activeAssemblies(project).flatMap((a) => a.boards).flatMap((b) => (b.installation?.niche ? [[b.id, b.installation.niche, b.installation.source ?? null]] : []))
  const extra = { ...(project.materialStock ? { stock: project.materialStock } : {}), ...(project.roleFinishes ? { roleFinishes: project.roleFinishes } : {}) }
  const data = {
    // the hardware and the key dimensions without their texts in the other language (decision 0419)
    materials: hashOf(Object.keys(extra).length ? [project.customMaterials ?? [], extra] : project.customMaterials ?? []), hardware: hashOf(withoutTranslations(project.customHardware ?? [])),
    ...(project.keyDimensions?.length || niches.length ? { keyDimensions: hashOf(niches.length ? [withoutTranslations(project.keyDimensions ?? []), niches] : withoutTranslations(project.keyDimensions)) } : {}),
    // the sheet and bar settings every layout and order is made for (decision 0265): only when they differ from the start
    // values, so a release made before them, or of a project that keeps the start values, still holds
    ...(workshopDiffers(project.workshopSettings) ? { workshop: hashOf(resolvedWorkshop(project.workshopSettings)) } : {})
  }
  const fingerprint = hashText(canonical({ parts, joints, data }))
  return { fingerprint, parts, joints, data }
}

/** One thing that changed since the release */
export type ReleaseChange =
  | { what: 'part'; kind: 'added' | 'removed'; id: string; label: string; name: string }
  | { what: 'part'; kind: 'changed'; id: string; label: string; name: string; groups: ReleaseGroup[] }
  | { what: 'joint'; kind: 'added' | 'removed' | 'changed'; id: string; a: string; b: string }
  | { what: 'materials' | 'hardware' | 'keyDimensions' | 'workshopSettings'; kind: 'changed' }

/** Where the outputs stand: a draft (never released), released, or a release that no longer holds */
export type ReleaseState =
  | { state: 'draft'; fingerprint: string }
  | { state: 'released'; at: string; fingerprint: string }
  | { state: 'void'; at: string; fingerprint: string; releasedFingerprint: string; changes: ReleaseChange[] }

/**
 * The one answer to "may the workshop cut from these outputs?": released only while the parts that count give
 * the fingerprint the release stored. Every output and print reads it (utils/releaseText releaseMark).
 */
export function releaseState(project: Pick<Project, 'assemblies' | 'customMaterials' | 'customHardware' | 'keyDimensions' | 'release'> & Partial<Pick<Project, 'materialStock' | 'roleFinishes' | 'workshopSettings'>>): ReleaseState {
  const now = releaseSnapshot(project)
  const r = project.release
  if (!r) return { state: 'draft', fingerprint: now.fingerprint }
  if (r.fingerprint === now.fingerprint) return { state: 'released', at: r.at, fingerprint: r.fingerprint }
  return { state: 'void', at: r.at, fingerprint: now.fingerprint, releasedFingerprint: r.fingerprint, changes: releaseChanges(r, now) }
}

/** What differs between the release and now, in the order of the parts now, then the parts gone */
export function releaseChanges(before: Pick<ProjectRelease, 'parts' | 'joints' | 'data'>, now: Pick<ProjectRelease, 'parts' | 'joints' | 'data'>): ReleaseChange[] {
  const out: ReleaseChange[] = []
  for (const [id, p] of Object.entries(now.parts)) {
    const old = before.parts[id]
    if (!old) { out.push({ what: 'part', kind: 'added', id, label: p.label, name: p.name }); continue }
    const groups = RELEASE_GROUPS.filter((g) => old.groups[g] !== p.groups[g])
    if (groups.length) out.push({ what: 'part', kind: 'changed', id, label: p.label, name: p.name, groups })
  }
  for (const [id, p] of Object.entries(before.parts)) if (!now.parts[id]) out.push({ what: 'part', kind: 'removed', id, label: p.label, name: p.name })
  for (const [id, j] of Object.entries(now.joints)) {
    const old = before.joints[id]
    if (!old) out.push({ what: 'joint', kind: 'added', id, a: j.a, b: j.b })
    else if (old.hash !== j.hash) out.push({ what: 'joint', kind: 'changed', id, a: j.a, b: j.b })
  }
  for (const [id, j] of Object.entries(before.joints)) if (!now.joints[id]) out.push({ what: 'joint', kind: 'removed', id, a: j.a, b: j.b })
  if (before.data.materials !== now.data.materials) out.push({ what: 'materials', kind: 'changed' })
  if (before.data.hardware !== now.data.hardware) out.push({ what: 'hardware', kind: 'changed' })
  if (before.data.keyDimensions !== now.data.keyDimensions) out.push({ what: 'keyDimensions', kind: 'changed' })
  if (before.data.workshop !== now.data.workshop) out.push({ what: 'workshopSettings', kind: 'changed' })
  return out
}

// ── The translations at a release (decision 0428) ─────────────────────────────

/** An entries file as a release reads its translations (design/designModel DesignFile): its entries and its bundles */
export interface EntriesTexts {
  entries: readonly (TextHolder & { id: string })[]
  bundles?: readonly (TextHolder & { id: string })[]
}

/** The translations of a file now: the hash and count a release keeps, and how many of them no person has read */
export interface TextsNow extends ReleaseTextsHash {
  unread: number
}

/**
 * The translations of the owners of a file as a release keeps them: every translation the window shows and a print says
 * (of a text its owner holds, in the language beside the one its field is in) with its text and the side it was made to
 * match (`text`, `of`, `ahead`, `same`), and every owner's stated language (`base`), in one hash; and how many there
 * are. Not who wrote one nor whether a person read it: confirming changes no translation. A record that is kept but not
 * read (a path no text has, a text that is gone, a project that states no language) is no translation here.
 */
function translationsOf(owners: readonly { kind: TextOwner; id: string | null; owner: TextHolder & object }[], textLanguage: Lang | undefined): TextsNow {
  const rows: string[] = []
  let count = 0, unread = 0
  for (const { kind, id, owner } of owners) {
    const t = owner.translations
    if (!isRecord(t)) continue
    if (isLang(t.base)) rows.push(canonical(['base', kind, id, t.base]))
    for (const lang of TEXT_LANGS) {
      const block = t[lang]
      if (!isRecord(block)) continue
      for (const path of Object.keys(block)) {
        if (!textPattern(kind, path) || !textAt(owner, path).holds) continue
        const sides = textSides(kind, owner, path, textLanguage)
        if (!sides?.record || sides.other !== lang) continue
        const { unread: door, ...made } = sides.record
        rows.push(canonical(['text', kind, id, path, lang, made]))
        count++
        if (door) unread++
      }
    }
  }
  return { hash: hashText(canonical(rows.sort())), count, unread }
}

/** The translations of the project file now, and of its entries file where one is given */
export function translationsNow(project: Project, entries?: EntriesTexts | null): { project: TextsNow; entries?: TextsNow } {
  const textLanguage = isLang(project.textLanguage) ? project.textLanguage : undefined
  const own = translationsOf(textOwners(project), textLanguage)
  if (!entries) return { project: own }
  const held = [
    ...entries.entries.map((e) => ({ kind: 'entry' as const, id: e.id, owner: e })),
    ...(entries.bundles ?? []).map((b) => ({ kind: 'bundle' as const, id: b.id, owner: b }))
  ]
  return { project: own, entries: translationsOf(held, textLanguage) }
}

const keptOf = (n: TextsNow): ReleaseTextsHash => ({ hash: n.hash, count: n.count })

/**
 * What a release keeps of the translations (decision 0428), apart from its fingerprint: of the project file, and of the
 * entries file where the one who releases holds it (the window: an empty one where there is no entries file; a script
 * reads none, and keeps none of it).
 */
export function releaseTexts(project: Project, entries?: EntriesTexts | null): ReleaseTexts {
  const now = translationsNow(project, entries)
  // and the language the labels and names it keeps are written in (E89): a part that is gone is said with its own tag
  return { project: keptOf(now.project), ...(now.entries ? { entries: keptOf(now.entries) } : {}), in: recordedIn(project) }
}

/** Whether a release's record of the translations is the one given (an entries file not read says nothing of its own) */
export function releaseTextsHold(release: Pick<ProjectRelease, 'texts'> | undefined, now: ReleaseTexts): boolean {
  const k = release?.texts
  return !!k && k.project.hash === now.project.hash && (!now.entries || k.entries?.hash === now.entries.hash)
}

/** One thing a release says of the translations beside it; never that it is void */
export type ReleaseTextsNote =
  | { what: 'changed'; file: 'project' | 'entries'; then: number; now: number }
  | { what: 'notRecorded'; file: 'project' | 'entries'; now: number }
  | { what: 'unread'; file: 'project' | 'entries'; count: number }

/**
 * What a release says of the translations (decision 0428): of each file, that its translations changed since the release
 * (a translation added, changed, taken away, or the language an object's texts are in), with how many there were then and
 * are now; that the release did not record them (one made before they were kept, or by a script for the entries file) —
 * said only where there are translations now, and never as a change —; and how many no person has read. Of the entries
 * only where they are given.
 */
export function releaseTextsNotes(release: Pick<ProjectRelease, 'texts'>, now: { project: TextsNow; entries?: TextsNow }): ReleaseTextsNote[] {
  const changes: ReleaseTextsNote[] = [], unread: ReleaseTextsNote[] = []
  const say = (file: 'project' | 'entries', then: ReleaseTextsHash | undefined, n: TextsNow | undefined): void => {
    if (!n) return
    if (!then) { if (n.count) changes.push({ what: 'notRecorded', file, now: n.count }) }
    else if (then.hash !== n.hash) changes.push({ what: 'changed', file, then: then.count, now: n.count })
    if (n.unread) unread.push({ what: 'unread', file, count: n.unread })
  }
  say('project', release.texts?.project, now.project)
  say('entries', release.texts?.entries, now.entries)
  return [...changes, ...unread]
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v: unknown): v is string => typeof v === 'string'
const isHash = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{1,32}$/.test(v)
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0

/** A file's hash and count of its translations at a release, as far as it is usable; unknown fields stay */
const cleanTextsHash = (v: unknown): ReleaseTextsHash | undefined => (isRecord(v) && isHash(v.hash) && isCount(v.count) ? { ...v, hash: v.hash, count: v.count } : undefined)

/**
 * The translations a release kept, as far as they are usable: without the project file's, none (dropped, reported: the
 * release then says they were not recorded); an entries file's that is not usable is left out (reported). Unknown
 * fields stay.
 */
function cleanReleaseTexts(v: unknown): ReleaseTexts | undefined {
  if (!isRecord(v)) return undefined
  const project = cleanTextsHash(v.project)
  if (!project) return undefined
  const out: ReleaseTexts & Record<string, unknown> = { ...v, project }
  if (v.entries !== undefined) {
    const entries = cleanTextsHash(v.entries)
    if (entries) out.entries = entries
    else delete out.entries
  }
  if (v.in !== undefined) {
    const recorded = cleanRecordedIn(v.in)
    if (recorded) out.in = recorded
    else delete out.in
  }
  return out
}

/**
 * The release of a file, as far as it is usable (utils/validateProject): a time and a fingerprint, else none (a
 * draft; loading reports it dropped). A part, joint or hash that is not usable is left out (reported), which can
 * only make the release void, never valid where it was not. Unknown fields stay.
 */
export function cleanRelease(raw: unknown): ProjectRelease | undefined {
  if (!isRecord(raw) || !isText(raw.at) || !raw.at || !isHash(raw.fingerprint)) return undefined
  const parts: ProjectRelease['parts'] = {}
  if (isRecord(raw.parts)) {
    for (const [id, p] of Object.entries(raw.parts)) {
      if (!isRecord(p) || !isText(p.label) || !isText(p.name) || !isRecord(p.groups)) continue
      parts[id] = { ...p, label: p.label, name: p.name, groups: Object.fromEntries(Object.entries(p.groups).filter(([, h]) => isHash(h))) as Record<string, string> }
    }
  }
  const joints: ProjectRelease['joints'] = {}
  if (isRecord(raw.joints)) {
    for (const [id, j] of Object.entries(raw.joints)) {
      if (isRecord(j) && isText(j.a) && isText(j.b) && isHash(j.hash)) joints[id] = { ...j, a: j.a, b: j.b, hash: j.hash }
    }
  }
  const data = isRecord(raw.data) ? Object.fromEntries(Object.entries(raw.data).filter(([, h]) => isHash(h))) as Record<string, string> : {}
  const out: ProjectRelease = { ...raw, at: raw.at, fingerprint: raw.fingerprint, parts, joints, data }
  // the translations at the release (decision 0428): not usable, the release says they were not recorded
  if (raw.texts !== undefined) {
    const texts = cleanReleaseTexts(raw.texts)
    if (texts) out.texts = texts
    else delete out.texts
  }
  return out
}
