import type { Project } from '../types/furniture'
import { staticsInWords } from '../services/chat'
import type { Translate } from '../services/contactText'
import { useUIStore } from '../store/useUIStore'
import { hardwareById } from '../data/hardware'
import { overlapDepth, projectCollisions } from '../utils/collision'
import { estimatedValues } from '../utils/estimatedValues'
import type { Finding, FindingKind } from '../utils/findings'
import { installationChecks } from '../utils/installation'
import { installationCheckLines, installationSource } from '../utils/installationText'
import { keyDimensionChecks, keyDimensionLine } from '../utils/keyDims'
import { roomReport } from '../utils/roomChecks'
import { roomValues } from '../utils/roomModel'
import { roomFieldWord, roomValueText, type RoomWords } from '../utils/roomText'
import { saidPair, saidText } from '../utils/saidText'
import { STABILITY_REQUIRED } from '../utils/stability'
import { ratedText } from '../utils/staticReason'
import { TOOL_BUDGET, withinBudget } from './budget'
import { entriesAnswer, unmetOn } from './entries'
import { findParts, findingsRead } from './readings'
import { partTitles, saidRoom, toldTexts } from './toldTexts'
import type { AssistantToolResult } from './toolTypes'
import { payloadNow, projectNow, staticsOf, words, type Words } from './window'

/*
 * A finding explained (spec 11 part 6, decision 0361): for one finding of the one list — or for one part, what the
 * checks say about it — the check's own sentence, what that check looks at, the numbers it used, the parts involved,
 * and what would clear it. Everything here is read: from the list the window shows, from the checks' own results and
 * their own words. Nothing is worked out a second way, nothing is rated, and the answer never says more than its
 * check does: a kind of finding whose numbers the list does not carry says so and names the view that shows them.
 *
 * What would clear a finding is said as the rule has it, never as a promise: whether a change clears it is worked out
 * by the app when the change is proposed (assistant/propose.ts lists the findings that would go and those that would
 * come), and accepting a finding with a reason is the person's (decision 0233).
 *
 * A finding that rests on a value that is estimated says so (decision 0364): a value the assistant filled in and no
 * person confirmed is not known, and a result worked out with it is a result against that value.
 */

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim()
const round = (v: number): number => Math.round(v * 10) / 10

/** How many parts' statics are said in words at once: a piece of many parts names the rest */
const PARTS_IN_WORDS = 8

/**
 * What each check looks at and what clears its finding, as the rule has it. Sentences about the checks, not results:
 * the numbers of a finding come from the check itself, below.
 */
// design-lock-ok: sentences for the assistant that name an action by its word; nothing here changes the design
const KIND: Readonly<Record<FindingKind, { looks: string; clears: string }>> = {
  statics: {
    looks: 'The structural check: a load simulation of the parts that count — each part\'s own weight, the payload per shelf and what rests on it, carried down through the supports the model proves (a part that stands under it, a joint that holds). A part is rated by how much of its strength is used at its worst point and by its sag against the allowed sag; a part nothing proven carries has no support; a part the model cannot rate is not checked; a doubt about a number makes the part "unsure". A planning aid, not a certificate.',
    clears: 'A rating: less load, a shorter span or one more support, a thicker part or a stronger material (the least thickness is named where the check knows one). No support: a part under it that stands, or a joint to a part that holds. Not checked or unsure: what the reason names (a material without values, a part turned at an angle, a contact that is no proven support).'
  },
  stability: {
    looks: `Whether a free-standing piece tips: its weight and centre of gravity against what stands on the floor, alone and with the outside load of someone leaning on it; it stands when the factor is ${round(STABILITY_REQUIRED)} or more in every direction. Racking is a first indicator only: a fastened panel or a diagonal in the plane, or "not checked".`,
    clears: 'Tipping: a deeper or wider footprint, weight lower down, or a wall fixing whose capacity is known. Not known: the parts it cannot rate are rated, or a fixing gets its capacity. Racking: a back panel or a diagonal in that plane, held by joints that hold.'
  },
  collision: {
    looks: 'Two parts that count take the same space: their boxes overlap by the depth given. A part whose ends are sawn at an angle (its end cuts) is taken with its real body: a cut face lying on a neighbour is no collision. A joint whose groove takes one part into the other explains an overlap up to its depth; an overlap whose groove is not known is neither a collision nor clear.',
    clears: 'The parts no longer overlap (one is moved or made shorter), or the overlap is what a joint of theirs says: a groove or housing of that depth. An end that meets the other part at an angle is cut at that angle (the part\'s end cuts, set with updateBoard).'
  },
  room: {
    looks: 'The parts against the room as it was measured: a part that reaches into an element or into the space that must stay free in front of one, a part closer to an element than its tolerance, and a cut-out that no longer meets what it was made for. A value of the room that is open gives "not known", never "clear".',
    clears: 'The part is moved or changed so it keeps off the element; or the open value is measured — the person enters it in the room list, the check then answers.'
  },
  drilling: {
    looks: 'The drilling list\'s notes: a fastener that does not reach, comes out of the part or does not fit as entered, two fasteners that lie in the same place of the wood or pass each other with less than 3 mm of it between, and what is not drilled and why.',
    clears: 'Another length, kind or place of the fastener in its joint, or another joint. The place is the fastener\'s own: "positions" along the joint, "positionsAcross" across it (mm from the left, bottom or back of the contact, or from the bend along a bracket\'s leg; one number for every piece or one per piece; without it the middle).'
  },
  fastenerBody: {
    looks: 'The bodies of angle brackets, joist hangers and flat connectors, as the app places them at their joints: a bracket wider than a face it sits on or with a leg longer than the face reaches, one that passes through another part, two that take the same place, and a place the rule cannot read (a part turned at an angle, parts that do not meet, a stated side that names no inner corner).',
    clears: 'Another side for the bracket in its joint (the fastener\'s seat: a direction of the room such as "-y", under the part that meets with its end), a narrower or shorter bracket, or another kind of fastener. The finding names the corner that would be free where one is.'
  },
  machining: {
    looks: 'Machining that cannot be built as entered — a step, or an end cut whose ridge lies outside the section or that leaves nothing of the part (it is then not cut, and the end is square) — and cut edges of a coated board that are neither banded nor sealed.',
    clears: 'The machining step or the end cut is changed to what the part can take; an edge gets its banding or the part\'s finish says it is sealed.'
  },
  cutout: {
    looks: 'A cut-out that is not built as entered: it leaves the part, splits it, or meets another cut-out.',
    clears: 'The cut-out\'s place or size is changed so it lies in the part as meant.'
  },
  glue: {
    looks: 'A glued joint on a face that takes no glue (a coated or finished face).',
    clears: 'Another kind of joint or fastener there, or a face that takes glue.'
  },
  insertion: {
    looks: 'Whether a part can still be put in at its assembly step: a free way to its place past the parts installed before it. Without planned steps the app asks along an order it suggests, which is a hint.',
    clears: 'Another order of the steps (the part goes in earlier), or a change that opens a way. The person plans the steps in the assembly workspace.'
  },
  reach: {
    looks: 'Whether a fastener can be reached with a tool at its step, past the parts installed by then. It rests on the reach of an assumed tool, so it is a hint.',
    clears: 'Another order of the steps, another place or direction of the fastener, or another fastener.'
  },
  buildState: {
    looks: 'Each assembly step as built: whether what is installed after the step stands on its own, or what temporary support it needs.',
    clears: 'Another order of the steps, or the temporary support named at the step. The person plans the steps in the assembly workspace.'
  },
  keyDimension: {
    looks: 'A key dimension: the distance between two faces of parts in the model against its target and limits. "Not checked" when a face cannot be measured (a part is missing or turned at an angle); a chain says what the workshop\'s tolerances may add up to.',
    clears: 'The faces it measures between move so the size lies within its limits; or the limits are changed, which is a requirement and the person\'s to decide.'
  },
  compensation: {
    looks: 'What takes up the tolerance of a key dimension: a part marked to compensate (a shim, a foot, a filler strip) against what the chain of sizes may add up to.',
    clears: 'A part that takes up enough (its range in minus and plus), or tighter stated tolerances of the workshop.'
  },
  installation: {
    looks: 'An appliance\'s installation requirements, as its maker states them and the person entered them: free gaps, connection zones and fixing sides against the parts around it (its niche sizes are key dimensions). A requirement the model cannot measure is "not known".',
    clears: 'The parts around the appliance are changed until the requirement is met; a fixing side gets its joint. The requirements themselves are the maker\'s: only a source changes them.'
  },
  sameMaterial: {
    looks: 'Parts of the same function made of different materials without a stated reason.',
    clears: 'The same material for those parts, or the reason stated at the parts (the action setMaterialReason).'
  },
  design: {
    looks: 'An entry of the design module that is not OK yet: never checked against the model, unsure, outdated because the model changed since, or in contradiction with the model or another entry.',
    clears: 'The model is changed to what the entry says, or the person checks, changes or supersedes the entry. Only the person decides an entry or marks it checked.'
  },
  release: {
    looks: 'The release for cutting: an output is a draft until the designer releases it, and a release ends when the parts change.',
    clears: 'Only the person releases, in the window.'
  },
  crossCheck: {
    looks: 'The workshop outputs held against each other at the project\'s workshop settings: where two outputs say something different about the same part.',
    clears: 'What the two outputs differ in is brought into line in the model; the manufacturing workspace shows both.'
  }
}

/** A part as the assistant names it: its label and name in the window's language, as it is told them (./toldTexts) */
const titles = (project: Project, w: Words): ((id: string) => string) => partTitles(project.assemblies, toldTexts(project, w.lang))

/**
 * The estimated values a finding rests on (utils/estimatedValues.ts, decision 0364), each in the words the checks use
 * for it and with its source. Which value a check reads:
 *  - an appliance's installation requirements: its installation check, and the niche sizes they state (key dimensions);
 *  - a part's weight and the gap a hardware item bridges: the statics and the stability. They are one run over the
 *    parts that count, so every such value of the model is named with a finding of theirs; elsewhere only the values
 *    of the parts the finding is about.
 * `kind` null: a part asked about, with the values that are its own. Nothing estimated: no line.
 */
function estimatedUnder(kind: FindingKind | null, partIds: readonly string[], project: Project, w: Words): string[] {
  const all = estimatedValues(project)
  if (!all.length) return []
  const tx = toldTexts(project, w.lang)
  const title = partTitles(project.assemblies, tx)
  const boards = project.assemblies.flatMap((a) => a.boards)
  const involved = new Set(partIds)
  const run = kind === 'statics' || kind === 'stability'
  // a weight's and a hardware item's source is a citation: it stays as it was said (utils/texts, a quote)
  const from = (source: string | undefined): string => (source ? w.t('findings.text.estimatedFrom', { source }) : w.t('findings.text.estimatedNoSource'))
  const out: string[] = []
  for (const v of all) {
    if (v.kind === 'installation') {
      if (!involved.has(v.id) || !(kind === null || kind === 'installation' || kind === 'keyDimension' || kind === 'compensation')) continue
      // the requirements' source is a text of the part: in the told language
      const board = boards.find((b) => b.id === v.id)
      const source = board ? installationSource(v, { tx, board }) : v.source
      out.push(`${title(v.id)}: ${source ? w.t('install.estimated', { source }) : w.t('install.estimatedNoSource')}`)
    } else if (v.kind === 'weight') {
      if (!(involved.has(v.id) || (run && v.counts))) continue
      out.push(`${title(v.id)}: ${w.t('findings.text.weightEstimated', { kg: boards.find((b) => b.id === v.id)?.weightKg ?? '?' })} ${from(v.source)}`)
    } else {
      const carried = boards.some((b) => involved.has(b.id) && b.hardware?.some((h) => h.hardwareId === v.id))
      if (!(carried || (run && v.counts && v.bridges))) continue
      const item = hardwareById(v.id, project.customHardware)
      out.push(`${w.t('findings.text.hardwareEstimated', { name: item ? saidPair(tx, item) : v.id })} ${from(v.source)}`)
    }
  }
  if (!out.length) return []
  return [
    `estimated values ${kind === null ? 'of this part' : run ? 'the run of the statics read' : 'this finding rests on'} (${out.length}): filled in by the assistant, confirmed by no person. ${run ? 'A part that carries one of them is rated with it. ' : ''}Say so when you explain; only the person confirms a value, in the window.`,
    ...out.map((l) => `- ${l}`)
  ]
}

/** The statics of some parts in words, with the numbers the check used (services/chat.ts staticsInWords) */
async function staticsBlock(project: Project, partIds: readonly string[], w: Words): Promise<string[]> {
  const ui = useUIStore.getState()
  let sim
  try {
    sim = await staticsOf(project)
  } catch (err) {
    return [`the statics: not worked out (${err instanceof Error ? err.message : String(err)}). This is not "holds".`]
  }
  const title = titles(project, w)
  const shown = partIds.slice(0, PARTS_IN_WORDS)
  const rated = shown.flatMap((id) => { const r = sim.results.get(id); const line = r ? ratedText(r, w.t as unknown as Translate, w.lang, title) : null; return line ? [`- ${title(id)}: ${line}`] : [] })
  const text = staticsInWords(project, w.lang, payloadNow(), ui.staticOutsideLoad, { sim, only: new Set(shown) })
  return [
    `the statics of ${shown.length === partIds.length ? 'these parts' : `the first ${shown.length} of ${partIds.length} parts (ask for the others with part_id)`}, in the check's words (payload ${payloadNow()} kg per shelf):`,
    ...rated,
    ...text.split('\n').map((l) => l.trimEnd()).filter((l) => l !== '')
  ]
}

/** The numbers a finding's check used, as far as the checks hand them on, by the finding's kind */
async function numbers(f: Finding, project: Project, w: Words): Promise<string[]> {
  const tx = toldTexts(project, w.lang)
  const title = partTitles(project.assemblies, tx)
  const t = w.t
  const out: string[] = []
  if (f.value !== undefined) {
    out.push(f.kind === 'statics' ? `utilisation: ${f.value} % (100 % = breaks)` : f.kind === 'collision' ? `depth of the overlap: ${f.value} mm (its smallest side)` : `value: ${f.value}`)
  }
  switch (f.kind) {
    case 'statics':
    case 'stability':
      if (f.partIds.length) out.push(...await staticsBlock(project, f.partIds, w))
      else out.push('This finding is about the whole run of the statics, not one part: the statics tool gives the answer and the parts by verdict.')
      break
    case 'collision': {
      const pair = new Set(f.partIds)
      for (const c of projectCollisions(project)) {
        if (!pair.has(c.boardIdA) || !pair.has(c.boardIdB)) continue
        const b = c.overlapAABB
        out.push(`overlap of ${title(c.boardIdA)} and ${title(c.boardIdB)}: x ${round(b.minX)}–${round(b.maxX)}, y ${round(b.minY)}–${round(b.maxY)}, z ${round(b.minZ)}–${round(b.maxZ)} mm (room axes: x right, y up, z to the front); depth ${round(overlapDepth(b))} mm`)
      }
      break
    }
    case 'keyDimension':
    case 'compensation': {
      const id = f.key.replace(/#\d+$/, '').split(':')[1]
      for (const c of keyDimensionChecks(project)) {
        if (c.dim.id !== id) continue
        out.push(`key dimension K${c.n} [id ${c.dim.id}]: ${keyDimensionLine(c, t, tx, title)}`)
        out.push(`in numbers: in the model ${c.actual === null ? 'not measurable' : `${round(c.actual)} mm`} · target ${c.dim.target} mm · limits −${c.dim.minus ?? 0} / +${c.dim.plus ?? 0} mm${c.deviation !== null ? ` · deviation ${round(c.deviation)} mm` : ''} · state ${c.state}${c.reason ? ` (${c.reason})` : ''}`)
        if (c.from) out.push(`It is a niche size the appliance ${title(c.from.boardId)} states in its installation requirements: changed there, with its source.`)
      }
      break
    }
    case 'room': {
      const [, boardId, elementId] = f.key.replace(/#\d+$/, '').split(':')
      const room = project.room
      const element = room?.elements.find((e) => e.id === elementId)
      if (room) {
        for (const r of roomReport(project).findings) {
          if (r.boardId !== boardId || r.elementId !== elementId) continue
          out.push(`the room check: ${r.kind === 'intersects' ? 'the part reaches into the element' : 'the part enters the space that must stay free'} · state ${r.state}${r.depth !== undefined ? ` · reaches in ${round(r.depth)} mm` : ''}${r.gap !== undefined ? ` · keeps off ${round(r.gap)} mm` : ''}${r.tol !== undefined ? ` · the element's tolerance there ± ${r.tol} mm` : ''}${r.open?.length ? ` · open values it waits for: ${r.open.join(', ')}` : ''}`)
        }
        if (element) {
          const rw: RoomWords & { tx: typeof tx } = { t, unit: project.displayUnit, lang: w.lang, part: title, room: saidRoom(room, tx), tx }
          out.push(`the room element ${saidText(tx, 'roomElement', element, 'name')} [id ${element.id}], each value with how it is known: ${roomValues(element).map(({ field, value }) => `${roomFieldWord(field, t)}: ${roomValueText(value, rw, field)}`).join(' · ')}`)
        }
      }
      break
    }
    case 'installation': {
      const boards = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
      for (const c of installationChecks(project)) {
        if (!f.partIds.includes(c.boardId)) continue
        // the requirements' texts in the told language, from the part (utils/installationText)
        const board = boards.get(c.boardId)
        const from = board ? { tx, board } : undefined
        const source = installationSource(c, from)
        out.push(`the installation check of ${title(c.boardId)}${source ? ` (source: ${source})` : ''}, each line met (ok), not met (out) or not known:`)
        out.push(...installationCheckLines(c, t, title, from).map((l) => `- [${l.state}] ${l.text}`))
      }
      break
    }
    case 'design': {
      if (f.detail.view === 'design') out.push(...entriesAnswer({ topic: f.detail.entryId }, w, TOOL_BUDGET / 2).text.split('\n'))
      break
    }
    default:
      break
  }
  if (!out.length) out.push(`The list carries no further numbers of this check: its detail is in the window (${t(`findings.detail.${f.detail.view}`)}). Read the parts involved with part_details where sizes matter.`)
  return out
}

const stateLine = (f: Finding, w: Words): string => {
  if (f.state === 'accepted' && f.acceptance) return `accepted by the person with entry ${f.acceptance.entryId}: ${oneLine(f.acceptance.reason)} — it is not open; do not suggest fixing it unasked`
  if (f.changed) return `open again: ${w.t('findings.accept.changed', { entry: f.changed.entryId })}`
  return f.state === 'seen' ? 'seen by the person, still to do' : 'open'
}

/** One finding in full; `besides`: what is to be said with it (the checks that are not worked out) */
async function explainOne(f: Finding, project: Project, w: Words, besides: readonly string[] = []): Promise<string[]> {
  const kind = KIND[f.kind]
  const dimId = f.kind === 'keyDimension' || f.kind === 'compensation' ? f.key.replace(/#\d+$/, '').split(':')[1] : null
  const statedBy = dimId === null ? [] : keyDimensionChecks(project).flatMap((c) => (c.dim.id === dimId && c.from ? [c.from.boardId] : []))
  const parts = f.partIds.length ? (await findParts({ ids: f.partIds, all: true })).text.split('\n').filter((l) => l.startsWith('- ')) : []
  return [
    `finding {${f.key}} · ${f.severity} · ${f.kind}${f.step !== undefined ? ` · ${w.t('findings.step', { n: f.step + 1 })}` : ''}${f.certainty === 'unsure' ? ' · unsure (the check doubts its own numbers)' : f.certainty === 'open' ? ' · open (the check could not decide)' : ''}`,
    `what the check says: ${oneLine(f.text)}`,
    `where the person stands: ${stateLine(f, w)}`,
    `what this check looks at: ${kind.looks}`,
    'the numbers the check used:',
    ...(await numbers(f, project, w)).map((l) => (l.startsWith('- ') ? `  ${l}` : `- ${l}`)),
    ...estimatedUnder(f.kind, [...f.partIds, ...statedBy], project, w),
    f.partIds.length ? `the parts involved (${f.partIds.length}):` : 'the parts involved: none named (the finding is about the whole model)',
    ...parts.map((l) => `  ${l}`),
    'what would clear it:',
    `- ${kind.clears}`,
    ...(f.kind === 'design' || f.kind === 'release' ? [] : ['- Or it stays as it is: the person accepts it with a reason in the list of findings, which makes an entry. Only the person can.']),
    `- Whether a change clears it is worked out by the app, not by you: propose the change with propose_changes; its answer lists the findings that would go and those that would come${['insertion', 'reach', 'buildState', 'drilling', 'crossCheck'].includes(f.kind) ? ' (this check is not worked out for a proposal: the answer names that, and the person sees it in the window after accepting)' : ''}.`,
    ...besides,
    'Explain with these numbers and no others. A value you did not read here or from a tool is not known.'
  ]
}

/**
 * The tool explain_finding: one finding by its key, or the findings about one part. Read-only; where the list is not
 * worked out it says so, never "nothing found".
 */
export async function explainFinding(input: unknown): Promise<AssistantToolResult> {
  const q = isObj(input) ? input : {}
  const key = typeof q.key === 'string' ? q.key.trim().replace(/^\{|\}$/g, '') : ''
  const partId = typeof q.part_id === 'string' ? q.part_id.trim() : ''
  if (!key && !partId) return { ok: false, text: 'Name a finding by its key (the text in braces the findings tool gives), or a part by part_id.' }
  const w = words()
  const project = projectNow()
  let read
  try {
    read = await findingsRead(project, w)
  } catch (err) {
    return { ok: false, text: `The list of findings is not worked out (${err instanceof Error ? err.message : String(err)}). This is not "nothing found".` }
  }
  const pending = read.list.pending.length ? [`not worked out yet, so not in the list: ${read.list.pending.map((k) => w.t(`findings.kind.${k}`)).join(', ')} (this is not "nothing found")`] : []

  if (key) {
    const f = read.list.findings.find((x) => x.key === key)
    if (!f) {
      const near = read.list.findings.filter((x) => x.key.startsWith(key.split(':')[0] + ':')).slice(0, 5).map((x) => `{${x.key}}`)
      return { ok: false, text: [`The list holds no finding with the key {${key}}: it is gone, or the key is not one of the list.`, ...(near.length ? [`Keys of the same check: ${near.join(', ')}`] : []), ...pending].join('\n') }
    }
    const lines = await explainOne(f, project, w, pending)
    // held to a budget like every answer: a piece of many parts has long statics; what is cut is said
    const budget = TOOL_BUDGET * 2
    let used = 0
    const kept = lines.filter((l) => (used += l.length + 1) <= budget)
    return { ok: true, text: [...kept, ...(kept.length < lines.length ? [`… ${lines.length - kept.length} lines left out: this answer holds ${budget} characters. Ask part_details and statics for the parts involved.`] : [])].join('\n') }
  }

  // a part: what the checks say about it, each finding with its key, and its statics in words
  const board = project.assemblies.flatMap((a) => a.boards).find((b) => b.id === partId)
  if (!board) return { ok: false, text: `not in the project: ${partId}` }
  const title = titles(project, w)
  const about = read.list.findings.filter((f) => f.partIds.includes(partId) && f.severity !== 'info')
  const head = [
    `what the checks say about ${title(partId)} [id ${partId}]: ${about.length} ${about.length === 1 ? 'finding' : 'findings'} (for the record ones left out)`,
    ...(await findParts({ ids: [partId], all: true })).text.split('\n').filter((l) => l.startsWith('- '))
  ]
  const items = about.map((f) => `- [${f.severity} · ${f.kind} · ${f.state ?? 'open'}] ${oneLine(f.text)} {${f.key}}`)
  // what the entries in force ask of this part and the model does not give: a decided requirement is no finding of
  // the list until it reads "in the model", so it is said here
  const unmet = unmetOn(partId, w)
  const tail = [
    ...(about.length ? ['Ask explain_finding with a key for one of them in full.'] : ['No check that was worked out names this part. That is "nothing found by these checks", never a proof.']),
    ...pending,
    ...(unmet.length ? [`entries in force whose criterion this part does not meet (${unmet.length}); one that is decided and not yet entered in the model is not in the list of findings, only its entry says it:`, ...unmet.map((l) => `- ${l}`)] : []),
    ...estimatedUnder(null, [partId], project, w),
    ...await staticsBlock(project, [partId], w)
  ]
  return { ok: true, text: withinBudget(head, items, { what: 'findings', narrow: 'Ask the findings tool with part_id.', tail }).text }
}
