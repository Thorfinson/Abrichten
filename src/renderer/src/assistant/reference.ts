import { PROJECT_ACTIONS, type ArgKind } from '../store/projectActions'
import { BOARD_ROLES } from '../types/furniture'
import type { AssistantToolResult } from './toolTypes'

/*
 * The actions a proposal may hold, as text for the assistant: read off the one list a script has too
 * (store/projectActions.ts PROJECT_ACTIONS), so a new action of the store is named here without a second list. The
 * actions on entries are the design module's (design/designModel DESIGN_ACTIONS), named in the proposing tool's own
 * words (./entries is the one place of the assistant that reads the module).
 */

const kindText = (k: ArgKind): string => (typeof k === 'string' ? k : (k as readonly unknown[]).map((v) => JSON.stringify(v)).join(' | '))

// design-lock-ok: names actions for the assistant to read; a proposal is made and accepted in ./propose, which reads the lock
const DESIGN_HINTS = [
  'Kinds: asm an assembly\'s id · board a part\'s id of that assembly · id any id · str a text · num a number · obj an object · objs a list of objects · ids a list of ids · vec {x, y, z} in mm · range [from, to]; "?" optional, "|null" null allowed.',
  'A part (addBoard, addBoardsBatch, addAssemblyWithBoards): { name, width, height, depth, position: {x, y, z}, rotation?: {x, y, z} in degrees, materialId, role?, grainDirection?: "width" | "height" | "depth", id? } — sizes and positions in mm; x to the right, y up, z to the front; a part\'s position is its corner at the smallest x, y, z while it is not turned (find_parts gives the box around a turned part). updateBoard takes the fields to change.',
  `Roles: ${BOARD_ROLES.join(', ')}. Material ids are those of the parts already in the project (find_parts shows them in square brackets).`,
  'A part\'s ends sawn at an angle (updateBoard with { endCuts }): a list with at most one statement per end, { end: "min" | "max", across: "width" | "thickness", cuts: [{ angle, long: "min" | "max" }], ridge? }, in the part\'s own terms, so it stays when the part is moved or turned. Its length is the longer side of its face and "min" the end at the start of that size\'s own axis; across "width" is the shorter side of the face (the cut list\'s width, not the field width), across "thickness" the thickness. angle: degrees from the square end, above 0 and at most 89. long: the side whose edge or face keeps the long point; the end is set back by tan(angle) per mm toward the other side. Two cuts meet in a ridge: they need different long sides and "ridge", its distance in mm from the "min" side. The part keeps its sizes: its length is the length over the long points. A statement that does not read, a ridge outside the section, or cuts that leave nothing of the part refuse the proposal; { endCuts: null } makes both ends square. Only the 3D view, the collision check, the cut list, the drawings and the DXF follow a cut; the statics, joints and drillings read the part as its box.',
  'A new assembly, step, duplicate, split piece or notch names its id on the action: { "action": "addAssembly", "id": "regal", "args": ["Regal"] }.',
  'A variant is an assembly that does not count: add it, then setCountingAssemblies with the ids that count. propose_variant copies an assembly as one and compares it with the original by the checks.',
  'An appliance\'s installation requirements, a part\'s weight (weightKg) and a hardware item of the project\'s own that a proposal makes or changes are marked estimated, whichever action sets them: the checks that use them say so until the person confirms them in the window. propose_values fills them in from a source and names it.',
  'Texts in German and English (spec 13): setTexts(target, lang, { path: text | null | { "same": true } }, { of?: { path: hash } }) writes texts of one object in a language — target { "board": id } | { "assembly": id } | { "joint": id } | { "step": id } | { "roomElement": id } | { "keyDimension": id } | { "hardware": id } | { "project": true }; a path as part_details lists it ("name", "finish.note", "cutouts[id:c1].purpose", "installation.gaps[0].note"). In the language the object\'s texts are written in it writes its text, in the other its translation beside it; { "same": true }: it reads the same in both. setTextBase(target, lang) says an object\'s texts are written in the other language than the project\'s; setTextLanguage(lang) states the language of the project\'s texts, while no translation reads by it. A text of an object that is there is never written by updateBoard, renameAssembly and the like in the language its texts are not written in: such a proposal is refused. What you write in the other language reads "not read by a person" until the person confirms it in the window.',
  'Only a person: releasing for cutting or taking a release back (setReleased), recording a printed plan set (recordPlanSet), a note that accepts a finding (setFindingNote), confirming the assembly order (setAssemblyOrderState with "confirmed"), confirming an estimated value (confirmEstimated), confirming that a text says the same in both languages (confirmTexts). Accepting texts on a person\'s word (acceptByWord) is a script\'s, with the person\'s own words, never the assistant\'s. A call that tries is refused.',
  'A proposal that changes the order of the steps of a plan a person confirmed makes that order a suggestion again; the proposal says so.',
  'Each action must change something, and the actions together too; an action the store refuses (a size out of range, a name that is taken) refuses the whole proposal.'
]

const ENTRY_LINES = [
  'Actions on entries (propose_entries), each { "action": name, "args": [...] }:',
  '- addEntry(obj): { kind: "decision" | "requirement" | "question" | "finding" | "measurement" | "source", statement, reason?, wording?, date?: "YYYY-MM-DD", known?: "measured" | "readOff" | "computed" | "assumed" | "decided" | "open", variants?: [{ text, rejected?, reason? }], provenance?: { source?, sourceKind?: "model" | "decisionLog" | "review" | "expert" | "manufacturer" | "site" | "other", version?, by? }, links?: [{ kind: "part" | "joint" | "cutout" | "roomElement" | "step" | "finding", id, field? }], relations?: [{ kind: "concerns" | "reads" | "dependsOn" | "raises", to }], check?, groups? } — returns the new entry\'s id (E…). Its status is "proposed": the assistant gives none.',
  '- A criterion the app then checks by rule (check): { kind: "dimension", field: "width" | "height" | "depth" | "thickness", min?, max? } · { kind: "jointType", type } · { kind: "machining", machining, face?, edge? } · { kind: "role", role } · { kind: "stands" }.',
  '- updateEntry(entry, obj): statement, reason, wording, date, known, variants, provenance, check, groups; null removes a field.',
  '- link(entry, obj) · unlink(entry, kind, id) · relate(entry, kind, entry) · unrelate(entry, kind, entry).',
  '- attach(entry, obj) · detach(entry, hash): names a file the entry rests on, { hash, type, name? }, or takes it off. The file must be among the project\'s attachments already: only the person adds a file.',
  '- markToCheck(entry, str): marks any entry to be looked at again, with the reason.',
  '- addBundle(obj): { title, entries: [ids] }.',
  '- translateEntry(entry | { bundle: id }, lang, { path: text | null | { "same": true } }, { of?: { path: hash } }?): an entry\'s texts in the other language than they are written in — "statement", "reason", "toCheck", "variants[0].text", "history[1].reason", a quote\'s translation ("wording", "web.passage"; the quote stays as said) — also of a decided entry; it never changes what the entry says. The entries tool with with_texts gives each text in both languages. setEntryBase(entry | { bundle: id }, lang): a proposed entry\'s texts are written in the other language than the project\'s.',
  'A new entry is written in the language of this window. What an entry says in the other language than it is written in is written with translateEntry, never with updateEntry (refused).',
  'An entry points by id and copies no values: what it shows of the model is read from the model. A link to a finding uses the finding\'s key (the findings tool gives it in braces).',
  'A result of research is kept with propose_source, not here: it writes the entry\'s "web" (address, title, day read, passage) from what this conversation read, which addEntry and updateEntry do not take from you. A measurement the person gave is kept with propose_measurement.',
  'Only a person: a status (decided, in the model), superseding a decision, "checked against the model" (confirm), confirming an entry in the window, confirming a translation (confirmTranslation), releasing a bundle. The assistant changes, points and relates an entry, and names a file on it, only while it is proposed; it translates any entry. A call that tries is refused.'
]

/** The names and argument kinds of the actions a proposal may hold */
export function actionsReference(input: unknown): AssistantToolResult {
  const about = typeof input === 'object' && input !== null ? (input as { about?: unknown }).about : undefined
  const design = [
    'Actions on the design (propose_changes), each { "action": name, "args": [...] }:',
    ...Object.entries(PROJECT_ACTIONS).map(([name, kinds]) => `- ${name}(${kinds.map(kindText).join(', ')})`),
    ...DESIGN_HINTS
  ]
  const lines = about === 'design' ? design : about === 'entries' ? ENTRY_LINES : [...design, '', ...ENTRY_LINES]
  return { ok: true, text: lines.join('\n') }
}
