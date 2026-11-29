import type { Board, Project } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { assemblyPath } from './assemblyTree'
import type { Drilling, DrillingPlan } from './drillings'
import { drillingDepthText, drillingIntoText, drillingKindText, drillingNoteText, drillingSourceText } from './drillingText'
import { drillingColor, drillingMarks } from './drillingDiagram'
import { faceDrawing } from './faceDrawing'
import { partLabels, partTitle } from './partLabel'
import { csvCell, escapeHtml } from './textSafety'
import { markCsv, markFileName, markSvg, type ReleaseMark } from './releaseText'
import type { T } from './cutListDocument'

/**
 * The drilling list and the drilling diagrams as documents (spec 05), for the drilling panel
 * (components/panels/BoringPanel.tsx) and a script (scripts/export-documents.mjs): every drilling of the parts that
 * count from the one list (utils/drillings collectDrillings), as CSV with what is not drilled and why, and one diagram
 * per drilled part as SVG — the part as the shop drawing shows it, every hole numbered as in the list, coloured by its
 * source. The window and the script write the same bytes for the same rows.
 */

/** A part of the list: the board with its label ("Regal 2") and the path of its assembly */
export type DrillingPart = Board & { label: string; assemblyName: string }

export interface DrillingContext {
  t: T
  lang: 'de' | 'en'
  release: ReleaseMark
  /** The CSV delimiter of the settings (';' unless chosen otherwise) */
  csvDelimiter: string
}

/** The parts that count, in list order, with their labels */
export function drillingParts(project: Project): DrillingPart[] {
  const labels = partLabels(project.assemblies)
  return activeAssemblies(project).flatMap((a) =>
    a.boards.map((b) => ({ ...b, assemblyName: assemblyPath(project.assemblies, a.id), label: labels.get(b.id) ?? '' }))
  )
}

/** A part by its id in words ("Regal 2 Seite links"), the id when it does not count */
export function partWordOf(parts: DrillingPart[]): (id: string) => string {
  const byId = new Map(parts.map((p) => [p.id, p]))
  return (id) => { const p = byId.get(id); return p ? partTitle(p.label, p.name) : id }
}

/** One hole in words, for its hover text: "3 · Dübel Ø 8 × 12 · X 37 Y 50 · Fläche · Verbindung mit …" */
export function drillingDescription(part: Board, d: Drilling, t: T, lang: 'de' | 'en', partWord: (id: string) => string): string {
  return `${d.n} · ${drillingKindText(d, t)} Ø ${d.diameter} × ${drillingDepthText(d, t)} · X ${d.x} Y ${d.y} · ${drillingIntoText(part, d, t)} · ${drillingSourceText(d, t, lang, partWord)}`
}

/** The drilling list as CSV: every hole, then what is not drilled, then the guide to the sources; the release mark below */
export function drillingListCsv(project: Project, plan: DrillingPlan, ctx: DrillingContext): string {
  const { t, lang, csvDelimiter: sep } = ctx
  const parts = drillingParts(project)
  const byId = new Map(parts.map((p) => [p.id, p]))
  const partWord = partWordOf(parts)
  const holes = parts.flatMap((p) => (plan.byBoard.get(p.id) ?? []).map((d) => ({ part: p, d })))
  const headers = [t('partLabel.nr'), t('cutting.assembly'), t('board.name'), t('drilling.col.nr'), t('drilling.col.kind'), 'X (mm)', 'Y (mm)', 'Ø (mm)', t('boring.depth'), t('drilling.col.into'), t('drilling.col.source')]
  const rows = holes.map(({ part, d }) =>
    [part.label, part.assemblyName, part.name, d.n, drillingKindText(d, t), // part-name-ok: label in the first column
     d.x, d.y, d.diameter, drillingDepthText(d, t), drillingIntoText(part, d, t), drillingSourceText(d, t, lang, partWord)].map(csvCell).join(sep)
  )
  // what is not drilled, after the holes
  const noteRows = plan.notes.length
    ? ['', csvCell(t('boring.notesTitle')), ...plan.notes.map((n) => { const p = byId.get(n.boardId); return [p?.label ?? '', '', p?.name ?? '', drillingNoteText(n, t, lang, partWord)].map(csvCell).join(sep) })] // part-name-ok: label in the first column
    : []
  return markCsv([headers.map(csvCell).join(sep), ...rows, ...noteRows, '', csvCell(t('drilling.sourceGuide'))].join('\n'), ctx.release)
}

export const drillingListFileName = (project: Pick<Project, 'name'>, ctx: Pick<DrillingContext, 't' | 'release'>): string =>
  markFileName(`${project.name}_boring.csv`, ctx.release, ctx.t)

// ── The drilling diagram of a part ─────────────────────────────────────────

/** Height of the tallest diagram in px; every part of a list uses the same scale, so their sizes compare */
export const DIAGRAM_HEIGHT_PX = 120
const PAD = 6

/** The parts with holes, which get a diagram */
export const drilledParts = (parts: DrillingPart[], plan: DrillingPlan): DrillingPart[] => parts.filter((p) => plan.byBoard.get(p.id)?.length)

/** The one scale of the diagrams of these parts (px per mm): the tallest is DIAGRAM_HEIGHT_PX high */
export const diagramScale = (drilled: Board[]): number => DIAGRAM_HEIGHT_PX / Math.max(1, ...drilled.map((b) => faceDrawing(b).height))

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
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(`${partTitle(part.label, part.name)}: ${holes.length}`)}">
<rect x="${PAD}" y="${PAD}" width="${n1(w)}" height="${n1(h)}" rx="1" fill="#d9c6a5" stroke="#a1a1aa" stroke-width="0.75"/>
${shapes}
</svg>`
}

/** The drilling diagram of one part as a file: the SVG with the release mark in a band below it (utils/releaseText markSvg) */
export function drillingDiagramFile(part: DrillingPart, holes: Drilling[], scale: number, describe: (d: Drilling) => string, release: ReleaseMark): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${markSvg(drillingDiagramSvg(part, holes, scale, describe), release)}`
}

export const drillingDiagramFileName = (project: Pick<Project, 'name'>, part: Pick<DrillingPart, 'label' | 'id'>, ctx: Pick<DrillingContext, 't' | 'release'>): string =>
  markFileName(`${project.name}_drilling_${part.label || part.id}.svg`, ctx.release, ctx.t)

/** Every drilled part's diagram as a file, at the list's one scale */
export function drillingDiagramFiles(project: Project, plan: DrillingPlan, ctx: Omit<DrillingContext, 'csvDelimiter'>): { part: DrillingPart; fileName: string; svg: string }[] {
  const parts = drillingParts(project)
  const partWord = partWordOf(parts)
  const drilled = drilledParts(parts, plan)
  const scale = diagramScale(drilled)
  return drilled.map((p) => ({
    part: p,
    fileName: drillingDiagramFileName(project, p, ctx),
    svg: drillingDiagramFile(p, plan.byBoard.get(p.id) ?? [], scale, (d) => drillingDescription(p, d, ctx.t, ctx.lang, partWord), ctx.release)
  }))
}
