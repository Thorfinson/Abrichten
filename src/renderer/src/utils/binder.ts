import type { Board, Project } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { assemblyPath } from './assemblyTree'
import { STATE_COLORS } from './stateColors'
import { escapeHtml } from './textSafety'
import { getMaterialById } from '../data/materials'
import { cuttingDims, grainText, isSawn } from './cuttingDims'
import { doubledWordsIn, joinLabels, partLabelsIn, partTitle } from './partLabel'
import { printTextsOf, type PrintTexts } from './textMarks'
import { formatNumber } from './units'
import { nestingToSvg, type SheetGrain } from './nesting'
import { nestingLayout, notOnSheetsLines, sheetGroupNotes } from './nestingDocument'
import type { BarSettings } from './barCutting'
import { barGroupSummary, barGroupTitle, barLengths, barNames, barPlan, barSettingsLine, barTooLongText } from './barPlanDocument'
import { DEFAULT_CUT_LIST_VIEW, cutList, cutListBodyHtml, cutListBodyStyle, lengthFormat } from './cutListDocument'
import { orderList } from './orderList'
import { orderFieldsOf, orderListBodyHtml, orderListBodyStyle } from './orderListDocument'
import type { PartNotesInput } from './partNotes'
import { drillingDepthText, drillingIntoText, drillingKindText, drillingNoteText, drillingSourceText, pairSayOf } from './drillingText'
import { noteGroups } from './drillingNotes'
import { reachProblems } from './drillingReach'
import { fastenerLines, hardwareLines, lineNote, partLines, partsAtStep, planAssembly, type PartLine } from './assemblySteps'
import { checksCoverHtml, orderStateHtml, fastenerLabel, hardwareLabel, instructionChecks, instructionPicture, linePrintHtml, printPartName, reachLines, stepChecksHtml, writtenMarksColumn, type InstructionChecks, type InstructionImages, type PrintNames } from './assemblyInstructions'
import { roleKey } from './boardRole'
import { DRAWING_STYLE, materialName as printedMaterial, partDrawingsSection, printTextsHtml, type WorkshopOutput } from './binderDrawings'
import { workshopFor } from './machiningOutput'
import { PLAN_SET_STYLE, planSetSection, type PlanSheetSpec } from './planSet'
import { modelFingerprint } from './planSetLog'
import { releaseColor, withReleaseMark, type ReleaseMark } from './releaseText'
import { plannedLoadHtml, type PlannedLoad } from './plannedLoad'

/**
 * The workshop binder (Werkstattmappe, decision 0104): one printable document for the workshop, with the same part
 * labels throughout (utils/partLabel): a cover, the cut list, every sheet of the sheet layout, the bar cut plan, a
 * drawing per part, the drilling list, the order list, the assembly instruction with its pictures and its checks, the
 * plan set, and labels to stick on the parts. Every section starts on a page of its own and says what it is, so each
 * can be printed alone. The cut list and the order list are what their own prints hold, from their own builders
 * (decision 0391): the binder puts no list together itself. Every printed page carries the project's name, its page
 * number and the release mark (CSS page margins, and the line at the foot of every page that utils/releaseText
 * withReleaseMark adds): "Entwurf – nicht freigegeben" until the outputs are released, the release with its time and
 * fingerprint once they are (decisions 0080, 0104). Read from the outputs' own functions; nothing here is stored. Every
 * text is escaped, and the document needs no scripts and nothing from outside (utils/printHtml).
 *
 * One language for the whole binder (spec 13, decision 0433): its words, and every text a person wrote through one
 * resolver of the print (utils/textMarks printTextsOf), which every section says its texts through — so a text is
 * counted once for the binder, and its first page says the language of its texts and what it marked.
 */

/** The sections in the binder's order: what is sawn, drawn and drilled, then what is bought — the order list after the
 *  drilling list, where the manufacturing workspace's column and the exported set have it —, then the assembly */
export const BINDER_SECTIONS = ['cover', 'cutList', 'nesting', 'bars', 'drawings', 'drillings', 'orderList', 'assembly', 'planSet', 'labels'] as const
export type BinderSection = (typeof BINDER_SECTIONS)[number]
/**
 * The title of each section: the title key of the document it is (decision 0269), so the panel hub, the document's
 * dialog and the binder say one name — "Zuschnittliste", "Plattenbelegung", "Stangenplan", "Werkstattzeichnungen",
 * "Bohrliste", "Bestellliste", "Plansatz". The cover, the assembly instruction and the labels are sections of the
 * binder only.
 */
export const BINDER_SECTION_TITLE: Readonly<Record<BinderSection, string>> = Object.freeze({
  cover: 'binder.section.cover', cutList: 'cutting.title', nesting: 'nesting.title', bars: 'cutting.barPlan', drawings: 'shopDrawings.title',
  drillings: 'boring.title', orderList: 'order.title', assembly: 'binder.section.assembly', planSet: 'planSet.title', labels: 'binder.section.labels'
})

/** What a new binder holds: everything but the labels, which are printed on their own when wanted */
export const DEFAULT_SECTIONS: BinderSection[] = BINDER_SECTIONS.filter((s) => s !== 'labels')

type T = (key: string, options?: Record<string, unknown>) => string

export interface BinderOptions {
  sections: BinderSection[]
  /** the day the binder is made */
  date: Date
  /** the sheet layout: sheet size and kerf (mm), whether parts may turn, which sheet size carries the grain — the project's
   *  workshop settings (utils/workshopSettings workshopOf, decision 0265) unless a script names others */
  sheet: { widthMm: number; heightMm: number; kerfMm: number; allowRotation?: boolean; grain?: SheetGrain }
  /** the bar cut plan; with the sheet, what the order list counts its sheets and bars for */
  bars: BarSettings
  /** the drillings and machining from the one list (utils/machiningOutput workshopOutput) */
  workshop: WorkshopOutput
  /** the pictures of the assembly instruction (utils/assemblySnapshots), when they could be drawn */
  images?: InstructionImages
  /** the plan set's sheets (utils/planSet planSetSpecs) and its revision line (utils/planSetLog revisionLine) */
  planSheets: PlanSheetSpec[]
  planRevision: string
  /** the build state, check list and key dimensions of every assembly step (utils/assemblyInstructions instructionChecks),
   *  as the step panel prints them; missing: computed here when the assembly section is wanted */
  checks?: InstructionChecks
  /** What the optional design module says per part (utils/partNotes): the check lists in the cut list section and the
   *  state of the order list's lines, as the cut list's and the order list's own prints have them; missing without an
   *  entries file beside the project, and then no line waits for an entry */
  notes?: PartNotesInput
  /** The loads the block about the piece's strength is worked out for (utils/plannedLoad), on the binder's first page;
   *  missing: the loads the statics view starts with. The block itself is never left out */
  load?: PlannedLoad
}

export interface BinderContext {
  t: T
  lang: 'de' | 'en'
  /** The project's release mark (utils/releaseText releaseMarkOf): the one release state of every workshop output */
  release: ReleaseMark
  /** The print's texts in `lang` (utils/textMarks printTextsOf), handed in by whoever counts the binder's texts
   *  (utils/documentSet); missing: the binder makes its own */
  tx?: PrintTexts
}

/** A text as a CSS string, for the page margins: quotes and backslashes escaped, one line, no way out of the style. */
export function cssString(text: string): string {
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n\t\f]+/g, ' ').replace(/</g, '\\3C ').replace(/>/g, '\\3E ')}"`
}

/** The page rules: A4, the project's name at the top left, the release mark at the top right, the binder and the date
 *  at the bottom left, "Seite 3 von 12" at the bottom right; the plan sheets on landscape pages with the same. */
function pageStyle(projectName: string, ctx: BinderContext, date: string): string {
  const { t } = ctx
  const mark = ctx.release
  const boxes = `
    @top-left{content:${cssString(projectName)};font:9px Arial,sans-serif;color:#333}
    @top-right{content:${cssString(mark.title)};font:bold 9px Arial,sans-serif;color:${releaseColor(mark.state)}}
    @bottom-left{content:${cssString(`${t('binder.title')} · ${date}`)};font:8px Arial,sans-serif;color:#666}
    @bottom-right{content:${cssString(t('binder.page'))} " " counter(page) " " ${cssString(t('binder.of'))} " " counter(pages);font:8px Arial,sans-serif;color:#333}`
  return `@page{size:A4;margin:16mm 12mm 16mm 12mm;${boxes}}
  @page landscape{size:A4 landscape;margin:14mm 12mm 14mm 12mm;${boxes}}`
}

const STYLE = `
  body{font:10px/1.35 Arial,sans-serif;color:#111;background:#fff;margin:0}
  @media screen{body{margin:12px}}
  section.binder{break-before:page;page-break-before:always}
  section.binder:first-of-type{break-before:auto;page-break-before:auto}
  h1{font-size:16px;margin:0 0 4px}
  h2{font-size:13px;margin:14px 0 6px;border-bottom:1.5px solid #333;padding-bottom:3px}
  .head{display:flex;align-items:baseline;gap:8px;border-bottom:2px solid #111;margin-bottom:8px;padding-bottom:3px}
  .head small{margin-left:auto;color:#555}
  .draft{color:${STATE_COLORS.draft.print};font-weight:bold}
  .muted{color:#777;font-style:italic}
  .warn{color:${STATE_COLORS.warning.print};font-weight:bold}
  td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}
  td.nr{white-space:nowrap;font-weight:bold}
  .cover h1{font-size:26px;margin-top:40mm}
  .cover dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 14px;font-size:12px;margin-top:10mm}
  .cover dt{color:#555}
  .cover [data-planned-load]{font-size:12px;margin-top:8mm}
  .sheet{break-inside:avoid;margin:6px 0 12px}
  .sheet svg{max-width:100%;height:auto}
  .step{break-before:page;page-break-before:always}
  .step:first-of-type{break-before:auto}
  .step img{display:block;width:100%;max-height:110mm;object-fit:contain;border:1px solid #ddd;margin:4px 0}
  .cols{display:grid;grid-template-columns:3fr 2fr;gap:10px}
  ul.fx{list-style:none;padding:0;margin:0}
  ul.fx li{padding:2px 0;border-bottom:1px solid #eee}
  .labels{display:grid;grid-template-columns:repeat(3,1fr);gap:2mm}
  .label{height:30mm;border:1px dashed #888;padding:2mm 3mm;box-sizing:border-box;break-inside:avoid;overflow:hidden}
  .label b{display:block;font-size:17px;line-height:1.1}
  .label span{display:block;font-size:9px;color:#333;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  ${DRAWING_STYLE}
  ${PLAN_SET_STYLE}`

/** The whole binder, or the sections asked for, as one printable document. */
export function binderHtml(project: Project, opts: BinderOptions, ctx: BinderContext): string {
  const { t, lang } = ctx
  const e = (v: string | number): string => escapeHtml(String(v))
  const date = opts.date.toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB')
  // not released: every section head says so too, so a section printed alone carries it
  const mark = ctx.release
  const draft = mark.state === 'released' ? '' : mark.title
  // one resolver for the whole binder: every section says its texts through it, so each is counted once
  const tx = ctx.tx ?? printTextsOf(project, lang)
  const workshop = workshopFor(opts.workshop, project, t, lang, tx)
  const projectName = tx('project', project, 'name')
  const labels = partLabelsIn(project.assemblies, tx)
  const counting = activeAssemblies(project).flatMap((a) => a.boards.map((b) => ({ board: b, assemblyId: a.id })))
  const sawn = counting.filter((p) => isSawn(p.board))
  const partName = (b: Board): string => tx('board', b, 'name')
  const name = (id: string): string => { const b = counting.find((p) => p.board.id === id)?.board; return b ? partTitle(labels.get(id), partName(b)) : id }
  const unit = project.displayUnit
  const dim = (mm: number): string => formatNumber(mm, unit, lang)
  const materialName = (id: string): string => printedMaterial({ materialId: id }, tx, project.customMaterials)
  // a fitting's name in the binder's language, counted once however many holes and lines name it
  const pair = pairSayOf(tx)
  // the words of the lists' builders, with the binder's texts for them to say theirs through (part P3c1 of spec 13)
  const words = { t, lang, tx }
  const head = (section: BinderSection): string =>
    `<div class="head"><h1>${e(t(BINDER_SECTION_TITLE[section]))}</h1><small>${e(projectName)} · ${e(date)}${draft ? ` · <span class="draft" data-release="${mark.state}">${e(draft)}</span>` : ''}</small></div>`
  const wanted = BINDER_SECTIONS.filter((s) => opts.sections.includes(s))
  // for which load, what fails now, what is not checked: on the cover, or over the assembly pages when they are printed
  // without one, as a person builds from them
  const strength = wanted.includes('cover') || wanted.includes('assembly') ? plannedLoadHtml(project, t, lang, opts.load, tx) : ''
  // the binder's head line about its texts, on its first page (the cover, else under the first section's head), once
  // every other section has said its texts
  let textsHead = ''

  const build: Record<BinderSection, () => string> = {
    cover: () => {
      const hidden = project.assemblies.length - activeAssemblies(project).length
      const doubled = doubledWordsIn(activeAssemblies(project), tx)
      const printed = project.planSets?.revisions.at(-1)
      return `<div class="cover">
<h1>${e(projectName)}</h1>
<p style="font-size:15px">${e(t('binder.title'))}</p>
<p${draft ? ' class="draft"' : ''} style="font-size:14px;color:${releaseColor(mark.state)}" data-release="${mark.state}"${draft ? ' data-draft' : ''}>${e(mark.title)}</p>${mark.changes.length ? `<ul class="draft" data-release-changes>${mark.changes.map((c) => `<li>${e(c)}</li>`).join('')}</ul>` : ''}${textsHead}
<dl>
<dt>${e(t('binder.date'))}</dt><dd>${e(date)}</dd>
<dt>${e(t('binder.parts'))}</dt><dd data-part-count>${e(t('binder.partCount', { count: counting.length, sawn: sawn.length, items: counting.length - sawn.length }))}</dd>
<dt>${e(t('binder.fingerprint'))}</dt><dd>${e(modelFingerprint(project))}</dd>
${printed ? `<dt>${e(t('binder.lastPlanSet'))}</dt><dd>${e(t('planSet.rev', { n: printed.n }))} · ${e(new Date(printed.date).toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB'))}</dd>` : ''}
<dt>${e(t('binder.contents'))}</dt><dd><ol>${wanted.filter((s) => s !== 'cover').map((s) => `<li>${e(t(BINDER_SECTION_TITLE[s]))}</li>`).join('')}</ol></dd>
</dl>
${strength}
${hidden > 0 ? `<p class="warn">${e(t('cutting.hiddenExcluded', { count: hidden }))}</p>` : ''}
${doubled.length ? `<p class="warn">${e(t('partLabel.doubledList', { words: doubled.join(', ') }))}</p>` : ''}
</div>`
    },

    // the cut list as its own print holds it (utils/cutListDocument cutListBodyHtml, decision 0391), in the view the cut
    // list opens with: what it leaves out, the sawn parts, the edge banding, and below them the parts not sawn. No
    // fasteners: they stand in the order list (decision 0384), which is a section of its own
    cutList: () => {
      const list = cutList(project, DEFAULT_CUT_LIST_VIEW, t, lang, opts.notes)
      return `<div data-cut-list>${cutListBodyHtml(project, list, words)}</div>${list.rawRows.length === 0 ? `<p class="muted">${e(t('cutting.noBoards'))}</p>` : ''}`
    },

    nesting: () => {
      const s = opts.sheet
      if (!(s.widthMm > 0 && s.heightMm > 0 && s.kerfMm >= 0)) return `<p class="muted">${e(t('nesting.fieldEmpty'))}</p>`
      // the sheet layout's own builder, its parts named in the binder's language (utils/nestingDocument nestingLayout)
      const result = nestingLayout(project, { widthMm: s.widthMm, heightMm: s.heightMm, kerfMm: s.kerfMm, allowRotation: s.allowRotation, grain: s.grain }, tx)
      if (!result) return `<p>${e(t('binder.sheetSize', { w: s.widthMm, h: s.heightMm, kerf: s.kerfMm }))}</p><p class="muted">${e(t('nesting.noBoards'))}</p>`
      const scale = 680 / Math.max(s.widthMm, s.heightMm)
      const groups = result.groups.map((g) => {
        const notes = g.unplaced.length ? [t('nesting.unplacedSvg', { count: g.unplaced.length, parts: g.unplaced.map((u) => name(u.boardId)).join(', ') })] : []
        return g.sheets.map((sheet, i) => `<div class="sheet" data-nesting-sheet>
<h2>${e(`${materialName(g.materialId)} ${g.thickness} mm — ${t('binder.sheetOf', { n: i + 1, total: g.sheets.length })}`)}</h2>
${sheetGroupNotes(g, t).map((n) => `<p class="warn">${e(n)}</p>`).join('')}
${nestingToSvg(sheet, scale, labels, i === g.sheets.length - 1 ? notes : []).replace(/^<\?xml[^>]*\?>\s*/, '')}
</div>`).join('') + (g.sheets.length === 0 && notes.length ? `<p class="warn">${e(notes[0])}</p>` : '')
      }).join('')
      // what is not on sheets: each reason with its count and the output its parts stand in, no names (decision 0394)
      const notOnSheets = notOnSheetsLines(result, t)
      return `<p>${e(t('binder.sheetSize', { w: s.widthMm, h: s.heightMm, kerf: s.kerfMm }))}</p>${groups || `<p class="muted">${e(t('nesting.noBoards'))}</p>`}
${notOnSheets.length ? `<p class="muted" data-not-on-sheets>${notOnSheets.map(e).join('<br>')}</p>` : ''}`
    },

    bars: () => {
      if (!(opts.bars.stockMm > 0 && opts.bars.kerfMm >= 0 && opts.bars.trimMm >= 0)) return `<p class="muted">${e(t('binder.fieldBad'))}</p>`
      // the bar plan's own builder and words (utils/barPlanDocument, decision 0383): the plan's panel, its CSV and this
      // section — which is also the plan's print — hold the same bars, pieces and words
      const { groups } = barPlan(project, opts.bars, t, tx)
      if (groups.length === 0) return `<p class="muted">${e(t('binder.noBars'))}</p>`
      const f = lengthFormat(project, lang, tx)
      return `<p>${e(barSettingsLine(opts.bars, t))}</p>` + groups.map((g) => `
<h2>${e(barGroupTitle(g, f))} — ${e(barGroupSummary(g, opts.bars, f, t))}</h2>
<table data-bar-group><thead><tr><th class="n">${e(t('cutting.barNr'))}</th><th>${e(t('cutting.barPieces', { unit }))}</th><th class="n">${e(t('cutting.barRest', { unit }))}</th></tr></thead>
<tbody>${g.bars.map((b, i) => `<tr><td class="n">${i + 1}</td><td>${e(barLengths(b, f))}<br><small>${e(barNames(b))}</small></td><td class="n">${e(f.fmt(b.restMm))}</td></tr>`).join('')}</tbody></table>
${g.tooLong.length ? `<p class="warn">${e(barTooLongText(g, f, t))}</p>` : ''}`).join('')
    },

    drawings: () => `<p class="muted">${e(t('drilling.hidden'))} · ${e(t('drilling.sourceGuide'))}</p><div>${partDrawingsSection(project, { lang, t, workshop, release: mark, date: opts.date, tx })}</div>`,

    drillings: () => {
      const plan = workshop.plan
      const parts = sawn.filter((p) => plan.byBoard.get(p.board.id)?.length).map(({ board: b }) => {
        const list = plan.byBoard.get(b.id)!
        return `<h2>${e(partTitle(labels.get(b.id), partName(b)))}</h2><table data-drilling-part><thead><tr>${[t('drilling.col.nr'), t('drilling.col.kind'), 'X (mm)', 'Y (mm)', 'Ø (mm)', t('boring.depth'), t('drilling.col.into'), t('drilling.col.source')].map((h, i) => `<th${i >= 2 && i <= 5 ? ' class="n"' : ''}>${e(h)}</th>`).join('')}</tr></thead><tbody>${
          list.map((d) => `<tr><td class="n">${d.n}</td><td>${e(drillingKindText(d, t))}</td><td class="n">${d.x}</td><td class="n">${d.y}</td><td class="n">${d.diameter}</td><td class="n">${e(drillingDepthText(d, t))}</td><td>${e(drillingIntoText(b, d, t))}</td><td>${e(drillingSourceText(d, t, lang, name, pair))}</td></tr>`).join('')}</tbody></table>`
      }).join('')
      const notes = noteGroups(plan.notes, t).map((g) => `<h2>${e(g.title)}</h2><ul class="fx" data-drilling-notes>${g.notes.map((n) => `<li>${e(`${name(n.boardId)}: ${drillingNoteText(n, t, lang, name, pair)}`)}</li>`).join('')}</ul>`).join('')
      return `<p class="muted">${e(t('binder.drillingAxes'))} · ${e(t('drilling.sourceGuide'))}</p>${parts || `<p class="muted">${e(t('binder.noDrillings'))}</p>`}
${notes}`
    },

    // the order list as its own print holds it (utils/orderListDocument orderListBodyHtml, decision 0391), for the sheet
    // and the bars the sheet layout and the bar plan of this binder are made for, under the headings of what the lines
    // are: here the fasteners stand, each with its head, size and material, its pieces and its box
    orderList: () => {
      const s = opts.sheet
      if (!(s.widthMm > 0 && s.heightMm > 0 && s.kerfMm >= 0 && opts.bars.stockMm > 0 && opts.bars.kerfMm >= 0 && opts.bars.trimMm >= 0)) return `<p class="muted">${e(t('binder.fieldBad'))}</p>`
      const list = orderList(project, { sheetWidthMm: s.widthMm, sheetHeightMm: s.heightMm, kerfMm: s.kerfMm, allowRotation: s.allowRotation ?? false, sheetGrain: s.grain, bars: opts.bars }, lang, opts.notes)
      return `<div data-order-list>${orderListBodyHtml(list, orderFieldsOf(list), words)}</div>`
    },

    assembly: () => {
      const plan = planAssembly(project)
      const reach = reachProblems(project)
      // the step's build state, check list, key dimensions and wall fixings: the block the step panel's print has too
      const checks = opts.checks ?? instructionChecks(project, plan)
      const picture = (src: string | undefined, alt: string): string => instructionPicture(src, alt, opts.images)
      // a part in a line of a step: its number and its name in short, as the printed instruction names it
      const lineNames: PrintNames = {
        name: (id) => { const b = counting.find((p) => p.board.id === id)?.board; return b ? printPartName(labels.get(id), partName(b)) : id },
        label: (id) => labels.get(id) ?? id
      }
      // a line of parts is grouped by the names as the file holds them (utils/assemblySteps partLines: the same groups in
      // both languages) and says its first part's name in the print's language (partLines with the binder's texts)
      const dims = (p: PartLine): string => `${dim(p.length)} × ${dim(p.width)} × ${dim(p.thickness)}`
      const partsTable = (lines: PartLine[]): string => {
        const written = writtenMarksColumn(project, lines, labels, t)
        return `<table><thead><tr><th>${e(t('montage.nr'))}</th>${written.head}<th class="n">${e(t('cutting.qty'))}</th><th>${e(t('board.name'))}</th><th>${e(`${t('dlg.length')} × ${t('dlg.width')} × ${t('dlg.thickness')} (${unit})`)}</th><th>${e(t('role.label'))}</th></tr></thead><tbody>${
        lines.map((p) => `<tr><td class="nr">${e(joinLabels(p.boardIds.map((id) => labels.get(id) ?? '')))}</td>${written.cell(p)}<td class="n"><b>${p.qty} ×</b></td><td>${e(p.name)}</td><td>${e(dims(p))}</td><td>${p.role ? e(t(roleKey(p.role))) : ''}</td></tr>`).join('')}</tbody></table>`
      }
      if (plan.steps.length === 0) return `<p class="muted">${e(t('binder.noSteps'))}</p>${picture(opts.images?.overview, projectName)}`
      const steps = plan.steps.map(({ step, boards, joints: made }, i) => {
        const s = { step, boards }
        const own = partsAtStep(plan.steps[i])
        // a fastener line is grouped by the joint's note as the file holds it (the same lines in both languages) and
        // says the note of its first joint in the print's language (utils/assemblySteps lineNote)
        const fx = fastenerLines(made)
        const hw = hardwareLines(s.boards.map((p) => p.board), project.customHardware)
        const blocked = reach.filter((r) => r.step === i)
        const title = tx('step', s.step, 'title'), note = tx('step', s.step, 'note')
        return `<div class="step" data-step="${i + 1}">
<h2>${e(t('montage.stepOf', { n: i + 1, total: plan.steps.length }))} · ${e(title)}</h2>
${note ? `<p>${e(note)}</p>` : ''}
${picture(opts.images?.steps[i], title)}
<div class="cols"><div><h3>${e(t('montage.parts'))}</h3>${own.length ? partsTable(partLines(own.map((p) => p.board), tx)) : `<p class="muted">${e(t('montage.noParts'))}</p>`}</div>
<div><h3>${e(t('montage.fasteners'))}</h3>${fx.length ? `<ul class="fx">${fx.map((l) => { const note = lineNote(l, tx); return `<li><b>${l.qty} ×</b> ${e(fastenerLabel(l, t, lang))}${note ? `, ${e(note)}` : ''}</li>` }).join('')}</ul>` : `<p class="muted">${e(t('montage.noFasteners'))}</p>`}
${blocked.length ? `<p class="warn">${e(t('montage.reachTitle'))}</p><ul class="fx">${reachLines(reach, i, t).map((l) => linePrintHtml(l, lineNames, t)).join('')}</ul>` : ''}
${hw.length ? `<h3>${e(t('montage.hardware'))}</h3><ul class="fx">${hw.map((l) => `<li><b>${l.qty} ×</b> ${e(hardwareLabel(l, t, lang, pair))}</li>`).join('')}</ul>` : ''}
</div></div>
${stepChecksHtml(project, plan, i, checks, t, lang, lineNames.name, lineNames.label, tx)}
</div>`
      }).join('')
      const unplanned = plan.unplanned.length ? `<div class="step"><h2>${e(t('montage.unplanned'))}</h2>${partsTable(partLines(plan.unplanned.map((p) => p.board), tx))}</div>` : ''
      // what the checks of the steps cover, once for all the pages
      // where the plan's order comes from, once, as on the instruction's cover (decision 0338)
      return `${orderStateHtml(project, t)}${wanted.includes('cover') ? '' : strength}${picture(opts.images?.overview, projectName)}${checksCoverHtml(t, !!opts.images?.steps.some(Boolean))}${steps}${unplanned}`
    },

    planSet: () => planSetSection(project, opts.planSheets, { t, lang, release: mark, revision: opts.planRevision, tx }),

    labels: () => `<div class="labels">${sawn.map(({ board: b, assemblyId }) => {
      const d = cuttingDims(b, getMaterialById(b.materialId, project.customMaterials))
      const grain = grainText(d, (key, params) => t(key, params ?? {}))
      const path = assemblyPath(project.assemblies, assemblyId, (a) => tx('assembly', a, 'name'))
      return `<div class="label" data-part-label><b>${e(labels.get(b.id) ?? '')}</b><span>${e(partName(b))}</span><span>${e(`${dim(d.length)} × ${dim(d.width)} × ${dim(d.thickness)} ${unit} · ${materialName(b.materialId)}`)}</span><span>${e([path, grain ? `${t('cutting.grain')}: ${grain}` : ''].filter(Boolean).join(' · '))}</span></div>`
    }).join('')}</div>`
  }

  // every section but the cover first, so the cover — or the first section — can say what the binder's texts are
  const built = new Map(wanted.filter((s) => s !== 'cover').map((s) => [s, build[s]()]))
  const texts = printTextsHtml(tx, t, 'color:#555')
  textsHead = texts.head
  const body = wanted.map((s, i) => {
    const content = s === 'cover' ? build.cover() : `${i === 0 ? texts.head : ''}${built.get(s)}`
    return `<section class="binder" data-section="${s}">${s === 'cover' ? '' : head(s)}${content}${i === wanted.length - 1 ? texts.foot : ''}</section>`
  }).join('\n')
  // the mark on top (with what changed since a release that no longer holds), in the title, and at the foot of every page
  return withReleaseMark(`<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${e(projectName)} – ${e(t('binder.title'))}</title>
<style>${pageStyle(projectName, ctx, date)}${STYLE}${wanted.includes('cutList') ? cutListBodyStyle('[data-cut-list]') : ''}${wanted.includes('orderList') ? orderListBodyStyle('[data-order-list]') : ''}</style></head>
<body>${body || `<p class="muted">${e(t('binder.nothing'))}</p>`}</body></html>`, mark)
}
