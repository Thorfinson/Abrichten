import type { Board, Project } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { assemblyPath } from './assemblyTree'
import type { Drilling, DrillingPlan } from './drillings'
import { drillingDepthText, drillingIntoText, drillingKindText, drillingNoteText, drillingSourceText, pairSayOf, type PairSay } from './drillingText'
import { noteGroups } from './drillingNotes'
import { drillingColor, drillingMarks } from './drillingDiagram'
import { faceDrawing } from './faceDrawing'
import { partLabelsIn, partTitle } from './partLabel'
import { csvCell, escapeHtml } from './textSafety'
import { markCsv, markFileName, markSvg, withReleaseMark, type ReleaseMark } from './releaseText'
import { printTextsOf } from './textMarks'
import { listTextsHtml, listTextsLines, type ListTexts, type T } from './cutListDocument'

/**
 * The drilling list and the drilling diagrams as documents (spec 05), for the drilling panel
 * (components/panels/BoringPanel.tsx) and a script (scripts/export-documents.mjs): every drilling of the parts that
 * count from the one list (utils/drillings collectDrillings), as CSV with what is not drilled and why, and one diagram
 * per drilled part as SVG — the part as the shop drawing shows it, every hole numbered as in the list, coloured by its
 * source. The window and the script write the same bytes for the same rows.
 *
 * In two languages (spec 13, decision 0425): a list is said in one language, through a print's resolver (the context's
 * `tx`, else one in its `lang`): a part by its label and name in that language, a fitting by its two names; its parts
 * and holes, their order and numbers are the same in both. The CSV and the print say what they said in the other
 * language and what no person read.
 */

/** A part of the list: the board with its label ("Regal 2"), the path of its assembly and its name as the list says
 *  them, in the list's language */
export type DrillingPart = Board & { label: string; assemblyName: string; shownName: string }

export interface DrillingContext {
  t: T
  lang: 'de' | 'en'
  release: ReleaseMark
  /** The CSV delimiter of the settings (';' unless chosen otherwise) */
  csvDelimiter: string
  /** The resolver the list says its texts with (spec 13); missing: a print's in `lang` */
  tx?: ListTexts
}

/** The parts that count, in list order, with their labels, paths and names as `tx` says them (missing: as the file
 *  holds them) */
export function drillingParts(project: Project, tx: ListTexts = printTextsOf({}, 'de')): DrillingPart[] {
  const labels = partLabelsIn(project.assemblies, tx)
  return activeAssemblies(project).flatMap((a) =>
    a.boards.map((b) => ({ ...b, assemblyName: assemblyPath(project.assemblies, a.id, (x) => tx('assembly', x, 'name')), label: labels.get(b.id) ?? '', shownName: tx('board', b, 'name') }))
  )
}

/** How a list says a fitting's name (utils/drillingText pairSayOf, the one rule): kept here for the lists' callers */
export { pairSayOf }

/** A part by its id in words ("Regal 2 Seite links"), the id when it does not count */
export function partWordOf(parts: DrillingPart[]): (id: string) => string {
  const byId = new Map(parts.map((p) => [p.id, p]))
  return (id) => { const p = byId.get(id); return p ? partTitle(p.label, p.shownName) : id }
}

/** One hole in words, for its hover text: "3 · Dübel Ø 8 × 12 · X 37 Y 50 · Fläche · Verbindung mit …"; `pair`: how a
 *  fitting's name is said (missing: in `lang`) */
export function drillingDescription(part: Board, d: Drilling, t: T, lang: 'de' | 'en', partWord: (id: string) => string, pair?: PairSay): string {
  return `${d.n} · ${drillingKindText(d, t)} Ø ${d.diameter} × ${drillingDepthText(d, t)} · X ${d.x} Y ${d.y} · ${drillingIntoText(part, d, t)} · ${drillingSourceText(d, t, lang, partWord, pair)}`
}

/** The drilling list as CSV: every hole, then what is not drilled, then the guide to the sources, then what it said in
 *  the other language; the release mark below */
export function drillingListCsv(project: Project, plan: DrillingPlan, ctx: DrillingContext): string {
  const { t, lang, csvDelimiter: sep } = ctx
  const tx = ctx.tx ?? printTextsOf(project, lang)
  const pair = pairSayOf(tx)
  const parts = drillingParts(project, tx)
  const byId = new Map(parts.map((p) => [p.id, p]))
  const partWord = partWordOf(parts)
  const holes = parts.flatMap((p) => (plan.byBoard.get(p.id) ?? []).map((d) => ({ part: p, d })))
  const headers = [t('partLabel.nr'), t('cutting.assembly'), t('board.name'), t('drilling.col.nr'), t('drilling.col.kind'), 'X (mm)', 'Y (mm)', 'Ø (mm)', t('boring.depth'), t('drilling.col.into'), t('drilling.col.source')]
  const rows = holes.map(({ part, d }) =>
    [part.label, part.assemblyName, part.shownName, d.n, drillingKindText(d, t),
     d.x, d.y, d.diameter, drillingDepthText(d, t), drillingIntoText(part, d, t), drillingSourceText(d, t, lang, partWord, pair)].map(csvCell).join(sep)
  )
  // fasteners in each other's way and what is not drilled, after the holes
  const noteRows = noteGroups(plan.notes, t).flatMap((g) =>
    ['', csvCell(g.title), ...g.notes.map((n) => { const p = byId.get(n.boardId); return [p?.label ?? '', '', p?.shownName ?? '', drillingNoteText(n, t, lang, partWord, pair)].map(csvCell).join(sep) })])
  // what the list said in the other language and what no person read (decision 0425)
  const texts = listTextsLines(tx.tally(), t)
  const textRows = texts.head ? ['', csvCell(texts.head), ...(texts.foot ? [csvCell(texts.foot)] : [])] : []
  return markCsv([headers.map(csvCell).join(sep), ...rows, ...noteRows, '', csvCell(t('drilling.sourceGuide')), ...textRows].join('\n'), ctx.release)
}

export const drillingListFileName = (project: Pick<Project, 'name'>, ctx: Pick<DrillingContext, 't' | 'release'>): string =>
  // text-ok: a file name, as the project's file names it
  markFileName(`${project.name}_boring.csv`, ctx.release, ctx.t)

/** The drilled parts with their holes, in list order: the groups of the list on the screen and in print */
export function drillingGroups(project: Project, plan: DrillingPlan, tx?: ListTexts): { part: DrillingPart; holes: Drilling[] }[] {
  return drilledParts(drillingParts(project, tx), plan).map((part) => ({ part, holes: plan.byBoard.get(part.id) ?? [] }))
}

/**
 * The drilling list as a print (utils/printHtml): the holes grouped by part, each part with a head (its label, name,
 * assembly and number of holes), then what is not drilled and why, and the guide to the sources; the release mark on
 * top and at the foot of every page. Every text escaped. The window prints it and a script's set holds it.
 */
export function drillingListPrintHtml(project: Project, plan: DrillingPlan, ctx: Omit<DrillingContext, 'csvDelimiter'>): string {
  const { t, lang } = ctx
  const e = escapeHtml
  const tx = ctx.tx ?? printTextsOf(project, lang)
  const pair = pairSayOf(tx)
  const parts = drillingParts(project, tx)
  const byId = new Map(parts.map((p) => [p.id, p]))
  const partWord = partWordOf(parts)
  const head = [t('drilling.col.nr'), t('drilling.col.kind'), 'X (mm)', 'Y (mm)', 'Ø (mm)', t('boring.depth'), t('drilling.col.into'), t('drilling.col.source')]
  const groups = drilledParts(parts, plan).map((part) => ({ part, holes: plan.byBoard.get(part.id) ?? [] })).map(({ part, holes }) => `<h2 data-drilling-part>${e(partTitle(part.label, part.shownName))} <small>${e(part.assemblyName)} · ${e(t('boring.holesOfPart', { count: holes.length }))}</small></h2>
<table><thead><tr>${head.map((h) => `<th>${e(h)}</th>`).join('')}</tr></thead><tbody>${holes.map((d) =>
    `<tr><td class="n">${d.n}</td><td>${e(drillingKindText(d, t))}</td><td class="n">${d.x}</td><td class="n">${d.y}</td><td class="n">${d.diameter}</td><td>${e(drillingDepthText(d, t))}</td><td>${e(drillingIntoText(part, d, t))}</td><td>${e(drillingSourceText(d, t, lang, partWord, pair))}</td></tr>`).join('')}</tbody></table>`).join('\n')
  const notes = noteGroups(plan.notes, t).map((g) =>
    `<h2>${e(g.title)}</h2><ul>${g.notes.map((n) => { const p = byId.get(n.boardId); return `<li>${e(p ? partTitle(p.label, p.shownName) : n.boardId)} · ${e(drillingNoteText(n, t, lang, partWord, pair))}</li>` }).join('')}</ul>`).join('\n')
  // the project's name in the list's language, counted with its texts in the head line (decision 0425)
  const title = { name: tx('project', project, 'name') }
  const texts = listTextsHtml(tx.tally(), t)
  return withReleaseMark(`<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${e(title.name)} - ${e(t('boring.title'))}</title>
<style>body{font:11px sans-serif;margin:20px}h1{font-size:14px;margin-bottom:8px}h2{font-size:12px;margin:14px 0 4px}h2 small{font-weight:normal;color:#555}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:3px 5px;text-align:left}th{background:#f0f0f0}td.n{text-align:right;font-variant-numeric:tabular-nums}p.g{color:#555}
@media print{@page{size:A4;margin:15mm}}</style></head>
<body><h1>${e(title.name)} — ${e(t('boring.title'))}</h1>
${texts.head}${groups || `<p>${e(t('boring.none'))}</p>`}
${notes}
<p class="g">${e(t('drilling.hidden'))} · ${e(t('drilling.sourceGuide'))}</p>
${texts.foot}</body></html>`, ctx.release)
}

export const drillingListPrintFileName = (project: Pick<Project, 'name'>, ctx: Pick<DrillingContext, 't' | 'release'>): string =>
  // text-ok: a file name, as the project's file names it
  markFileName(`${project.name}_boring.html`, ctx.release, ctx.t)

// ── The drilling diagram of a part ─────────────────────────────────────────

/** Height of the tallest diagram in px, and width of the widest: every part of a list uses the same scale, so their
 *  sizes compare, and a long rail does not stretch the strip of diagrams far beyond the dialog */
export const DIAGRAM_HEIGHT_PX = 120
export const DIAGRAM_WIDTH_PX = 360
const PAD = 6

/** The parts with holes, which get a diagram */
export const drilledParts = (parts: DrillingPart[], plan: DrillingPlan): DrillingPart[] => parts.filter((p) => plan.byBoard.get(p.id)?.length)

/** The one scale of the diagrams of these parts (px per mm): the tallest is at most DIAGRAM_HEIGHT_PX high and the widest
 *  at most DIAGRAM_WIDTH_PX wide */
export const diagramScale = (drilled: Board[]): number => Math.min(
  DIAGRAM_HEIGHT_PX / Math.max(1, ...drilled.map((b) => faceDrawing(b).height)),
  DIAGRAM_WIDTH_PX / Math.max(1, ...drilled.map((b) => faceDrawing(b).width)))

const n1 = (v: number): string => String(Math.round(v * 100) / 100)

/**
 * The drilling diagram of one part (spec 05) as SVG: the part as the shop drawing shows it (utils/faceDrawing), every
 * drilling numbered as in the list, coloured by its source; dashed when drilled from the face the drawing does not
 * show, a stroke from the outline when it goes into an edge (utils/drillingDiagram drillingMarks). Each hole names
 * itself, its size and its source (its title, shown on hover). Every text escaped.
 */
export function drillingDiagramSvg(part: DrillingPart, holes: Drilling[], scale: number, describe: (d: Drilling) => string): string {
  const drawn = faceDrawing(part)
  const w = drawn.width * scale
  const h = drawn.height * scale
  const W = n1(w + 2 * PAD), H = n1(h + 2 * PAD)
  const marks = drillingMarks(part, holes, scale, 1.75)
  const shapes = marks.map((m) => {
    const c = drillingColor(m.d)
    const line = m.stroke ? `<line x1="${n1(PAD + m.cx)}" y1="${n1(PAD + m.cy)}" x2="${n1(PAD + m.stroke.x2)}" y2="${n1(PAD + m.stroke.y2)}" stroke="${c}" stroke-width="1.5"/>` : ''
    const circle = `<circle cx="${n1(PAD + m.cx)}" cy="${n1(PAD + m.cy)}" r="${n1(m.r)}" fill="${m.dashed ? 'none' : c}" stroke="${m.dashed ? c : '#18181b'}" stroke-width="${m.dashed ? 1 : 0.5}"${m.dashed ? ' stroke-dasharray="2 1.5"' : ''}/>`
    return `<g data-source="${m.d.source.kind}" data-n="${m.d.n}"><title>${escapeHtml(describe(m.d))}</title>${line}${circle}</g>`
  }).join('\n')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(`${partTitle(part.label, part.shownName)}: ${holes.length}`)}">
<rect x="${PAD}" y="${PAD}" width="${n1(w)}" height="${n1(h)}" rx="1" fill="#d9c6a5" stroke="#a1a1aa" stroke-width="0.75"/>
${shapes}
</svg>`
}

/** The drilling diagram of one part as a file: the SVG with the release mark in a band below it (utils/releaseText
 *  markSvg), and under it what the diagram says about its texts (`textLines`, E64) */
export function drillingDiagramFile(part: DrillingPart, holes: Drilling[], scale: number, describe: (d: Drilling) => string, release: ReleaseMark, textLines: readonly string[] = []): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${markSvg(drillingDiagramSvg(part, holes, scale, describe), release, textLines)}`
}

export const drillingDiagramFileName = (project: Pick<Project, 'name'>, part: Pick<DrillingPart, 'label' | 'id'>, ctx: Pick<DrillingContext, 't' | 'release'>): string =>
  // text-ok: a file name, as the project's file names it; the part by its label in the list's language
  markFileName(`${project.name}_drilling_${part.label || part.id}.svg`, ctx.release, ctx.t)

/**
 * Every drilled part's diagram as a file, at the list's one scale; its words (the hover titles) in the list's language.
 * Each diagram says, under its mark, the language of its texts and what it said in the other language or no person
 * read — its part's name, the parts its holes join it to, the fittings — counted for it alone (`texts`, E64).
 */
export function drillingDiagramFiles(project: Project, plan: DrillingPlan, ctx: Omit<DrillingContext, 'csvDelimiter'>): { part: DrillingPart; fileName: string; svg: string; texts: { tagged: number; unread: number } }[] {
  const tx = ctx.tx ?? printTextsOf(project, ctx.lang)
  const parts = drillingParts(project, tx)
  const drilled = drilledParts(parts, plan)
  const scale = diagramScale(drilled)
  return drilled.map((p) => ({ part: p, fileName: drillingDiagramFileName(project, p, ctx), ...drillingDiagramOf(project, parts, p, plan.byBoard.get(p.id) ?? [], scale, ctx) }))
}

/**
 * One drilled part's diagram as a file (the window's export and the set's, one rule): under its mark the language of its
 * texts and what it said in the other language or no person read — its part's name, the parts its holes join it to,
 * the fittings — counted for it alone (`texts`, E64), through a resolver of its own in the same words as the list's.
 * `parts`: the list's parts as drillingParts names them.
 */
export function drillingDiagramOf(project: Project, parts: readonly DrillingPart[], p: DrillingPart, holes: Drilling[], scale: number, ctx: Pick<DrillingContext, 't' | 'lang' | 'release'>): { svg: string; texts: { tagged: number; unread: number } } {
  const byId = new Map(parts.map((x) => [x.id, x]))
  const heard = printTextsOf(project, ctx.lang)
  heard('board', p, 'name')
  const partWord = (id: string): string => { const x = byId.get(id); if (!x) return id; heard('board', x, 'name'); return partTitle(x.label, x.shownName) }
  const pair = pairSayOf(heard)
  const words = new Map(holes.map((d) => [d, drillingDescription(p, d, ctx.t, ctx.lang, partWord, pair)]))
  const tally = heard.tally()
  const { head, foot } = listTextsLines(tally, ctx.t)
  const svg = drillingDiagramFile(p, holes, scale, (d) => words.get(d) ?? '', ctx.release, [head, foot].filter((l): l is string => !!l))
  return { svg, texts: { tagged: tally.tagged, unread: tally.unread } }
}
