import type { Assembly, Board, BoardCutout, BoardRole, PartOrigin, Project, Room } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { getMaterialById } from '../data/materials'
import { assemblyPath } from './assemblyTree'
import { edgeBandingLengthMm } from './boardFace'
import { cuttingDims, grainText, isSawn, type GrainRelation } from './cuttingDims'
import { csvCell, escapeHtml } from './textSafety'
import { formatNumber } from './units'
import { groupByRole, roleKey, type RoleGroup } from './boardRole'
import { cutoutPurposeText } from './roomText'
import { finishNoteOf, finishOf, finishText } from './surfaceFinish'
import { doubledWordsIn, joinLabels, partLabels, partLabelsIn, partOrder, partTitle } from './partLabel'
import { isLang, otherLang, printedText, printText, textsOf, type Lang, type TextHolder, type TextOwner, type TextPair } from './texts'
import { printTextsFoot, printTextsLine, printTextsOf, type PrintTally, type PrintTexts } from './textMarks'
import { describeCutouts } from './cutoutText'
import { cutoutProblemKey, cutoutWarnings, type CutoutProblem } from './geometry'
import { bandedEdges } from './faceDrawing'
import { describeMachining, jointMachining } from './machining'
import { hasEndCuts } from './endCuts'
import { markCsv, markFileName, withReleaseMark, type ReleaseMark } from './releaseText'
import { partNoteLines, partNoteWarn, partNoteWords, type PartNotesInput } from './partNotes'
import { pieceNote, pieces } from './pieces'
import { STATE_COLORS } from './stateColors'
import { partNoteChipItems, type ChipItem } from './stateChipItems'

/**
 * The cut list as a document (CSV and print), for the cut list panel (components/panels/CuttingList.tsx) and for a
 * script (scripts/export-documents.mjs): the same rows, the same cells, the same words, so the window and the script
 * write the same bytes for the same view and settings. Every sawn part that counts with its cut size (utils/cuttingDims),
 * grain, edge banding, cutouts, machining and role; the parts not sawn as items, so that no part is missing silently;
 * and what the list leaves out. It lists what is sawn (decision 0384): the bar plan is an output of its own
 * (utils/barPlanDocument, decision 0383), and the fasteners stand in the order list (utils/orderList). Nothing here
 * reads React or the window.
 *
 * In two languages (spec 13, decision 0425): the list is said in one language, the output's — every text a person
 * wrote through a print's resolver (utils/textMarks printTextsOf: its tag where it stands in the other language, "†"
 * where no person read it), a part's label in that language (utils/partLabel partLabelsIn), a material's name as its
 * two names say it — and is the same list in both: its rows, groups, order and counts come from the fields' texts as
 * the file holds them (`keys`, the group key), never from the words a language gives them. The print and the CSV say
 * in a line what the list printed in the other language and what no person read (printTextsLine, printTextsFoot).
 */

export type T = (key: string, options?: Record<string, unknown>) => string

/** The resolver a list says its texts with: a print's (utils/textMarks printTextsOf), which also counts what it marked */
export type ListTexts = PrintTexts

/** The words a filter is held against in one language: a part's name, its assembly's path, its label */
interface FindWords { name: (b: Board) => string; path: (assemblyId: string) => string; labels: Map<string, string> }

export type CutSortCol = 'nr' | 'assemblyName' | 'name' | 'material' | 'length' | 'width' | 'thickness'
export type CutSortDir = 'asc' | 'desc'
/** '' = every part, 'none' = parts without a role */
export type RoleFilter = '' | 'none' | BoardRole

/** How the list is looked at: the panel's sort, filters and grouping; a script takes the panel's start */
export interface CutListView {
  sortCol: CutSortCol
  sortDir: CutSortDir
  filterText: string
  filterMaterial: string
  filterRole: RoleFilter
  groupIdentical: boolean
  groupRole: boolean
  /** Only the parts with an open entry of the design module (cutRowHasOpen); missing: every part. A filter as the
   *  others: the print and the CSV of a filtered list say that they are (scopeNotes) */
  filterOpen?: boolean
}

/** The cut list as the panel opens */
export const DEFAULT_CUT_LIST_VIEW: CutListView = {
  sortCol: 'nr', sortDir: 'asc', filterText: '', filterMaterial: '', filterRole: '', groupIdentical: false, groupRole: false
}

export interface CutRow {
  /** Sort key of the part label: assembly in tree order, then its number (utils/partLabel) */
  nr: number
  /** Part label(s), "Regal 2"; several when identical parts are grouped */
  labels: string[]
  /** The part(s) of the row by id, in the order of `labels`: what a document reads to find a part's own row
   *  (cutListOfPart). Two parts can share a label (`doubled`); an id is one part */
  ids: string[]
  /** The assembly's path, the part's name and its material's, as the list says them in its language (with a tag or
   *  "†" where a print marks them) */
  assemblyName: string
  name: string
  materialId: string
  material: string
  /** What the columns sort by: the fields' texts as the file holds them (a material by its name of the field `name`),
   *  so the list has the same order in both languages */
  keys: { assemblyName: string; name: string; material: string }
  /** The text filter found the row only in the other language: its words in that language hold the filter's text */
  foundIn?: Lang
  role?: BoardRole
  /** Where the part comes from (Board.origin) */
  origin?: PartOrigin
  /** Longer face side, shorter face side, thickness (utils/cuttingDims) */
  length: number
  width: number
  thickness: number
  grain: GrainRelation | null
  /** The structural check relies on the grain direction (utils/cuttingDims grainRequired) */
  grainRequired: boolean
  ebLabel: string
  /** Cutouts as the workshop reads them (utils/cutoutText), '; ' between */
  cutLabel: string
  /** The surface finish (utils/surfaceFinish, decision 0136), then the machining steps and miters as the workshop reads
   *  them (utils/machining describeMachining), '; ' between */
  machLabel: string
  /** a cutout a resize cut back or left out (utils/geometry cutoutWarnings): said in its text, and the row's flag is marked */
  cutWarn: boolean
  /** a step that does not fit, or a miter the model stops short of: said in the column, marked */
  machWarn: boolean
  /** The part's check list and what is not OK yet, from the optional design module (utils/partNotes); empty without it */
  designLines: string[]
  /** a check line asks for attention: marked */
  designWarn: boolean
  /** The same as items of a state chip (utils/stateChipItems), each entry by its id, the requirements met as ok: what
   *  the panel shows in place of the lines */
  designItems: ChipItem[]
  ebMm: number
  /** Banded edges without a band thickness: sawn to the model size (utils/cuttingDims cutFace) */
  bandMissing: boolean
  /** The length is the length over the long points ("Spitzmaß"): an end of the part is sawn at an angle (decision
   *  0379). The machining column lists the cuts; the bar plan names the piece so too (utils/barPlanDocument). Missing:
   *  between two square ends */
  lengthNote?: string
  qty?: number
}

/** What the design module says of a row that is still open: a requirement not met or not known, an entry not OK yet
 *  (utils/stateChipItems; the requirements met are its other items) */
export const cutRowOpen = (r: Pick<CutRow, 'designItems'>): ChipItem[] => r.designItems.filter((i) => i.state !== 'ok')

/** A row has something open in the design module: an open item, or a note that warns without naming its entries */
export const cutRowHasOpen = (r: Pick<CutRow, 'designItems' | 'designWarn'>): boolean => r.designWarn || cutRowOpen(r).length > 0

/** A part that is not sawn (an appliance, a bought part): listed as an item, with its size as modelled */
export interface ItemRow {
  /** The part, by its id: what the outputs are compared by (utils/outputCrossCheck), never its words */
  id: string
  label: string
  name: string
  assemblyName: string
  role?: BoardRole
  width: number
  height: number
  depth: number
}

/** How the cut list shows lengths: a mm value as a number in the display unit, and that unit. */
export interface LengthFormat {
  fmt: (mm: number) => string
  unit: string
  lang: string
  materialName: (materialId: string) => string
}

/** Lengths in the project's display unit (status bar), as plain numbers: the headers name the unit. A material by its
 *  name in the language, as its two names say it (`tx.printPair`: the other's with its tag where it has none). */
export function lengthFormat(project: Pick<Project, 'displayUnit' | 'customMaterials' | 'textLanguage'>, lang: 'de' | 'en', tx: ListTexts = printTextsOf(project, lang)): LengthFormat {
  return {
    fmt: (mm) => formatNumber(mm, project.displayUnit, lang), unit: project.displayUnit, lang,
    materialName: (id) => {
      const m = getMaterialById(id, project.customMaterials)
      return m ? tx.printPair(m) : id
    }
  }
}

/** A cut-out's path among its part's texts; null for a cut-out the rule cannot address (no usable id, known defect E55) */
const cutoutPath = (c: Pick<BoardCutout, 'id'>): string | null => (typeof c.id === 'string' && c.id && !/[.[\]]/.test(c.id) ? `cutouts[id:${c.id}].purpose` : null)

/**
 * What a cut-out is for, in the output's language (spec 07, spec 13): its purpose and the room element it frees as the
 * resolver says them, put in words by the one rule (utils/roomText cutoutPurposeText), which is handed the words said —
 * the cut-out's purpose, and a room whose elements carry their said names and no translations. For every output that
 * names a cut-out's purpose (the DXF and the shop drawings too).
 */
export function purposeSaid(room: Room | undefined, say: ListTexts, t: T): (b: Board) => (c: BoardCutout) => string | undefined {
  const said: Room | undefined = room && { ...room, elements: room.elements.map((e) => ({ ...e, name: say('roomElement', e, 'name'), translations: undefined })) }
  return (b) => (c) => {
    const path = cutoutPath(c)
    // text-ok: a cut-out the rule cannot address keeps its purpose as the file holds it (known defect E55)
    const purpose = path ? say('board', b, path) : c.purpose
    return cutoutPurposeText({ roomElementId: c.roomElementId, purpose }, said, t)
  }
}

/** "E1 hinten + E3 links · 2 mm": each banded edge with its name in the room (utils/faceDrawing
 *  bandedEdges), and the band thickness the cut size allows for */
function edgeBandingLabel(board: Board, t: T): string {
  const edges = bandedEdges(board).map((e) => `${e.key.toUpperCase()} ${t(`cutout.edge.${e.room}`)}`).join(' + ')
  const mm = board.edgeBanding?.thickness
  return edges && mm ? `${edges} · ${mm} mm` : edges
}

/** The total edge banding in metres, in the reader's numbers: "5,73" (German), "5.73" (English); the same on the screen,
 *  in print and in the CSV */
export const edgeBandingMetres = (mm: number, lang: string): string =>
  (mm / 1000).toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false })

/** "längs", or "längs – Pflicht (Statik)" where the structural check relies on the direction (utils/cuttingDims grainText) */
export const cutGrainText = (r: Pick<CutRow, 'grain' | 'grainRequired'>, t: T): string => grainText(r, (key, params) => t(key, params ?? {}))

/** A cutout a resize cut back or left out, in words (utils/geometry cutoutWarnings): in the list, the CSV, the print and the DXF */
export const cutoutWarningText = (w: { n: number; problem: CutoutProblem; other?: number }, t: T): string =>
  t('cutout.warning', { n: w.n, text: t(cutoutProblemKey(w), { n: w.other }) })

/** Everything the list shows, worked out once for a view */
export interface CutList {
  /** Every sawn part that counts, before filters */
  rawRows: CutRow[]
  /** What is not sawn (appliances, bought parts): no cut size, no sheet, listed as items */
  itemRows: ItemRow[]
  /** The role column and controls appear once a part has a role; the cutout and machining columns once a part has one */
  rolesUsed: boolean
  cutsUsed: boolean
  machUsed: boolean
  /** The design column's heading, when the design module names a part (utils/partNotes); else undefined and no column */
  designColumn?: string
  /** How many of the parts listed have an open entry of the design module, of how many: counted after the text,
   *  material and role filters and before `filterOpen`, so the line above the table says the same with that filter on */
  designOpen: { parts: number; of: number }
  /** The filter and grouping by role in effect (none until roles are used) */
  filterRole: RoleFilter
  groupRole: boolean
  groupIdentical: boolean
  /** Filtered (and grouped and sorted) rows */
  filtered: CutRow[]
  sorted: CutRow[]
  roleGroups: RoleGroup<CutRow>[]
  /** The rows as listed: numbering, print and CSV follow this order */
  shown: CutRow[]
  uniqueMaterials: { id: string; label: string }[]
  totalEdgeBandingMm: number
  /** banded parts whose band has no thickness: sawn to the model size (said, not assumed) */
  bandMissing: number
  totalPieces: number
  hiddenCount: number
  /** two counting assemblies with the same short word give the same labels */
  doubled: string[]
  /** what the list leaves out: unticked assemblies and an active filter, said in print and CSV as on screen */
  scopeNotes: string[]
  /** Columns of the table and the print: the role column only once roles are used */
  columnCount: number
  /** What the list said in the other language and what no person read, counted once per text over the rows as listed
   *  (a filter's hidden rows not) and the items: the line the print and the CSV say about its texts (listTextsLines).
   *  Taken when the list was made; with a resolver passed in, what that resolver had counted by then. */
  tally: PrintTally
  /** The texts each part's row said, by the part's id: what a document that prints the list says again through its
   *  own resolver, so its head line counts them (cutListTexts, sayAgain) */
  saidBy: ReadonlyMap<string, readonly SaidText[]>
}

/** A text a list said: a person's text by its owner and path, or a name kept as two fields (a material, a fitting) */
export type SaidText = { kind: TextOwner; owner: TextHolder & object; path: string } | { pair: TextPair }

/**
 * A resolver that says each text through `tx` and notes it: what a list hands a document so that the document's own
 * resolver counts the list's texts once (sayAgain). `take` hands what was said since the last take.
 */
export function recordingTexts(tx: ListTexts): { say: ListTexts; take: () => SaidText[] } {
  let heard: SaidText[] = []
  const text = (kind: TextOwner, owner: TextHolder & object, path: string): string => { heard.push({ kind, owner, path }); return tx(kind, owner, path) }
  const say = Object.assign(text, tx, { print: text, printPair: (item: TextPair): string => { heard.push({ pair: item }); return tx.printPair(item) } }) as ListTexts
  return { say, take: () => { const out = heard; heard = []; return out } }
}

/** Says the texts a list said again through `tx`: a document counts what it prints, each text once (decision 0425) */
export function sayAgain(said: Iterable<SaidText>, tx: ListTexts): void {
  for (const s of said) {
    if ('pair' in s) tx.printPair(s.pair)
    else tx(s.kind, s.owner, s.path)
  }
}

/** The texts of a cut list's rows as listed and of its items: what a document that prints it says again */
export const cutListTexts = (list: Pick<CutList, 'shown' | 'itemRows' | 'saidBy'>): SaidText[] =>
  [...list.shown.flatMap((r) => r.ids), ...list.itemRows.map((r) => r.id)].flatMap((id) => list.saidBy.get(id) ?? [])

/** The tally a document says about a list's texts: with its own resolver, the list's texts said again through it and
 *  what it had counted besides; without one, the list's own */
export function documentTally(said: () => Iterable<SaidText>, own: PrintTally, tx: ListTexts | undefined): PrintTally {
  if (!tx) return own
  sayAgain(said(), tx)
  return tx.tally()
}

/** A list print's title and the tally of its head line: the project's name said through the document's resolver
 *  (which counts it with the list's texts), else as listTitle says it beside the list's own count */
export function documentTitle(project: Pick<Project, 'name' | 'translations' | 'textLanguage'>, lang: Lang, said: () => Iterable<SaidText>, own: PrintTally, tx: ListTexts | undefined): { name: string; tally: PrintTally } {
  if (!tx) return listTitle(project, lang, own)
  sayAgain(said(), tx)
  const name = tx('project', project, 'name')
  return { name, tally: tx.tally() }
}

/**
 * The cut list of the parts that count, for a view (sort, filters, grouping). `notes`: what
 * the optional design module says per part (utils/partNotes, the type the shop drawings read too; the window's
 * design/DesignMarks usePartNotes, the command's entries file beside the project): without it the list is as before.
 * With it a column appears once a part has lines (table, print, CSV), identical parts with other lines are not grouped
 * together, and `problem` is said with the scope notes.
 *
 * `tx`: the resolver the list says its texts with, in its language (spec 13; missing: a print's in `lang`). A document
 * that holds several lists (the workshop binder) passes its one resolver, so its head line counts them all. The rows,
 * their order and groups, the filter's hits and the counts are the same in both languages (decision 0425).
 */
export function cutList(project: Project, view: CutListView, t: T, lang: 'de' | 'en', notes?: PartNotesInput, tx: ListTexts = printTextsOf(project, lang)): CutList {
  // Every text of a row is said through `say`, which notes it for the row's part: the list's own resolver (tx) then
  // counts the texts of the rows as listed, once each, and none of a row a filter hides (its head line, printTextsLine)
  const { say, take } = recordingTexts(printTextsOf(project, lang))
  const saidBy = new Map<string, SaidText[]>()
  const sayFor = <R>(id: string, make: () => R): R => { take(); const r = make(); saidBy.set(id, take()); return r }
  const tt = (k: string, v?: Record<string, unknown>): string => t(k, v ?? {})

  // what a cutout is for, with the room element it frees (spec 07): in the list, the CSV, the print and the DXF
  const purposeOf = purposeSaid(project.room, say, t)
  // the part's surface finish, its own or its role's (utils/surfaceFinish): in the list, the CSV and the print
  const finishLine = (b: Board): string => { const f = finishOf(b, project.roleFinishes); return f ? `${t('finish.label')}: ${finishText(f, tt, b, finishNoteOf(b, project, say))}` : '' }
  const labels = partLabelsIn(project.assemblies, tx)
  const words = partNoteWords(t)
  const pathOf = (id: string): string => assemblyPath(project.assemblies, id, (a) => say('assembly', a, 'name'))

  // Build raw rows: length × width × thickness, the way the part is cut
  const rawRows: CutRow[] = []
  const order = partOrder(project.assemblies)
  // what the joints ask of the parts (a dado's groove, a miter), and the other part by its label
  const joints = jointMachining(project)
  const byId = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  const partWord = (id: string): string => { const b = byId.get(id); return b ? partTitle(labels.get(id), say('board', b, 'name')) : id }
  // the pieces of several plates among the parts that count (utils/pieces): each plate's row says so
  const onePiece = pieces(activeAssemblies(project).flatMap((a) => a.boards)).pieces
  // identical parts are grouped by what their cells say in the words of the fields as the file holds them, so the same
  // parts are one row in both languages (decision 0425): only worked out when the list groups
  const groupKeys = new Map<string, string>()
  // text-ok: the group key, the labels as the file holds them
  const storedLabels = view.groupIdentical ? partLabels(project.assemblies) : new Map<string, string>()
  // text-ok: the group key, the words of the fields as the file holds them (part-name-ok: the label goes with it)
  const storedWord = (id: string): string => { const b = byId.get(id); return b ? partTitle(storedLabels.get(id), b.name) : id }
  const storedFinish = (b: Board): string => { const f = finishOf(b, project.roleFinishes); return f ? finishText(f, tt, b) : '' }
  const storedPurpose = (c: BoardCutout): string | undefined => cutoutPurposeText(c, project.room, t)
  const assemblyOf = new Map<string, Assembly>()
  for (const assembly of activeAssemblies(project)) {
    for (const board of assembly.boards) {
      if (!isSawn(board)) continue   // appliances and bought parts: listed as items below (itemRows)
      assemblyOf.set(board.id, assembly)
      const mat = getMaterialById(board.materialId, project.customMaterials)
      const dims = cuttingDims(board, mat)
      const cutProblems = cutoutWarnings(board)
      const note = notes?.notes.get(board.id)
      const row = sayFor(board.id, (): CutRow => {
        const machining = describeMachining(board, joints, t, partWord)
        return {
          nr: order.get(board.id) ?? 0,
          labels: [labels.get(board.id) ?? ''],
          ids: [board.id],
          assemblyName: pathOf(assembly.id),
          name: say('board', board, 'name'), // part-name-ok: the label has its own column (labels)
          materialId: board.materialId,
          material: mat ? say.printPair(mat) : board.materialId,
          // text-ok: the sort keys, the fields' texts as the file holds them (part-name-ok: the label has its own column)
          keys: { assemblyName: assemblyPath(project.assemblies, assembly.id), name: board.name, material: mat ? mat.name : board.materialId },
          role: board.role,
          origin: board.origin,
          length: dims.length,
          width: dims.width,
          thickness: dims.thickness,
          grain: dims.grain,
          grainRequired: dims.grainRequired,
          ebLabel: edgeBandingLabel(board, t),
          // what is built, then what a resize cut back or left out (geometry cutoutWarnings): never silently;
          // each with what it is for (spec 07)
          cutLabel: [...describeCutouts(board, t, purposeOf(board)).map((c) => c.text), ...cutProblems.map((w) => cutoutWarningText(w, t))].join('; '),
          cutWarn: cutProblems.length > 0,
          // that it is one piece with other plates (decision 0223), then its surface finish (decision 0136), then the machining
          machLabel: [pieceNote(onePiece, board.id, t, partWord), finishLine(board), ...machining.map((m) => m.text)].filter(Boolean).join('; '),
          machWarn: machining.some((m) => m.warn),
          designLines: partNoteLines(note, words),
          designWarn: partNoteWarn(note),
          designItems: partNoteChipItems(note, (k) => t(`design.notOk.${k}`), true),
          ebMm: edgeBandingLengthMm(board),
          bandMissing: dims.bandMissing,
          ...(hasEndCuts(board) ? { lengthNote: t('endCut.longPoint') } : {})
        }
      })
      if (view.groupIdentical) {
        const cutKey = [...describeCutouts(board, t, storedPurpose).map((c) => c.text), ...cutProblems.map((w) => cutoutWarningText(w, t))].join('; ')
        const machKey = [pieceNote(onePiece, board.id, t, storedWord), storedFinish(board), ...describeMachining(board, joints, t, storedWord).map((m) => m.text)].filter(Boolean).join('; ')
        groupKeys.set(board.id, `${row.materialId}|${row.length}|${row.width}|${row.thickness}|${row.grain}|${row.ebLabel}|${cutKey}|${machKey}|${row.designLines.join('|')}|${row.role ?? ''}`)
      }
      rawRows.push(row)
    }
  }

  const itemRows: ItemRow[] = activeAssemblies(project).flatMap((a) => a.boards.filter((b) => !isSawn(b)).map((b) => sayFor(b.id, () => ({
    id: b.id, label: labels.get(b.id) ?? '', name: say('board', b, 'name'), assemblyName: pathOf(a.id), role: b.role, // part-name-ok: the label has its own column
    width: b.width, height: b.height, depth: b.depth
  }))))

  // The role column and controls appear once a part has a role; until then the list is as before
  // (and a filter or grouping left over from then does nothing)
  const rolesUsed = rawRows.some((r) => r.role)
  const cutsUsed = rawRows.some((r) => r.cutLabel)
  const machUsed = rawRows.some((r) => r.machLabel)
  const designColumn = notes && rawRows.some((r) => r.designLines.length > 0) ? t('design.list.column') : undefined
  const filterRole: RoleFilter = rolesUsed ? view.filterRole : ''
  const groupRole = rolesUsed && view.groupRole

  // Apply text + material + role filters
  let filtered = rawRows
  if (view.filterText.trim()) {
    const q = view.filterText.trim().toLowerCase()
    // name, assembly or part label: "regal 2" finds exactly Regal 2 (not Regal 20), "regal" every Regal part — in
    // either language (spec 13): a row found only in the other language says so (foundIn), and the rows found are the
    // same whichever language the list is in
    const labelHit = (l: string): boolean => (/\d$/.test(q) ? l.toLowerCase() === q : l.toLowerCase().includes(q))
    const there = otherLang(lang)
    const findIn: Record<Lang, FindWords> = { de: findWords(project, 'de'), en: findWords(project, 'en') }
    const hit = (w: FindWords, r: CutRow): boolean => {
      const b = byId.get(r.ids[0]), a = assemblyOf.get(r.ids[0])
      return !!b && (w.name(b).toLowerCase().includes(q) || (!!a && w.path(a.id).toLowerCase().includes(q)) || labelHit(w.labels.get(b.id) ?? ''))
    }
    filtered = filtered.flatMap((r) => (hit(findIn[lang], r) ? [r] : hit(findIn[there], r) ? [{ ...r, foundIn: there }] : []))
  }
  if (view.filterMaterial) filtered = filtered.filter((r) => r.materialId === view.filterMaterial)
  if (filterRole) filtered = filtered.filter((r) => (r.role ?? 'none') === filterRole)
  // what the design module still has open, of the parts these filters leave; then only those, when asked for
  const designOpen = { parts: filtered.filter(cutRowHasOpen).length, of: filtered.length }
  if (view.filterOpen) filtered = filtered.filter(cutRowHasOpen)

  // Group identical parts (same material, L × B × D, grain, edge banding, cut-outs, machining, check list, role), by
  // their key in the fields' own words (groupKeys): the same groups in both languages
  let grouped: CutRow[] = filtered
  if (view.groupIdentical) {
    const map = new Map<string, CutRow & { qty: number }>()
    for (const r of filtered) {
      const key = groupKeys.get(r.ids[0]) ?? r.ids[0]
      const prev = map.get(key)
      map.set(key, prev
        ? { ...prev, qty: prev.qty + 1, ebMm: prev.ebMm + r.ebMm, nr: Math.min(prev.nr, r.nr), labels: [...prev.labels, ...r.labels], ids: [...prev.ids, ...r.ids] }
        : { ...r, qty: 1 })
    }
    grouped = Array.from(map.values())
  }

  // Sort: the names by the fields' texts as the file holds them (keys), so the order is the same in both languages
  const sortValue = (r: CutRow): string | number => (view.sortCol === 'assemblyName' || view.sortCol === 'name' || view.sortCol === 'material' ? r.keys[view.sortCol] : r[view.sortCol])
  const sorted = [...grouped]
  sorted.sort((a, b) => {
    const va = sortValue(a)
    const vb = sortValue(b)
    if (typeof va === 'string' && typeof vb === 'string') {
      const cmp = va.localeCompare(vb)
      return view.sortDir === 'asc' ? cmp : -cmp
    }
    return view.sortDir === 'asc' ? (va as number) - (vb as number) : (vb as number) - (va as number)
  })

  // By part role: sections in role order, sorted within each; numbering, print and CSV follow this order
  const roleGroups = groupRole ? groupByRole(sorted, (r) => r.role) : [{ role: undefined, items: sorted }]
  const shown = roleGroups.flatMap((g) => g.items)

  const totalEdgeBandingMm = sorted.reduce((sum, r) => sum + r.ebMm, 0)
  const bandMissing = sorted.filter((r) => r.bandMissing).reduce((s, r) => s + (r.qty ?? 1), 0)

  // Unique materials for the filter
  const seen = new Set<string>()
  const uniqueMaterials: { id: string; label: string }[] = []
  for (const r of rawRows) {
    if (!seen.has(r.materialId)) {
      seen.add(r.materialId)
      uniqueMaterials.push({ id: r.materialId, label: r.material })
    }
  }

  const hiddenCount = project.assemblies.length - activeAssemblies(project).length
  // two assemblies may share a label's word in one language and not in the other: said as the labels read
  const doubled = doubledWordsIn(activeAssemblies(project), tx)
  const roleLabel = (role: BoardRole | undefined): string => t(roleKey(role))
  const filterParts = [
    ...(view.filterText.trim() ? [`„${view.filterText.trim()}“`] : []),
    ...(view.filterMaterial ? [uniqueMaterials.find((m) => m.id === view.filterMaterial)?.label ?? view.filterMaterial] : []),
    ...(filterRole ? [filterRole === 'none' ? roleLabel(undefined) : roleLabel(filterRole)] : []),
    ...(view.filterOpen ? [t('cutting.openOnly')] : [])
  ]
  const scopeNotes = [
    ...(doubled.length ? [t('partLabel.doubledList', { words: doubled.join(', ') })] : []),
    // the design module's file is there but cannot be used: its check list is missing here, and that is said
    ...(notes?.problem ? [notes.problem] : []),
    ...(hiddenCount > 0 ? [t('cutting.hiddenExcluded', { count: hiddenCount })] : []),
    ...(filterParts.length ? [t('cutting.filterNote', { filter: filterParts.join(', ') })] : [])
  ]

  // the list's resolver counts what the rows as listed said, and the items (always printed): once per text
  sayAgain(cutListTexts({ shown, itemRows, saidBy }), tx)

  return {
    rawRows, itemRows, rolesUsed, cutsUsed, machUsed, designColumn, designOpen, filterRole, groupRole, groupIdentical: view.groupIdentical,
    filtered, sorted, roleGroups, shown, uniqueMaterials,
    totalEdgeBandingMm, bandMissing, totalPieces: sorted.reduce((s, r) => s + (r.qty ?? 1), 0),
    hiddenCount, doubled, scopeNotes,
    columnCount: 9 + (cutsUsed ? 1 : 0) + (machUsed ? 1 : 0) + (designColumn ? 1 : 0) + (rolesUsed ? 1 : 0) + (view.groupIdentical ? 1 : 0),
    tally: tx.tally(), saidBy
  }
}

/** The words a filter holds a row against in one language (spec 13): the part's name and its assembly's path as they
 *  stand in that language, and its label in it */
function findWords(project: Project, lang: Lang): FindWords {
  const x = textsOf(project, lang)
  return { name: (b) => x('board', b, 'name'), path: (id) => assemblyPath(project.assemblies, id, (a) => x('assembly', a, 'name')), labels: partLabelsIn(project.assemblies, x) }
}

/** The line a print and a CSV of a list say about its texts (utils/textMarks printTextsLine), and its foot note; none
 *  for a project that states no language for its texts */
export function listTextsLines(tally: PrintTally, t: T): { head: string | null; foot: string | null } {
  return { head: printTextsLine(tally, t), foot: printTextsFoot(tally, t) }
}

/**
 * A list print's title: the project's name as the print says it, in its language (with its tag, or "†"), and the tally
 * of the list with the name counted in — without changing the list's own tally, which its CSV says as it is.
 */
export function listTitle(project: Pick<Project, 'name' | 'translations' | 'textLanguage'>, lang: Lang, tally: PrintTally): { name: string; tally: PrintTally } {
  const tl = isLang(project.textLanguage) ? project.textLanguage : undefined
  const p = printedText('project', project, 'name', lang, tl)
  return { name: printText('project', project, 'name', lang, tl), tally: { ...tally, tagged: tally.tagged + (p.tag ? 1 : 0), unread: tally.unread + (p.unread ? 1 : 0) } }
}

/** What a cut list document needs besides the project and the list: the words, the release mark, the CSV delimiter */
export interface CutListContext {
  t: T
  lang: 'de' | 'en'
  /** The project's release mark (utils/releaseText releaseMarkOf) */
  release: ReleaseMark
  /** The CSV delimiter of the settings (';' unless chosen otherwise) */
  csvDelimiter: string
  /** The resolver of the document the list is printed in (spec 13): the list's texts are said again through it, so its
   *  tally counts them, and its head line is what it counted; missing: the list's own (CutList.tally) */
  tx?: ListTexts
}

const dimHeadersOf = (unit: string, t: T): string[] => [`${t('dlg.length')} (${unit})`, `${t('dlg.width')} (${unit})`, `${t('dlg.thickness')} (${unit})`]
const itemSizeOf = (r: Pick<ItemRow, 'width' | 'height' | 'depth'>, f: LengthFormat): string => `${f.fmt(r.width)} × ${f.fmt(r.height)} × ${f.fmt(r.depth)}`

/** The cut list as CSV (the rows as listed), with the release mark below it (utils/releaseText markCsv) */
export function cutListCsv(project: Project, list: CutList, ctx: CutListContext): string {
  const { t, lang, csvDelimiter: sep } = ctx
  const f = lengthFormat(project, lang)
  const unit = project.displayUnit
  const roleLabel = (role: BoardRole | undefined): string => t(roleKey(role))
  const headers = [
    t('partLabel.nr'),
    t('cutting.assembly'),
    t('board.name'),
    t('board.material'),
    ...dimHeadersOf(unit, t),
    t('cutting.grain'),
    t('cutting.edgeBanding'),
    ...(list.cutsUsed ? [t('cutout.column')] : []),
    ...(list.machUsed ? [t('machining.column')] : []),
    ...(list.designColumn ? [list.designColumn] : []),
    ...(list.rolesUsed ? [t('role.label')] : []),
    ...(list.groupIdentical ? [t('cutting.qty')] : [])
  ]
  const csvRows = [headers.map(csvCell).join(sep)]
  for (const r of list.shown) {
    csvRows.push([
      joinLabels(r.labels), r.assemblyName, r.name, r.material,
      f.fmt(r.length), f.fmt(r.width), f.fmt(r.thickness), cutGrainText(r, t), r.ebLabel,
      ...(list.cutsUsed ? [r.cutLabel] : []),
      ...(list.machUsed ? [r.machLabel] : []),
      ...(list.designColumn ? [r.designLines.join('; ')] : []),
      ...(list.rolesUsed ? [roleLabel(r.role)] : []),
      ...(list.groupIdentical ? [r.qty ?? 1] : [])
    ].map(csvCell).join(sep))
  }
  if (list.totalEdgeBandingMm > 0) {
    // the total stands under the edge banding column (it used to land in the grain column)
    const total = headers.map(() => '')
    total[0] = t('cutting.edgeBandingTotal')
    total[headers.indexOf(t('cutting.edgeBanding'))] = `${edgeBandingMetres(list.totalEdgeBandingMm, lang)} m`
    csvRows.push('')
    csvRows.push(total.map(csvCell).join(sep))
  }
  if (list.bandMissing > 0) {
    csvRows.push('')
    csvRows.push(csvCell(t('cutting.bandMissing', { count: list.bandMissing })))
  }
  if (list.scopeNotes.length > 0) {
    csvRows.push('')
    for (const n of list.scopeNotes) csvRows.push(csvCell(n))
  }
  if (list.itemRows.length > 0) {
    csvRows.push('')
    csvRows.push([t('cutting.items'), t('cutting.assembly'), t('board.name'), t('cutting.itemSize', { unit }), t('role.label')].map(csvCell).join(sep))
    for (const r of list.itemRows) csvRows.push([r.label, r.assemblyName, r.name, itemSizeOf(r, f), roleLabel(r.role)].map(csvCell).join(sep))
  }
  // what the list said in the other language and what no person read: below the rows, so the first row stays the
  // columns' heads a spreadsheet reads (decision 0425)
  const texts = listTextsLines(documentTally(() => cutListTexts(list), list.tally, ctx.tx), t)
  if (texts.head) csvRows.push('', csvCell(texts.head), ...(texts.foot ? [csvCell(texts.foot)] : []))
  return markCsv(csvRows.join('\n'), ctx.release)
}

/**
 * The list of one part: its row as the whole list has it — the same cells under the whole list's columns — with the edge
 * banding of that row alone. No items and no scope notes: they are the whole list's. For a part's own sheet of the shop
 * drawings (utils/binderDrawings partsListSection, decision 0390). A part the list does not hold (not sawn, or filtered
 * out of the view) gives no row.
 */
export function cutListOfPart(list: CutList, partId: string): CutList {
  const own = (rows: CutRow[]): CutRow[] => rows.filter((r) => r.ids.includes(partId))
  const shown = own(list.shown)
  return {
    ...list, itemRows: [], scopeNotes: [], filtered: own(list.filtered), sorted: own(list.sorted), shown,
    roleGroups: list.roleGroups.map((g) => ({ ...g, items: own(g.items) })).filter((g) => g.items.length > 0),
    totalEdgeBandingMm: shown.reduce((sum, r) => sum + r.ebMm, 0),
    bandMissing: shown.filter((r) => r.bandMissing).reduce((s, r) => s + (r.qty ?? 1), 0),
    totalPieces: shown.reduce((s, r) => s + (r.qty ?? 1), 0)
  }
}

/**
 * What the printed cut list holds below its title, as a fragment: what the list leaves out (scope notes), the table of
 * the sawn parts as listed, the edge banding total, the parts banded without a band thickness, and the parts not sawn
 * with their sizes. The one place this is put together (decisions 0110, 0390, 0391): the cut list's own print
 * (cutListPrintHtml), the parts list of the shop drawings (utils/binderDrawings) and the workshop binder's cut list
 * section (utils/binder) are this fragment, so a part reads the same in all three. Every text escaped. A document that
 * is not the cut list's own print styles the cells with cutListBodyStyle. `ctx.tx`: the resolver of the document it
 * stands in, which then counts the list's texts (once, whatever else of the document said them): its head line's.
 */
export function cutListBodyHtml(project: Project, list: CutList, ctx: Pick<CutListContext, 't' | 'lang' | 'tx'>): string {
  const { t, lang } = ctx
  if (ctx.tx) sayAgain(cutListTexts(list), ctx.tx)
  const f = lengthFormat(project, lang)
  const unit = project.displayUnit
  const dim = f.fmt
  const roleLabel = (role: BoardRole | undefined): string => t(roleKey(role))
  const pieceCount = (rows: CutRow[]): number => rows.reduce((s, r) => s + (r.qty ?? 1), 0)
  const { cutsUsed, machUsed, designColumn, rolesUsed, groupIdentical, groupRole, columnCount } = list
  const colHeaders = [
    t('partLabel.nr'), t('board.name'), t('cutting.assembly'), t('board.material'), ...dimHeadersOf(unit, t),
    t('cutting.grain'), t('cutting.edgeBanding'), ...(cutsUsed ? [t('cutout.column')] : []), ...(machUsed ? [t('machining.column')] : []), ...(designColumn ? [designColumn] : []), ...(rolesUsed ? [t('role.label')] : []), ...(groupIdentical ? [t('cutting.qty')] : [])
  ]
  const numeric = new Set([4, 5, 6, ...(groupIdentical ? [columnCount - 1] : [])])   // length, width, thickness, quantity: right-aligned
  const rows = list.roleGroups.flatMap((g) => [
    ...(groupRole ? [`<tr class="g"><td colspan="${columnCount}">${escapeHtml(`${roleLabel(g.role)} · ${t('role.pieces', { count: pieceCount(g.items) })}`)}</td></tr>`] : []),
    ...g.items.map((r) => {
      const cols: (string | number)[] = [joinLabels(r.labels), r.name, r.assemblyName, r.material, dim(r.length), dim(r.width), dim(r.thickness), cutGrainText(r, t), r.ebLabel]
      if (cutsUsed) cols.push(r.cutLabel)
      if (machUsed) cols.push(r.machLabel)
      // the check list one line each, a box to tick in the workshop (utils/partNotes)
      const design = designColumn ? cols.length : -1
      if (designColumn) cols.push(r.designLines.join('\n'))
      if (rolesUsed) cols.push(roleLabel(r.role))
      if (groupIdentical) cols.push(r.qty ?? 1)
      return `<tr>${cols.map((c, ci) => `<td${numeric.has(ci) ? ' class="n"' : ci === design ? ` class="d${r.designWarn ? ' w' : ''}" data-design-notes` : ''}>${escapeHtml(String(c))}</td>`).join('')}</tr>`
    })
  ])
  const edgeTotalText = list.totalEdgeBandingMm > 0 ? `${t('cutting.edgeBandingTotal')}: ${edgeBandingMetres(list.totalEdgeBandingMm, lang)} m` : ''
  const { itemRows, bandMissing, scopeNotes } = list
  return `${scopeNotes.map((n) => `<p class="scope"><b>${escapeHtml(n)}</b></p>`).join('')}
<table><thead><tr>${colHeaders.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
<tbody>${rows.join('')}</tbody></table>
${edgeTotalText ? `<p>${escapeHtml(edgeTotalText)}</p>` : ''}
${bandMissing > 0 ? `<p><small>${escapeHtml(t('cutting.bandMissing', { count: bandMissing }))}</small></p>` : ''}
${itemRows.length ? `<h2>${escapeHtml(t('cutting.items'))}</h2><p><small>${escapeHtml(t('cutting.itemsHint'))}</small></p><table><thead><tr>${[t('partLabel.nr'), t('board.name'), t('cutting.assembly'), t('cutting.itemSize', { unit }), t('role.label')].map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${itemRows.map((r) => `<tr>${[r.label, r.name, r.assemblyName, itemSizeOf(r, f), roleLabel(r.role)].map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}`
}

/**
 * How the cells of cutListBodyHtml are set inside another document — the shop drawings, the workshop binder — whose own
 * style sets the tables, the type and the headings: the part's number in one bold line, a heading row of a part role,
 * the check list of the design module one line each, in the warning's colour where it asks for attention; the notes
 * under the table in grey at the document's own size (those documents are set in 10 px, a smaller note would not read).
 * `scope`: the selector of the box the fragment stands in there, so no other table of that document is touched.
 */
export const cutListBodyStyle = (scope: string): string => [
  'td:first-child{white-space:nowrap;font-weight:bold}', 'tr.g td{background:#f7f7f7;font-weight:bold}', 'small{color:#666;font-size:inherit}',
  'td.d{white-space:pre-line}', `td.d.w{color:${STATE_COLORS.warning.print}}`
].map((rule) => `${scope} ${rule}`).join('')

/** A list print's head and foot about its texts (listTextsLines) as HTML: the line under the title, the note at the
 *  end; '' for none */
export function listTextsHtml(tally: PrintTally, t: T): { head: string; foot: string } {
  const { head, foot } = listTextsLines(tally, t)
  return { head: head ? `<p data-texts-line>${escapeHtml(head)}</p>` : '', foot: foot ? `<p data-texts-foot><small>${escapeHtml(foot)}</small></p>` : '' }
}

/** The printed cut list (utils/printHtml), with the release mark on top and at the foot of every page; every text escaped */
export function cutListPrintHtml(project: Project, list: CutList, ctx: CutListContext): string {
  const { t } = ctx
  const title = t('cutting.title')
  // the project's name in the list's language, counted with the list's texts in the head line: through the document's
  // resolver where it has one, else beside the list's own count
  const { name, tally } = documentTitle(project, ctx.lang, () => cutListTexts(list), list.tally, ctx.tx)
  const texts = listTextsHtml(tally, t)
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${escapeHtml(name)} - ${escapeHtml(title)}</title>
<style>body{font:12px sans-serif;margin:20px}h1{font-size:14px;margin-bottom:8px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left}
td.n{text-align:right;font-variant-numeric:tabular-nums}td:first-child{white-space:nowrap;font-weight:bold}th{background:#f0f0f0}tr.g td{background:#f7f7f7;font-weight:bold}h2{font-size:13px;margin:18px 0 4px}h3{font-size:12px;margin:12px 0 4px}small{color:#666}td.d{white-space:pre-line;font-size:11px}td.d.w{color:${STATE_COLORS.warning.print}}
@media print{@page{size:A4;margin:15mm}}</style></head>
<body><h1>${escapeHtml(name)} — ${escapeHtml(title)}</h1>
${texts.head}${cutListBodyHtml(project, list, ctx)}
${texts.foot}</body></html>`
  return withReleaseMark(html, ctx.release)
}

/** The file name of the cut list ("Regal_zuschnittliste_Entwurf.csv" while not released), as the window suggests it.
 *  The project's name as the file holds it: a file name carries no tag, and a set's files keep their names in both
 *  languages but for the app's own words */
export const cutListFileName = (project: Pick<Project, 'name'>, ext: 'csv' | 'html', ctx: Pick<CutListContext, 't' | 'release'>): string =>
  // text-ok: a file name, as the project's file names it
  markFileName(`${project.name}${ctx.t('cutting.csvSuffix')}.${ext}`, ctx.release, ctx.t)
