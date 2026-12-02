import type { Assembly, Lang, Project, RoomElement, RoomValue, Translations } from '../types/furniture'
import { isDesignLocked } from '../store/designLock'
import { randomId } from '../store/idSource'
import type { ActionCall } from '../store/projectActions'
import { statedLanguage } from '../store/textActions'
import { assemblyCounts } from '../utils/activeParts'
import { impactLines, impactReport } from '../utils/impactReport'
import { roomValues } from '../utils/roomModel'
import { saidText } from '../utils/saidText'
import { otherLang, textsOf } from '../utils/texts'
import { pairedByName, variantCopy, withVariantInPlace } from '../utils/variantCopy'
import { countingIds, withCounting } from '../utils/variants'
import { TOOL_BUDGET, withinBudget } from './budget'
import { tryEntries } from './entries'
import { researchNotes } from './proposalNotes'
import { appTextInBoth, checkEffect, effectLines, entryLines, makeDesignProposal, stringsIn, writtenInOf } from './propose'
import { partTitles, toldTexts } from './toldTexts'
import type { AssistantToolResult } from './toolTypes'
import { payloadNow, projectNow, words, type Words } from './window'

/*
 * Build: talk, measurements, options (spec 11 part 7, decision 0366).
 *
 *  - A measurement the person gives becomes a proposal for the place the app has for it: a value of the room with the
 *    status "measured" and the person named as its source (the value it replaces stays in its history, spec 07); a
 *    part's size as measured after machining, the record a key dimension's chain reads (decision 0226); or, where the
 *    model has no place for it, an entry of the kind "measurement" with the person's own words. One place per fact.
 *  - An option is a variant: a copy of an assembly that does not count, with the change made on the copy. The card
 *    says what the checks would say if the variant stood in place of what it copies, so two options are compared by
 *    the checks. compareOptions answers the same for any two sets of assemblies that count.
 *
 * The assistant decides nothing here (decision 0193): each is a proposal the person accepts; choosing a variant is
 * the person's, and a proposal that touches parts a decision in force points at says so (./proposalNotes.ts).
 */

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x !== '') : [])
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const refuse = (text: string): AssistantToolResult => ({ ok: false, text })
const today = (now: Date = new Date()): string => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

// ── Measurements ────────────────────────────────────────────────────────────

/** The values of a room element a measurement may set, by the name the file uses */
export const ROOM_VALUE_FIELDS = ['position.x', 'position.y', 'position.z', 'width', 'height', 'depth', 'keepFree.depth', 'keepFree.margin'] as const
const PART_SIZES = ['width', 'height', 'depth'] as const

/** The element with one of its values replaced; null where the element has no such value */
function withRoomValue(e: RoomElement, field: string, value: RoomValue): RoomElement | null {
  if (field.startsWith('position.')) {
    const axis = field.slice('position.'.length) as 'x' | 'y' | 'z'
    return { ...e, position: { ...e.position, [axis]: value } }
  }
  if (field === 'width' || field === 'height' || field === 'depth') return { ...e, [field]: value }
  if (field === 'keepFree.depth' && e.keepFree) return { ...e, keepFree: { ...e.keepFree, depth: value } }
  if (field === 'keepFree.margin' && e.keepFree) return { ...e, keepFree: { ...e.keepFree, margin: value } }
  return null
}

/**
 * Proposes a measurement the person gave, for the place the app has for it. `room`: a value of a room element, set to
 * the number with the status "measured" and the person as its source. `part`: a size of a part as measured after
 * machining. Neither: an entry of the kind "measurement" with the person's wording. Accepted like any other proposal.
 */
// design-lock-ok: builds the actions of a proposal; the proposal is made and accepted in ./propose, which reads the lock
export async function proposeMeasurement(input: unknown): Promise<AssistantToolResult> {
  const w = words()
  const q = isObj(input) ? input : {}
  const wording = text(q.wording)
  if (!wording) return refuse('The person\'s own words are needed ("wording"): a measurement is recorded as the person gave it.')
  const mm = num(q.mm)
  // where it is from, in the app's words of a language; the person's wording inside it as said (a quote)
  const sourceIn = (lng: Lang): string => w.t('measurement.source', { date: today(), wording, lng })
  if (isObj(q.room) && isObj(q.part)) return refuse('A measurement has one place: name "room" or "part", not both.')

  if (isObj(q.room)) {
    if (mm === undefined) return refuse('room: "mm" is needed, the measured value in millimetres.')
    const project = projectNow()
    const tx = toldTexts(project, w.lang)
    const element = project.room?.elements.find((e) => e.id === (q.room as Record<string, unknown>).element_id)
    if (!element) return refuse(`room: no room element ${String((q.room as Record<string, unknown>).element_id)}. The room tool lists the elements with their ids.`)
    const elementName = saidText(tx, 'roomElement', element, 'name')
    const field = text((q.room as Record<string, unknown>).value)
    const old = roomValues(element).find((v) => v.field === field)?.value
    const at = (q.room as Record<string, unknown>).at
    // the value's source in the language the element's texts are written in, and in the other beside it (spec 13)
    const source = appTextInBoth(project, element, { roomElement: element.id }, `${field}.source`, sourceIn, w)
    const value: RoomValue = { value: mm, status: 'measured', source: source.text, ...(at === 'min' || at === 'middle' || at === 'max' ? { at } : old?.at ? { at: old.at } : {}) }
    const next = (ROOM_VALUE_FIELDS as readonly string[]).includes(field) ? withRoomValue(element, field, value) : null
    if (!next) return refuse(`room: ${elementName} has no value "${field}". Its values: ${roomValues(element).map((v) => v.field).filter((f) => (ROOM_VALUE_FIELDS as readonly string[]).includes(f)).join(', ')}.`)
    const title = text(q.title) || w.t('measurement.roomTitle', { element: elementName })
    return makeDesignProposal({ title, actions: [{ action: 'setRoomElement', args: [next] }, ...source.actions] }, { notes: [w.t('measurement.roomNote', { wording })], given: new Set() })
  }

  if (isObj(q.part)) {
    if (mm === undefined || mm <= 0) return refuse('part: "mm" is needed, the measured size in millimetres.')
    const project = projectNow()
    const id = (q.part as Record<string, unknown>).part_id
    const board = project.assemblies.flatMap((a) => a.boards).find((b) => b.id === id)
    if (!board) return refuse(`part: not a part of the project: ${String(id)}`)
    const size = (q.part as Record<string, unknown>).size
    if (!(PART_SIZES as readonly unknown[]).includes(size)) return refuse('part: "size" is width, height or depth, the name of the size in the model (part_details gives them).')
    const title = text(q.title) || w.t('measurement.partTitle', { part: partTitles(project.assemblies, toldTexts(project, w.lang))(board.id) })
    return makeDesignProposal({ title, actions: [{ action: 'setMeasured', args: [board.id, { ...(project.measured?.[board.id] ?? {}), [size as string]: mm }] }] },
      { notes: [w.t('measurement.partNote', { wording })] })
  }

  // no place in the model: an entry, with the person's words and the person as its source
  const statement = text(q.statement) || wording
  const partIds = strings(q.part_ids)
  const entry = {
    kind: 'measurement', statement, wording, known: 'measured', date: today(),
    provenance: { source: w.t('measurement.entrySource'), sourceKind: 'site' },
    ...(partIds.length ? { links: [...new Set(partIds)].map((id) => ({ kind: 'part', id })) } : {})
  }
  const title = text(q.title) || w.t('measurement.entryTitle')
  const tried = tryEntries(title, [{ action: 'addEntry', args: [entry] }], w, { notes: researchNotes(w) })
  if ('refused' in tried) return refuse(`${w.t('proposal.refusedEntries')}\n${tried.refused}`)
  const p = tried.proposal
  return {
    ok: true, proposalId: p.id,
    text: [
      `proposal ${p.id} ("${title}") is made and NOT written: the person accepts or discards it at the card over the canvas. Accepted, the entry is proposed, by an AI, and reads "${w.t('design.door.assistant')}" until the person confirms it in the entries panel.`,
      'The model has no place for this value, so it is an entry of the kind "measurement" with the person\'s own words; it sets no value of the model and no check reads it.',
      ...entryLines(p), ...(p.notes ?? [])
    ].join('\n')
  }
}

// ── Options as variants ─────────────────────────────────────────────────────

/** The fields of an action's objects that hold the id of a part: only there, and where an argument is an id itself, is a text read as one */
const ID_FIELDS = new Set(['boardA', 'boardB', 'boardId', 'boardIds', 'pieceOf', 'joinWith'])

/**
 * An action written for the original, read for the copy: an argument that is an id of the original (the assembly, a
 * part, a cut-out, a joint), a list of such ids, and a field of an object that holds a part's id are replaced by the
 * copy's. Any other text stays as it is — a name that happens to read like an id is no id.
 */
function remapped(call: unknown, ids: ReadonlyMap<string, string>): unknown {
  if (!isObj(call) || !Array.isArray(call.args)) return call
  const id = (v: unknown): unknown => (typeof v === 'string' ? ids.get(v) ?? v : v)
  const within = (v: unknown, isId: boolean): unknown => {
    if (typeof v === 'string') return isId ? id(v) : v
    if (Array.isArray(v)) return v.map((x) => within(x, isId))
    if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, within(x, ID_FIELDS.has(k))]))
    return v
  }
  return { ...call, args: call.args.map((arg) => (typeof arg === 'string' || (Array.isArray(arg) && arg.every((x) => typeof x === 'string')) ? within(arg, true) : within(arg, false))) }
}

/**
 * Proposes an option as a variant: a copy of the assembly `assembly_id` under the name given, with `changes` made on
 * the copy — written with the ids of the original, which the copy's parts take the place of — and the copy unticked,
 * so it counts in no list and no check. The effect shown is the comparison: what the checks would say if the variant
 * stood in place of the original, each copy read as the part it copies. Accepted, the variant is in the model and
 * nothing that counts has changed.
 */
export async function proposeVariant(input: unknown): Promise<AssistantToolResult> {
  const w = words()
  if (isDesignLocked()) return makeDesignProposal({ title: '', actions: [] })
  const q = isObj(input) ? input : {}
  const project = projectNow()
  const original = project.assemblies.find((a) => a.id === q.assembly_id)
  if (!original) return refuse(`Not an assembly of the project: ${String(q.assembly_id)}. project_outline lists the assemblies with their ids.`)
  // the original as the assistant is told it; the variant's name in the language the proposal writes in (spec 13)
  const told = saidText(toldTexts(project, w.lang), 'assembly', original, 'name')
  if (!assemblyCounts(original)) return refuse(`${told} does not count (it is unticked: a variant itself). Copy the assembly that counts, or propose the change on this one with propose_changes.`)
  if (project.assemblies.some((a) => a.parentId === original.id)) return refuse(`${told} has sub-assemblies, which a variant does not copy. Name the sub-assembly that holds the parts to change.`)
  if (!original.boards.length) return refuse(`${told} has no parts.`)
  if (!Array.isArray(q.changes) || !q.changes.length) return refuse('The variant needs its changes: a non-empty list of actions, written with the ids of the original.')
  const writtenIn = writtenInOf(q, w)
  const named = variantNames(project, original, text(q.name), writtenIn, w)
  if (project.assemblies.some((a) => textsOf(project, writtenIn)('assembly', a, 'name') === named.name)) return refuse(`An assembly is called "${named.name}" already: give the variant a name of its own.`)
  const name = named.name

  // the copy: every part, cut-out and joint of the assembly under a new id; a joint to a part outside keeps that end
  const mark = `v${randomId().replace(/[^A-Za-z0-9]/g, '').slice(0, 4)}`
  const copy = variantCopy(original, mark, randomId)
  const { id: variantId, ids } = copy
  // the copies' texts are the originals', in the language those are written in, whatever the proposal writes in
  const boards = copy.boards.map((b) => keptLanguage(b, project, writtenIn)), joints = copy.joints.map((j) => keptLanguage(j, project, writtenIn))
  const changes = (q.changes as unknown[]).map((c) => remapped(c, ids)) as ActionCall[]
  const actions: ActionCall[] = [
    { action: 'addAssemblyWithBoards', id: variantId, args: [name, boards] },
    // its name in the other language too: the app's word "variant" in both (the owner's word, spec 13)
    ...(named.other ? [{ action: 'setTexts', args: [{ assembly: variantId }, named.other.lang, { name: named.other.name }] }] : []),
    ...(joints.length ? [{ action: 'addJoints', args: [joints] }] : []),
    ...changes,
    // the copy does not count: exactly the assemblies that counted before still do
    { action: 'setCountingAssemblies', args: [countingIds(project)] }
  ]
  const title = text(q.title) || w.t('variant.title', { name })
  const out = await makeDesignProposal({ title, actions, written_in: writtenIn }, {
    compared: (after) => withVariantInPlace(after, original.id, variantId, ids),
    notes: [w.t('variant.note', { variant: name, original: told })],
    // the texts the model gave: its changes and the name it chose
    given: stringsIn([q.changes, q.name])
  })
  if (!out.ok) return out
  return {
    ...out,
    text: [
      `variant "${name}" [id ${variantId}]: a copy of ${told} [id ${original.id}] that does not count, with the changes made on the copy. The copies' ids are the originals' with "${mark}-" before them.`,
      `The effect below is the comparison, not what accepting does: what the checks would say if the variant stood in place of ${told} — each copy read as the part it copies, so a finding that "would go" is one the original has and the variant has not. Accepting adds the variant and changes nothing that counts; choosing it is the person's (the tick in the list of assemblies).`,
      out.text
    ].join('\n')
  }
}

/**
 * A variant's name: the one the model gave, in the language the proposal writes in; else the app's word "variant" with
 * the original's name, in that language and — where the project states the language of its texts — in the other beside
 * it (the app's words in both languages, spec 13).
 */
function variantNames(project: Project, original: Assembly, given: string, lang: Lang, w: Words): { name: string; other?: { lang: Lang; name: string } } {
  const nameIn = (l: Lang): string => textsOf(project, l)('assembly', original, 'name')
  if (given) return { name: given }
  const name = w.t('variant.name', { name: nameIn(lang), lng: lang })
  if (!statedLanguage(project)) return { name }
  const other = otherLang(lang)
  return { name, other: { lang: other, name: w.t('variant.name', { name: nameIn(other), lng: other }) } }
}

/**
 * A copied part or joint keeps the language its texts are written in. The store takes an object made in a run that
 * writes in another language than the project's texts as written in that language (store/textActions madeIn) — right for
 * what the run writes, wrong for a copy, whose texts are the original's: so a copy without translations of its own says
 * its language. Where the project states none, or the run writes in the project's, nothing is added.
 */
function keptLanguage<T extends { translations?: Translations }>(o: T, project: Project, writtenIn: Lang): T {
  const tl = statedLanguage(project)
  if (!tl || writtenIn === tl || o.translations !== undefined) return o
  return { ...o, translations: { base: tl } }
}

/**
 * Two options compared by what the checks say: the model with the assemblies of option A counting (as it is, where
 * none are named) against the model with those of option B counting. Where one assembly is exchanged for one other,
 * the second is read in place of the first, part by part of the same name, so only what differs is said.
 * Read only: nothing is changed and nothing is chosen.
 */
export async function compareOptions(input: unknown): Promise<{ ok: boolean; text: string; data?: unknown }> {
  const w = words()
  const q = isObj(input) ? input : {}
  const project = projectNow()
  const known = new Set(project.assemblies.map((a) => a.id))
  const now = countingIds(project)
  const a = strings(q.counting_a).length ? strings(q.counting_a) : now
  const b = strings(q.counting)
  if (!b.length) return refuse('Name the assemblies that count in the option to compare ("counting"). project_outline lists the assemblies with their ids; an unticked one is a variant.')
  const unknown = [...a, ...b].filter((id) => !known.has(id))
  if (unknown.length) return refuse(`Not assemblies of the project: ${[...new Set(unknown)].join(', ')}`)
  // an assembly by its name as the assistant is told it (./toldTexts)
  const tx = toldTexts(project, w.lang)
  const name = (id: string): string => { const held = project.assemblies.find((x) => x.id === id); return held ? saidText(tx, 'assembly', held, 'name') : id }
  const left = withCounting(project, a)
  // one assembly exchanged for one other: what names a part of the first is read on the part of the same name in the second
  const out = a.filter((id) => !b.includes(id)), come = b.filter((id) => !a.includes(id))
  let right = withCounting(project, b)
  let read = ''
  if (out.length === 1 && come.length === 1) {
    const pairs = pairedByName(project.assemblies.find((x) => x.id === out[0])!, project.assemblies.find((x) => x.id === come[0])!)
    right = withVariantInPlace(left, out[0], come[0], pairs)
    read = `${name(come[0])} is read in place of ${name(out[0])}: a part of ${name(come[0])} is compared with the part of the same name in ${name(out[0])}, and key dimensions and steps that name that part are read on it (${pairs.size} of ${project.assemblies.find((x) => x.id === out[0])!.boards.length} parts have one; a part without one is new or gone).`
  } else if (out.length || come.length) {
    read = 'More than one assembly is exchanged: the parts are compared by their ids, so every finding about a part of an exchanged assembly reads as gone or new, and a key dimension that names a part which no longer counts is not checked.'
  }
  let effect
  try {
    effect = await checkEffect(left, right, w)
  } catch (err) {
    return refuse(`The comparison was not worked out (${err instanceof Error ? err.message : String(err)}). This is not "no difference".`)
  }
  const head = [
    `option A: ${a.map(name).join(', ')}${a === now ? ' (the model as it is)' : ''}`,
    `option B: ${b.map(name).join(', ')}`,
    ...(read ? [read] : []),
    'what the checks say of B against A (a finding that "would go" is one A has and B has not):'
  ]
  const lines = effectLines(effect, w).slice(1)
  if (q.full !== true) return { ok: true, data: { a, b, effect }, text: [...head, ...lines, 'Ask with "full": true for every workshop output compared as well (costly).'].join('\n') }
  const report = impactReport(left, right, w.t, w.lang, { payloadKg: payloadNow() })
  return {
    ok: true, data: { a, b, effect, report },
    text: withinBudget([...head, ...lines, 'every output and check, A against B:'], impactLines(report, w.t), { what: 'lines', narrow: 'Compare fewer assemblies, or open "Compare variants" in the window.', budget: TOOL_BUDGET * 2 }).text
  }
}
