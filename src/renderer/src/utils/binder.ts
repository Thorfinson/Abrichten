import type { Board, Project } from '../types/furniture'
import { activeAssemblies, activeJoints } from './activeParts'
import { assemblyPath } from './assemblyTree'
import { STATE_COLORS } from './stateColors'
import { escapeHtml } from './textSafety'
import { getMaterialById } from '../data/materials'
import { edgeBandingLengthMm } from './boardFace'
import { cuttingDims, grainText, isSawn } from './cuttingDims'
import { doubledWords, joinLabels, partLabels, partTitle } from './partLabel'
import { describeCutouts } from './cutoutText'
import { cutoutPurposeText } from './roomText'
import { cutoutProblemKey, cutoutWarnings } from './geometry'
import { bandedEdges } from './faceDrawing'
import { formatNumber } from './units'
import { fastenerSummary } from './usage'
import { nestBoards, nestingToSvg, type SheetGrain } from './nesting'
import { sheetGroupNotes } from './nestingDocument'
import { planBars, type BarGroup, type BarSettings } from './barCutting'
import { barRawText } from './cutListDocument'
import { drillingDepthText, drillingIntoText, drillingKindText, drillingNoteText, drillingSourceText } from './drillingText'
import { reachProblems } from './drillingReach'
import { fastenerLines, hardwareLines, partLines, planAssembly, type PartLine } from './assemblySteps'
import { checksCoverHtml, orderStateHtml, fastenerLabel, hardwareLabel, instructionChecks, instructionPicture, linePrintHtml, printPartName, reachLines, stepChecksHtml, type InstructionChecks, type InstructionImages, type PrintNames } from './assemblyInstructions'
import { roleKey } from './boardRole'
import { DRAWING_STYLE, partDrawingsSection, type WorkshopOutput } from './binderDrawings'
import { PLAN_SET_STYLE, planSetSection, type PlanSheetSpec } from './planSet'
import { modelFingerprint } from './planSetLog'
import { releaseColor, withReleaseMark, type ReleaseMark } from './releaseText'

/**
 * The workshop binder (Werkstattmappe, decision 0104): one printable document for the workshop, with the same part
 * labels throughout (utils/partLabel): a cover, the cut list, every sheet of the sheet layout, the bar cut plan, a
 * drawing per part, the drilling list, the assembly instruction with its pictures and its checks, the plan set, and
 * labels to stick on the parts. Every section starts on a page of its own and says what it is, so each can be printed
 * alone. Every printed page carries the project's name, its page number and the release mark (CSS page margins, and the
 * line at the foot of every page that utils/releaseText withReleaseMark adds): "Entwurf – nicht freigegeben" until the
 * outputs are released, the release with its time and fingerprint once they are (decisions 0080, 0104). Read from the
 * outputs' own functions; nothing here is stored. Every text is escaped, and the document needs no scripts and nothing
 * from outside (utils/printHtml).
 */

export const BINDER_SECTIONS = ['cover', 'cutList', 'nesting', 'bars', 'drawings', 'drillings', 'assembly', 'planSet', 'labels'] as const
export type BinderSection = (typeof BINDER_SECTIONS)[number]
/**
 * The title of each section: the title key of the document it is (decision 0269), so the panel hub, the document's
 * dialog and the binder say one name — "Zuschnittliste", "Plattenbelegung", "Stangenplan", "Werkstattzeichnungen",
 * "Bohrliste", "Plansatz". The cover, the assembly instruction and the labels are sections of the binder only.
 */
export const BINDER_SECTION_TITLE: Readonly<Record<BinderSection, string>> = Object.freeze({
  cover: 'binder.section.cover', cutList: 'cutting.title', nesting: 'nesting.title', bars: 'cutting.barPlan', drawings: 'shopDrawings.title',
  drillings: 'boring.title', assembly: 'binder.section.assembly', planSet: 'planSet.title', labels: 'binder.section.labels'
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
  /** the bar cut plan */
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
}

export interface BinderContext {
  t: T
  lang: 'de' | 'en'
  /** The project's release mark (utils/releaseText releaseMarkOf): the one release state of every workshop output */
  release: ReleaseMark
}

/** A text as a CSS string, for the page margins: quotes and backslashes escaped, one line, no way out of the style. */
export function cssString(text: string): string {
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n\t\f]+/g, ' ').replace(/</g, '\\3C ').replace(/>/g, '\\3E ')}"`
}

/** The page rules: A4, the project's name at the top left, the release mark at the top right, the binder and the date
 *  at the bottom left, "Seite 3 von 12" at the bottom right; the plan sheets on landscape pages with the same. */
function pageStyle(project: Project, ctx: BinderContext, date: string): string {
  const { t } = ctx
  const mark = ctx.release
  const boxes = `
    @top-left{content:${cssString(project.name)};font:9px Arial,sans-serif;color:#333}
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
  const labels = partLabels(project.assemblies)
  const counting = activeAssemblies(project).flatMap((a) => a.boards.map((b) => ({ board: b, assemblyId: a.id })))
  const sawn = counting.filter((p) => isSawn(p.board))
  const name = (id: string): string => { const b = counting.find((p) => p.board.id === id)?.board; return b ? partTitle(labels.get(id), b.name) : id }
  const unit = project.displayUnit
  const dim = (mm: number): string => formatNumber(mm, unit, lang)
  const materialName = (id: string): string => { const m = getMaterialById(id, project.customMaterials); return m ? (lang === 'de' ? m.name : m.nameEn) : id }
  const head = (section: BinderSection): string =>
    `<div class="head"><h1>${e(t(BINDER_SECTION_TITLE[section]))}</h1><small>${e(project.name)} · ${e(date)}${draft ? ` · <span class="draft" data-release="${mark.state}">${e(draft)}</span>` : ''}</small></div>`
  const wanted = BINDER_SECTIONS.filter((s) => opts.sections.includes(s))

  const build: Record<BinderSection, () => string> = {
    cover: () => {
      const hidden = project.assemblies.length - activeAssemblies(project).length
      const doubled = doubledWords(activeAssemblies(project))
      const printed = project.planSets?.revisions.at(-1)
      return `<div class="cover">
<h1>${e(project.name)}</h1>
<p style="font-size:15px">${e(t('binder.title'))}</p>
<p${draft ? ' class="draft"' : ''} style="font-size:14px;color:${releaseColor(mark.state)}" data-release="${mark.state}"${draft ? ' data-draft' : ''}>${e(mark.title)}</p>${mark.changes.length ? `<ul class="draft" data-release-changes>${mark.changes.map((c) => `<li>${e(c)}</li>`).join('')}</ul>` : ''}
<dl>
<dt>${e(t('binder.date'))}</dt><dd>${e(date)}</dd>
<dt>${e(t('binder.parts'))}</dt><dd data-part-count>${e(t('binder.partCount', { count: counting.length, sawn: sawn.length, items: counting.length - sawn.length }))}</dd>
<dt>${e(t('binder.fingerprint'))}</dt><dd>${e(modelFingerprint(project))}</dd>
${printed ? `<dt>${e(t('binder.lastPlanSet'))}</dt><dd>${e(t('planSet.rev', { n: printed.n }))} · ${e(new Date(printed.date).toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB'))}</dd>` : ''}
<dt>${e(t('binder.contents'))}</dt><dd><ol>${wanted.filter((s) => s !== 'cover').map((s) => `<li>${e(t(BINDER_SECTION_TITLE[s]))}</li>`).join('')}</ol></dd>
</dl>
${hidden > 0 ? `<p class="warn">${e(t('cutting.hiddenExcluded', { count: hidden }))}</p>` : ''}
${doubled.length ? `<p class="warn">${e(t('partLabel.doubledList', { words: doubled.join(', ') }))}</p>` : ''}
</div>`
    },

    cutList: () => {
      const purposeOf = (c: Parameters<typeof cutoutPurposeText>[0]): string | undefined => cutoutPurposeText(c, project.room, t)
      const warn = (b: Board): string[] => cutoutWarnings(b).map((w) => t('cutout.warning', { n: w.n, text: t(cutoutProblemKey(w), { n: w.other }) }))
      const rows = sawn.map(({ board: b, assemblyId }) => {
        const d = cuttingDims(b, getMaterialById(b.materialId, project.customMaterials))
        const edges = bandedEdges(b).map((x) => `${x.key.toUpperCase()} ${t(`cutout.edge.${x.room}`)}`).join(' + ')
        const cuts = [...describeCutouts(b, t, purposeOf).map((c) => `${c.n} ${c.text}`), ...warn(b)].join('; ')
        const mach = opts.workshop.machiningText(b.id).map((m) => `M${m.n} ${m.text}`).join('; ')
        const cells = [labels.get(b.id) ?? '', b.name, assemblyPath(project.assemblies, assemblyId), materialName(b.materialId), dim(d.length), dim(d.width), dim(d.thickness),
          grainText(d, (key, params) => t(key, params ?? {})), edges, cuts, mach]
        return `<tr>${cells.map((c, i) => `<td${i === 0 ? ' class="nr"' : i >= 4 && i <= 6 ? ' class="n"' : ''}>${e(c)}</td>`).join('')}</tr>`
      }).join('')
      const headers = [t('partLabel.nr'), t('board.name'), t('cutting.assembly'), t('board.material'), `${t('dlg.length')} (${unit})`, `${t('dlg.width')} (${unit})`, `${t('dlg.thickness')} (${unit})`,
        t('cutting.grain'), t('cutting.edgeBanding'), t('cutout.column'), t('machining.column')]
      const items = counting.filter((p) => !isSawn(p.board))
      const band = sawn.reduce((s, p) => s + edgeBandingLengthMm(p.board), 0)
      const fasteners = fastenerSummary(activeJoints(project).map((a) => a.joint))
      return `<table data-cut-list><thead><tr>${headers.map((h, i) => `<th${i >= 4 && i <= 6 ? ' class="n"' : ''}>${e(h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
${sawn.length === 0 ? `<p class="muted">${e(t('cutting.noBoards'))}</p>` : ''}
${band > 0 ? `<p>${e(`${t('cutting.edgeBandingTotal')}: ${(band / 1000).toFixed(2)} m`)}</p>` : ''}
${items.length ? `<h2>${e(t('cutting.items'))}</h2><p>${e(items.map((p) => partTitle(labels.get(p.board.id), p.board.name)).join(', '))}</p>` : ''}
${fasteners.length ? `<h2>${e(t('cutting.fasteners'))}</h2><table><thead><tr><th>${e(t('joints.fastener'))}</th><th>${e(t('cutting.fastenerSize'))}</th><th class="n">${e(t('cutting.qty'))}</th></tr></thead><tbody>${
        fasteners.map((f) => `<tr><td>${e(t(`joints.f_${f.type}`))}${f.headType ? ` ${e(t(`montage.head_${f.headType}`))}` : ''}</td><td>${e(`${f.diameter} × ${f.length}`)}</td><td class="n">${f.qty}</td></tr>`).join('')}</tbody></table>` : ''}`
    },

    nesting: () => {
      const s = opts.sheet
      if (!(s.widthMm > 0 && s.heightMm > 0 && s.kerfMm >= 0)) return `<p class="muted">${e(t('nesting.fieldEmpty'))}</p>`
      const result = nestBoards(counting.map((p) => p.board), s.widthMm, s.heightMm, s.kerfMm, s.allowRotation ?? false, project.customMaterials, { sheetGrain: s.grain, stock: project.materialStock })
      const scale = 680 / Math.max(s.widthMm, s.heightMm)
      const groups = result.groups.map((g) => {
        const notes = g.unplaced.length ? [t('nesting.unplacedSvg', { count: g.unplaced.length, parts: g.unplaced.map((u) => name(u.boardId)).join(', ') })] : []
        return g.sheets.map((sheet, i) => `<div class="sheet" data-nesting-sheet>
<h2>${e(`${materialName(g.materialId)} ${g.thickness} mm — ${t('binder.sheetOf', { n: i + 1, total: g.sheets.length })}`)}</h2>
${sheetGroupNotes(g, t).map((n) => `<p class="warn">${e(n)}</p>`).join('')}
${nestingToSvg(sheet, scale, labels, i === g.sheets.length - 1 ? notes : []).replace(/^<\?xml[^>]*\?>\s*/, '')}
</div>`).join('') + (g.sheets.length === 0 && notes.length ? `<p class="warn">${e(notes[0])}</p>` : '')
      }).join('')
      const leftOut = result.leftOut.filter((l) => l.reason === 'barStock')
      return `<p>${e(t('binder.sheetSize', { w: s.widthMm, h: s.heightMm, kerf: s.kerfMm }))}</p>${groups || `<p class="muted">${e(t('nesting.noBoards'))}</p>`}
${leftOut.length ? `<p class="muted">${e(t('binder.barStockElsewhere', { parts: leftOut.map((l) => name(l.boardId)).join(', ') }))}</p>` : ''}`
    },

    bars: () => {
      if (!(opts.bars.stockMm > 0 && opts.bars.kerfMm >= 0 && opts.bars.trimMm >= 0)) return `<p class="muted">${e(t('binder.fieldBad'))}</p>`
      const parts = sawn.map(({ board: b }) => ({ name: b.name, labels: [labels.get(b.id) ?? ''], materialId: b.materialId, role: b.role, origin: b.origin, ...cuttingDims(b) })) // part-name-ok: the labels go with it
      const groups: BarGroup[] = planBars(parts, opts.bars, project.customMaterials, project.materialStock)
      if (groups.length === 0) return `<p class="muted">${e(t('binder.noBars'))}</p>`
      const m = (mm: number): string => (mm / 1000).toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: 2 })
      const piece = (p: { name: string; labels?: string[] }): string => `${(p.labels ?? []).join(', ')} ${p.name}`.trim()
      return `<p>${e(`${t('cutting.barStock')} ${opts.bars.stockMm} mm · ${t('cutting.barKerf')} ${opts.bars.kerfMm} mm · ${t('cutting.barTrim')} ${opts.bars.trimMm} mm`)}</p>` + groups.map((g) => `
<h2>${e(`${materialName(g.materialId)} ${dim(g.width)} × ${dim(g.thickness)} ${unit}`)} — ${e(t('cutting.barSummary', { count: g.count, total: m(g.totalMm), bars: t('cutting.barBars', { count: g.bars.length }), stock: m(g.stockMm) }) + (barRawText(g, t) ? ` · ${barRawText(g, t)}` : ''))}</h2>
<table data-bar-group><thead><tr><th class="n">${e(t('cutting.barNr'))}</th><th>${e(t('cutting.barPieces', { unit }))}</th><th class="n">${e(t('cutting.barRest', { unit }))}</th></tr></thead>
<tbody>${g.bars.map((b, i) => `<tr><td class="n">${i + 1}</td><td>${e(b.pieces.map((p) => dim(p.length)).join(' + '))}<br><small>${e(b.pieces.map(piece).join(' · '))}</small></td><td class="n">${e(dim(b.restMm))}</td></tr>`).join('')}</tbody></table>
${g.tooLong.length ? `<p class="warn">${e(t('cutting.barTooLong', { parts: g.tooLong.map((p) => `${piece(p)} (${dim(p.length)} ${unit})`).join(', ') }))}</p>` : ''}`).join('')
    },

    drawings: () => `<p class="muted">${e(t('drilling.hidden'))} · ${e(t('drilling.sourceGuide'))}</p><div>${partDrawingsSection(project, { lang, t, workshop: opts.workshop, release: mark, date: opts.date })}</div>`,

    drillings: () => {
      const plan = opts.workshop.plan
      const parts = sawn.filter((p) => plan.byBoard.get(p.board.id)?.length).map(({ board: b }) => {
        const list = plan.byBoard.get(b.id)!
        return `<h2>${e(partTitle(labels.get(b.id), b.name))}</h2><table data-drilling-part><thead><tr>${[t('drilling.col.nr'), t('drilling.col.kind'), 'X (mm)', 'Y (mm)', 'Ø (mm)', t('boring.depth'), t('drilling.col.into'), t('drilling.col.source')].map((h, i) => `<th${i >= 2 && i <= 5 ? ' class="n"' : ''}>${e(h)}</th>`).join('')}</tr></thead><tbody>${
          list.map((d) => `<tr><td class="n">${d.n}</td><td>${e(drillingKindText(d, t))}</td><td class="n">${d.x}</td><td class="n">${d.y}</td><td class="n">${d.diameter}</td><td class="n">${e(drillingDepthText(d, t))}</td><td>${e(drillingIntoText(b, d, t))}</td><td>${e(drillingSourceText(d, t, lang, name))}</td></tr>`).join('')}</tbody></table>`
      }).join('')
      const notes = plan.notes.map((n) => `<li>${e(`${name(n.boardId)}: ${drillingNoteText(n, t, lang, name)}`)}</li>`).join('')
      return `<p class="muted">${e(t('binder.drillingAxes'))} · ${e(t('drilling.sourceGuide'))}</p>${parts || `<p class="muted">${e(t('binder.noDrillings'))}</p>`}
${notes ? `<h2>${e(t('drilling.notesTitle'))}</h2><ul class="fx" data-drilling-notes>${notes}</ul>` : ''}`
    },

    assembly: () => {
      const plan = planAssembly(project)
      const reach = reachProblems(project)
      // the step's build state, check list, key dimensions and wall fixings: the block the step panel's print has too
      const checks = opts.checks ?? instructionChecks(project, plan)
      const picture = (src: string | undefined, alt: string): string => instructionPicture(src, alt, opts.images)
      // a part in a line of a step: its number and its name in short, as the printed instruction names it
      const lineNames: PrintNames = {
        name: (id) => { const b = counting.find((p) => p.board.id === id)?.board; return b ? printPartName(labels.get(id), b.name) : id },
        label: (id) => labels.get(id) ?? id
      }
      const dims = (p: PartLine): string => `${dim(p.length)} × ${dim(p.width)} × ${dim(p.thickness)}`
      const partsTable = (lines: PartLine[]): string => `<table><thead><tr><th>${e(t('montage.nr'))}</th><th class="n">${e(t('cutting.qty'))}</th><th>${e(t('board.name'))}</th><th>${e(`${t('dlg.length')} × ${t('dlg.width')} × ${t('dlg.thickness')} (${unit})`)}</th><th>${e(t('role.label'))}</th></tr></thead><tbody>${
        lines.map((p) => `<tr><td class="nr">${e(joinLabels(p.boardIds.map((id) => labels.get(id) ?? '')))}</td><td class="n"><b>${p.qty} ×</b></td><td>${e(p.name)}</td><td>${e(dims(p))}</td><td>${p.role ? e(t(roleKey(p.role))) : ''}</td></tr>`).join('')}</tbody></table>`
      if (plan.steps.length === 0) return `<p class="muted">${e(t('binder.noSteps'))}</p>${picture(opts.images?.overview, project.name)}`
      const steps = plan.steps.map(({ step, boards, joints: made }, i) => {
        const s = { step, boards }
        const fx = fastenerLines(made)
        const hw = hardwareLines(s.boards.map((p) => p.board), project.customHardware)
        const blocked = reach.filter((r) => r.step === i)
        return `<div class="step" data-step="${i + 1}">
<h2>${e(t('montage.stepOf', { n: i + 1, total: plan.steps.length }))} · ${e(s.step.title)}</h2>
${s.step.note ? `<p>${e(s.step.note)}</p>` : ''}
${picture(opts.images?.steps[i], s.step.title)}
<div class="cols"><div><h3>${e(t('montage.parts'))}</h3>${s.boards.length ? partsTable(partLines(s.boards.map((p) => p.board))) : `<p class="muted">${e(t('montage.noParts'))}</p>`}</div>
<div><h3>${e(t('montage.fasteners'))}</h3>${fx.length ? `<ul class="fx">${fx.map((l) => `<li><b>${l.qty} ×</b> ${e(fastenerLabel(l, t, lang))}${l.note ? `, ${e(l.note)}` : ''}</li>`).join('')}</ul>` : `<p class="muted">${e(t('montage.noFasteners'))}</p>`}
${blocked.length ? `<p class="warn">${e(t('montage.reachTitle'))}</p><ul class="fx">${reachLines(reach, i, t).map((l) => linePrintHtml(l, lineNames, t)).join('')}</ul>` : ''}
${hw.length ? `<h3>${e(t('montage.hardware'))}</h3><ul class="fx">${hw.map((l) => `<li><b>${l.qty} ×</b> ${e(hardwareLabel(l, t, lang))}</li>`).join('')}</ul>` : ''}
</div></div>
${stepChecksHtml(project, plan, i, checks, t, lang, lineNames.name, lineNames.label)}
</div>`
      }).join('')
      const unplanned = plan.unplanned.length ? `<div class="step"><h2>${e(t('montage.unplanned'))}</h2>${partsTable(partLines(plan.unplanned.map((p) => p.board)))}</div>` : ''
      // what the checks of the steps cover, once for all the pages
      // where the plan's order comes from, once, as on the instruction's cover (decision 0338)
      return `${orderStateHtml(project, t)}${picture(opts.images?.overview, project.name)}${checksCoverHtml(t, !!opts.images?.steps.some(Boolean))}${steps}${unplanned}`
    },

    planSet: () => planSetSection(project, opts.planSheets, { t, lang, release: mark, revision: opts.planRevision }),

    labels: () => `<div class="labels">${sawn.map(({ board: b, assemblyId }) => {
      const d = cuttingDims(b, getMaterialById(b.materialId, project.customMaterials))
      const grain = grainText(d, (key, params) => t(key, params ?? {}))
      return `<div class="label" data-part-label><b>${e(labels.get(b.id) ?? '')}</b><span>${e(b.name)}</span><span>${e(`${dim(d.length)} × ${dim(d.width)} × ${dim(d.thickness)} ${unit} · ${materialName(b.materialId)}`)}</span><span>${e([assemblyPath(project.assemblies, assemblyId), grain ? `${t('cutting.grain')}: ${grain}` : ''].filter(Boolean).join(' · '))}</span></div>`
    }).join('')}</div>`
  }

  const body = wanted.map((s) => `<section class="binder" data-section="${s}">${s === 'cover' ? '' : head(s)}${build[s]()}</section>`).join('\n')
  // the mark on top (with what changed since a release that no longer holds), in the title, and at the foot of every page
  return withReleaseMark(`<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${e(project.name)} – ${e(t('binder.title'))}</title>
<style>${pageStyle(project, ctx, date)}${STYLE}</style></head>
<body>${body || `<p class="muted">${e(t('binder.nothing'))}</p>`}</body></html>`, mark)
}
