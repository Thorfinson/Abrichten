import type { Source } from '../../../shared/assistant/seam'
import type { ApplianceInstallation, Board } from '../types/furniture'
import { PART_FACES } from '../types/furniture'
import { useUIStore } from '../store/useUIStore'
import { HARDWARE_CATEGORIES } from '../data/hardware'
import type { Lang } from '../types/furniture'
import { withinBudget } from './budget'
import { canAttach, dryRunEntries, isSourceAddress, tryEntries } from './entries'
import type { ProposalFile } from './proposals'
import { researchNotes } from './proposalNotes'
import { appTextInBoth, entryLines, makeDesignProposal, stringsIn, writtenInOf } from './propose'
import { handedFile, handedFiles, readSources, sourcesOf, wasRead, type ReadSource } from './sources'
import { partTitles, toldTexts } from './toldTexts'
import type { AssistantToolResult } from './toolTypes'
import { projectNow, words, type Words } from './window'

/*
 * What research found becomes part of the project (spec 11 part 5, decisions 0363 and 0364), each as a proposal the
 * person accepts:
 *
 *  - a source: an entry of the kind "source" that holds the address, the title, the day it was read and the passage
 *    — never the page. The passage is the one the conversation was given for that address, not what a model retyped;
 *    an address the conversation did not read is refused. A file the person handed over is named instead, and stored
 *    whole among the project's attachments when the person takes the entry over with the file ticked;
 *  - a requirement: an entry that reads from that source, with a criterion the app checks by rule from the moment a
 *    person decides it;
 *  - values in the model: an appliance's installation requirements, a part's weight, a hardware item — proposed on
 *    the part or in the project's own list, with the source named in the value's source line and marked estimated
 *    until a person confirms them (utils/estimatedValues).
 *
 * Nothing here reads the web or a file: it takes over what the conversation was shown (./sources.ts).
 */

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x !== '') : [])
const norm = (s: string): string => s.replace(/\s+/g, ' ').trim().toLowerCase()
const refuse = (text: string): AssistantToolResult => ({ ok: false, text })

/** The longest passage an entry holds: of a page only the result is stored, never the page (decision 0363) */
export const MAX_PASSAGE = 2000
const day = (at: string): string => at.slice(0, 10)

/** What an entry holds of a result from the web: the address, the title, the day read, the passage (cut at MAX_PASSAGE, and said) */
function webOf(read: readonly ReadSource[], url: string): { url: string; title?: string; readAt: string; passage?: string } {
  const title = read.map((s) => s.title.trim()).find((t) => t && t !== url)
  const passages = [...new Set(read.map((s) => s.passage.trim()).filter(Boolean))]
  let passage = passages.join('\n[…]\n')
  if (passage.length > MAX_PASSAGE) passage = `${passage.slice(0, MAX_PASSAGE - 4)} […]`
  const readAt = read.map((s) => s.readAt).sort()[0] ?? new Date().toISOString()
  return { url, ...(title ? { title } : {}), readAt, ...(passage ? { passage } : {}) }
}

/** The value's source line for a result from the web: its title, its address and the day it was read, in the app's words
 *  (of `lng`, else the window's); the page's title as it was read */
const sourceLine = (web: { url: string; title?: string; readAt: string }, w: Words, place = '', lng?: Lang): string =>
  [web.title ? w.t('design.web.titled', { title: web.title, ...(lng ? { lng } : {}) }) : '', web.url, place, w.t('design.web.readAt', { date: day(web.readAt), ...(lng ? { lng } : {}) })].filter(Boolean).join(' · ')

const listed = (items: readonly string[], none: string): string => (items.length ? items.slice(0, 12).map((x) => `- ${x}`).join('\n') : none)

/** Where a result is from, as a tool's input names it: an address the conversation read, or a file the person handed over.
 *  `line` in the window's words; `lineIn` in a language's (the file's name and the place as given in both) */
type From = ({ kind: 'web'; web: ReturnType<typeof webOf> } | { kind: 'file'; name: string; file: NonNullable<ReturnType<typeof handedFile>> }) & { line: string; lineIn: (lng: Lang) => string }

/**
 * The source a tool's input names, held against what the conversation read. `hint`: words of the passage meant, where
 * the address was given with several. Refused, in words the model can act on: an address that was not read, a file
 * that was not handed over, a passage the address was not given with.
 */
function sourceOf(q: Record<string, unknown>, w: Words, hint = ''): From | { refused: string } {
  const url = text(q.url), fileName = text(q.file), place = text(q.place)
  if (!!url === !!fileName) return { refused: 'Name exactly one source: "url" (an address this conversation read) or "file" (the name of a file the person handed over in this conversation).' }
  if (fileName) {
    const file = handedFile(fileName)
    if (!file) return { refused: `No file "${fileName}" was handed over in this conversation. A file of a conversation kept from an earlier start is no longer held: the person hands it over again at the attach control. Files held:\n${listed(handedFiles().map((f) => f.name), '- none')}` }
    const line = [file.name, place].filter(Boolean).join(', ')
    return { kind: 'file', name: file.name, file, line, lineIn: () => line }
  }
  if (!isSourceAddress(url)) return { refused: `"${url}" is no web address (http or https).` }
  const given = sourcesOf(url)
  if (!given.length && !wasRead(url)) {
    return { refused: `This conversation did not read ${url}: a source names only what was read, with the passage the provider gave. Addresses with a passage:\n${listed([...new Set(readSources().map((s) => s.url))], '- none (research is off, or nothing was read yet)')}` }
  }
  let chosen = given
  if (hint && given.length) {
    chosen = given.filter((s) => norm(s.passage).includes(norm(hint)) || (norm(s.passage) && norm(hint).includes(norm(s.passage))))
    if (!chosen.length) return { refused: `No passage of ${url} that this conversation was given holds "${hint}". Its passages:\n${listed(given.map((s) => s.passage.replace(/\s+/g, ' ').trim()), '- none')}` }
  }
  const web = webOf(chosen, url)
  return { kind: 'web', web, line: sourceLine(web, w, place), lineIn: (lng) => sourceLine(web, w, place, lng) }
}

const linksOf = (ids: readonly string[]): { kind: 'part'; id: string }[] => [...new Set(ids)].map((id) => ({ kind: 'part' as const, id }))

interface NewEntry { [field: string]: unknown }

/** Proposes entries that name each other: tried once to learn the ids they would take, then proposed with them named */
function proposeLinked(title: string, build: (apply: (entry: NewEntry) => string) => void, w: Words, files: (ids: string[]) => ProposalFile[] = () => []): AssistantToolResult {
  const actions: { action: string; args: unknown[] }[] = []
  const ids: string[] = []
  const dry = dryRunEntries((apply) => build((entry) => {
    const id = apply('addEntry', [entry]) as string
    actions.push({ action: 'addEntry', args: [{ ...entry, id }] })
    ids.push(id)
    return id
  }))
  if ('refused' in dry) return refuse(`${w.t('proposal.refusedEntries')}\n${dry.refused}`)
  const tried = tryEntries(title, actions, w, { notes: researchNotes(w), files: files(ids) })
  if ('refused' in tried) return refuse(`${w.t('proposal.refusedEntries')}\n${tried.refused}`)
  const p = tried.proposal
  const head = [
    `proposal ${p.id} ("${title}") is made and NOT written: the person accepts or discards it at the card over the canvas. Accepted, an entry is proposed, by an AI, and reads "${w.t('design.door.assistant')}" until the person confirms it in the entries panel; it decides nothing.`,
    `entries (${p.entries.length}):`
  ]
  const tail = [
    ...(p.entries.some((e) => e.criterion) ? ['A criterion is checked by rule, without the assistant, from the moment the person sets its entry to decided; until then the entry is a proposal and binds nothing.'] : []),
    ...(p.files?.length ? [`The person may add the file to the entry when accepting (${p.files.map((f) => f.name).join(', ')}): it is then stored whole among the project's attachments.`] : []),
    ...(p.notes ?? [])
  ]
  return { ok: true, proposalId: p.id, text: withinBudget(head, entryLines(p), { what: 'entries', narrow: 'The card over the canvas lists them all.', tail }).text }
}

/** A requirement of a tool's input as an entry that reads from the source `sourceId` */
const requirementEntry = (r: Record<string, unknown>, sourceId: string, sourceKind: string): NewEntry => ({
  kind: 'requirement', statement: text(r.statement), ...(text(r.reason) ? { reason: text(r.reason) } : {}), known: 'readOff',
  provenance: { sourceKind }, relations: [{ kind: 'reads', to: sourceId }],
  ...(strings(r.part_ids).length ? { links: linksOf(strings(r.part_ids)) } : {}),
  ...(isObj(r.check) ? { check: r.check } : {})
})

/**
 * Proposes a source: an entry of the kind "source" for an address this conversation read — with its title, the day it
 * was read and its passage in the entry itself — or for a file the person handed over, which they may add to the entry
 * when they accept. With `requirements`, each a proposed entry that reads from the source, with its criterion where
 * the app can check one.
 */
export async function proposeSource(input: unknown): Promise<AssistantToolResult> {
  const w = words()
  const q = isObj(input) ? input : {}
  const statement = text(q.statement)
  if (!statement) return refuse('A statement is needed: what the plan takes from the source, in one or two sentences.')
  const from = sourceOf(q, w, text(q.passage))
  if ('refused' in from) return refuse(from.refused)
  const sourceKind = q.maker === true ? 'manufacturer' : 'other'
  const title = text(q.title) || w.t(from.kind === 'web' ? 'proposal.sourceTitle' : 'proposal.sourceFileTitle', { name: from.kind === 'web' ? from.web.title ?? from.web.url : from.name })
  const requirements: Record<string, unknown>[] = []
  for (const [i, r] of (Array.isArray(q.requirements) ? q.requirements : []).entries()) {
    if (!isObj(r) || !text(r.statement)) return refuse(`Requirement ${i + 1}: a statement is needed. Nothing was proposed.`)
    requirements.push(r)
  }
  return proposeLinked(title, (add) => {
    const sourceId = add({
      kind: 'source', statement, known: 'readOff',
      provenance: { sourceKind, ...(from.kind === 'file' ? { source: from.line } : {}) },
      ...(from.kind === 'web' ? { web: from.web } : {}),
      ...(strings(q.part_ids).length ? { links: linksOf(strings(q.part_ids)) } : {})
    })
    for (const r of requirements) add(requirementEntry(r, sourceId, sourceKind))
  }, w, (ids) => (from.kind === 'file' && canAttach(from.name) && ids[0] ? [{ entryId: ids[0], name: from.name, type: from.file.type, dataBase64: from.file.dataBase64, add: true }] : []))
}

/**
 * "Take over as a source", the control on a source the conversation shows: the same proposal without typing. The
 * statement is the source's title (the person words it in the entries panel), the passage and the day read are the
 * source's own, and the entry points at the parts selected in the model.
 */
export function takeOverSource(source: Source): AssistantToolResult {
  const w = words()
  if (!isSourceAddress(source.url)) return refuse(w.t('ai.source.notAnAddress'))
  const web = webOf([{ ...source, readAt: source.readAt ?? new Date().toISOString() }], source.url)
  const project = projectNow()
  const there = new Set(project.assemblies.flatMap((a) => a.boards).map((b) => b.id))
  const selected = useUIStore.getState().selectedBoardIds.filter((id) => there.has(id))
  return proposeLinked(w.t('proposal.sourceTitle', { name: web.title ?? web.url }), (add) => {
    add({ kind: 'source', statement: web.title ?? web.url, known: 'readOff', provenance: { sourceKind: 'other' }, web, ...(selected.length ? { links: linksOf(selected) } : {}) })
  }, w)
}

// ── Values in the model ─────────────────────────────────────────────────────

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

/** A part of the project by id, with its assembly and with its label and name as the assistant is told them (./toldTexts) */
function partOf(id: unknown, w: Words): { board: Board; assemblyId: string; title: string } | null {
  if (typeof id !== 'string') return null
  const project = projectNow()
  for (const a of project.assemblies) {
    const board = a.boards.find((b) => b.id === id)
    if (board) return { board, assemblyId: a.id, title: partTitles(project.assemblies, toldTexts(project, w.lang))(board.id) }
  }
  return null
}

/** Installation requirements as a tool's input gives them: the shape the part holds, without source and status */
function requirementsOf(v: Record<string, unknown>): Omit<ApplianceInstallation, 'source' | 'status'> {
  const range = (r: unknown): { min?: number; max?: number } | undefined => {
    if (!isObj(r)) return undefined
    const out = { ...(num(r.min) !== undefined ? { min: num(r.min) } : {}), ...(num(r.max) !== undefined ? { max: num(r.max) } : {}) }
    return Object.keys(out).length ? out : undefined
  }
  const niche = isObj(v.niche) ? Object.fromEntries((['width', 'height', 'depth'] as const).flatMap((d) => { const r = range((v.niche as Record<string, unknown>)[d]); return r ? [[d, r]] : [] })) : {}
  const side = (x: unknown): x is (typeof PART_FACES)[number] => (PART_FACES as readonly unknown[]).includes(x)
  const gaps = (Array.isArray(v.gaps) ? v.gaps : []).flatMap((g) => (isObj(g) && side(g.side) && num(g.mm) !== undefined ? [{ side: g.side, mm: num(g.mm)!, ...(text(g.note) ? { note: text(g.note) } : {}) }] : []))
  const connections = (Array.isArray(v.connections) ? v.connections : []).flatMap((c) => {
    if (!isObj(c)) return []
    const box = (['x', 'y', 'z', 'width', 'height', 'depth'] as const).map((k) => num(c[k]))
    return box.every((n) => n !== undefined) ? [{ name: text(c.name) || '?', x: box[0]!, y: box[1]!, z: box[2]!, width: box[3]!, height: box[4]!, depth: box[5]! }] : []
  })
  const fixings = (Array.isArray(v.fixings) ? v.fixings : []).flatMap((f) => (isObj(f) && side(f.side) ? [{ side: f.side, ...(text(f.note) ? { note: text(f.note) } : {}) }] : []))
  return { ...(Object.keys(niche).length ? { niche } : {}), ...(gaps.length ? { gaps } : {}), ...(connections.length ? { connections } : {}), ...(fixings.length ? { fixings } : {}) }
}

/**
 * Proposes values of the model taken from a source: an appliance's installation requirements on its part, a part's
 * weight, a hardware item of the project's own. Each names the source in its source line and is marked estimated: it
 * reads as known only when the person confirms it in the window. A change to the design like any other: tried on a
 * copy, shown on the card with its effect on the checks, applied when the person accepts it.
 */
// design-lock-ok: builds the actions of a proposal; the proposal is made and accepted in ./propose, which reads the lock
export async function proposeValues(input: unknown): Promise<AssistantToolResult> {
  const w = words()
  const q = isObj(input) ? input : {}
  const from = sourceOf(isObj(q.source) ? q.source : {}, w)
  if ('refused' in from) return refuse(from.refused)
  const actions: { action: string; args?: unknown[] }[] = []
  const said: string[] = []
  // the texts the model gave (a gap's or a fixing's note, a zone's name): in the language the proposal writes in
  // ("written_in", else the window's); the source line is the app's words, written in both languages
  const given = new Set<string>()
  if (isObj(q.installation)) {
    const part = partOf(q.installation.part_id, w)
    if (!part) return refuse(`installation: not a part of the project: ${String(q.installation.part_id)}`)
    const requirements = requirementsOf(q.installation)
    if (!Object.keys(requirements).length) return refuse('installation: no requirement that can be used (a niche range in mm, a gap with its side and mm, a connection zone as a box, a fixing side).')
    const source = appTextInBoth(projectNow(), part.board, { board: part.board.id }, 'installation.source', from.lineIn, w)
    actions.push({ action: 'updateBoard', args: [part.assemblyId, part.board.id, { installation: { source: source.text, status: 'estimated', ...requirements } }] }, ...source.actions)
    const field = (list: unknown, key: string): unknown[] => (Array.isArray(list) ? list.map((x) => (isObj(x) ? x[key] : undefined)) : [])
    stringsIn([field(q.installation.gaps, 'note'), field(q.installation.connections, 'name'), field(q.installation.fixings, 'note')], given)
    said.push(`installation requirements of ${part.title} [id ${part.board.id}]${part.board.installation ? ' (they replace the ones it states now)' : ''}`)
  }
  if (isObj(q.weight)) {
    const part = partOf(q.weight.part_id, w)
    const kg = num(q.weight.kg)
    if (!part) return refuse(`weight: not a part of the project: ${String(q.weight.part_id)}`)
    if (kg === undefined || kg <= 0) return refuse('weight: kg must be a number above 0.')
    actions.push({ action: 'updateBoard', args: [part.assemblyId, part.board.id, { weightKg: kg, weightBasis: { status: 'estimated', source: from.line } }] })
    said.push(`weight of ${part.title} [id ${part.board.id}]: ${kg} kg`)
  }
  if (isObj(q.hardware)) {
    const h = q.hardware
    const name = text(h.name)
    if (!name) return refuse('hardware: a name is needed.')
    const range = Array.isArray(h.bridges_mm) && h.bridges_mm.length === 2 && h.bridges_mm.every((n) => num(n) !== undefined) ? (h.bridges_mm as [number, number]) : undefined
    actions.push({ action: 'addCustomHardware', args: [{
      name, nameEn: text(h.name_en) || name, category: (HARDWARE_CATEGORIES as readonly string[]).includes(String(h.category)) ? h.category : text(h.category) || 'other',
      unitPrice: num(h.unit_price) ?? 0,
      ...(text(h.manufacturer) ? { manufacturer: text(h.manufacturer) } : {}), ...(text(h.article_no) ? { articleNo: text(h.article_no) } : {}),
      ...(num(h.drilling_diameter) !== undefined ? { drillingDiameter: num(h.drilling_diameter) } : {}),
      ...(num(h.nominal_length_mm) !== undefined ? { nominalLengthMm: num(h.nominal_length_mm) } : {}),
      ...(num(h.load_capacity_kg) !== undefined ? { loadCapacityKg: num(h.load_capacity_kg) } : {}),
      ...(range ? { bridgesMm: range } : {}),
      basis: { status: 'estimated', source: from.line }
    }] })
    said.push(`hardware item "${name}" in the project's own list${num(h.unit_price) === undefined ? ' (no price given: 0)' : ''}`)
  }
  if (!actions.length) return refuse('Name what to fill in: "installation", "weight" or "hardware".')
  const title = text(q.title) || w.t('proposal.valuesTitle', { source: from.kind === 'web' ? from.web.title ?? from.web.url : from.name })
  const out = await makeDesignProposal({ title, actions, written_in: writtenInOf(q, w) }, { notes: [w.t('proposal.estimatedValues', { source: from.line })], given })
  if (!out.ok) return out
  return { ...out, text: [`filled in from ${from.line}, each marked estimated until the person confirms it in the window (the assistant cannot): ${said.join('; ')}`, out.text].join('\n') }
}
