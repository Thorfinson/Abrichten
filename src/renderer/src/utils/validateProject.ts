import type {
  Project, Assembly, Board, BoardCutout, Joint, JointType, Fastener, FastenerType, HeadType, FastenerMaterial,
  AttachedHardware, Vec3, GrainDirection, Material, MaterialCategory, CustomHardwareItem, PlacedLoad, AssemblyStep,
  EdgeBanding, Room, RoomElement, RoomPosition, RoomValue, RoomValueRecord, RoomKeepFree, RoomKeepFreeZone, HardwareAccessory, DrawerBoxRules,
  MachiningStep, MachiningKind, EndCut, EndCutFace, ProjectRelease, WallFixing, WallFixingKind, WallSide, SurfaceFinish, ApplianceInstallation, SizeRange,
  Compensation, ConsumableSettings, FindingNote, StockForm, StockOnHand, ValueBasis, WorkshopSettings, WorkshopTolerances
} from '../types/furniture'
import type { KeyDimension, KeyDimensionEnd, PlanSetChange, PlanSetLog, PlanSetRevision, RecordedIn, ReleaseTexts, ReleaseTextsHash, StepView, TranslatedText, Translations, WordAcceptance } from '../types/furniture'
import { cleanStepView } from './stepView'
import { cleanTranslations, isLang, pairNames, withDefaultText, type DefaultedOwner, type TextHolder, type TextOwner } from './texts'
import { MACHINING_KINDS, WALL_FIXING_KINDS, WALL_SIDES } from '../types/furniture'
import { validateRoom } from './roomModel'
import { cleanRelease } from './release'
import { validateKeyDimension, validateKeyDimensions } from './keyDims'
import { cleanMeasuredSizes, cleanTolerances } from './toleranceChains'
import { cleanWorkshopSettings } from './workshopSettings'
import { validatePlanSets } from './planSetLog'
import { cleanSteps } from './assemblySteps'
import { sanitizeParents } from './assemblyTree'
import { isBoardRole } from './boardRole'
import { isPartFront } from './partFront'
import { cleanMaterialStock, cleanStockOnHand, isPartOrigin } from './stockForms'
import { cleanFinish, cleanRoleFinishes } from './surfaceFinish'
import { cleanInstallation } from './installation'
import { cleanValueBasis } from './estimatedValues'
import { cleanCompensation } from './compensation'
import { cleanConsumables } from './consumables'
import { cleanFindingNotes } from './findingNotes'
import { cleanWordAcceptances } from './byWord'
import { cleanAssemblyOrderState } from './assemblyOrderState'
import { cleanMaterialGrades } from './materialGrades'
import { cleanMark, cleanShortName, MAX_STORED_SHORT_NAME, isPartNo, numberParts } from './partLabel'
import { isParamName } from './formulaEval'
import { assemblyCounts } from './activeParts'
import { cleanBridgesMm } from '../data/hardware'
import { fastenerRule } from '../data/fasteners'
import { isSeatSide } from './fastenerSeat'
import { cleanEndCuts } from './endCuts'
import { evaluateFormulas } from './boardFormulas'
import { cleanMaterialValues } from '../data/materials'
import { cleanLookName } from './realisticLooks'
import { isDeflectionLimit } from '../services/static-calc'
import { isReadOnlyFormat } from '../../../shared/projectFile'

/** Largest accepted size or |position| in mm (100 m). Beyond it the boring and nesting loops blow up. */
export const MAX_MM = 100_000
/** Largest accepted piece count for attached hardware and fasteners. */
export const MAX_QUANTITY = 1_000
/** Largest accepted payload per board in kg (load simulation). */
export const MAX_LOAD_KG = 1_000
/** Most loads placed on one board (load simulation). */
export const MAX_LOADS_PER_BOARD = 50
/** A placed load may reach this far past the face edge (rounding of a resized board), mm. */
const LOAD_EDGE_TOLERANCE_MM = 0.5

const JOINT_TYPES: readonly JointType[] = ['butt', 'miter', 'dado', 'rabbet', 'dowel', 'biscuit', 'screw', 'pocket_screw', 'dovetail', 'lap', 'glued', 'bed', 'loose']
const FASTENER_TYPES: readonly FastenerType[] = ['wood_screw', 'confirmat', 'dowel_pin', 'biscuit', 'pocket_screw', 'angle_bracket', 'joist_hanger', 'nail', 'flat_connector', 'cam_lock']
const HEAD_TYPES: readonly HeadType[] = ['countersunk', 'pan', 'hex']
const FASTENER_MATERIALS: readonly FastenerMaterial[] = ['steel', 'stainless', 'brass', 'aluminium']
const GRAIN_DIRECTIONS: readonly GrainDirection[] = ['width', 'height', 'depth']
const MATERIAL_CATEGORIES: readonly MaterialCategory[] = ['solid_wood', 'panel', 'stone', 'glass', 'metal']
/** Colours end up in style={{ background }}; hex only, so no url(…) or other CSS gets through. */
const HEX_COLOR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
/** C0/C1 control characters and Unicode line separators: a newline in a name would inject DXF entities. */
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g

type Missing<T, K extends readonly PropertyKey[]> = Exclude<keyof T, K[number]>
/** Every field of `T`, listed: a field added to the type and left out here is a type error that names it. */
const fieldsOf = <T>() => <const K extends readonly (keyof T & string)[]>(
  keys: K & ([Missing<T, K>] extends [never] ? unknown : { missing: Missing<T, K> })
): ReadonlySet<string> => new Set<string>(keys)

/**
 * The fields this version knows, per kind of object in the file. Any other field is kept as it is and
 * written back on save (a newer version may have written it), and the load report lists it, so a
 * misspelt field does not pass unseen (utils/loadChanges 'unknown'). A new field in types/furniture.ts
 * must be added here too; the typecheck says so.
 */
export const KNOWN_FIELDS = {
  project: fieldsOf<Project>()(['formatVersion', 'id', 'name', 'assemblies', 'displayUnit', 'language', 'createdAt', 'updatedAt', 'parameters',
    'materialPrices', 'customMaterials', 'customHardware', 'hardwareBridges', 'assemblySteps', 'laborHours', 'laborRate', 'overheadPct', 'room',
    'release', 'keyDimensions', 'planSets', 'materialStock', 'roleFinishes', 'materialGrades', 'consumables', 'tolerances', 'measured', 'stockOnHand', 'findingNotes', 'workshopSettings', 'assemblyOrderState',
    'textLanguage', 'translations', 'acceptedByWord']),
  // a person's acceptance given in words outside the window, with the texts it holds by object (decision 0444, utils/byWord)
  // and the words' translation beside them (decision 0451)
  wordAcceptance: fieldsOf<WordAcceptance>()(['by', 'at', 'wording', 'via', 'texts', 'translations']),
  // the texts of an object in the other language (decision 0418, utils/texts): its languages hold maps by a text's path
  // (MAP_KINDS), each a record of a translation
  translations: fieldsOf<Translations>()(['base', 'de', 'en']),
  translatedText: fieldsOf<TranslatedText>()(['text', 'of', 'ahead', 'same', 'unread', 'app']),
  // a note on a finding of the checks, as an earlier version wrote it (decisions 0211, 0234; utils/findingNotes cleanFindingNote)
  findingNote: fieldsOf<FindingNote>()(['key', 'state', 'kind', 'severity', 'reason', 'basis', 'text', 'at']),
  assembly: fieldsOf<Assembly>()(['id', 'name', 'parentId', 'visible', 'shortName', 'lastPartNo', 'front', 'boards', 'joints', 'translations']),
  board: fieldsOf<Board>()(['id', 'name', 'width', 'height', 'depth', 'position', 'rotation', 'materialId', 'color', 'grainDirection', 'thicknessAxis',
    'role', 'front', 'origin', 'finish', 'installation', 'partNo', 'writtenMark', 'edgeBanding', 'cutouts', 'machining', 'endCuts', 'hardware', 'loadKg', 'loads', 'weightKg', 'weightBasis', 'deflectionLimit', 'wallFixings', 'widthFormula', 'heightFormula', 'depthFormula',
    'compensation', 'materialReason', 'carriesNothing', 'pieceOf', 'translations']),
  // an end of a part sawn at an angle, and each of its cuts (decision 0379, utils/endCuts cleanEndCuts)
  endCut: fieldsOf<EndCut>()(['end', 'across', 'cuts', 'ridge']),
  endCutFace: fieldsOf<EndCutFace>()(['angle', 'long']),
  // a part that takes up a tolerance (decision 0153, utils/compensation cleanCompensation)
  compensation: fieldsOf<Compensation>()(['kind', 'axis', 'minusMm', 'plusMm', 'note']),
  // how the order list estimates the consumables (decision 0155, utils/consumables cleanConsumables)
  consumables: fieldsOf<ConsumableSettings>()(['glueKgPerSqm', 'finishLPerSqm', 'finishCoats', 'beadMlPerM', 'piecesPerBox']),
  // how exactly the workshop holds a size (decision 0226, utils/toleranceChains cleanTolerances); Project.measured is a map by part id
  tolerances: fieldsOf<WorkshopTolerances>()(['cutMm', 'thicknessMm', 'positionMm']),
  // the sheet layout's and the bar plan's settings for every output (decision 0265, utils/workshopSettings cleanWorkshopSettings)
  workshopSettings: fieldsOf<WorkshopSettings>()(['sheetWidthMm', 'sheetHeightMm', 'sheetKerfMm', 'allowRotation', 'sheetGrain', 'barStockMm', 'barKerfMm', 'barTrimMm']),
  // how a material is bought (decision 0134, utils/stockForms cleanStockForm): Project.materialStock holds lists of
  // them in a map by material id (MAP_KINDS)
  stockForm: fieldsOf<StockForm>()(['kind', 'lengthMm', 'widthMm', 'supplier', 'allowanceMm', 'lengthAllowanceMm', 'oneOff']),
  // a quantity of a material on hand (decision 0203, utils/stockForms cleanStockOnHand)
  stockOnHand: fieldsOf<StockOnHand>()(['kind', 'materialId', 'thicknessMm', 'widthMm', 'qty']),
  // a surface finish (decision 0136), on a part and per role (Project.roleFinishes, a map by role)
  finish: fieldsOf<SurfaceFinish>()(['kind', 'sealedEdges', 'note', 'faces']),
  // an appliance's installation requirements (decision 0137, utils/installation cleanInstallation)
  installation: fieldsOf<ApplianceInstallation>()(['source', 'status', 'niche', 'gaps', 'connections', 'fixings']),
  // where a value comes from and how it is known (decision 0364, utils/estimatedValues cleanValueBasis): a part's weight, a hardware item
  valueBasis: fieldsOf<ValueBasis>()(['status', 'source']),
  niche: fieldsOf<NonNullable<ApplianceInstallation['niche']>>()(['width', 'height', 'depth']),
  sizeRange: fieldsOf<SizeRange>()(['min', 'max']),
  installationGap: fieldsOf<NonNullable<ApplianceInstallation['gaps']>[number]>()(['side', 'mm', 'note']),
  installationZone: fieldsOf<NonNullable<ApplianceInstallation['connections']>[number]>()(['name', 'x', 'y', 'z', 'width', 'height', 'depth']),
  installationFixing: fieldsOf<NonNullable<ApplianceInstallation['fixings']>[number]>()(['side', 'note']),
  wallFixing: fieldsOf<WallFixing>()(['id', 'kind', 'side', 'wallId', 'quantity', 'capacityKg', 'heightMm', 'note']),
  edgeBanding: fieldsOf<EdgeBanding>()(['e1', 'e2', 'e3', 'e4', 'thickness']),
  vec3: fieldsOf<Vec3>()(['x', 'y', 'z']),
  cutout: fieldsOf<BoardCutout>()(['id', 'shape', 'x', 'z', 'width', 'depth', 'uFrom', 'vFrom', 'purpose', 'roomElementId']),
  machining: fieldsOf<MachiningStep>()(['id', 'kind', 'edge', 'face', 'offset', 'width', 'depth', 'size', 'length', 'start', 'startFrom']),
  load: fieldsOf<PlacedLoad>()(['id', 'x', 'z', 'kg', 'w', 'd']),
  hardware: fieldsOf<AttachedHardware>()(['hardwareId', 'quantity', 'edge']),
  joint: fieldsOf<Joint>()(['id', 'type', 'boardA', 'boardB', 'position', 'fasteners', 'note', 'fastenFrom', 'translations']),
  fastener: fieldsOf<Fastener>()(['id', 'type', 'diameter', 'length', 'quantity', 'headType', 'material', 'positions', 'positionsFrom', 'positionsAcross', 'fastenFrom', 'intoA', 'seat']),
  material: fieldsOf<Material>()(['id', 'name', 'nameEn', 'category', 'density', 'eModul', 'bendingStrength', 'compressiveStrength',
    'eModulAcross', 'bendingStrengthAcross', 'kmod', 'kdef', 'defaultThickness', 'color', 'grain', 'look']),
  customHardware: fieldsOf<CustomHardwareItem>()(['id', 'name', 'nameEn', 'category', 'drillingDiameter', 'unitPrice', 'manufacturer', 'bridgesMm',
    'articleNo', 'nominalLengthMm', 'loadCapacityKg', 'basis', 'accessories', 'drawerBox', 'translations']),
  accessory: fieldsOf<HardwareAccessory>()(['name', 'articleNo', 'quantity', 'unitPrice']),
  drawerBox: fieldsOf<DrawerBoxRules>()(['sideDeductionMm', 'lengthDeductionMm', 'heightDeductionMm', 'bottomRaiseMm', 'sideThicknessMm', 'pushGapMm']),
  step: fieldsOf<AssemblyStep>()(['id', 'title', 'note', 'boardIds', 'view', 'bench', 'translations']),
  // a step's own picture view (decision 0184, utils/stepView cleanStepView)
  stepView: fieldsOf<StepView>()(['from', 'frame']),
  // the room (spec 07, utils/roomModel validateRoom)
  room: fieldsOf<Room>()(['elements']),
  roomElement: fieldsOf<RoomElement>()(['id', 'kind', 'name', 'position', 'width', 'height', 'depth', 'facing', 'tolerance', 'toleranceSides', 'keepFree',
    'keepFreeZones', 'note', 'translations']),
  roomPosition: fieldsOf<RoomPosition>()(['x', 'y', 'z']),
  roomValue: fieldsOf<RoomValue>()(['value', 'status', 'source', 'at', 'life', 'reason', 'history']),
  roomValueRecord: fieldsOf<RoomValueRecord>()(['value', 'status', 'source', 'at', 'life', 'reason']),
  keepFree: fieldsOf<RoomKeepFree>()(['depth', 'margin']),
  // a further zone to keep free (decision 0133); `sides` is a map by side
  keepFreeZone: fieldsOf<RoomKeepFreeZone>()(['name', 'depth', 'margin', 'sides']),
  // the release for cutting (utils/release cleanRelease); its parts, joints and data are maps by id
  release: fieldsOf<ProjectRelease>()(['at', 'fingerprint', 'parts', 'joints', 'data', 'texts']),
  // the translations at the release, apart from its fingerprint (decision 0428): per file a hash and a count
  releaseTexts: fieldsOf<ReleaseTexts>()(['project', 'entries', 'in']),
  // the language a record's labels and names are written in (E89, utils/texts recordedIn)
  recordedIn: fieldsOf<RecordedIn>()(['lang', 'parts']),
  releaseTextsHash: fieldsOf<ReleaseTextsHash>()(['hash', 'count']),
  // key dimensions (utils/keyDims validateKeyDimension)
  keyDimension: fieldsOf<KeyDimension>()(['id', 'name', 'a', 'b', 'target', 'minus', 'plus', 'source', 'compensatedBy', 'checkStepId', 'mark', 'limit', 'translations']),
  keyDimensionEnd: fieldsOf<KeyDimensionEnd>()(['boardId', 'face']),
  // the change list of the plan sets (utils/planSetLog validatePlanSets); `parts` is a map by part id
  planSets: fieldsOf<PlanSetLog>()(['revisions', 'parts', 'jointsHash', 'roomHash', 'textsIn']),
  planSetRevision: fieldsOf<PlanSetRevision>()(['n', 'date', 'fingerprint', 'changes']),
  planSetChange: fieldsOf<PlanSetChange>()(['kind', 'label', 'what', 'id', 'lang'])
} as const
export type FileObjectKind = keyof typeof KNOWN_FIELDS

/** What kind of object a field holds, per kind of object: a list of them (`[]`) or one. Fields not
 *  named here hold plain values or maps (parameters, prices) whose keys are not fields. */
export const FIELD_KINDS: Record<FileObjectKind, Record<string, FileObjectKind>> = {
  project: { assemblies: 'assembly', customMaterials: 'material', customHardware: 'customHardware', assemblySteps: 'step', room: 'room',
    release: 'release', keyDimensions: 'keyDimension', planSets: 'planSets', consumables: 'consumables', tolerances: 'tolerances', stockOnHand: 'stockOnHand', findingNotes: 'findingNote', workshopSettings: 'workshopSettings',
    translations: 'translations', acceptedByWord: 'wordAcceptance' },
  translations: {}, translatedText: {}, wordAcceptance: {},
  assembly: { boards: 'board', joints: 'joint', translations: 'translations' },
  board: { position: 'vec3', rotation: 'vec3', edgeBanding: 'edgeBanding', cutouts: 'cutout', machining: 'machining', endCuts: 'endCut', loads: 'load', hardware: 'hardware', wallFixings: 'wallFixing', finish: 'finish', installation: 'installation',
    compensation: 'compensation', weightBasis: 'valueBasis', translations: 'translations' },
  compensation: {}, consumables: {}, tolerances: {}, stockOnHand: {}, stockForm: {}, findingNote: {}, workshopSettings: {}, valueBasis: {},
  endCut: { cuts: 'endCutFace' }, endCutFace: {},
  installation: { niche: 'niche', gaps: 'installationGap', connections: 'installationZone', fixings: 'installationFixing' },
  niche: { width: 'sizeRange', height: 'sizeRange', depth: 'sizeRange' },
  sizeRange: {}, installationGap: {}, installationZone: {}, installationFixing: {},
  joint: { position: 'vec3', fasteners: 'fastener', translations: 'translations' },
  customHardware: { accessories: 'accessory', drawerBox: 'drawerBox', basis: 'valueBasis', translations: 'translations' },
  edgeBanding: {}, vec3: {}, cutout: {}, machining: {}, load: {}, hardware: {}, fastener: {}, material: {}, accessory: {}, drawerBox: {}, step: { view: 'stepView', translations: 'translations' }, stepView: { from: 'vec3' }, wallFixing: {}, finish: {},
  room: { elements: 'roomElement' },
  roomElement: { position: 'roomPosition', width: 'roomValue', height: 'roomValue', depth: 'roomValue', keepFree: 'keepFree', keepFreeZones: 'keepFreeZone', translations: 'translations' },
  roomPosition: { x: 'roomValue', y: 'roomValue', z: 'roomValue' },
  roomValue: { history: 'roomValueRecord' },
  roomValueRecord: {},
  keepFree: { depth: 'roomValue', margin: 'roomValue' },
  keepFreeZone: { depth: 'roomValue', margin: 'roomValue' },
  release: { texts: 'releaseTexts' },
  releaseTexts: { project: 'releaseTextsHash', entries: 'releaseTextsHash', in: 'recordedIn' }, releaseTextsHash: {}, recordedIn: {},
  keyDimension: { a: 'keyDimensionEnd', b: 'keyDimensionEnd', translations: 'translations' },
  keyDimensionEnd: {},
  planSets: { revisions: 'planSetRevision', textsIn: 'recordedIn' },
  planSetRevision: { changes: 'planSetChange' },
  planSetChange: {}
}
/** Fields that hold a map by id whose values are objects of a kind, or lists of them: the keys are ids, never fields,
 *  and what they hold is read as that kind — an unknown field in it is listed, and a file for an older format leaves
 *  out what that format does not know of it (utils/loadChanges, utils/fileFormat). */
export const MAP_KINDS: Partial<Record<FileObjectKind, Record<string, FileObjectKind>>> = {
  project: { materialStock: 'stockForm' },
  // the translations of one language, by the path of their text in the object (decision 0418)
  translations: { de: 'translatedText', en: 'translatedText' }
}

/**
 * Trust-boundary check for project data coming from disk or IndexedDB.
 * Required geometry must be sane or we throw (with a reason); optional
 * collections are sanitised so nothing non-array / non-finite / oversized
 * reaches the render path. Names are single-line strings. Unknown fields are
 * passed through on purpose (forward compatibility), on every object, and the
 * load report lists them (KNOWN_FIELDS). Joints may reference
 * boards in any assembly, so they are validated in a second pass against the
 * project-wide board ids.
 * ponytail: hand-rolled shape check; swap for zod if it grows.
 */
export function validateProject(raw: unknown): Project {
  if (!isRecord(raw)) throw new Error('root is not an object')
  if (!Array.isArray(raw.assemblies)) throw new Error('"assemblies" missing')
  // assemblies, parts and joints are looked up by id across the whole project: a repeated id gets a new
  // one (the first keeps it, so joints and steps that name it keep pointing at the first; reported)
  const assemblyIds = new Set<string>(), partIds = new Set<string>(), jointIds = new Set<string>()
  const parsed = raw.assemblies.map((a, i) => {
    const { assembly, rawJoints } = validateAssembly(a, `assemblies[${i}]`)
    return { assembly: { ...unique(assembly, assemblyIds), boards: assembly.boards.map((b) => unique(b, partIds)) }, rawJoints }
  })
  const boardIds = partIds
  const parameters = numberRecord(raw.parameters, isParamName)
  // every part gets its number (older files: 1, 2, 3 … per assembly in list order); a size with a
  // formula is what the formula gives with the file's parameters (utils/boardFormulas, reported)
  const assemblies = numberParts(sanitizeParents(parsed.map(({ assembly, rawJoints }) => ({
    ...assembly,
    boards: assembly.boards.map((b) => evaluateFormulas(b, parameters ?? {})),
    joints: rawJoints.flatMap((j) => validateJoint(j, boardIds)).map((j) => unique(j, jointIds))
  }))))
  // the file's format (decision 0170): it says how the file is written, not what the project is. Of a format this app
  // reads (none, 1, its own) it is not kept: the app writes its own on every save. Of a newer or an unreadable format it
  // is kept as it is, so the project stays read only, also restored from the auto-save (src/shared/projectFile.ts)
  const { formatVersion, ...rest } = raw
  return withTexts(raw, {
    ...(isReadOnlyFormat(formatVersion) ? { formatVersion } : {}),
    ...rest,
    id: str(raw.id, crypto.randomUUID()),
    name: cleanName(raw.name, 'Projekt'),
    displayUnit: raw.displayUnit === 'cm' || raw.displayUnit === 'm' ? raw.displayUnit : 'mm',
    language: raw.language === 'en' ? 'en' : 'de',
    // the language the texts are written in (decision 0418): one of the two, else not stated (dropped, reported)
    textLanguage: isLang(raw.textLanguage) ? raw.textLanguage : undefined,
    createdAt: str(raw.createdAt, new Date().toISOString()),
    updatedAt: str(raw.updatedAt, new Date().toISOString()),
    assemblies,
    assemblySteps: Array.isArray(raw.assemblySteps) ? validateSteps(raw.assemblySteps, boardIds) : undefined,
    parameters,
    materialPrices: numberRecord(raw.materialPrices),
    // how each material is bought (decision 0134): usable forms by material id; missing: by category, as before
    materialStock: cleanMaterialStock(raw.materialStock),
    // the finish of every part of a role (decision 0136); missing: none
    roleFinishes: cleanRoleFinishes(raw.roleFinishes),
    // the grade of each graded material (decision 0154); missing: the materials' own values, as before
    materialGrades: cleanMaterialGrades(raw.materialGrades),
    // how the order list estimates the consumables (decision 0155); missing: the guide values
    consumables: cleanConsumables(raw.consumables),
    // what of the materials is on hand, as quantities (decision 0203); missing: nothing stated
    stockOnHand: cleanStockOnHand(raw.stockOnHand),
    customMaterials: Array.isArray(raw.customMaterials) ? raw.customMaterials.flatMap(validateMaterial) : undefined,
    customHardware: Array.isArray(raw.customHardware) ? raw.customHardware.flatMap(validateHardwareItem) : undefined,
    hardwareBridges: cleanBridgeMap(raw.hardwareBridges),
    laborHours: optNum(raw.laborHours),
    laborRate: optNum(raw.laborRate),
    overheadPct: optNum(raw.overheadPct),
    // reference geometry, never counted (spec 07); missing: no room, as before
    room: validateRoom(raw.room),
    // the release for cutting (decision 0080); missing or unusable: a draft
    release: cleanRelease(raw.release),
    // annotations between faces of parts (utils/keyDims); missing: none, as before
    keyDimensions: validateKeyDimensions(raw.keyDimensions),
    // the printed plan sets (utils/planSetLog); missing: none printed yet
    planSets: validatePlanSets(raw.planSets),
    // the workshop's tolerances and the sizes measured after machining (decision 0226); missing: not stated, none measured
    tolerances: cleanTolerances(raw.tolerances),
    measured: cleanMeasuredSizes(raw.measured),
    // the sheet layout's and the bar plan's settings for every output (decision 0265); missing: the start values, as before
    workshopSettings: cleanWorkshopSettings(raw.workshopSettings),
    // the notes on findings an earlier version kept in the file (decision 0211): checked as before and kept, no longer
    // applied (decision 0234); missing: none
    findingNotes: cleanFindingNotes(raw.findingNotes),
    // where the order of the assembly steps comes from (decision 0338); missing or neither of the two: nothing is said
    assemblyOrderState: cleanAssemblyOrderState(raw.assemblyOrderState),
    // translations accepted on a person's word, entered by a script (decision 0444); one that does not read is dropped
    acceptedByWord: cleanWordAcceptances(raw.acceptedByWord)
  })
}

/**
 * The texts of a loaded project in two languages (decision 0418, utils/texts): every owner's translations as
 * cleanTranslations reads them, placed last in the owner; and where the file gave no text that reads and loading filled
 * in its word, in a project that states the language of its texts, that word in both languages (withDefaultText; without
 * a stated language the German word, as before). An owner without either is handed on as it is, so a file without
 * translations loads as before, byte for byte. The raw file's owners pair up with the checked ones by place: loading
 * never reorders them, and drops only what the checks of steps, room elements and key dimensions drop.
 */
function withTexts(raw: Record<string, unknown>, project: Project): Project {
  const lang = project.textLanguage
  const texts = <T extends TextHolder & object>(kind: TextOwner, owner: T): T => {
    if (owner.translations === undefined) return owner
    const { translations: _t, ...rest } = owner as T & Record<string, unknown>
    const { translations } = cleanTranslations(owner.translations, kind, owner, lang)
    return (translations ? { ...rest, translations } : rest) as unknown as T
  }
  const filled = <T extends TextHolder & object>(kind: DefaultedOwner, owner: T, given: unknown, n = 1): T =>
    lang && !cleanName(given, '') ? withDefaultText(kind, owner, lang, n) : owner
  const field = (v: unknown, k: string): unknown => (isRecord(v) ? v[k] : undefined)
  const rawAssemblies = raw.assemblies as unknown[]
  const assemblies = project.assemblies.map((a, i) => {
    const rawBoards = field(rawAssemblies[i], 'boards') as unknown[]
    const boards = a.boards.map((b, j) => filled('board', texts('board', b), field(rawBoards[j], 'name')))
    const joints = a.joints.map((j) => texts('joint', j))
    const own = filled('assembly', texts('assembly', a), field(rawAssemblies[i], 'name'))
    return own === a && boards.every((b, j) => b === a.boards[j]) && joints.every((j, k) => j === a.joints[k]) ? a : { ...own, boards, joints }
  })
  // the entries the checks kept, with their place in the file (a step's word counts from it: "Schritt 3")
  const kept = (list: unknown, keep: (v: unknown) => boolean): [unknown, number][] =>
    (Array.isArray(list) ? list.map((v, i): [unknown, number] => [v, i]) : []).filter(([v]) => keep(v))
  const rawSteps = kept(raw.assemblySteps, isRecord)
  const rawElements = kept(field(raw.room, 'elements'), isRecord)
  const rawDimensions = kept(raw.keyDimensions, (v) => validateKeyDimension(v) !== null)
  const steps = project.assemblySteps?.map((s, i) => filled('step', texts('step', s), field(rawSteps[i]?.[0], 'title'), (rawSteps[i]?.[1] ?? i) + 1))
  const elements = project.room?.elements.map((e, i) => filled('roomElement', texts('roomElement', e), field(rawElements[i]?.[0], 'name')))
  const dimensions = project.keyDimensions?.map((k, i) => filled('keyDimension', texts('keyDimension', k), field(rawDimensions[i]?.[0], 'name')))
  const hardware = project.customHardware?.map((h) => texts('hardware', h))
  const same = <T>(a: T[] | undefined, b: T[] | undefined): boolean => a === b || (!!a && !!b && a.every((x, i) => x === b[i]))
  const top = filled('project', texts('project', project), raw.name)
  if (top === project && same(assemblies, project.assemblies) && same(steps, project.assemblySteps) && same(elements, project.room?.elements)
    && same(dimensions, project.keyDimensions) && same(hardware, project.customHardware)) return project
  return {
    ...top,
    assemblies,
    ...(steps ? { assemblySteps: steps } : {}),
    ...(project.room && elements ? { room: { ...project.room, elements } } : {}),
    ...(dimensions ? { keyDimensions: dimensions } : {}),
    ...(hardware ? { customHardware: hardware } : {})
  }
}

function validateAssembly(a: unknown, path: string): { assembly: Assembly; rawJoints: unknown[] } {
  if (!isRecord(a)) throw new Error(`${path} is not an object`)
  if (!Array.isArray(a.boards)) throw new Error(`${path}.boards missing`)
  const boards = a.boards.map((b, i) => validateBoard(b, `${path}.boards[${i}]`))
  // older files saved the X-ray (highlight); it is a view now (store/useUIStore highlightedParts)
  const { highlight: _view, ...rest } = a
  return {
    assembly: {
      ...rest,
      id: str(a.id, crypto.randomUUID()),
      name: cleanName(a.name, 'Baugruppe'),
      visible: assemblyCounts(a),
      shortName: cleanShortName(a.shortName, MAX_STORED_SHORT_NAME) || undefined,
      lastPartNo: isPartNo(a.lastPartNo) ? a.lastPartNo : undefined,
      // where its parts' front faces (decision 0131): one of four, else dropped (reported)
      front: isPartFront(a.front) ? a.front : undefined,
      boards,
      joints: []
    },
    rawJoints: Array.isArray(a.joints) ? a.joints : []
  }
}

/**
 * Why a board cannot be loaded, or null when it can: a size that is not a number above 0 and up to
 * MAX_MM, or a position that is not finite and within ±MAX_MM. The one rule for refusing a file
 * (validateBoard) and for refusing a change in the store that would give such a board, which would
 * make the file and the auto-save unloadable (store/useProjectStore `set`).
 */
export function boardProblem(b: unknown, path: string): string | null {
  if (!isRecord(b)) return `${path} is not an object`
  for (const dim of ['width', 'height', 'depth'] as const) {
    if (!isDimension(b[dim])) return `${path}.${dim} must be a positive number up to ${MAX_MM} mm`
  }
  if (!isVec3(b.position) || !isBoundedVec3(b.position)) return `${path}.position must be finite and within ±${MAX_MM} mm`
  return null
}

/** Validates one board; throws with `path` in the message. Also used for AI-imported boards. */
export function validateBoard(b: unknown, path: string): Board {
  const problem = boardProblem(b, path)
  if (problem !== null || !isRecord(b) || !isVec3(b.position)) throw new Error(problem ?? `${path} is not an object`)
  return {
    ...b,
    id: str(b.id, crypto.randomUUID()),
    name: cleanName(b.name, 'Brett'),
    width: b.width as number,
    height: b.height as number,
    depth: b.depth as number,
    position: b.position,
    rotation: isVec3(b.rotation) ? b.rotation : { x: 0, y: 0, z: 0 },
    materialId: str(b.materialId, 'spanplatte'),
    color: color(b.color, '#D2B48C'),
    grainDirection: GRAIN_DIRECTIONS.includes(b.grainDirection as GrainDirection) ? (b.grainDirection as GrainDirection) : undefined,
    thicknessAxis: GRAIN_DIRECTIONS.includes(b.thicknessAxis as GrainDirection) ? (b.thicknessAxis as GrainDirection) : undefined,
    role: isBoardRole(b.role) ? b.role : undefined,
    front: isPartFront(b.front) ? b.front : undefined,
    origin: isPartOrigin(b.origin) ? b.origin : undefined,
    finish: cleanFinish(b.finish, true),
    installation: cleanInstallation(b.installation),
    partNo: isPartNo(b.partNo) ? b.partNo : undefined,
    // what was written on the cut piece (decision 0467): one short line; else dropped or cut (reported)
    writtenMark: cleanMark(b.writtenMark) || undefined,
    edgeBanding: isRecord(b.edgeBanding) ? cleanEdgeBanding(b.edgeBanding as NonNullable<Board['edgeBanding']>) : undefined,
    cutouts: Array.isArray(b.cutouts) ? b.cutouts.flatMap(validateCutout) : undefined,
    machining: Array.isArray(b.machining) ? b.machining.flatMap(validateMachining) : undefined,
    // its ends sawn at an angle (decision 0379): a statement that does not read is dropped whole (reported), the end
    // is then square; whether a statement fits the part's sizes is asked where it is read (utils/endCuts endCutStates)
    endCuts: Array.isArray(b.endCuts) ? cleanEndCuts(b.endCuts) : undefined,
    hardware: Array.isArray(b.hardware) ? b.hardware.filter(isHardware).map(cleanAttached) : undefined,
    loadKg: isLoadKg(b.loadKg) ? b.loadKg : undefined,
    weightKg: isLoadKg(b.weightKg) ? b.weightKg : undefined,
    // where that weight comes from and how it is known (decision 0364): nothing without a weight of the part's own
    weightBasis: isLoadKg(b.weightKg) ? cleanValueBasis(b.weightBasis) : undefined,
    deflectionLimit: isDeflectionLimit(b.deflectionLimit) ? b.deflectionLimit : undefined,
    wallFixings: Array.isArray(b.wallFixings) ? b.wallFixings.flatMap(validateWallFixing) : undefined,
    // the tolerance it takes up (decision 0153) and the reason its material differs (decision 0152); else dropped (reported)
    compensation: cleanCompensation(b.compensation),
    materialReason: cleanName(b.materialReason, '') || undefined,
    // the part carries nothing but itself (decision 0220): yes or no; anything else dropped (reported)
    carriesNothing: typeof b.carriesNothing === 'boolean' ? b.carriesNothing : undefined,
    // the main plate of the piece it is a leg of (decision 0223): an id; a main plate that is not there is kept and said
    // by the check (utils/pieces), as a key dimension's parts are
    pieceOf: typeof b.pieceOf === 'string' && b.pieceOf !== '' ? b.pieceOf : undefined,
    loads: Array.isArray(b.loads)
      ? b.loads.flatMap((l) => validatePlacedLoad(l, b.width as number, b.depth as number)).slice(0, MAX_LOADS_PER_BOARD)
      : undefined,
    widthFormula: optStr(b.widthFormula),
    heightFormula: optStr(b.heightFormula),
    depthFormula: optStr(b.depthFormula)
  }
}

/**
 * Assembly steps: unusable entries are dropped, ids made unique, titles single-line;
 * a board must exist and is kept only in the first step that lists it.
 */
function validateSteps(raw: unknown[], boardIds: Set<string>): AssemblyStep[] {
  const ids = new Set<string>()
  const steps = raw.flatMap((s, i): AssemblyStep[] => {
    if (!isRecord(s)) return []
    let id = str(s.id, crypto.randomUUID())
    if (ids.has(id)) id = crypto.randomUUID()
    ids.add(id)
    return [{
      ...s,
      id,
      title: cleanName(s.title, `Schritt ${i + 1}`),
      note: optStr(s.note) || undefined,
      boardIds: Array.isArray(s.boardIds) ? s.boardIds.filter((b): b is string => typeof b === 'string') : [],
      // a view that does not read is left out, and the load report says so
      ...(s.view === undefined || s.view === null ? {} : { view: cleanStepView(s.view) }),
      // only true says something; anything else is left out, and the load report says so
      ...(s.bench === undefined || s.bench === null ? {} : { bench: s.bench === true ? true : undefined })
    }]
  })
  return cleanSteps(steps, boardIds)
}

/** Joints with unknown boards or no usable position are dropped rather than repaired. */
function validateJoint(j: unknown, boardIds: Set<string>): Joint[] {
  if (!isRecord(j) || typeof j.boardA !== 'string' || typeof j.boardB !== 'string') return []
  if (!boardIds.has(j.boardA) || !boardIds.has(j.boardB) || !isVec3(j.position)) return []
  return [{
    ...j,
    id: str(j.id, crypto.randomUUID()),
    type: JOINT_TYPES.includes(j.type as JointType) ? (j.type as JointType) : 'butt',
    boardA: j.boardA,
    boardB: j.boardB,
    position: j.position,
    fasteners: Array.isArray(j.fasteners) ? j.fasteners.flatMap(validateFastener) : [],
    note: optStr(j.note),
    fastenFrom: j.fastenFrom === 'a' || j.fastenFrom === 'b' ? j.fastenFrom : undefined
  }]
}

function validateFastener(f: unknown): Fastener[] {
  if (!isRecord(f) || !FASTENER_TYPES.includes(f.type as FastenerType)) return []
  if (!isBounded(f.diameter) || !isBounded(f.length) || !isQuantity(f.quantity)) return []
  // positions stated along the joint (spec 05): each a distance of 0 up to MAX_MM from the named end, at most
  // MAX_POSITIONS; an entry that is none is dropped, and the pieces are as many as the positions (reported)
  // its own direction (a bracket's screws into each part): one of 'a', 'b', 'each', else dropped (reported)
  // how many of the pieces fixed into each part go into part A (decision 0200): a whole number from 0 to the quantity,
  // on a fastener fixed into each part; else dropped (reported), and the pieces are split half and half as before
  // the side of the joint a bracket or plate sits on (decision 0376): a direction of the room, on a fastener that has
  // a body; else dropped (reported), and the app chooses the place as before
  // where the pieces sit across the joint (decision 0468): cleanAcross
  const { positions: _p, positionsFrom: _pf, positionsAcross: _pa, fastenFrom: _ff, intoA: _ia, seat: _st, ...rest } = f
  const positions = cleanPositions(f.positions)
  const quantity = positions ? positions.length : (f.quantity as number)
  const across = Array.isArray(f.positions) && f.positions.length !== quantity && Array.isArray(f.positionsAcross) && f.positionsAcross.length > 1
    ? undefined   // a place along the joint was dropped: which piece each place across belongs to is no longer known
    : cleanAcross(f.positionsAcross, { type: f.type as FastenerType, quantity })
  const intoA = f.fastenFrom === 'each' && typeof f.intoA === 'number' && Number.isInteger(f.intoA) && f.intoA >= 0 && f.intoA <= quantity ? f.intoA : undefined
  const seat = isSeatSide(f.seat) && fastenerRule({ type: f.type as FastenerType })?.body ? f.seat : undefined
  return [{
    ...rest,   // unknown fields stay (a newer version's data), see KNOWN_FIELDS
    id: str(f.id, crypto.randomUUID()),
    type: f.type as FastenerType,
    diameter: f.diameter,
    length: f.length,
    quantity,
    headType: HEAD_TYPES.includes(f.headType as HeadType) ? (f.headType as HeadType) : 'countersunk',
    material: FASTENER_MATERIALS.includes(f.material as FastenerMaterial) ? (f.material as FastenerMaterial) : 'steel',
    ...(positions && { positions }),
    ...(positions && (f.positionsFrom === 'min' || f.positionsFrom === 'max') && { positionsFrom: f.positionsFrom }),
    ...(across && { positionsAcross: across }),
    ...((f.fastenFrom === 'a' || f.fastenFrom === 'b' || f.fastenFrom === 'each') && { fastenFrom: f.fastenFrom }),
    ...(intoA !== undefined && { intoA }),
    ...(seat !== undefined && { seat })
  }]
}

/**
 * A wall fixing (types WallFixing, decision 0091): a known kind, or the entry is dropped. A quantity that is no whole
 * number from 1 to MAX_QUANTITY becomes 1 (fewer fixings than claimed, the safe side); a side, a wall, a capacity (above
 * 0, at most MAX_LOAD_KG) or a height (0 to MAX_MM) that is not usable is dropped, so it is not known. Each is reported
 * (utils/loadChanges). Unknown fields stay.
 */
function validateWallFixing(f: unknown): WallFixing[] {
  if (!isRecord(f) || !WALL_FIXING_KINDS.includes(f.kind as WallFixingKind)) return []
  const { side: _s, wallId: _w, capacityKg: _c, heightMm: _h, note: _n, ...rest } = f
  const note = cleanName(f.note, '')
  return [{
    ...rest,
    id: str(f.id, crypto.randomUUID()),
    kind: f.kind as WallFixingKind,
    quantity: isFiniteNum(f.quantity) && Number.isInteger(f.quantity) && f.quantity >= 1 && f.quantity <= MAX_QUANTITY ? f.quantity : 1,
    ...(WALL_SIDES.includes(f.side as WallSide) ? { side: f.side as WallSide } : {}),
    ...(typeof f.wallId === 'string' && f.wallId ? { wallId: f.wallId } : {}),
    ...(isPositive(f.capacityKg) && f.capacityKg <= MAX_LOAD_KG ? { capacityKg: f.capacityKg } : {}),
    ...(isFiniteNum(f.heightMm) && f.heightMm >= 0 && f.heightMm <= MAX_MM ? { heightMm: f.heightMm } : {}),
    ...(note ? { note } : {})
  }]
}

/** The most positions one fastener row may state (as many as the even spread places, utils/drillings spreadAlong). */
export const MAX_POSITIONS = 100

/** Stated fastener positions: the entries that are distances of 0 up to MAX_MM, at most MAX_POSITIONS; none: undefined. */
export function cleanPositions(v: unknown): number[] | undefined {
  if (!Array.isArray(v)) return undefined
  const kept = v.filter((p): p is number => isFiniteNum(p) && p >= 0 && p <= MAX_MM).slice(0, MAX_POSITIONS)
  return kept.length ? kept : undefined
}

/**
 * Where a fastener's pieces sit across its joint (Fastener.positionsAcross, decision 0468): one number for every piece or
 * one per piece, each a distance of 0 up to MAX_MM. A list of another length, or with an entry that is none, is dropped
 * whole (reported): which piece an entry is for would be a guess. A bracket or plate has its seat instead and states none.
 */
export function cleanAcross(v: unknown, f: { type: FastenerType; quantity: number }): number[] | undefined {
  if (!Array.isArray(v) || v.length === 0 || (v.length !== 1 && v.length !== f.quantity)) return undefined
  if (fastenerRule(f)?.body || v.some((p) => !isFiniteNum(p) || p < 0 || p > MAX_MM)) return undefined
  return v as number[]
}

function validateCutout(c: unknown): BoardCutout[] {
  if (!isRecord(c) || !isBounded(c.x) || !isBounded(c.z) || !isBounded(c.width) || !isBounded(c.depth)) return []
  const from = (v: unknown): 'min' | 'max' | undefined => (v === 'min' || v === 'max' ? v : undefined)
  // what it is for (spec 07): one line of words, and the room element it frees by its id; else dropped (reported)
  const purpose = cleanName(c.purpose, '')
  const serves = typeof c.roomElementId === 'string' && c.roomElementId ? c.roomElementId : ''
  const refs = { ...(from(c.uFrom) && { uFrom: from(c.uFrom) }), ...(from(c.vFrom) && { vFrom: from(c.vFrom) }),
    ...(purpose && { purpose }), ...(serves && { roomElementId: serves }) }
  // unknown fields stay (a newer version's data), see KNOWN_FIELDS; the known ones are rebuilt
  const { shape: _shape, uFrom: _u, vFrom: _v, purpose: _p, roomElementId: _r, ...rest } = c
  if (c.shape === 'circle') return [{ ...rest, id: str(c.id, crypto.randomUUID()), shape: 'circle', x: c.x, z: c.z, width: c.width, depth: c.width, ...refs }]
  return [{ ...rest, id: str(c.id, crypto.randomUUID()), x: c.x, z: c.z, width: c.width, depth: c.depth, ...refs }]
}

/**
 * A machining step (types MachiningStep): a known kind, an edge E1–E4 and a face; its sizes positive numbers up to
 * MAX_MM, `offset` and `start` 0 or more. What the kind needs and lacks (a groove without a width, a chamfer without
 * a size) drops the entry, reported; a size that does not fit the part is kept and said by every output
 * (utils/machining machiningProblems). Unknown fields stay.
 */
function validateMachining(m: unknown): MachiningStep[] {
  if (!isRecord(m) || !MACHINING_KINDS.includes(m.kind as MachiningKind)) return []
  if (!FACE_EDGES.includes(m.edge as string) || (m.face !== 'min' && m.face !== 'max')) return []
  const kind = m.kind as MachiningKind
  const need = kind === 'groove' ? ['width', 'depth', 'offset'] : kind === 'rebate' ? ['width', 'depth'] : ['size']
  const size = (v: unknown): boolean => isDimension(v)
  const place = (v: unknown): boolean => isFiniteNum(v) && v >= 0 && v <= MAX_MM
  for (const k of need) if (!(k === 'offset' ? place(m[k]) : size(m[k]))) return []
  if (m.length !== undefined && !size(m.length)) return []
  if (m.start !== undefined && !place(m.start)) return []
  const { startFrom: rawFrom, ...rest } = m
  return [{
    ...rest,   // unknown fields stay (a newer version's data), see KNOWN_FIELDS
    id: str(m.id, crypto.randomUUID()),
    kind,
    edge: m.edge as MachiningStep['edge'],
    face: m.face,
    ...(rawFrom === 'min' || rawFrom === 'max' ? { startFrom: rawFrom } : {})
  } as MachiningStep]
}

/**
 * A load placed on the face of a board `width` × `depth`: finite numbers, 0 … MAX_LOAD_KG,
 * a patch with a size, inside the face. Anything else is dropped, not repaired.
 */
function validatePlacedLoad(l: unknown, width: number, depth: number): PlacedLoad[] {
  if (!isRecord(l) || !isBounded(l.x) || !isBounded(l.z) || !isLoadKg(l.kg) || !isDimension(l.w) || !isDimension(l.d)) return []
  const tol = LOAD_EDGE_TOLERANCE_MM
  if (l.x < -tol || l.z < -tol || l.x + l.w > width + tol || l.z + l.d > depth + tol) return []
  return [{ ...l, id: str(l.id, crypto.randomUUID()), x: l.x, z: l.z, kg: l.kg, w: l.w, d: l.d }]   // unknown fields stay
}

/** Custom materials need an id; every other field is typed (names and colour get defaults, structural values none). */
function validateMaterial(m: unknown): Material[] {
  if (!isRecord(m) || typeof m.id !== 'string') return []
  // both names filled, the English one the German one where it has none (utils/texts pairNames)
  const names = pairNames(m.name, m.nameEn, m.id)
  const thickness = Array.isArray(m.defaultThickness) ? m.defaultThickness.filter(isDimension) : []
  const { look: namedLook, ...kept } = m
  const look = cleanLookName(namedLook)
  return [{
    ...kept,
    id: m.id,
    ...names,
    category: MATERIAL_CATEGORIES.includes(m.category as MaterialCategory) ? (m.category as MaterialCategory) : 'panel',
    // the structural values: no stand-ins, an unusable k_mod / k_def dropped (data/materials cleanMaterialValues)
    ...cleanMaterialValues(m),
    defaultThickness: thickness.length ? thickness : [18],
    color: color(m.color, '#C8A882'),
    grain: m.grain === true,
    // the look it names for the realistic view (decision 0371): one line, kept as written; anything else is dropped
    ...(look ? { look } : {})
  }]
}

/** Project.hardwareBridges: usable ranges by hardware id, else nothing (an empty map is dropped). */
function cleanBridgeMap(v: unknown): Record<string, [number, number]> | undefined {
  if (!isRecord(v) || Array.isArray(v)) return undefined
  const out: Record<string, [number, number]> = {}
  for (const [id, r] of Object.entries(v)) {
    const range = cleanBridgesMm(r)
    if (range && id) out[id] = range
  }
  return Object.keys(out).length ? out : undefined
}

function validateHardwareItem(h: unknown): CustomHardwareItem[] {
  if (!isRecord(h) || typeof h.id !== 'string') return []
  const names = pairNames(h.name, h.nameEn, h.id)
  const { bridgesMm: rawBridges, articleNo: _a, nominalLengthMm: _n, loadCapacityKg: _l, accessories: _x, drawerBox: _d, basis: rawBasis, ...rest } = h
  const bridgesMm = cleanBridgesMm(rawBridges)
  // where the item's data come from and how they are known (decision 0364)
  const basis = cleanValueBasis(rawBasis)
  return [{
    ...rest,
    id: h.id,
    ...names,
    category: str(h.category, 'hinges'),
    drillingDiameter: isDimension(h.drillingDiameter) ? h.drillingDiameter : undefined,
    unitPrice: isFiniteNum(h.unitPrice) && h.unitPrice >= 0 ? h.unitPrice : 0,
    manufacturer: cleanName(h.manufacturer, '') || undefined,
    ...(bridgesMm ? { bridgesMm } : {}),
    ...(basis ? { basis } : {}),
    ...cleanHardwareData(h)
  }]
}

/** Largest nominal length (mm) and load capacity (kg) a hardware item may give */
export const MAX_NOMINAL_LENGTH_MM = 10_000
export const MAX_CAPACITY_KG = 10_000
/** Most accessories one hardware item may list */
export const MAX_ACCESSORIES = 50
/** The bounds of each box rule of a runner, mm (DrawerBoxRules); the side thickness must be above 0 */
export const BOX_RULE_BOUNDS: Readonly<Record<keyof DrawerBoxRules, readonly [number, number]>> = Object.freeze({
  sideDeductionMm: [0, 100], lengthDeductionMm: [0, 500], heightDeductionMm: [0, 500],
  bottomRaiseMm: [0, 200], sideThicknessMm: [0, 100], pushGapMm: [0, 50]
})
const HARDWARE_DATA_KEYS = ['articleNo', 'nominalLengthMm', 'loadCapacityKg', 'accessories', 'drawerBox'] as const
export type HardwareData = Pick<CustomHardwareItem, (typeof HARDWARE_DATA_KEYS)[number]>

/**
 * The optional data of a project hardware item, as far as it is usable: an article number is one line, not
 * empty; a nominal length and a load capacity are numbers above 0 (at most MAX_NOMINAL_LENGTH_MM, MAX_CAPACITY_KG);
 * an accessory needs a name (else its article number) and a quantity above 0 up to MAX_QUANTITY, its price is a
 * number ≥ 0 or left out; a box rule is a number within BOX_RULE_BOUNDS. What is not usable is left out (and
 * loading reports it); fields the app does not know are kept on an accessory and on the box rules. The one rule
 * for loading and for the store (addCustomHardware, updateCustomHardware).
 */
export function cleanHardwareData(h: Record<string, unknown>): HardwareData {
  const out: HardwareData = {}
  const articleNo = cleanName(h.articleNo, '')
  if (articleNo) out.articleNo = articleNo
  if (isPositive(h.nominalLengthMm) && h.nominalLengthMm <= MAX_NOMINAL_LENGTH_MM) out.nominalLengthMm = h.nominalLengthMm
  if (isPositive(h.loadCapacityKg) && h.loadCapacityKg <= MAX_CAPACITY_KG) out.loadCapacityKg = h.loadCapacityKg
  if (Array.isArray(h.accessories)) out.accessories = h.accessories.flatMap(cleanAccessory).slice(0, MAX_ACCESSORIES)
  if (isRecord(h.drawerBox) && !Array.isArray(h.drawerBox)) out.drawerBox = cleanBoxRules(h.drawerBox)
  return out
}

/** The keys of cleanHardwareData, for code that has to tell them from the rest of an item */
export const isHardwareDataKey = (k: string): k is (typeof HARDWARE_DATA_KEYS)[number] => (HARDWARE_DATA_KEYS as readonly string[]).includes(k)

function cleanAccessory(a: unknown): HardwareAccessory[] {
  if (!isRecord(a) || !isPositive(a.quantity) || a.quantity > MAX_QUANTITY) return []
  const articleNo = cleanName(a.articleNo, '')
  const name = cleanName(a.name, articleNo)
  if (!name) return []
  const { articleNo: _a, unitPrice: _p, ...rest } = a
  return [{
    ...rest,   // unknown fields stay (a newer version's data), see KNOWN_FIELDS
    name,
    quantity: a.quantity,
    ...(articleNo ? { articleNo } : {}),
    ...(isFiniteNum(a.unitPrice) && a.unitPrice >= 0 ? { unitPrice: a.unitPrice } : {})
  }]
}

function cleanBoxRules(r: Record<string, unknown>): DrawerBoxRules {
  const out: Record<string, unknown> = { ...r }   // unknown fields stay
  for (const [key, [lo, hi]] of Object.entries(BOX_RULE_BOUNDS)) {
    const v = r[key]
    const ok = isFiniteNum(v) && v >= lo && v <= hi && (key !== 'sideThicknessMm' || v > 0)
    if (!ok) delete out[key]
  }
  return out as DrawerBoxRules
}

/** The entry with an id not in `seen` yet (its own, else a new one), which is then taken. */
function unique<T extends { id: string }>(x: T, seen: Set<string>): T {
  const id = seen.has(x.id) ? crypto.randomUUID() : x.id
  seen.add(id)
  return id === x.id ? x : { ...x, id }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isPositive = (v: unknown): v is number => isFiniteNum(v) && v > 0
const isBounded = (v: unknown): v is number => isFiniteNum(v) && Math.abs(v) <= MAX_MM
/** A usable board size in mm: positive and at most MAX_MM. */
export const isDimension = (v: unknown): v is number => isPositive(v) && v <= MAX_MM
const isQuantity = (v: unknown): v is number => isFiniteNum(v) && v >= 0 && v <= MAX_QUANTITY
/** A usable per-board payload in kg: 0 … MAX_LOAD_KG. */
export const isLoadKg = (v: unknown): v is number => isFiniteNum(v) && v >= 0 && v <= MAX_LOAD_KG
const isVec3 = (v: unknown): v is Vec3 => isRecord(v) && ['x', 'y', 'z'].every((k) => isFiniteNum(v[k]))
const isBoundedVec3 = (v: Vec3): boolean => isBounded(v.x) && isBounded(v.y) && isBounded(v.z)
const isHardware = (h: unknown): h is AttachedHardware => isRecord(h) && typeof h.hardwareId === 'string' && isQuantity(h.quantity)
const FACE_EDGES: readonly string[] = ['e1', 'e2', 'e3', 'e4']
/** Largest accepted edge band thickness in mm */
export const MAX_EDGE_BAND_MM = 10
/** The band thickness is a number from above 0 to MAX_EDGE_BAND_MM mm, or it is dropped (and reported). */
const cleanEdgeBanding = (eb: NonNullable<Board['edgeBanding']>): NonNullable<Board['edgeBanding']> => {
  if (eb.thickness === undefined || (isFiniteNum(eb.thickness) && eb.thickness > 0 && eb.thickness <= MAX_EDGE_BAND_MM)) return eb
  const { thickness: _bad, ...rest } = eb
  return rest
}
/** The edge an item sits at (a hinge side) is one of E1–E4, or it is dropped (and the load report says so). */
const cleanAttached = (h: AttachedHardware): AttachedHardware => {
  if (h.edge === undefined || FACE_EDGES.includes(h.edge)) return h
  const { edge: _bad, ...rest } = h
  return rest
}
const str = (v: unknown, fallback: string): string => (typeof v === 'string' && v ? v : fallback)
/** A single-line display name: control characters become one space; empty or non-string → fallback. */
export const cleanName = (v: unknown, fallback: string): string =>
  (typeof v === 'string' && v.replace(CONTROL_CHARS, ' ').trim()) || fallback
const color = (v: unknown, fallback: string): string => (typeof v === 'string' && HEX_COLOR.test(v) ? v : fallback)
const optStr = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)
const optNum = (v: unknown): number | undefined => (isFiniteNum(v) ? v : undefined)
const numberRecord = (v: unknown, keyOk: (k: string) => boolean = () => true): Record<string, number> | undefined =>
  isRecord(v) ? Object.fromEntries(Object.entries(v).filter(([k, n]) => keyOk(k) && isFiniteNum(n))) as Record<string, number> : undefined
