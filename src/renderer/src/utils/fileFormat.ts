import type { Project } from '../types/furniture'
import { FIELD_KINDS, KNOWN_FIELDS, MAP_KINDS, type FileObjectKind } from './validateProject'
import { FORMAT_VERSION, formatState, isReadOnlyFormat } from '../../../shared/projectFile'

/*
 * Files in both directions (decision 0170). The file names its format (src/shared/projectFile.ts FORMAT_VERSION); a file
 * of a newer format is read only. This module writes a file for an app of an older format: it leaves out every field
 * that format does not know and names each one, so nothing is lost without a word and the older app is not handed
 * fields it would only carry along unread.
 */

type Fields = Partial<Record<FileObjectKind, readonly string[]>>

/**
 * The fields each older format knows, per kind of object, frozen when the format after it came. A kind missing from a
 * format's list did not exist then. Format 1 is every build before the format version: the fields of waves 1 to 4.
 * The current format's fields are KNOWN_FIELDS (utils/validateProject), whatever they hold.
 */
export const FORMAT_FIELDS: Readonly<Record<number, Fields>> = Object.freeze({
  1: {
    project: ['id', 'name', 'assemblies', 'displayUnit', 'language', 'createdAt', 'updatedAt', 'parameters', 'materialPrices', 'customMaterials', 'customHardware', 'hardwareBridges', 'assemblySteps', 'laborHours', 'laborRate', 'overheadPct', 'room', 'release', 'keyDimensions', 'planSets', 'materialStock', 'roleFinishes'],
    assembly: ['id', 'name', 'parentId', 'visible', 'shortName', 'lastPartNo', 'front', 'boards', 'joints'],
    board: ['id', 'name', 'width', 'height', 'depth', 'position', 'rotation', 'materialId', 'color', 'grainDirection', 'thicknessAxis', 'role', 'front', 'origin', 'finish', 'installation', 'partNo', 'edgeBanding', 'cutouts', 'machining', 'hardware', 'loadKg', 'loads', 'weightKg', 'wallFixings', 'widthFormula', 'heightFormula', 'depthFormula'],
    finish: ['kind', 'sealedEdges', 'note'],
    // the forms a material is bought in, in Project.materialStock by material id (validateProject MAP_KINDS)
    stockForm: ['kind', 'lengthMm', 'widthMm', 'supplier'],
    installation: ['source', 'niche', 'gaps', 'connections', 'fixings'],
    niche: ['width', 'height', 'depth'],
    sizeRange: ['min', 'max'],
    installationGap: ['side', 'mm', 'note'],
    installationZone: ['name', 'x', 'y', 'z', 'width', 'height', 'depth'],
    installationFixing: ['side', 'note'],
    wallFixing: ['id', 'kind', 'side', 'wallId', 'quantity', 'capacityKg', 'heightMm', 'note'],
    edgeBanding: ['e1', 'e2', 'e3', 'e4', 'thickness'],
    vec3: ['x', 'y', 'z'],
    cutout: ['id', 'shape', 'x', 'z', 'width', 'depth', 'uFrom', 'vFrom', 'purpose', 'roomElementId'],
    machining: ['id', 'kind', 'edge', 'face', 'offset', 'width', 'depth', 'size', 'length', 'start', 'startFrom'],
    load: ['id', 'x', 'z', 'kg', 'w', 'd'],
    hardware: ['hardwareId', 'quantity', 'edge'],
    joint: ['id', 'type', 'boardA', 'boardB', 'position', 'fasteners', 'note', 'fastenFrom'],
    fastener: ['id', 'type', 'diameter', 'length', 'quantity', 'headType', 'material', 'positions', 'positionsFrom', 'fastenFrom'],
    material: ['id', 'name', 'nameEn', 'category', 'density', 'eModul', 'bendingStrength', 'compressiveStrength', 'eModulAcross', 'bendingStrengthAcross', 'kmod', 'kdef', 'defaultThickness', 'color', 'grain'],
    customHardware: ['id', 'name', 'nameEn', 'category', 'drillingDiameter', 'unitPrice', 'manufacturer', 'bridgesMm', 'articleNo', 'nominalLengthMm', 'loadCapacityKg', 'accessories', 'drawerBox'],
    accessory: ['name', 'articleNo', 'quantity', 'unitPrice'],
    drawerBox: ['sideDeductionMm', 'lengthDeductionMm', 'heightDeductionMm', 'bottomRaiseMm', 'sideThicknessMm', 'pushGapMm'],
    step: ['id', 'title', 'note', 'boardIds'],
    room: ['elements'],
    roomElement: ['id', 'kind', 'name', 'position', 'width', 'height', 'depth', 'facing', 'tolerance', 'toleranceSides', 'keepFree', 'keepFreeZones', 'note'],
    roomPosition: ['x', 'y', 'z'],
    roomValue: ['value', 'status', 'source', 'at', 'life', 'reason', 'history'],
    roomValueRecord: ['value', 'status', 'source', 'at', 'life', 'reason'],
    keepFree: ['depth', 'margin'],
    keepFreeZone: ['name', 'depth', 'margin', 'sides'],
    release: ['at', 'fingerprint', 'parts', 'joints', 'data'],
    keyDimension: ['id', 'name', 'a', 'b', 'target', 'minus', 'plus', 'source', 'compensatedBy', 'checkStepId', 'mark'],
    keyDimensionEnd: ['boardId', 'face'],
    planSets: ['revisions', 'parts', 'jointsHash'],
    planSetRevision: ['n', 'date', 'fingerprint', 'changes'],
    planSetChange: ['kind', 'label', 'what']
  }
})

/** The formats a file can be written for: this app's and every older one whose fields are known */
export const WRITABLE_FORMATS: readonly number[] = [...Object.keys(FORMAT_FIELDS).map(Number).filter((v) => v < FORMAT_VERSION), FORMAT_VERSION].sort((a, b) => a - b)

/** A field the format written for does not know, left out; `kept`: a field this app does not know either, kept as it is */
export interface FormatField {
  /** The part, assembly or "Projekt" it belongs to, by name, as the load report says it */
  where: string
  /** Its path, "assemblies[0].boards[2].installation" */
  path: string
  field: string
  value: unknown
}

export interface FormatExport {
  version: number
  /** The file content for an app of that format */
  content: string
  /** What was left out: fields this app knows and that format does not */
  leftOut: FormatField[]
  /** Fields this app does not know either (kept from a file before): written as they are, the older app names them */
  kept: FormatField[]
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const nameOf = (v: Record<string, unknown>, fallback: string): string => (typeof v.name === 'string' && v.name.trim() ? v.name : fallback)

/** The fields `version` knows of a kind of object: the current format's are KNOWN_FIELDS */
export function fieldsIn(version: number, kind: FileObjectKind): ReadonlySet<string> | null {
  if (version === FORMAT_VERSION) return KNOWN_FIELDS[kind]
  const list = FORMAT_FIELDS[version]?.[kind]
  return list ? new Set(list) : null
}

/**
 * The project as a file for an app of format `version` (one of WRITABLE_FORMATS): every field of an object that format
 * does not know is left out and listed; a format from 2 on is named in the file, format 1 knows no such field. A project
 * of a newer or an unreadable format is refused (it is read only, decision 0170), as is a format this app does not know.
 */
export function projectForFormat(project: Project, version: number): FormatExport {
  if (isReadOnlyFormat(project.formatVersion)) throw new Error(`abrichten:newer-format ${JSON.stringify(project.formatVersion)}`)
  if (!WRITABLE_FORMATS.includes(version)) throw new Error(`no such format to write for: ${version}`)
  const leftOut: FormatField[] = []
  const kept: FormatField[] = []
  const walk = (v: unknown, kind: FileObjectKind, where: string, path: string): unknown => {
    if (Array.isArray(v)) return v.map((x, i) => walk(x, kind, isRecord(x) && typeof x.name === 'string' ? nameOf(x, where) : where, `${path}[${i}]`))
    if (!isRecord(v)) return v
    const known = KNOWN_FIELDS[kind]
    const older = fieldsIn(version, kind)
    const out: Record<string, unknown> = {}
    for (const [k, x] of Object.entries(v)) {
      if (x === undefined) continue
      const p = path ? `${path}.${k}` : k
      if (!known.has(k)) { kept.push({ where, path: p, field: k, value: x }); out[k] = x; continue }
      if (!older || !older.has(k)) { leftOut.push({ where, path: p, field: k, value: x }); continue }
      const inner = FIELD_KINDS[kind][k]
      // a map by id: its keys are ids, what they hold is of the map's kind
      const each = MAP_KINDS[kind]?.[k]
      out[k] = inner ? walk(x, inner, where, p)
        : each && isRecord(x) ? Object.fromEntries(Object.entries(x).map(([id, held]) => [id, walk(held, each, where, `${p}.${id}`)]))
          : x
    }
    return out
  }
  const { formatVersion: _own, ...rest } = project
  const body = walk(rest, 'project', 'Projekt', '') as Record<string, unknown>
  const named = fieldsIn(version, 'project')?.has('formatVersion')
  return { version, content: JSON.stringify(named ? { formatVersion: version, ...body } : body, null, 2), leftOut, kept }
}

/** What a file's format means for opening it here, for the window and the scripts: its version, and whether it is read only */
export function fileFormatOf(raw: unknown): { version: number | null; readOnly: boolean; newer: boolean } {
  const f = formatState(isRecord(raw) ? raw.formatVersion : undefined)
  return f.kind === 'unknown' ? { version: null, readOnly: true, newer: false } : { version: f.version, readOnly: f.kind === 'newer', newer: f.kind === 'newer' }
}
