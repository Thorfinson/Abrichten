import type { Lang, Project } from '../types/furniture'
import { BINDER_SECTIONS, DEFAULT_SECTIONS, binderHtml, type BinderOptions, type BinderSection } from './binder'
import type { BarSettings } from './barCutting'
import { workshopOf } from './workshopSettings'
import { DEFAULT_ROWS, collectDrillings, type RowSettings, type RowsMode } from './drillings'
import { workshopOutput } from './machiningOutput'
import { PLAN_VIEWS, planSetHtml, planSetSpecs, type PlanSheetSpec } from './planSet'
import { changeNames, modelFingerprint, revisionLine, withPrintedSet, type ChangeNames } from './planSetLog'
import type { PlanSetRevision } from '../types/furniture'
import { releaseSnapshot, releaseState, type EntriesTexts } from './release'
import { markFileName, releaseMarkOf, type ReleaseMark } from './releaseText'
import { DEFAULT_CUT_LIST_VIEW, cutList, cutListCsv, cutListFileName, cutListPrintHtml, type CutListView, type T } from './cutListDocument'
import { barPlan, barPlanCsv, barPlanFileName } from './barPlanDocument'
import type { PartNotesInput } from './partNotes'
import { drillingDiagramFiles, drillingListCsv, drillingListFileName, drillingListPrintFileName, drillingListPrintHtml } from './drillingDocument'
import { nestingFiles } from './nestingDocument'
import { DEFAULT_ORDER_SETTINGS, orderList } from './orderList'
import { orderFieldsOf, orderListCsv, orderListFileName, orderListPrintHtml, type OrderFields } from './orderListDocument'
import { drawnParts, shopDrawingsFileName, shopDrawingsHtml } from './binderDrawings'
import { dxfDocument, dxfFileName } from './dxfDocument'
import { assemblyInstructionDocument, instructionFileName } from './instructionDocument'
import { planAssembly } from './assemblySteps'
import { assemblyLinePictures } from './assemblyLinePictures'
import type { InstructionImages, StepLine } from './assemblyInstructions'
import { safeFileName } from './changedFile'
import type { SheetGrain } from './nesting'
import type { DesignFinding } from './findings'
import type { PlannedLoad } from './plannedLoad'
import { DEFAULT_FINDINGS_SETTINGS, findingsFileName, findingsHtml, findingsOfProject, type FindingsSettings } from './findingsDocument'
import { printTextsOf, type PrintTexts } from './textMarks'
import { textsOf } from './texts'

type SheetGrainSetting = SheetGrain
const SHEET_GRAINS_OK: SheetGrainSetting[] = ['width', 'height']

/**
 * A project's whole set of workshop documents, without the window (scripts/export-documents.mjs): the cut list, the bar
 * plan (CSV and print), the sheet layout (a sheet each), the drilling list and a drilling diagram per part, the shop drawings (all and
 * a sheet per part), the DXF, the order list, the assembly instruction, the plan set, the workshop binder and the list
 * of findings of every check — each
 * from the same builder the window's panel calls, so the window and the script give the same bytes for the same
 * settings, and each with the project's release mark (utils/releaseText). The settings (drilling rows, plan sections, the
 * day) are the panels' fields; missing ones take the panels' start values. The sheet size, kerf, rotation and grain and
 * the bar length, kerf and trim start at the project's workshop settings (Project.workshopSettings, decision 0265), as in
 * every panel; a script may still name others.
 *
 * A set is in one language (spec 13, decision 0433): its words and every text a person wrote in it. Each document says
 * its texts through a resolver of its own (utils/textMarks printTextsOf), handed to its builder, which counts what it
 * printed in the other language and with "†"; the set names, per file, its language and those counts.
 */

/** The documents a set holds, as `--only` names them */
export const DOCUMENT_KINDS = ['cutList', 'barPlan', 'nesting', 'drillingList', 'drillingDiagrams', 'shopDrawings', 'partDrawings', 'dxf', 'orderList', 'instruction', 'planSet', 'binder',
  // the one list of findings of every check (utils/findingsDocument, decision 0180)
  'findings',
  // the project's decisions log, a page of the design module and no workshop document (decision 0191)
  'decisionsLog'
] as const
export type DocumentKind = (typeof DOCUMENT_KINDS)[number]

/** The instruction's pictures: the window's 3D pictures (drawn for the set by a script that has WebGL, and handed in as
 *  `images`), or line pictures from the geometry where they are not there ('auto'); only the 3D pictures ('render');
 *  only line pictures ('lines'); or none */
export type PicturesSetting = 'auto' | 'render' | 'lines' | 'none'

/** What the documents are made for: the fields of the panels, in one object */
export interface DocumentSettings {
  /** the day the documents are dated (shop drawings, binder, a plan set not yet printed), YYYY-MM-DD */
  date: string
  csvDelimiter: ';' | ',' | '\t'
  /** the sheet layout (and the order list's sheets, the binder's layout) */
  sheet: { widthMm: number; heightMm: number; kerfMm: number; allowRotation: boolean; grain: SheetGrainSetting }
  /** the bar plan (and the order list's bars) */
  bars: BarSettings
  /** the 32 mm rows and the hardware bores, as the drilling panel has them */
  rows: RowSettings
  /** the sections a plan set draws besides its three views */
  planSections: PlanSheetSpec[]
  /** what the binder holds */
  binderSections: BinderSection[]
  /** the pictures of the instruction and the binder: line pictures from the model's geometry, the 3D pictures, or none */
  pictures: PicturesSetting
  /** the cut list's sort, filters and grouping (the panel's start: by number, all parts) */
  cutList: CutListView
  /** the order list's headings: what the lines are (the panel's start) or where the parts come from (decision 0135) */
  order: { groupBy: 'kind' | 'origin' }
  /** the decisions log: with who, when, source and wording (the entries panel's start), or without, for a log that may be published */
  decisionsLog: { provenance: boolean }
  /** the list of findings: the payload per shelf its statics are run for (the statics view's start value) */
  findings: FindingsSettings
}

/** The panels' start values, the sheet and the bars as the project's workshop settings (decision 0265); the day is the one
 *  of the project's last change (so the same file gives the same set) */
export function defaultDocumentSettings(project: Pick<Project, 'updatedAt'> & Partial<Pick<Project, 'workshopSettings'>>): DocumentSettings {
  const workshop = workshopOf(project)
  return {
    date: dayOf(project.updatedAt),
    csvDelimiter: ';',
    sheet: { ...workshop.sheet },
    bars: { ...workshop.bars },
    rows: { ...DEFAULT_ROWS },
    planSections: [],
    binderSections: [...DEFAULT_SECTIONS],
    pictures: 'auto',
    cutList: { ...DEFAULT_CUT_LIST_VIEW },
    order: { groupBy: 'kind' },
    decisionsLog: { provenance: true },
    findings: { ...DEFAULT_FINDINGS_SETTINGS }
  }
}

const pad = (n: number): string => String(n).padStart(2, '0')
/** The local day of a time ("2026-11-29"); today when the time is none */
export function dayOf(iso: string | undefined): string {
  const d = new Date(iso ?? '')
  const day = Number.isNaN(d.getTime()) ? new Date() : d
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`
}
/** A day as a time: its local noon, so every time zone's date of it is that day */
export function dayDate(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d, 12, 0, 0, 0)
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const ROWS_MODES: RowsMode[] = ['pins', 'all', 'off']
const SORT_COLS = ['nr', 'assemblyName', 'name', 'material', 'length', 'width', 'thickness']

/**
 * Settings as a script gives them (a JSON object, every field optional), over the start values: the settings used, and
 * what was refused, one line each (an unknown field, a value of the wrong kind). Nothing is guessed: a field that does
 * not read is a problem, not a default.
 */
export function readDocumentSettings(raw: unknown, project: Pick<Project, 'updatedAt'> & Partial<Pick<Project, 'workshopSettings'>>): { settings: DocumentSettings; problems: string[] } {
  const settings = defaultDocumentSettings(project)
  const problems: string[] = []
  if (raw === undefined || raw === null) return { settings, problems }
  if (!isObj(raw)) return { settings, problems: ['the settings are not a JSON object'] }
  const known = Object.keys(settings)
  for (const k of Object.keys(raw)) if (!known.includes(k)) problems.push(`unknown setting "${k}"`)
  const sub = <K extends keyof DocumentSettings>(key: K, check: (v: Record<string, unknown>, into: DocumentSettings[K]) => void): void => {
    const v = raw[key]
    if (v === undefined) return
    if (!isObj(v)) { problems.push(`"${key}" is an object`); return }
    const allowed = Object.keys(settings[key] as object)
    for (const k of Object.keys(v)) if (!allowed.includes(k)) problems.push(`unknown setting "${key}.${k}"`)
    check(v, settings[key])
  }
  const num = (path: string, v: unknown, min: number, set: (n: number) => void, strict = false): void => {
    if (v === undefined) return
    if (!isNum(v) || (strict ? v <= min : v < min)) problems.push(`"${path}" is a number ${strict ? 'above' : 'of at least'} ${min}`)
    else set(v)
  }
  if (raw.date !== undefined) {
    if (typeof raw.date !== 'string' || !DAY_RE.test(raw.date) || Number.isNaN(dayDate(raw.date).getTime()) || dayOf(dayDate(raw.date).toISOString()) !== raw.date) problems.push('"date" is a day, YYYY-MM-DD')
    else settings.date = raw.date
  }
  if (raw.csvDelimiter !== undefined) {
    if (raw.csvDelimiter !== ';' && raw.csvDelimiter !== ',' && raw.csvDelimiter !== '\t') problems.push('"csvDelimiter" is ";", "," or a tab')
    else settings.csvDelimiter = raw.csvDelimiter
  }
  sub('sheet', (v, s) => {
    num('sheet.widthMm', v.widthMm, 0, (n) => { s.widthMm = n }, true)
    num('sheet.heightMm', v.heightMm, 0, (n) => { s.heightMm = n }, true)
    num('sheet.kerfMm', v.kerfMm, 0, (n) => { s.kerfMm = n })
    if (v.allowRotation !== undefined) { if (typeof v.allowRotation !== 'boolean') problems.push('"sheet.allowRotation" is true or false'); else s.allowRotation = v.allowRotation }
    if (v.grain !== undefined) { if (!SHEET_GRAINS_OK.includes(v.grain as SheetGrainSetting)) problems.push('"sheet.grain" is "width" or "height"'); else s.grain = v.grain as SheetGrainSetting }
  })
  sub('bars', (v, s) => {
    num('bars.stockMm', v.stockMm, 0, (n) => { s.stockMm = n }, true)
    num('bars.kerfMm', v.kerfMm, 0, (n) => { s.kerfMm = n })
    num('bars.trimMm', v.trimMm, 0, (n) => { s.trimMm = n })
  })
  sub('rows', (v, s) => {
    if (v.mode !== undefined) { if (!ROWS_MODES.includes(v.mode as RowsMode)) problems.push('"rows.mode" is "pins", "all" or "off"'); else s.mode = v.mode as RowsMode }
    for (const k of ['spacing', 'startOffset', 'sideInset', 'diameter', 'depth', 'minHeight'] as const) {
      // null: the field is empty in the panel, and no rows are drilled from it (never a silent 0)
      if (v[k] === null) s[k] = null
      else num(`rows.${k}`, v[k], k === 'spacing' || k === 'diameter' ? 0 : -Infinity, (n) => { s[k] = n }, k === 'spacing' || k === 'diameter')
    }
    if (v.fromHardware !== undefined) { if (v.fromHardware !== null && typeof v.fromHardware !== 'boolean') problems.push('"rows.fromHardware" is true, false or null'); else s.fromHardware = v.fromHardware }
  })
  if (raw.planSections !== undefined) {
    if (!Array.isArray(raw.planSections) || !raw.planSections.every((x) => isObj(x) && PLAN_VIEWS.includes(x.view as never) && isNum(x.section) && Object.keys(x).every((k) => k === 'view' || k === 'section'))) {
      problems.push('"planSections" is a list of { "view": "front" | "side" | "top", "section": mm }')
    } else settings.planSections = raw.planSections.map((x) => ({ view: (x as PlanSheetSpec).view, section: (x as PlanSheetSpec).section }))
  }
  if (raw.binderSections !== undefined) {
    if (!Array.isArray(raw.binderSections) || !raw.binderSections.every((x) => BINDER_SECTIONS.includes(x as BinderSection))) problems.push(`"binderSections" is a list of ${BINDER_SECTIONS.join(', ')}`)
    else settings.binderSections = BINDER_SECTIONS.filter((x) => (raw.binderSections as string[]).includes(x))
  }
  if (raw.pictures !== undefined) {
    if (raw.pictures !== 'auto' && raw.pictures !== 'render' && raw.pictures !== 'lines' && raw.pictures !== 'none') problems.push('"pictures" is "auto", "render", "lines" or "none"')
    else settings.pictures = raw.pictures
  }
  sub('cutList', (v, s) => {
    if (v.sortCol !== undefined) { if (!SORT_COLS.includes(v.sortCol as string)) problems.push(`"cutList.sortCol" is one of ${SORT_COLS.join(', ')}`); else s.sortCol = v.sortCol as CutListView['sortCol'] }
    if (v.sortDir !== undefined) { if (v.sortDir !== 'asc' && v.sortDir !== 'desc') problems.push('"cutList.sortDir" is "asc" or "desc"'); else s.sortDir = v.sortDir }
    for (const k of ['filterText', 'filterMaterial', 'filterRole'] as const) {
      if (v[k] !== undefined) { if (typeof v[k] !== 'string') problems.push(`"cutList.${k}" is a text`); else (s as unknown as Record<string, unknown>)[k] = v[k] }
    }
    for (const k of ['groupIdentical', 'groupRole'] as const) {
      if (v[k] !== undefined) { if (typeof v[k] !== 'boolean') problems.push(`"cutList.${k}" is true or false`); else s[k] = v[k] as boolean }
    }
  })
  sub('order', (v, s) => {
    if (v.groupBy !== undefined) { if (v.groupBy !== 'kind' && v.groupBy !== 'origin') problems.push('"order.groupBy" is "kind" or "origin"'); else s.groupBy = v.groupBy }
  })
  sub('decisionsLog', (v, s) => {
    if (v.provenance !== undefined) { if (typeof v.provenance !== 'boolean') problems.push('"decisionsLog.provenance" is true or false'); else s.provenance = v.provenance }
  })
  sub('findings', (v, s) => {
    num('findings.payloadKg', v.payloadKg, 0, (n) => { s.payloadKg = n })
  })
  return { settings, problems }
}

// ── The plan set's revision line, as the window prints it ─────────────────────

/** "Rev. 3 · 29.11.2026 · Modell a1b2c3d4 · seit Rev. 2: …", and "(nicht gedruckt)" for a set not recorded; its parts
 *  named by `names` (utils/planSetLog changeNames: in the line's language, decision 0428), else as recorded */
export function revisionText(r: Pick<PlanSetRevision, 'n' | 'date' | 'fingerprint' | 'changes'>, printed: boolean, t: T, lang: string, names?: ChangeNames): string {
  return `${revisionLine(r, t, lang, r.n === 1, names)}${printed ? '' : ` (${t('planSet.notPrinted')})`}`
}

/**
 * The revision a plan set made now carries: the last recorded one when the model is still as it was then (the set on
 * paper is that revision: printed again, it says the same), else the one it would get, marked as not printed.
 */
export function planSetRevision(project: Project, at: Date, t: T, lang: string): { line: string; n: number; printed: boolean } {
  // its parts by their labels and names in the set's language, as a print says them (decision 0428)
  const names = changeNames(project, printTextsOf(project, lang === 'de' ? 'de' : 'en'))
  const last = project.planSets?.revisions.at(-1)
  if (last && last.fingerprint === modelFingerprint(project)) return { line: revisionText(last, true, t, lang, names), n: last.n, printed: true }
  const pending = withPrintedSet(project, at.toISOString()).revisions.at(-1)!
  return { line: revisionText(pending, false, t, lang, names), n: pending.n, printed: false }
}

// ── The binder's options, from the panel's fields or a script's settings ─────

export interface BinderFields {
  sections: BinderSection[]
  date: Date
  sheet: BinderOptions['sheet']
  bars: BarSettings
  rows: RowSettings
  planSections: PlanSheetSpec[]
  revision: string
  images?: InstructionImages
  /** What the optional design module says per part, for the binder's cut list and order list sections (decision 0391) */
  notes?: PartNotesInput
  /** The loads of the block about the piece's strength (utils/plannedLoad); missing: the statics view's start */
  load?: PlannedLoad
}

/** The binder's options as its panel gives them (the binder says the workshop's lines in its own texts: utils/binder) */
export function binderOptions(project: Project, f: BinderFields, t: T, lang: 'de' | 'en'): BinderOptions {
  return {
    sections: f.sections, date: f.date, sheet: f.sheet, bars: f.bars,
    workshop: workshopOutput(project, t, lang, f.rows),
    planSheets: planSetSpecs(f.planSections),
    planRevision: f.revision,
    ...(f.images ? { images: f.images } : {}),
    ...(f.notes ? { notes: f.notes } : {}),
    ...(f.load ? { load: f.load } : {})
  }
}

/**
 * What a choice of the binder's sections says about itself in the set's notes (decision 0391). The fasteners stood under
 * the binder's cut list until the binder got the order list as a section. A choice that names the cut list and no order
 * list — every settings file written before that — gets exactly the sections it names, as ever, and so a binder
 * without the fasteners: said here, never silently.
 */
export const binderSectionsNote = (sections: readonly BinderSection[]): string | undefined =>
  sections.includes('cutList') && !sections.includes('orderList')
    ? 'binder: the sections named hold the cut list and not the order list ("orderList"); the fasteners, which stood under the binder\'s cut list before, stand in the order list only, so this binder holds none'
    : undefined

// ── The sheet layout as one print ────────────────────────────────────────────

/**
 * Every sheet of every group in one print, as the binder prints its sheet layout alone (its "only this"): the sheet
 * layout's "print all sheets" and the set's nesting document, from one builder. At the project's workshop settings
 * (decision 0265) unless a script names another sheet.
 */
export function nestingPrintHtml(project: Project, ctx: { t: T; lang: 'de' | 'en'; release: ReleaseMark; date: Date; rows: RowSettings; sheet?: BinderOptions['sheet']; tx?: PrintTexts }): string {
  const w = workshopOf(project)
  const options = binderOptions(project, { sections: ['nesting'], date: ctx.date, sheet: ctx.sheet ?? w.sheet, bars: w.bars, rows: ctx.rows, planSections: [], revision: '' }, ctx.t, ctx.lang)
  return binderHtml(project, options, { t: ctx.t, lang: ctx.lang, release: ctx.release, ...(ctx.tx ? { tx: ctx.tx } : {}) })
}

/** "Regal_nesting_Entwurf.html", as a script names the print of the whole sheet layout */
// text-ok: a file name: the project's name as written, whatever the language of the document
export const nestingPrintFileName = (project: Pick<Project, 'name'>, ctx: { t: T; release: ReleaseMark }): string => markFileName(`${project.name}_nesting.html`, ctx.release, ctx.t)

// ── The bar plan as a print ──────────────────────────────────────────────────

/**
 * The bar plan on paper: the binder's bar plan section printed alone (its "only this") — the bar plan panel's print and
 * the set's bar plan document, from one builder (decision 0383). At the project's workshop settings (decision 0265)
 * unless a script names other bars.
 */
export function barPlanPrintHtml(project: Project, ctx: { t: T; lang: 'de' | 'en'; release: ReleaseMark; date: Date; rows: RowSettings; bars?: BarSettings; tx?: PrintTexts }): string {
  const w = workshopOf(project)
  const options = binderOptions(project, { sections: ['bars'], date: ctx.date, sheet: w.sheet, bars: ctx.bars ?? w.bars, rows: ctx.rows, planSections: [], revision: '' }, ctx.t, ctx.lang)
  return binderHtml(project, options, { t: ctx.t, lang: ctx.lang, release: ctx.release, ...(ctx.tx ? { tx: ctx.tx } : {}) })
}

// ── The whole set ────────────────────────────────────────────────────────────

export interface DocumentFile {
  /** the file's name in the folder, as the window would suggest it, made safe (utils/changedFile safeFileName) */
  file: string
  document: DocumentKind
  format: 'csv' | 'html' | 'svg' | 'dxf' | 'md'
  content: string
  /** the language of its words and texts: the set's (spec 13) */
  lang: Lang
  /** what it printed of the project's texts (spec 13): how many in the other language, with their tag, and how many
   *  with "†", no person having read them; null where its builder did not say its texts through the set's resolver,
   *  so the set cannot count them (the decisions log, the sheets and diagrams of a layout) */
  texts: DocumentTexts | null
  /** false: no workshop document, so it carries no release mark and no draft word in its name (the decisions log) */
  releaseMark?: false
  /** the part a per-part file is about, by label */
  part?: string
  /** a sheet of the layout: material, thickness and number */
  sheet?: { material: string; thickness: number; n: number }
}

/** What a document printed of the project's texts (utils/textMarks PrintTally): in the other language with their tag,
 *  and with "†" (written by a script or the assistant, read by no person) */
export interface DocumentTexts { tagged: number; unread: number }

/**
 * A print's resolver for one document of the set (utils/textMarks printTextsOf), and what it counted: null until a text
 * is said through it — a builder that makes its own resolver leaves it unused, and the set then says it did not count
 * (unknown is not zero).
 */
export function countedTexts(project: Pick<Project, 'textLanguage'>, lang: Lang): { tx: PrintTexts; texts: () => DocumentTexts | null } {
  const base = printTextsOf(project, lang)
  let said = false
  const say = <A extends unknown[], R>(f: (...a: A) => R) => (...a: A): R => { said = true; return f(...a) }
  const tx = Object.assign(say((...a: Parameters<PrintTexts>) => base(...a)), {
    lang: base.lang, textLanguage: base.textLanguage, shown: base.shown, matches: base.matches, pair: base.pair, tally: base.tally,
    print: say(base.print), printPair: say(base.printPair)
  }) as PrintTexts
  return { tx, texts: () => { if (!said) return null; const { tagged, unread } = base.tally(); return { tagged, unread } } }
}

export interface DocumentSetContext {
  t: T
  lang: 'de' | 'en'
  /** the 3D pictures (utils/assemblySnapshots), when the settings ask for them ("render") */
  images?: InstructionImages
  /** What the optional design module says per part (utils/partNotes): the check lists in the cut list and the shop
   *  drawings (a sheet per part too), the binder's cut list section and the state of the order list's lines, there and
   *  in the binder, as the window's panels show them with an entries file beside the project */
  notes?: PartNotesInput
  /** What it says at an assembly step (by its id), on that step's page of the instruction, as the step panel prints it */
  designSteps?: (stepId: string) => StepLine[]
  /** The project's decisions log as the optional design module builds it from the entries file beside the project
   *  (design/decisionsLog, the builder the entries panel calls), under its fixed name; or why there is none to write */
  decisionsLog?: { file: string; content: string } | { none: string }
  /** The entries file beside the project, as a release reads its translations (decision 0428): the mark of every
   *  document says when they changed since the release. Missing: nothing is said of them */
  entries?: EntriesTexts | null
  /** The entries not OK yet, for the list of findings (utils/findings DesignFinding); null or missing: no entries file */
  designFindings?: DesignFinding[] | null
}

export interface DocumentSet {
  files: DocumentFile[]
  release: ReleaseMark
  releaseState: ReturnType<typeof releaseState>['state']
  /** the model's fingerprint of the plan sets (utils/planSetLog modelFingerprint), named on the binder's cover */
  modelFingerprint: string
  /** the fingerprint a release now would keep (utils/release releaseSnapshot) */
  releaseFingerprint: string
  /** the plan set's revision as the set writes it */
  planRevision: { n: number; printed: boolean }
  /** the language the project's texts are written in (Project.textLanguage); null: not stated, every text is printed as
   *  written */
  textLanguage: Lang | null
  /** what the set says about itself: the pictures, documents with nothing in them */
  notes: string[]
}

/** The documents of the project as they are, for these settings (all kinds, or those named) */
export function documentSet(project: Project, settings: DocumentSettings, ctx: DocumentSetContext, only: readonly DocumentKind[] = DOCUMENT_KINDS): DocumentSet {
  const { t, lang } = ctx
  // the mark of every document, with what changed in the translations of the entries file where one is handed in (E88)
  const release = releaseMarkOf(project, t, lang, ctx.entries ? { entries: ctx.entries } : {})
  const date = dayDate(settings.date)
  const want = (k: DocumentKind): boolean => only.includes(k)
  const files: DocumentFile[] = []
  const notes: string[] = []
  // a document with the texts it counted (`counted`: the resolver it said them through; none: not counted)
  const add = (f: Omit<DocumentFile, 'lang' | 'texts'>, counted?: { texts: () => DocumentTexts | null }): void => {
    files.push({ ...f, lang, texts: counted?.texts() ?? null })
  }
  // each document's own resolver: its texts counted apart from the others'
  const texts = (): { tx: PrintTexts; texts: () => DocumentTexts | null } => countedTexts(project, lang)
  const base = { t, lang, release }
  const named = { t, release }
  // the words of a builder with a document's resolver, for the builders that take one (each part of spec 13 its own)
  const withTexts = <W extends object>(words: W, c: { tx: PrintTexts }): W & { tx: PrintTexts } => ({ ...words, tx: c.tx })

  if (want('cutList')) {
    const list = cutList(project, settings.cutList, t, lang, ctx.notes)
    const c = { ...base, csvDelimiter: settings.csvDelimiter }
    const csv = texts(), html = texts()
    add({ file: cutListFileName(project, 'csv', named), document: 'cutList', format: 'csv', content: cutListCsv(project, list, withTexts(c, csv)) }, csv)
    add({ file: cutListFileName(project, 'html', named), document: 'cutList', format: 'html', content: cutListPrintHtml(project, list, withTexts(c, html)) }, html)
  }

  const revision = planSetRevision(project, date, t, lang)
  // the payload the set's findings are worked out for, so the papers and the list speak of one load
  const load: PlannedLoad = { payloadKg: settings.findings.payloadKg }
  const binderFields = (sections: BinderSection[], images?: InstructionImages): BinderFields => ({
    sections, date, sheet: { widthMm: settings.sheet.widthMm, heightMm: settings.sheet.heightMm, kerfMm: settings.sheet.kerfMm, allowRotation: settings.sheet.allowRotation, grain: settings.sheet.grain },
    bars: settings.bars, rows: settings.rows, planSections: settings.planSections, revision: revision.line, images, load,
    ...(ctx.notes ? { notes: ctx.notes } : {})
  })
  if (want('barPlan')) {
    // the bar plan as its panel exports and prints it (decision 0383): the CSV, and the binder's section printed alone
    const csv = texts(), html = texts()
    add({ file: barPlanFileName(project, 'csv', named), document: 'barPlan', format: 'csv', content: barPlanCsv(project, barPlan(project, settings.bars, t, csv.tx), withTexts({ ...base, csvDelimiter: settings.csvDelimiter }, csv)) }, csv)
    add({ file: barPlanFileName(project, 'html', named), document: 'barPlan', format: 'html', content: barPlanPrintHtml(project, { ...base, date, rows: settings.rows, bars: settings.bars, tx: html.tx }) }, html)
  }

  if (want('nesting')) {
    // each sheet in the set's language (its parts' names), each counting what it says itself (E64)
    const sheets = nestingFiles(project, { ...settings.sheet }, { ...named, lang })
    if (sheets.length === 0) notes.push('nesting: no sheet (no sheet parts that count, or no usable sheet size)')
    for (const s of sheets) add({ file: s.fileName, document: 'nesting', format: 'svg', content: s.svg, sheet: { material: s.group.materialName, thickness: s.group.thickness, n: s.sheetIndex + 1 } }, { texts: () => s.texts })
    // every sheet in one print, as the sheet layout's "print all sheets" makes it
    const print = texts()
    if (sheets.length) add({ file: nestingPrintFileName(project, named), document: 'nesting', format: 'html', content: nestingPrintHtml(project, { t, lang, release, date, rows: settings.rows, sheet: settings.sheet, tx: print.tx }) }, print)
  }

  const plan = collectDrillings(project, settings.rows)
  if (want('drillingList')) {
    const csv = texts(), html = texts()
    add({ file: drillingListFileName(project, named), document: 'drillingList', format: 'csv', content: drillingListCsv(project, plan, withTexts({ ...base, csvDelimiter: settings.csvDelimiter }, csv)) }, csv)
    // the list as the drilling panel prints it, grouped by part
    add({ file: drillingListPrintFileName(project, named), document: 'drillingList', format: 'html', content: drillingListPrintHtml(project, plan, withTexts(base, html)) }, html)
  }
  if (want('drillingDiagrams')) {
    const diagrams = drillingDiagramFiles(project, plan, base)
    if (diagrams.length === 0) notes.push('drillingDiagrams: no part has a drilling')
    for (const d of diagrams) add({ file: d.fileName, document: 'drillingDiagrams', format: 'svg', content: d.svg, part: d.part.label }, { texts: () => d.texts })
  }

  const workshop = workshopOutput(project, t, lang, settings.rows)
  const drawing = { lang, t, workshop, release, date, ...(ctx.notes ? { notes: ctx.notes } : {}) }
  if (want('shopDrawings')) {
    const all = texts()
    add({ file: shopDrawingsFileName(project, named), document: 'shopDrawings', format: 'html', content: shopDrawingsHtml(project, { ...drawing, tx: all.tx }) }, all)
  }
  if (want('partDrawings')) {
    // each part's sheet by its label in the set's language (its file name too)
    for (const p of drawnParts(project, textsOf(project, lang))) {
      const one = texts()
      add({ file: shopDrawingsFileName(project, named, p), document: 'partDrawings', format: 'html', content: shopDrawingsHtml(project, { ...drawing, tx: one.tx }, p.id), part: p.label }, one)
    }
  }

  if (want('dxf')) {
    const dxf = texts()
    add({ file: dxfFileName(project, 'cutList', named), document: 'dxf', format: 'dxf', content: dxfDocument(project, { ...base, rows: settings.rows, tx: dxf.tx }) }, dxf)
  }

  if (want('orderList')) {
    const s = settings.sheet
    const list = orderList(project, { ...DEFAULT_ORDER_SETTINGS, sheetWidthMm: s.widthMm, sheetHeightMm: s.heightMm, kerfMm: s.kerfMm, allowRotation: s.allowRotation, sheetGrain: s.grain, bars: settings.bars, groupBy: settings.order.groupBy }, lang, ctx.notes)
    const fields: OrderFields = orderFieldsOf(list)
    const c = { ...base, csvDelimiter: settings.csvDelimiter }
    const csv = texts(), html = texts()
    add({ file: orderListFileName(project, 'csv', named), document: 'orderList', format: 'csv', content: orderListCsv(list, fields, withTexts(c, csv)) }, csv)
    add({ file: orderListFileName(project, 'html', named), document: 'orderList', format: 'html', content: orderListPrintHtml(project, list, fields, withTexts(c, html)) }, html)
  }

  if (want('findings')) {
    // every check worked out for the project as it is; every finding, whatever its severity
    // said through the document's own resolver, so its head line and the manifest count what it prints
    const html = texts()
    const list = findingsOfProject(project, t, lang, settings.findings, ctx.designFindings ?? null, html.tx)
    add({ file: findingsFileName(project, named), document: 'findings', format: 'html', content: findingsHtml(project, list, list.findings, withTexts(base, html)) }, html)
  }

  const lines = (): InstructionImages => assemblyLinePictures(project, planAssembly(project), t('montage.linePicture'))
  const drawn = settings.pictures === 'render' || (settings.pictures === 'auto' && ctx.images)
  const pictures = (): InstructionImages | undefined => drawn ? ctx.images : settings.pictures === 'none' ? undefined : lines()
  if (want('instruction')) {
    const html = texts()
    add({ file: instructionFileName(project, named), document: 'instruction', format: 'html', content: assemblyInstructionDocument(project, withTexts({ ...base, images: pictures(), load, ...(ctx.designSteps ? { design: ctx.designSteps } : {}) }, html)) }, html)
  }

  if (want('planSet')) {
    const html = texts()
    // text-ok: a file name: the project's name as written, whatever the language of the documents
    add({ file: markFileName(`${project.name}_plan_set.html`, release, t), document: 'planSet', format: 'html', content: planSetHtml(project, planSetSpecs(settings.planSections), { t, lang, release, revision: revision.line, tx: html.tx }) }, html)
  }
  if (want('binder')) {
    const images = settings.binderSections.includes('assembly') ? pictures() : undefined
    const html = texts()
    // text-ok: a file name: the project's name as written, whatever the language of the documents
    add({ file: markFileName(`${project.name}_binder.html`, release, t), document: 'binder', format: 'html', content: binderHtml(project, binderOptions(project, binderFields(settings.binderSections, images), t, lang), { ...base, tx: html.tx }) }, html)
    const said = binderSectionsNote(settings.binderSections)
    if (said) notes.push(said)
  }
  if (want('instruction') || (want('binder') && settings.binderSections.includes('assembly'))) {
    if (drawn) notes.push(ctx.images ? 'pictures: the window\'s 3D pictures, drawn with WebGL in a hidden window; they can differ on other graphics hardware' : 'pictures: none (the 3D pictures were not drawn)')
    else if (settings.pictures !== 'none') notes.push('pictures: line pictures from the model geometry (each part as its box), not the 3D rendering of the window')
  }

  // the decisions log is the design module's page, handed in built: without an entries file that reads there is none
  if (want('decisionsLog')) {
    const log = ctx.decisionsLog
    if (log && 'content' in log) add({ file: log.file, document: 'decisionsLog', format: 'md', content: log.content, releaseMark: false })
    else notes.push(`decisionsLog: not written (${log?.none ?? 'no entries file beside the project'})`)
  }

  return {
    files: uniqueNames(files),
    release,
    releaseState: releaseState(project).state,
    modelFingerprint: modelFingerprint(project),
    releaseFingerprint: releaseSnapshot(project).fingerprint,
    planRevision: { n: revision.n, printed: revision.printed },
    textLanguage: project.textLanguage === 'de' || project.textLanguage === 'en' ? project.textLanguage : null,
    notes
  }
}

/** Every file name safe and once only: a second file of the same name gets " (2)" before its extension */
function uniqueNames(files: DocumentFile[]): DocumentFile[] {
  const seen = new Set<string>()
  return files.map((f) => {
    const safe = safeFileName(f.file)
    let name = safe
    for (let i = 2; seen.has(name.toLowerCase()); i++) {
      const dot = safe.lastIndexOf('.')
      name = dot > 0 ? `${safe.slice(0, dot)} (${i})${safe.slice(dot)}` : `${safe} (${i})`
    }
    seen.add(name.toLowerCase())
    return { ...f, file: name }
  })
}
