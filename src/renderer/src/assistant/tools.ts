import type { AssistantTool, AssistantToolResult } from './toolTypes'
import type { ModelInfo } from '../../../shared/assistant/seam'

/*
 * The tools the assistant has (spec 11, parts 2 to 4 and 6): the app's own door, as a script has it. A reading tool
 * answers through the app's readers, in the app's words and marks, within a stated budget that names what it left out;
 * a proposing tool makes a proposal the person accepts or discards, and never changes the model. No tool decides,
 * confirms, accepts a finding, releases or saves: a call that tries is refused in the sentence a script is given.
 * A tool that needs something of the model (a picture needs a model that reads images) is handed only to a model
 * that can (toolsFor); what is missing is said in the assistant's rules (services/chat.ts assistantRules).
 *
 * This file is the list alone — names, descriptions and schemas — so the conversation can be told the tools without
 * loading what they run: each tool loads its reader when it is first called (./readings, ./propose).
 */

const readings = (): Promise<typeof import('./readings')> => import('./readings')
const propose = (): Promise<typeof import('./propose')> => import('./propose')

type Schema = Record<string, unknown>
const object = (properties: Schema, required: string[] = []): Schema => ({ type: 'object', properties, required, additionalProperties: false })
const NONE = object({})
const AXES = object({ x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } })
const IDS = { type: 'array', items: { type: 'string' } }

/** A reading tool: its reader is the one of its name (./readings READERS), loaded when the tool is first called */
const read = (name: string, description: string, inputSchema: Schema): AssistantTool => ({
  name, description, inputSchema, kind: 'read',
  run: async (input): Promise<AssistantToolResult> => { const { ok, text } = await (await readings()).READERS[name](input); return { ok, text } }
})

// design-lock-ok: the descriptions below only name actions; a proposal is made and accepted in ./propose, which reads the lock
const ACTIONS_NOTE = 'Each action is { "action": name, "args": [...] } with the arguments the app\'s store action takes; call actions_reference for the names and argument kinds. Ids are the ones the reading tools give in square brackets. A new part, joint, key dimension or room element may name its own "id" (1 to 64 letters, digits, - or _) in the object given, so that a later action of the same proposal can use it.'

const TOOLS: AssistantTool[] = [
  read('project_outline',
    'The project in outline: its assemblies with their ids and part counts (an unticked assembly is a variant and counts in no list or check), the totals, and what each light of the status row counts — findings, statics, collisions, joints, key dimensions, room, entries. Start here; ask the other tools for detail.',
    NONE),
  read('find_parts',
    'Parts with their id, label and name, assembly, role, size, material, position and the box around them (mm, room axes: x right, y up, z to the front). Filter by ids, by a word in the name, by assembly_id, and spatially: in a region (min/max per axis; "inside": wholly in it), at a plane ("at": {"y": 720}), at one plane and not another ("not_at"). Without "all" only the parts that count are searched.',
    object({ ids: IDS, name: { type: 'string' }, assembly_id: { type: 'string' }, region: object({ min: AXES, max: AXES }), inside: { type: 'boolean' }, at: AXES, not_at: AXES, all: { type: 'boolean' } })),
  read('part_details',
    'Up to five parts in full: every field the project file holds of each (cut-outs, hardware, loads, installation requirements, formulas …), its joints, and the key dimensions that name it.',
    object({ ids: IDS }, ['ids'])),
  read('statics',
    'The structural check as the window shows it (its payload per shelf): the answer, the counts, the "problems only" list, and per part a verdict — ok, look, or unknown — with the reasons. Read a part by its verdict, never by its status alone: a part rated ok whose numbers are unsure is unknown. Without arguments: the parts that are not ok. A planning aid, not a certificate.',
    object({ verdict: { type: 'string', enum: ['ok', 'look', 'unknown'] }, part_ids: IDS, all: { type: 'boolean' } })),
  read('findings',
    'The one list of what every check found, in each check\'s own words, with where the person stands with each finding (open, seen, accepted by an entry) and the finding\'s key in braces. It names the checks that were not worked out: those are not "nothing found". Filter by severity (critical, warning, unknown, notChecked, info), kind, part_id or state.',
    object({ severity: IDS, kind: IDS, part_id: { type: 'string' }, state: { type: 'string', enum: ['open', 'seen', 'accepted'] }, include_info: { type: 'boolean' } })),
  read('key_dimensions',
    'The key dimensions: what each measures between two faces of parts, its limits, the size in the model and whether it holds (within its limits, out, to mark, not checked).',
    NONE),
  read('room',
    'The room the piece stands in: every element with each of its values and how that value is known (measured, estimated, open …), and what the room check finds. An open value is no value.',
    NONE),
  read('appliance_installation',
    'An appliance\'s installation check against the parts around it: its niche sizes, free gaps, connection zones and fixing sides, each met, not met or not known. The requirements are the maker\'s, entered per project. Without part_id: every appliance that states requirements.',
    object({ part_id: { type: 'string' } })),
  read('entries',
    'The entries beside the project — decisions, requirements, questions, findings, measurements, sources: always the decisions in force, then the entries around the parts named (part_ids), or about a topic, or without a question those that are open or not OK yet; each with why it is shown and what it points at. A suggestion that goes against a decision in force must say so and name the entry; only the person supersedes one.',
    object({ part_ids: IDS, topic: { type: 'string' } })),
  read('proposal_impact',
    'What a proposal that waits would move, before it is accepted: the impact report between the model as it is and as proposed — the design, every workshop output (cut list, sheets, order list, DXF, drillings, assembly) and every check. Costly: ask it when the effect on the outputs matters. Without proposal_id: the newest proposal of a change.',
    object({ proposal_id: { type: 'string' } })),
  {
    name: 'explain_finding', kind: 'read',
    description: 'Explains one finding of the list, by its key (the text in braces the findings tool gives), or what the checks say about one part (part_id): the check\'s own sentence, what the check looks at, the numbers it used, the parts involved, and what would clear it. Read-only: it runs no check and changes nothing. Offer a fix as a proposal afterwards (propose_changes): its answer says whether the finding would go.',
    inputSchema: object({ key: { type: 'string' }, part_id: { type: 'string' } }),
    run: async (input) => (await import('./explain')).explainFinding(input)
  },
  {
    name: 'view_picture', kind: 'read', needs: 'images',
    description: 'A picture of the model as it is, for you to look at; the person sees every picture you are given. view: "front", "side", "top" or "3d" with a camera placed to show the whole model, or the parts named in part_ids; "current" (the default): what the person is looking at, with the window\'s camera. The picture has the states the working view shows (the statics\' colours while they are on, a collision\'s mark, the selection, a proposal\'s preview); the answer says which. look: "realistic" gives the realistic still instead, only while the person has that look on: a view only, without any state. A picture is a look, never a check.',
    inputSchema: object({ view: { type: 'string', enum: ['front', 'side', 'top', '3d', 'current'] }, part_ids: IDS, look: { type: 'string', enum: ['working', 'realistic'] } }),
    run: async (input) => (await import('./see')).viewPicture(input)
  },
  {
    name: 'actions_reference', kind: 'read',
    description: 'The actions a proposal may hold: for the design (propose_changes) and for the entries (propose_entries), each with the kinds of its arguments, and what only a person may do.',
    inputSchema: object({ about: { type: 'string', enum: ['design', 'entries'] } }),
    run: async (input) => (await import('./reference')).actionsReference(input)
  },
  {
    name: 'propose_changes', kind: 'propose',
    description: `Proposes a change to the design as a list of actions. Nothing is changed: the actions are tried on a copy, and the person sees the proposal — what would change, in the 3D view and as a list, and its effect on the checks — and accepts or discards it. ${ACTIONS_NOTE} Refused where the design is read only (the assembly and the manufacturing workspace), and for what only a person may do: releasing, accepting a finding.`,
    inputSchema: object({
      title: { type: 'string', description: 'One line that says what the change is for, shown to the person' },
      actions: { type: 'array', minItems: 1, items: object({ action: { type: 'string' }, args: { type: 'array' }, id: { type: 'string' }, ids: IDS }, ['action']) }
    }, ['title', 'actions']),
    run: async (input) => (await propose()).proposeChanges(input)
  },
  {
    name: 'propose_entries', kind: 'propose',
    description: 'Proposes entries of the design module as a list of the module\'s actions (addEntry, updateEntry, link, unlink, relate, unrelate, markToCheck, addBundle). Nothing is written: the person accepts or discards the proposal. An entry the assistant writes is proposed, by an AI, and reads "not confirmed" until the person confirms it; it sets no status, supersedes nothing, confirms nothing and accepts no finding. An entry points at parts by id ({ "kind": "part", "id": … }) and copies no values.',
    inputSchema: object({
      title: { type: 'string', description: 'One line that says what the entries are for, shown to the person' },
      actions: { type: 'array', minItems: 1, items: object({ action: { type: 'string' }, args: { type: 'array' } }, ['action']) }
    }, ['title', 'actions']),
    run: async (input) => (await propose()).proposeEntries(input)
  }
]

/**
 * The tools the assistant has, in the order a provider is told them (spec 11, parts 2 to 4 and 6): the reading tools,
 * then the two that propose.
 */
export function assistantTools(): AssistantTool[] {
  return TOOLS
}

/**
 * The tools a model is handed: all of them, but for those that need what the model cannot do. A model that cannot
 * read images gets no tool for a picture; one whose provider does not say gets it (unknown is tried, and a provider
 * that refuses the picture says so).
 */
export function toolsFor(model: Pick<ModelInfo, 'abilities'> | null | undefined): AssistantTool[] {
  return TOOLS.filter((tool) => !tool.needs || model?.abilities[tool.needs] !== false)
}
