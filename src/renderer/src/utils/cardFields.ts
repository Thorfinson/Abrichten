import type { Assembly, Board, Project } from '../types/furniture'
import { getMaterialById } from '../data/materials'
import { activeAssemblies } from './activeParts'
import { pieceOfPart, pieces } from './pieces'
import { chainSizes, toleranceChains } from './toleranceChains'
import { needsAttention } from './findingStates'
import type { Finding } from './findings'
import { TEXT_LANGS, translationOf } from './texts'

/**
 * The fields of the properties card and when each shows (decision 0251), in one list: a field that is set shows, a
 * field that is not set or at its default waits under "+ N more" in its section, and a field a check asks about
 * shows as if it were set. A field with a condition of its own (an appliance's installation, the loads in statics
 * mode) keeps it. The fold only hides: what a field does, and what the part is, does not change with it.
 *
 * `default` says, for a field that waits when it is at its default, what that default is; `asks` what makes it show
 * although it is not set. components/overlays/FloatingPropertiesCard renders every field through CardField with its
 * id, and tests/unit/card-fields.test.mjs holds the list against the card's sources.
 */

/** Where in the card a field is: a section, the header or the foot */
export type CardSection = 'header' | 'geometry' | 'transform' | 'material' | 'installation' | 'edges' | 'cutouts' | 'machining' | 'endCuts' | 'joints' | 'foot'

/** What the rules read about the selected part: worked out once per card (cardFieldFacts) */
export interface CardFieldFacts {
  board: Board
  /** The front its assembly states itself (decision 0131) */
  assemblyFront: boolean
  /** Its material has a grain (data/materials) */
  materialGrain: boolean
  /** Its role states a finish for every part of the role (decision 0136) */
  roleFinish: boolean
  /** It is the main plate of a piece of several plates: others name it (decision 0223) */
  pieceMain: boolean
  /** One of its sizes lies in the tolerance chain of a key dimension (decision 0226) */
  inChain: boolean
  /** A size measured after machining is recorded for it (Project.measured) */
  measured: boolean
  /** A key dimension names it as the part that takes up a deviation (decision 0153) */
  namedToCompensate: boolean
  /** The fields a finding about it asks for, while the finding needs attention (askedFields) */
  asked: ReadonlySet<CardFieldId>
}

interface CardFieldDef {
  id: string
  section: CardSection
  /** always: shown whatever its value. whenSet: shown when set, or when asked; else under "+ N more".
   *  byCondition: shown by a condition of its own, as before (`condition` says which) */
  shows: 'always' | 'whenSet' | 'byCondition'
  /** whenSet: what its default is, the value at which it waits under "+ N more" */
  default?: string
  /** whenSet: what makes it show although it is at its default */
  asks?: string
  /** byCondition: when it shows */
  condition?: string
}

export const CARD_FIELDS = [
  { id: 'name', section: 'header', shows: 'always' },
  { id: 'sizes', section: 'geometry', shows: 'always' },
  { id: 'position', section: 'transform', shows: 'always' },
  { id: 'rotation', section: 'transform', shows: 'always' },
  { id: 'front', section: 'transform', shows: 'whenSet', default: 'the part states no front: it faces as its assembly does' },
  { id: 'assemblyFront', section: 'transform', shows: 'whenSet', default: 'the assembly states no front: it faces as its parent does (+z at the top)' },
  { id: 'material', section: 'material', shows: 'always' },
  { id: 'grain', section: 'material', shows: 'whenSet', default: 'no grain direction on a material without grain',
    asks: 'a material with grain: without a direction the structural check cannot rate the part, so the field shows' },
  { id: 'thicknessAxis', section: 'material', shows: 'whenSet', default: 'the sheet thickness is the smallest size' },
  // the role decides the finish of the role, "same function, same material" and the colour by role; a part without
  // one is said as not compared there, so its field is in view whether set or not
  { id: 'role', section: 'material', shows: 'always' },
  { id: 'origin', section: 'material', shows: 'whenSet', default: 'not said: made from bought material by its stock form' },
  { id: 'finish', section: 'material', shows: 'whenSet', default: 'no finish of its own (it has its role\'s, or none)' },
  { id: 'roleFinish', section: 'material', shows: 'whenSet', default: 'its role states no finish (only a part with a role has the field)' },
  { id: 'compensation', section: 'material', shows: 'whenSet', default: 'it takes up no tolerance',
    asks: 'a key dimension names it as the part that takes up a deviation, or a finding about its compensation needs attention' },
  { id: 'carries', section: 'material', shows: 'whenSet', default: 'not said: it carries what rests on it',
    asks: 'the statics asks whether this facing really carries' },
  { id: 'pieceOf', section: 'material', shows: 'whenSet', default: 'a part of its own',
    asks: 'it is the main plate of a piece: other plates name it' },
  { id: 'writtenMark', section: 'material', shows: 'whenSet', default: 'nothing is written on the cut piece' },
  { id: 'measured', section: 'material', shows: 'whenSet', default: 'no size measured after machining',
    asks: 'one of its sizes lies in the tolerance chain of a key dimension' },
  { id: 'materialReason', section: 'material', shows: 'whenSet', default: 'no reason given',
    asks: 'a "same function, same material" finding names it and needs attention' },
  { id: 'weight', section: 'material', shows: 'byCondition', condition: 'statics mode (the static overlay on)' },
  { id: 'load', section: 'material', shows: 'byCondition', condition: 'statics mode, a lying part (payloads go on horizontal members)' },
  { id: 'installation', section: 'installation', shows: 'byCondition', condition: 'an appliance, or a part that states installation requirements' },
  { id: 'edgeBanding', section: 'edges', shows: 'always' },
  { id: 'edgeThickness', section: 'edges', shows: 'whenSet', default: 'no band thickness on a part without banded edges',
    asks: 'a banded edge: without a thickness it is cut to the model\'s size, and the cut list says so' },
  { id: 'cutouts', section: 'cutouts', shows: 'always' },
  { id: 'machining', section: 'machining', shows: 'always' },
  // the ends sawn at an angle (decision 0379): a section of its own, closed until opened, like the machining
  { id: 'endCuts', section: 'endCuts', shows: 'always' },
  { id: 'joints', section: 'joints', shows: 'byCondition', condition: 'the part has joints' },
  { id: 'buildingGroup', section: 'foot', shows: 'byCondition', condition: 'the project has more than one building group' }
] as const satisfies readonly CardFieldDef[]

export type CardFieldId = (typeof CARD_FIELDS)[number]['id']

/** Whether a field that waits at its default is set, or asked for, on the selected part */
const SET: Partial<Record<CardFieldId, (f: CardFieldFacts) => boolean>> = {
  front: (f) => f.board.front !== undefined,
  assemblyFront: (f) => f.assemblyFront,
  grain: (f) => f.board.grainDirection !== undefined || f.materialGrain,
  thicknessAxis: (f) => f.board.thicknessAxis !== undefined,
  origin: (f) => f.board.origin !== undefined,
  finish: (f) => f.board.finish !== undefined,
  roleFinish: (f) => f.roleFinish,
  compensation: (f) => f.board.compensation !== undefined || f.namedToCompensate || f.asked.has('compensation'),
  carries: (f) => f.board.carriesNothing !== undefined || f.asked.has('carries'),
  pieceOf: (f) => f.board.pieceOf !== undefined || f.pieceMain,
  writtenMark: (f) => !!f.board.writtenMark,
  measured: (f) => f.measured || f.inChain,
  // text-ok: whether a reason is written, in either language (spec 13): the field or its translation
  materialReason: (f) => !!f.board.materialReason || TEXT_LANGS.some((l) => !!translationOf(f.board, 'materialReason', l)) || f.asked.has('materialReason'),
  edgeThickness: (f) => f.board.edgeBanding?.thickness !== undefined || Object.entries(f.board.edgeBanding ?? {}).some(([k, v]) => k !== 'thickness' && v === true)
}

/** The conditions a field has of its own besides the fold, as the card had them: a field that does not apply is not
 *  counted under "+ N more" either */
const APPLIES: Partial<Record<CardFieldId, (f: CardFieldFacts) => boolean>> = {
  roleFinish: (f) => !!f.board.role
}

/** Whether a field of the rule "whenSet" is set or asked for (always true for the others) */
export function fieldIsSet(id: CardFieldId, f: CardFieldFacts): boolean {
  return SET[id]?.(f) ?? true
}

/** Whether a field waits under "+ N more" when the fold is closed: it is a "whenSet" field that applies to the part
 *  and is neither set nor asked for */
export function fieldWaits(id: CardFieldId, f: CardFieldFacts): boolean {
  const def = CARD_FIELDS.find((d) => d.id === id)
  return def?.shows === 'whenSet' && (APPLIES[id]?.(f) ?? true) && !fieldIsSet(id, f)
}

/** The fields of a section that wait under "+ N more" */
export function waitingFields(section: CardSection, f: CardFieldFacts): CardFieldId[] {
  return CARD_FIELDS.filter((d) => d.section === section && fieldWaits(d.id, f)).map((d) => d.id)
}

/**
 * The fields the findings about a part ask for, while they need attention (utils/findingStates needsAttention): the
 * statics' question whether a facing really carries asks for "carries" (decision 0220), a "same function, same
 * material" finding for the reason (decision 0152), a finding about its compensation for the compensation (0153).
 */
export function askedFields(findings: readonly Finding[] | undefined, boardId: string): Set<CardFieldId> {
  const asked = new Set<CardFieldId>()
  for (const x of findings ?? []) {
    if (!needsAttention(x) || !x.partIds.includes(boardId)) continue
    if (x.key === `statics:facing:${boardId}`) asked.add('carries')
    if (x.kind === 'sameMaterial') asked.add('materialReason')
    if (x.kind === 'compensation') asked.add('compensation')
  }
  return asked
}

/** What the rules read about the selected part (CardFieldFacts), worked out from the project */
export function cardFieldFacts(project: Project, assembly: Pick<Assembly, 'front'>, board: Board, asked: ReadonlySet<CardFieldId>): CardFieldFacts {
  const counting = activeAssemblies(project).flatMap((a) => a.boards)
  const piece = pieceOfPart(pieces(counting).pieces, board.id)
  const chains = project.keyDimensions?.length || counting.some((b) => b.installation?.niche) ? chainSizes(toleranceChains(project)).get(board.id) ?? [] : []
  const measured = project.measured?.[board.id]
  return {
    board,
    assemblyFront: assembly.front !== undefined,
    materialGrain: getMaterialById(board.materialId, project.customMaterials)?.grain ?? false,
    roleFinish: !!(board.role && project.roleFinishes?.[board.role]),
    pieceMain: piece?.main.id === board.id,
    inChain: chains.length > 0,
    measured: !!measured && Object.values(measured).some((v) => v !== undefined),
    namedToCompensate: (project.keyDimensions ?? []).some((k) => k.compensatedBy === board.id),
    asked
  }
}
