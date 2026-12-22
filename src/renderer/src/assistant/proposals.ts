import { create } from 'zustand'
import type { Board, Lang, Project } from '../types/furniture'
import type { ActionCall, ActionRun } from '../store/projectActions'
import type { ShownText } from '../utils/texts'
import type { StaticAnswer } from '../utils/staticLevels'

/*
 * The proposals of the assistant that wait for the person (spec 11 part 3, decision 0341). A change by the assistant
 * is never made: it is tried on a store beside the window's (assistant/propose.ts) and kept here with what it would
 * do — the actions, the parts that would be added, changed and removed, and its effect on the checks — until the
 * person accepts or discards it at the card over the canvas (components/assistant/ProposalCard). A proposal is bound
 * to the model it was made for: for another one it is shown as made for an earlier state and is never applied.
 *
 * Window state, kept in no file: a proposal that is not accepted leaves no trace in the project. This file holds the
 * shapes and the store and loads nothing else, so the card costs the window's start nothing.
 */

/** A part a proposal would add, change or remove */
export interface PartChange {
  what: 'added' | 'changed' | 'removed'
  id: string
  /** its label and name, as the app names a part */
  title: string
  assemblyId: string
  /** its assembly counts (after the change; for a removed part, before it): drawn in the views */
  counts: boolean
  /** the part as it is (changed, removed) */
  before?: Board
  /** the part as it would be (added, changed) */
  after?: Board
  /** changed: its place, turn or size would change — drawn where it was and where it would be */
  moved?: boolean
}

/** A finding as the effect names it */
export interface EffectFinding {
  key: string
  severity: string
  text: string
}

/** What a proposal would do to the checks: the findings that go and come, the key dimensions that move */
export interface CheckEffect {
  /** findings the checks give now and would no longer give */
  gone: EffectFinding[]
  /** findings the checks would give and do not give now */
  come: EffectFinding[]
  /** findings that would stay with another severity or other words */
  changed: { key: string; before: EffectFinding; after: EffectFinding }[]
  /** key dimensions whose size or state would change, each as one line before and after */
  keyDimensions: { id: string; name: string; before: string | null; after: string | null; stateBefore: string | null; stateAfter: string | null }[]
  /** the statics' answer before and after (utils/staticLevels staticAnswer) */
  statics: { before: StaticAnswer['verdict']; after: StaticAnswer['verdict'] }
  /** the checks this comparison did not work out, by their kinds in the list of findings: never read as "no effect" */
  notWorkedOut: string[]
  /** entries whose criterion asks whether a part stands: not worked out for a proposal */
  standsNotWorkedOut: number
}

interface ProposalBase {
  id: string
  /** what it is for, in the assistant's words: shown as the card's line, never read as a fact */
  title: string
  /** the model it was made for, the very object: for another one it is stale */
  basis: Project
  /** made at, ms */
  at: number
}

/** A change to the design: a list of actions of the shared list (store/projectActions.ts PROJECT_ACTIONS) */
export interface DesignProposal extends ProposalBase {
  kind: 'design'
  actions: ActionCall[]
  /** each action as the dry run ran it, with the ids it took: accepting makes the same parts */
  runs: ActionRun[]
  /** the model as it would be (the dry run's result) */
  after: Project
  /** the language its texts are written in (the run's `writtenIn`, spec 13): what it adds says so where it is not the
   *  project's; accepting runs the actions in it again */
  writtenIn?: Lang
  /** what would change, in the words of the load report, by id */
  changes: string[]
  /** what the person should know besides: a confirmed assembly order that would be a suggestion again (decision 0338) */
  notes: string[]
  parts: PartChange[]
  /** null while it is worked out */
  effect: CheckEffect | null
  /** the effect could not be worked out: why, in words */
  effectFailed?: string
}

/** A text of an entry (or a bundle) a proposal writes in a language beside the text itself (translateEntry, spec 13) */
export interface EntryTranslation {
  lang: Lang
  /** the text's path in the entry ("statement", "variants[0].text") */
  path: string
  /** the text's name in the window's words (design/entryTexts textLabel): "Statement", "Variant 1" */
  label: string
  /** what it would read; null: "reads the same in both languages" */
  text: string | null
  /** the translation of a quote: the quote itself stays as it was said */
  quote: boolean
}

/** One entry a proposal would write or change, in short */
export interface EntryChange {
  what: 'added' | 'changed'
  id: string
  /** kind and status in the app's words */
  kind: string
  status: string
  /** its statement in the window's language, as a print says it: with its tag where it stands in the other, "†" where no
   *  person read it (spec 13) */
  statement: string
  /** the same with its language and state, for its marks on the card; only where the project states its texts' language */
  shown?: ShownText
  /** the language the entry's texts are written in (for the marks), where it is stated */
  base?: Lang | null
  /** the texts it would write in a language beside the entry's own (translateEntry) */
  translations?: EntryTranslation[]
  /** what it points at, in words */
  points: string[]
  /** the result from the web it rests on: its line (title, address, day read) and the passage, as the entry would hold them */
  web?: { line: string; passage?: string }
  /** its criterion, in words: what the app checks by rule once a person decides the entry */
  criterion?: string
}

/**
 * A file the person handed over in the conversation that an entry of a proposal rests on (decision 0363): a data
 * sheet, a photo. While `add` is set, accepting the proposal stores it whole among the project's attachments and the
 * entry names it; the person unticks it at the card to keep the entry without the file.
 */
export interface ProposalFile {
  /** the entry that would name it */
  entryId: string
  name: string
  type: string
  /** its bytes, base64 without a data: prefix */
  dataBase64: string
  add: boolean
}

/** Entries of the design module: a list of the module's own actions (design/designModel DESIGN_ACTIONS) */
export interface EntriesProposal extends ProposalBase {
  kind: 'entries'
  actions: { action: string; args: unknown[] }[]
  /** the entries file it was made for: its hash as the window held it (null: none yet) */
  entriesHash: string | null
  entries: EntryChange[]
  /** what the person should know besides: that the answer which made it read the web (decision 0365) */
  notes?: string[]
  /** files handed over in the conversation that an entry of the proposal rests on */
  files?: ProposalFile[]
}

export type Proposal = DesignProposal | EntriesProposal

/** How a proposal ended */
export type ProposalOutcome = 'accepted' | 'discarded'

interface ProposalsState {
  /** those that wait, oldest first */
  pending: Proposal[]
  /** the one the card and the 3D view show */
  shown: string | null
  /** how the last proposals ended, newest last (the conversation asks: spec 11 part 8) */
  settled: { id: string; title: string; outcome: ProposalOutcome; at: number }[]
  add: (p: Proposal) => void
  update: (id: string, patch: Partial<DesignProposal>) => void
  settle: (id: string, outcome: ProposalOutcome) => void
  show: (id: string) => void
  /** whether accepting a proposal of entries adds a file handed over to its entry (the person's choice at the card) */
  setFileAdd: (id: string, name: string, add: boolean) => void
}

const SETTLED_KEPT = 50

export const useProposals = create<ProposalsState>()((set) => ({
  pending: [],
  shown: null,
  settled: [],
  // a new proposal is the one shown: it is what the person was just told about
  add: (p) => set((s) => ({ pending: [...s.pending, p], shown: p.id })),
  update: (id, patch) => set((s) => ({ pending: s.pending.map((p) => (p.id === id && p.kind === 'design' ? { ...p, ...patch } : p)) })),
  settle: (id, outcome) => set((s) => {
    const p = s.pending.find((x) => x.id === id)
    if (!p) return s
    const pending = s.pending.filter((x) => x.id !== id)
    return {
      pending,
      shown: s.shown === id ? pending.at(-1)?.id ?? null : s.shown,
      settled: [...s.settled, { id, title: p.title, outcome, at: Date.now() }].slice(-SETTLED_KEPT)
    }
  }),
  show: (id) => set((s) => (s.pending.some((p) => p.id === id) ? { shown: id } : s)),
  setFileAdd: (id, name, add) => set((s) => ({
    pending: s.pending.map((p) => (p.id === id && p.kind === 'entries' && p.files ? { ...p, files: p.files.map((f) => (f.name === name ? { ...f, add } : f)) } : p))
  }))
}))

/** The proposal the card shows: the one chosen, else the newest */
export const shownProposal = (s: Pick<ProposalsState, 'pending' | 'shown'>): Proposal | null =>
  s.pending.find((p) => p.id === s.shown) ?? s.pending.at(-1) ?? null

let counter = 0
/** A proposal's id: short, and unlike a part's */
export const newProposalId = (): string => `p${Date.now().toString(36)}${(++counter).toString(36)}`
