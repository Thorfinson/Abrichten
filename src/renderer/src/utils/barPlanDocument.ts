import type { Project } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { barPartOf, barPieceIds, planBars, rawSection, type Bar, type BarGroup, type BarPart, type BarSettings } from './barCutting'
import { profileText } from './pieces'
import { supplyUnits, unitName } from './supplyUnits'
import { doubledWordsIn, partLabelsIn } from './partLabel'
import { csvCell } from './textSafety'
import { markCsv, markFileName, type ReleaseMark } from './releaseText'
import { printTextsOf, type PrintTally } from './textMarks'
import { documentTally, lengthFormat, listTextsLines, recordingTexts, type LengthFormat, type ListTexts, type SaidText, type T } from './cutListDocument'

/**
 * The bar plan as a workshop output of its own (decision 0383): every sawn part that counts and is cut from bar stock
 * (utils/barCutting planBars, utils/stockForms partSupply), per material and section on stock bars, with what is left
 * of each bar and the parts longer than a bar. One builder for the bar plan's panel (components/panels/BarPlanPanel.tsx),
 * the workshop binder's section (utils/binder, which is also the plan's print: utils/documentSet barPlanPrintHtml), the
 * CSV, the cross-checks of the outputs (utils/outputCrossCheck) and a script (scripts/export-documents.mjs): the same
 * bars, the same pieces and the same words everywhere. Nothing here reads React or the window.
 *
 * In two languages (spec 13, decision 0425): a piece is named by its label and name in the plan's language, as its
 * resolver says them; the bars are packed by the names the file holds, so the plan is the same in both languages.
 */

export interface BarPlan {
  /** The bar stock per material and section (and from stock on hand apart), packed onto bars */
  groups: BarGroup[]
  /** The bars the plan was made for: the project's workshop settings (utils/workshopSettings workshopOf) unless a script names others */
  bars: BarSettings
  /** Every piece of the plan, the ones longer than a bar included */
  pieces: number
  /** What the plan leaves out or cannot tell apart — unticked assemblies, two assemblies whose parts share their
   *  labels — said on the screen and in the CSV */
  scopeNotes: string[]
  hiddenCount: number
  /** Two counting assemblies with the same short word give the same labels (utils/partLabel doubledWordsIn) */
  doubled: string[]
  /** What the plan said in the other language and what no person read (the line its CSV says, listTextsLines) */
  tally: PrintTally
  /** The texts the plan said: what a document that prints it says again through its own resolver (sayAgain) */
  said: SaidText[]
}

/**
 * The bar plan of the parts that count, for these bars. A piece carries its part's id and label, and says when its
 * length is the length over the long points of ends sawn at an angle (decision 0379), as the cut list's row does.
 * `tx`: the resolver the plan says its texts with, in its language (spec 13); missing: the texts as the file holds them,
 * with no tag (an output not yet in two languages). The bars are packed by the names the file holds: one plan in both.
 */
export function barPlan(project: Project, bars: BarSettings, t: T, tx: ListTexts = printTextsOf({}, 'de')): BarPlan {
  const labels = partLabelsIn(project.assemblies, tx)
  const counting = activeAssemblies(project)
  // a profile drawn as several plates is one piece of its bar, named by its main plate (utils/supplyUnits, decision 0472)
  const units = supplyUnits(counting.flatMap((a) => a.boards), project.customMaterials, project.materialStock).filter((u) => u.supply.kind === 'bar')
  const parts: BarPart[] = units.map((u) => ({ ...barPartOf(u), labels: [labels.get(u.board.id) ?? ''], ...(u.endCuts ? { lengthNote: t('endCut.longPoint') } : {}) }))
  // on the material's own bar length where the project states one (Project.materialStock, decision 0134)
  const planned = planBars(parts, bars, project.customMaterials, project.materialStock)
  // then each piece named as the plan says it, in its language
  const { say, take } = recordingTexts(tx)
  const unitOf = new Map(units.map((u) => [u.board.id, u]))
  const said = (p: BarPart): BarPart => { const u = p.id ? unitOf.get(p.id) : undefined; return u ? { ...p, name: unitName(u, (b) => say('board', b, 'name')) } : p }
  const groups = planned.map((g) => ({ ...g, bars: g.bars.map((bar) => ({ ...bar, pieces: bar.pieces.map(said) })), tooLong: g.tooLong.map(said) }))
  const hiddenCount = project.assemblies.length - counting.length
  const doubled = doubledWordsIn(counting, tx)
  // the materials' names the plan's groups are titled with, counted as the plan says them
  const f = lengthFormat(project, tx.lang, say)
  for (const g of groups) f.materialName(g.materialId)
  return {
    groups, bars,
    pieces: groups.reduce((n, g) => n + g.count, 0),
    scopeNotes: [
      ...(doubled.length ? [t('partLabel.doubledList', { words: doubled.join(', ') })] : []),
      ...(hiddenCount > 0 ? [t('cutting.hiddenExcluded', { count: hiddenCount })] : [])
    ],
    hiddenCount, doubled, tally: tx.tally(), said: take()
  }
}

// ── The plan's words: the same on the screen, in the binder's section, in the print and in the CSV ─────────────

const metres = (mm: number, lang: string): string =>
  (mm / 1000).toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: 2 })

/** "Stangenlänge 4000 mm · Schnittfuge 5 mm · Kappzugabe je Ende 10 mm": the bars the plan was made for */
export const barSettingsLine = (s: BarSettings, t: T): string =>
  `${t('cutting.barStock')} ${s.stockMm} mm · ${t('cutting.barKerf')} ${s.kerfMm} mm · ${t('cutting.barTrim')} ${s.trimMm} mm`

/** "Fichte 45 × 45 mm", "Aluminium L 30 × 30 × 3 mm" */
export const barGroupTitle = (g: BarGroup, f: LengthFormat): string => `${f.materialName(g.materialId)} ${profileText(g.width, g.thickness, g.profile, f.fmt)} ${f.unit}`

/** What a bar group is bought and cut at when its material has a planing allowance (decision 0202): "roh 50 × 50 mm
 *  (Hobelzugabe 5 mm), je Stück 30 mm länger abgelängt"; '' without one. Lengths in mm: an allowance is a workshop value */
export function barRawText(g: Pick<BarGroup, 'width' | 'thickness' | 'allowanceMm' | 'lengthAllowanceMm'> & Partial<Pick<BarGroup, 'oneOff'>>, t: T): string {
  const raw = rawSection(g)
  return [
    g.allowanceMm ? t('cutting.barRaw', { width: raw.width, thickness: raw.thickness, mm: g.allowanceMm }) : '',
    g.lengthAllowanceMm ? t('cutting.barRawLength', { mm: g.lengthAllowanceMm }) : '',
    // a material that cannot be bought again (StockForm.oneOff, decision 0204): said where it is cut
    g.oneOff ? t('cutting.barOneOff') : ''
  ].filter(Boolean).join(', ')
}

export const barGroupSummary = (g: BarGroup, s: BarSettings, f: LengthFormat, t: T): string => {
  const raw = barRawText(g, t)
  return t('cutting.barSummary', { count: g.count, total: metres(g.totalMm, f.lang), bars: t('cutting.barBars', { count: g.bars.length }), stock: metres(g.stockMm ?? s.stockMm, f.lang) }) + (raw ? ` · ${raw}` : '')
}

export const barLengths = (b: Bar, f: LengthFormat): string => b.pieces.map((p) => f.fmt(p.length)).join(' + ')

/** A piece by its label and name, "Unterbau 12 Leiste hinten", with what its length is when its ends are sawn at an
 *  angle: "… (Spitzmaß)" */
export function barPieceName(p: Pick<BarPart, 'name' | 'labels' | 'lengthNote'>): string {
  const label = (p.labels ?? []).filter(Boolean).join(', ')
  return `${label ? `${label} ${p.name}` : p.name}${p.lengthNote ? ` (${p.lengthNote})` : ''}`
}

/** The pieces of a bar: "Unterbau 12 Leiste hinten · Unterbau 13 …" */
export const barNames = (b: Bar): string => b.pieces.map(barPieceName).join(' · ')

export const barTooLongText = (g: BarGroup, f: LengthFormat, t: T): string =>
  t('cutting.barTooLong', { parts: g.tooLong.map((p) => `${barPieceName(p)} (${f.fmt(p.length)} ${f.unit})`).join(', ') })

/** The parts a bar's pieces are, by id, every plate of a profile among them: what its row names in the window (a row and
 *  its parts are linked, decision 0328) */
export const barPartIds = (b: Bar): string[] => b.pieces.flatMap(barPieceIds)

// ── The documents ────────────────────────────────────────────────────────────

/** What a bar plan document needs besides the project and the plan: the words, the release mark, the CSV delimiter */
export interface BarPlanContext {
  t: T
  lang: 'de' | 'en'
  /** The project's release mark (utils/releaseText releaseMarkOf) */
  release: ReleaseMark
  /** The CSV delimiter of the settings (';' unless chosen otherwise) */
  csvDelimiter: string
  /** The resolver of the document the plan is printed in (spec 13): the plan's texts are said again through it, and its
   *  head line is what it counted; missing: the plan's own (BarPlan.tally) */
  tx?: ListTexts
}

/**
 * The bar plan as CSV: its name and the bars it was made for, then per section its summary and a row per bar — the
 * bar's number, its pieces' lengths, what is left and the pieces by label and name — and the parts longer than a bar;
 * what the plan leaves out; the release mark below (utils/releaseText markCsv). A plan without bar stock says so.
 */
export function barPlanCsv(project: Project, plan: BarPlan, ctx: BarPlanContext): string {
  const { t, lang, csvDelimiter: sep } = ctx
  const f = lengthFormat(project, lang)
  const row = (cells: unknown[]): string => cells.map(csvCell).join(sep)
  const rows = [row([t('cutting.barPlan')]), row([barSettingsLine(plan.bars, t)])]
  if (plan.groups.length === 0) rows.push('', row([t('binder.noBars')]))
  for (const g of plan.groups) {
    rows.push(
      '',
      row([barGroupTitle(g, f), barGroupSummary(g, plan.bars, f, t)]),
      row([t('cutting.barNr'), t('cutting.barPieces', { unit: f.unit }), t('cutting.barRest', { unit: f.unit }), t('cutting.barParts')]),
      ...g.bars.map((b, i) => row([i + 1, barLengths(b, f), f.fmt(b.restMm), barNames(b)])),
      ...(g.tooLong.length ? [row([barTooLongText(g, f, t)])] : [])
    )
  }
  if (plan.scopeNotes.length > 0) rows.push('', ...plan.scopeNotes.map((n) => row([n])))
  // what the plan said in the other language and what no person read (decision 0425)
  const texts = listTextsLines(documentTally(() => plan.said, plan.tally, ctx.tx), t)
  if (texts.head) rows.push('', row([texts.head]), ...(texts.foot ? [row([texts.foot])] : []))
  return markCsv(rows.join('\n'), ctx.release)
}

/** The file name of the bar plan ("Regal_bar_plan_Entwurf.csv" while not released): the name a script's set has
 *  always given its print */
export const barPlanFileName = (project: Pick<Project, 'name'>, ext: 'csv' | 'html', ctx: Pick<BarPlanContext, 't' | 'release'>): string =>
  // text-ok: a file name, as the project's file names it
  markFileName(`${project.name}_bar_plan.${ext}`, ctx.release, ctx.t)
