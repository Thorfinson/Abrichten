import type { Board } from '../types/furniture'
import type { Drilling, DrillingNote, DrillingPlan } from './drillings'
import { drillingDepthText, drillingExtras, drillingIntoText, drillingNoteText, drillingSourceText, type PairSay } from './drillingText'
import { partsMark, segments, type LineSeg } from './assemblyInstructions'
import { drillingSeverity } from './findings'
import { faceDrawing } from './faceDrawing'
import type { DrillingPart } from './drillingDocument'
import type { UiState } from './stateColors'

type T = (key: string, options?: Record<string, unknown>) => string

/*
 * The drilling list on the screen, in three levels (decision 0332): its parts; under a part its holes grouped by what
 * is the same — the kind of hole, its diameter, its depth, where it goes in, and what it is for; under a group the
 * coordinates of its holes. A part with a thousand-hole list reads as a handful of lines ("4 × clearance hole Ø 5,
 * countersink Ø 10, through (36), back face — wood screw · screw joint with …"), and the numbers one drills by are one
 * step further. Pure, free of React, so a unit test can import it (tests/unit/drilling-tree.test.mjs). The print and
 * the CSV do not read this: they keep every hole as a row with its coordinates (utils/drillingDocument).
 */

/** Holes of one part that are the same but for their place */
export interface HoleGroup {
  /** what the holes share, as one key: two groups of a part never have the same */
  key: string
  /** its holes, in the order of their numbers on the part */
  holes: Drilling[]
  source: Drilling['source']['kind']
  /** "clearance hole" */
  kind: string
  diameter: number
  /** what the hole has besides: "countersink Ø 10", "20 long" */
  extras: string[]
  /** "through (36)", "44 deep", "depth not known" */
  depth: string
  /** "back face", "edge E2 top", "face not known" */
  into: string
  /** what it is for, with the other parts by id: "Wood screw · Screw joint with " and the parts; a row's side; a fitting's name */
  from: LineSeg[]
  /** the other parts of its joints, each once, in the order of the holes */
  partners: string[]
}

const intoKey = (d: Drilling): string => ('edge' in d.into ? `e:${d.into.edge}:${d.across?.mm ?? ''}` : `f:${d.into.face}`)
const sourceKey = (d: Drilling): string => {
  const s = d.source
  return s.kind === 'row' ? `row:${s.side}` : s.kind === 'hardware' ? `hw:${s.hardwareId}` : `j:${s.fastenerType}:${s.jointType}`
}

/** The depth of a hole in a sentence: "through (36)", "44 deep", or that it is not known (never a silent number) */
export const holeDepthWords = (d: Drilling, t: T): string =>
  d.through ? drillingDepthText(d, t) : d.depth === null ? t('drilling.depthUnknown') : t('drilling.deep', { mm: d.depth })

/**
 * The holes of a part in groups: holes that differ only in their place — and, for a joint's holes, in the other part —
 * are one group. A group's joints are of one kind with one fastener; the parts they join are listed with it. The groups
 * stand in the order of their first hole.
 */
export function holeGroups(part: Board, holes: readonly Drilling[], t: T, lang: 'de' | 'en', pair?: PairSay): HoleGroup[] {
  const out = new Map<string, HoleGroup>()
  for (const d of holes) {
    const key = [d.kind, d.diameter, d.countersink ?? '', d.slotLength ?? '', d.through ? 'through' : 'blind', d.depth ?? '?', intoKey(d), sourceKey(d)].join('|')
    const prev = out.get(key)
    if (prev) {
      prev.holes.push(d)
      if (d.source.kind === 'joint' && !prev.partners.includes(d.source.partnerId)) prev.partners.push(d.source.partnerId)
      continue
    }
    out.set(key, {
      key, holes: [d], source: d.source.kind, kind: t(`drilling.kind.${d.kind}`), diameter: d.diameter, extras: drillingExtras(d, t),
      depth: holeDepthWords(d, t), into: drillingIntoText(part, d, t), from: [], partners: d.source.kind === 'joint' ? [d.source.partnerId] : []
    })
  }
  for (const g of out.values()) {
    const s = g.holes[0].source
    g.from = s.kind === 'row' ? [t('drilling.source.row', { side: t(s.side === 'left' ? 'dlg.rowLeft' : 'dlg.rowRight') })]
      : s.kind === 'hardware' ? [drillingSourceText(g.holes[0], t, lang, () => '', pair)]
        : segments(t('drilling.source.joint', { fastener: t(`joints.f_${s.fastenerType}`), type: t(`joints.${s.jointType}`), part: partsMark(g.partners) }))
  }
  return [...out.values()]
}

/** What a group's holes share, in words: "clearance hole Ø 5, countersink Ø 10, through (36), back face" */
export const holeGroupSpec = (g: Pick<HoleGroup, 'kind' | 'diameter' | 'extras' | 'depth' | 'into'>): string =>
  [`${g.kind} Ø ${g.diameter}`, ...g.extras, g.depth, g.into].join(', ')

/** Words and parts as one text, the parts in words (`partWord`: a part's label and name by id) */
export const segmentsText = (body: readonly LineSeg[], partWord: (id: string) => string): string =>
  body.map((s) => (typeof s === 'string' ? s : s.parts.map(partWord).join(', '))).join('')

/** A group as one sentence, its parts in words: the row's name for a screen reader, and what a test reads */
export const holeGroupText = (g: HoleGroup, partWord: (id: string) => string): string =>
  `${g.holes.length} × ${holeGroupSpec(g)} — ${segmentsText(g.from, partWord)}`

/** A note on what is not drilled on a part, with its state and its words (the other parts by id). Notes that say the
 *  same about the joints with several parts are one line, as the holes that are the same are one group. */
export interface PartHoleNote {
  /** the note, or the first of those that say the same */
  note: DrillingNote
  /** how many notes of the plan the line stands for */
  count: number
  /** critical: a fastener does not work as entered; warning: not drilled, or not fully; none: for the record
   *  (the one rule of utils/findings drillingSeverity, which the list of findings reads too) */
  state?: Extract<UiState, 'critical' | 'warning'>
  body: LineSeg[]
}

/** What two notes of a part must share to be one line: everything but the other part */
const noteKey = (n: DrillingNote): string =>
  [n.source, n.reason, n.hardwareId ?? n.name ?? '', n.spacingMm ?? '', n.jointType ?? '', n.fastenerType ?? '', n.count ?? '', n.mm ?? '', (n.positions ?? []).join(','), n.other?.jointId ?? '', n.other?.fastenerType ?? ''].join('|')

/** The notes of a part (what is not drilled, or not fully, and why), each with its state, the worst first; notes
 *  that differ only in the other part of their joint are one line that names those parts */
export function partHoleNotes(plan: Pick<DrillingPlan, 'notes'>, partId: string, t: T, lang: 'de' | 'en', pair?: PairSay): PartHoleNote[] {
  const rank = (n: PartHoleNote): number => (n.state === 'critical' ? 0 : n.state === 'warning' ? 1 : 2)
  const groups = new Map<string, { note: DrillingNote; partners: string[]; count: number }>()
  for (const note of plan.notes) {
    if (note.boardId !== partId) continue
    const key = noteKey(note)
    const prev = groups.get(key)
    if (!prev) { groups.set(key, { note, partners: note.partnerId ? [note.partnerId] : [], count: 1 }); continue }
    prev.count++
    if (note.partnerId && !prev.partners.includes(note.partnerId)) prev.partners.push(note.partnerId)
  }
  return [...groups.values()].map(({ note, partners, count }): PartHoleNote => {
    const severity = drillingSeverity(note)
    return {
      note, count, ...(severity === 'critical' || severity === 'warning' ? { state: severity } : {}),
      body: segments(drillingNoteText(note, t, lang, (id) => partsMark(note.other && id !== note.partnerId ? [id] : partners), pair))
    }
  }).sort((a, b) => rank(a) - rank(b))
}

/** The state of a part's worst note, and how many of its notes ask for attention (as the list of findings counts
 *  them: every joint its own); none: its notes are for the record */
export function worstNote(notes: readonly PartHoleNote[]): { state?: 'critical' | 'warning'; count: number } {
  const asking = notes.filter((n) => n.state)
  return { ...(asking.length ? { state: asking.some((n) => n.state === 'critical') ? 'critical' as const : 'warning' as const } : {}), count: asking.reduce((n, x) => n + x.count, 0) }
}

/** A row of the list's first level: a part with holes, or with a note on what is not drilled on it */
export interface DrillingTreePart {
  part: DrillingPart
  holes: Drilling[]
  groups: HoleGroup[]
  notes: PartHoleNote[]
}

/** The list's parts in list order: every part with a hole, and every part without one that has a note (said, not dropped) */
export function drillingTree(parts: readonly DrillingPart[], plan: DrillingPlan, t: T, lang: 'de' | 'en', pair?: PairSay): DrillingTreePart[] {
  return parts.flatMap((part) => {
    const holes = plan.byBoard.get(part.id) ?? []
    const notes = partHoleNotes(plan, part.id, t, lang, pair)
    return holes.length || notes.length ? [{ part, holes, groups: holeGroups(part, holes, t, lang, pair), notes }] : []
  })
}

/** The largest diagram of the one part shown beside its holes, px, and the largest scale (px per mm): a small part is
 *  not blown up beyond what its holes need */
export const PART_DIAGRAM_WIDTH_PX = 300
export const PART_DIAGRAM_HEIGHT_PX = 220
export const PART_DIAGRAM_MAX_SCALE = 0.6

/** The scale of a part's diagram where it is shown alone, beside its holes: as large as the box allows */
export function partDiagramScale(part: Board): number {
  const drawn = faceDrawing(part)
  return Math.min(PART_DIAGRAM_WIDTH_PX / Math.max(1, drawn.width), PART_DIAGRAM_HEIGHT_PX / Math.max(1, drawn.height), PART_DIAGRAM_MAX_SCALE)
}
