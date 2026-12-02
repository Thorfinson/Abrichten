/*
 * What the assistant is told before the conversation (spec 11, parts 2 and 10; decision 0359): the one place the
 * conversation loop takes it from. `stable` is the same for every request while the model and the materials stay: the
 * assistant's rules and how it uses its tools (services/chat.ts assistantRules). A provider that prices an unchanged
 * start lower reuses it. `changing` follows the project, and holds it in outline only:
 *  - the project's name and counts and its assemblies, within OUTLINE_BUDGET;
 *  - what is selected, within SELECTION_BUDGET;
 *  - the list of findings the window shows, within its budget (utils/findingsContext, decision 0236);
 *  - the decisions in force within theirs, and the entries around the selection within theirs (design/designAi.ts,
 *    decision 0193).
 * Everything else the assistant asks its tools for (./tools.ts): no part's size, no statics and no entry in full is
 * sent unasked. Each budget names what it left out; together they hold the whole to CONTEXT_MAX_CHARS, which
 * tests/unit/assistant-context.test.mjs holds for a large invented project.
 *
 * Nothing here reads a store or runs a check: the caller hands everything in, so the unit tests run it in Node.
 */
import type { Project } from '../types/furniture'
import { getMaterialById } from '../data/materials'
import { assemblyCounts, countingJoints } from '../utils/activeParts'
import { saidPair } from '../utils/saidText'
import { assistantRules, type RulesFor } from '../services/chat'
import { withinBudget } from './budget'
import { partTitles, textsLine, toldTexts } from './toldTexts'

/** How much the assemblies' lines of the outline may take, in characters */
export const OUTLINE_BUDGET = 3000
/** How much the lines of the selected parts may take, in characters */
export const SELECTION_BUDGET = 1500
/**
 * The most the assistant is told before a conversation, in characters, rules and project together: about ten thousand
 * tokens, whatever the size of the project. (Before spec 11 part 2 the whole project went with every request: a
 * project file of 400 KB with its entries is about a quarter of a million tokens.)
 */
export const CONTEXT_MAX_CHARS = 40_000
/**
 * The most a conversation's first request holds, in characters as the request is written: what the assistant is told
 * before the conversation, its tools as a provider is told them, and the person's message.
 */
export const REQUEST_START_MAX_CHARS = 64_000

export interface ContextInput {
  project: Project
  /** The window's language: the assistant answers in it and the materials are named in it. Never the project's
   *  `language`, which no longer follows the window (decision 0421) */
  language: 'de' | 'en'
  /** The workspace shown: outside the design workspace the design is read only, and no change can be proposed */
  workspace?: string
  /** The ids of the selected parts */
  selection?: readonly string[]
  /** What the window holds of the entries: none, a file with so many entries, or a file that cannot be used */
  entriesState?: { status: 'none' | 'loaded' | 'unusable'; name: string | null; count: number }
  /** The list of findings as the window shows it, as text (components/findings/useFindingsContext) */
  findings: string
  /** The decisions in force and the entries around the selection, as text (design/designAi.ts; '' without entries) */
  entries: string
  /** What the chosen model can do that the rules have to say; missing: everything */
  model?: RulesFor
}

/** The project in outline, as text: its name and counts, the language its texts are told in, its assemblies within
 *  OUTLINE_BUDGET, and what is selected. Every text a person wrote in the window's language (./toldTexts) */
export function outlineText(input: Pick<ContextInput, 'project' | 'language' | 'workspace' | 'selection' | 'entriesState'>): string {
  const { project, language } = input
  const tx = toldTexts(project, language)
  const workspace = input.workspace ?? 'design'
  const all = project.assemblies.flatMap((a) => a.boards)
  const counting = project.assemblies.filter(assemblyCounts).flatMap((a) => a.boards)
  const entries = input.entriesState
  const room = project.room ? `${project.room.elements.length} ${project.room.elements.length === 1 ? 'element' : 'elements'}` : 'none'
  const head = [
    '## The project in outline (everything else: ask a tool)',
    `project: "${tx('project', project, 'name')}" · unit ${project.displayUnit} · workspace: ${workspace}${workspace === 'design' ? '' : ' (the design is read only here: no change can be proposed)'}`,
    textsLine(project.textLanguage, language),
    `parts: ${counting.length} counting, ${all.length} in all · joints: ${countingJoints(project.assemblies).length} · assembly steps: ${project.assemblySteps?.length ?? 0} · key dimensions: ${project.keyDimensions?.length ?? 0} · room: ${room} · entries: ${!entries || entries.status === 'none' ? 'none' : entries.status === 'unusable' ? 'a file that cannot be used' : `${entries.count} (${entries.name ?? ''})`}`,
    all.length === 0 ? 'The project is empty: it has no part yet.' : `assemblies (${project.assemblies.length}; an unticked one is a variant: it counts in no list, total or check):`
  ]
  const items = project.assemblies.map((a) => `- ${tx('assembly', a, 'name')} [id ${a.id}]: ${a.boards.length} ${a.boards.length === 1 ? 'part' : 'parts'}${assemblyCounts(a) ? '' : ', unticked'}${a.parentId ? `, inside ${a.parentId}` : ''}`)
  const outline = withinBudget(head, items, { what: 'assemblies', narrow: 'Ask find_parts with an assembly_id, or project_outline.', budget: OUTLINE_BUDGET }).text

  // what is selected: the parts the person points at, each with what tells it apart; more than fit are counted
  const title = partTitles(project.assemblies, tx)
  const byId = new Map(project.assemblies.flatMap((a) => a.boards.map((b) => [b.id, { board: b, assembly: a }] as const)))
  const selected = (input.selection ?? []).flatMap((id) => { const hit = byId.get(id); return hit ? [hit] : [] })
  if (!selected.length) return `${outline}\nselected: nothing`
  const lines = selected.map(({ board: b, assembly: a }) => {
    const material = getMaterialById(b.materialId, project.customMaterials)
    return `- ${title(b.id)} [id ${b.id}] · assembly ${tx('assembly', a, 'name')} · ${b.width} × ${b.height} × ${b.depth} mm · ${material ? saidPair(tx, material) : b.materialId}`
  })
  const selection = withinBudget([`selected (${selected.length}; what the person points at):`], lines, { what: 'selected parts', narrow: 'Ask find_parts with their ids.', budget: SELECTION_BUDGET }).text
  return `${outline}\n${selection}`
}

export function assistantContext(input: ContextInput): { stable: string; changing: string } {
  return {
    stable: assistantRules(input.project, input.language, input.model),
    changing: `\n\n${outlineText(input)}\n\n${input.findings}\n${input.entries}`
  }
}
