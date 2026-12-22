import type { TFunction } from 'i18next'
import { activeAssemblies } from './activeParts'
import { assemblyPath } from './assemblyTree'
import { escapeHtml } from './textSafety'
import { formatPlain } from './units'
import { getMaterialById } from '../data/materials'
import { boardFace } from './boardFace'
import { cuttingDims, grainText as grainWords, isSawn } from './cuttingDims'
import { doubledWordsIn, partLabelsIn, partTitle } from './partLabel'
import type { Board, BoardCutout, Material, Project } from '../types/furniture'
import { plainShown, printTextsFoot, printTextsLine, printTextsOf, type PrintTexts } from './textMarks'
import { textsOf, type Texts } from './texts'
import { clampCutouts, cutoutProblemKey, cutoutWarnings, numberedCutouts } from './geometry'
import { describeCutouts, faceSideNames } from './cutoutText'
import { cutoutPurposeText } from './roomText'
import { EDGE_KEYS, bandedEdges, cutoutOnSheet, edgeSegment, edgeSides, faceDrawing } from './faceDrawing'
import { hardwareById, hingeEdgeOf } from '../data/hardware'
import type { Drilling } from './drillings'
import { drillingColor, drillingMarks } from './drillingDiagram'
import { drillingIntoText, drillingLine, drillingSizeText, drillingSourceText, pairSayOf } from './drillingText'
import { isBuilt, partMachining, type JointMachining, type MiterMark } from './machining'
import { partPaperNotes } from './drillingNotes'
import { workshopFor, type WorkshopOutput } from './machiningOutput'
import { shownFace } from './machiningFace'
import { clipOutline, faceCuts } from './endCuts'
import { keyDimensionChecks, keyDimensionLine, keyDimensionOnDrawing, keyDimensionsOf, toleranceText, type KeyDimCheck } from './keyDims'
import { markFileName, markSvgText, withReleaseMark, type ReleaseMark } from './releaseText'
import { finishNoteOf, finishOf, finishText, glueProblemText, glueProblems } from './surfaceFinish'
import { partNoteLines, partNoteWarn, partNoteWords, type PartNotesInput } from './partNotes'
import { STATE_COLORS } from './stateColors'
import { DEFAULT_CUT_LIST_VIEW, cutList, cutListBodyHtml, cutListBodyStyle, cutListOfPart } from './cutListDocument'

/**
 * The part drawings of the shop drawings and the workshop binder (utils/binder), from one place: a drawing per sawn
 * part with its outline, cutouts, drillings, machining, grain, edges, label and key dimensions, and the parts list,
 * which is the cut list's (partsListSection).
 * Moved here from components/panels/ShopDrawingsPanel.tsx so both documents draw a part the same way.
 *
 * In one language (spec 13, decision 0433): every text a person wrote — the project's and a part's name, an assembly's,
 * what a cutout is for — through the print's resolver (utils/textMarks printTextsOf), with its tag where it stands in
 * the other language and "†" where no person read it; a part's label in that language, its number the same; the
 * material's name in that language. The document says in its head line the language of its texts and what it marked.
 */

type T = (key: string, options?: Record<string, unknown>) => string
export type { WorkshopOutput }

/** One millimetre on paper in px: a printed page has 96 px to the inch */
const PAPER_PX_PER_MM = 96 / 25.4
const SCALE = 0.25          // px per mm of the part: 1:15 on paper
const MAX_BOARD_PX = 200    // max rendered board face in px
/** A part sheet (decision 0207): one part a page, its face up to this size in px, and never larger than life on paper
 *  (decision 0469). A portrait A4 page less its margins is 680 px wide; the drawing adds 60 px beside the face. What is
 *  wider than the page makes the browser print the whole document smaller, and then no scale on it is true. */
const SHEET_BOARD_PX = 610
const SHEET_SCALE = PAPER_PX_PER_MM

/** The scale of a drawing as it comes out of the printer, "1:3,4": `scale` in px per mm of the part. The 100 mm bar
 *  under every drawing is what a print is checked against: a print fitted to the page has another scale. */
export function paperScaleText(scale: number, lang: 'de' | 'en'): string {
  const n = PAPER_PX_PER_MM / scale
  return `1:${formatPlain(n, lang, { digits: n < 9.95 ? 1 : 0 })}`
}

/** Material name for print, in the print's language (its tag where it has none there); unknown ids fall back to the raw
 *  id. Not escaped. */
export function materialName(board: Pick<Board, 'materialId'>, tx: PrintTexts, customMaterials?: Material[]): string {
  const mat = getMaterialById(board.materialId, customMaterials)
  return mat ? tx.printPair(mat) : board.materialId
}

/** Shorten text to roughly fit widthPx at fontPx (SVG text does not wrap). Not escaped. */
function fitText(text: string, widthPx: number, fontPx: number): string {
  const max = Math.max(4, Math.floor(widthPx / (fontPx * 0.56)))
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** `names`: the part's, the project's and the material's names as the print says them (in its language, its tags);
 *  `label`: the part label ("Regal 2", utils/partLabel), in the title block's right column;
 *  `drillings`: its drillings from the one list (utils/drillings), numbered as in the drilling list;
 *  `joints`: the machining its joints ask for (a dado's groove, a miter), with its own steps;
 *  `keys`: the key dimensions that name the part (utils/keyDims), drawn as toleranced dimensions where they lie
 * *  `mark`: the release mark of the title block (utils/releaseText, decision 0080), whatever its state;
 *  `day`: the date in the title block, as the reader's language writes it */
function boardSvg(board: Board, names: { part: string; project: string; material: string }, lang: 'de' | 'en', label = '', sides?: { left: string; right: string; top: string; bottom: string }, drillings: Drilling[] = [], joints?: JointMachining, keys: { check: KeyDimCheck; text: string }[] = [], mark?: ReleaseMark, day = drawingDay(new Date(), lang), sheet = false): string {
  // Show the face (boardFace): the two dimensions besides the thickness
  const face = boardFace(board)
  // the sides are named only where they are read: on parts with cutouts ("0 von oben")
  const showSides = !!sides && clampCutouts(board).length > 0
  const top = showSides ? 24 : 10
  // laid on the sheet as the part stands (utils/faceDrawing): standing parts upright, lying ones from above
  const drawing = faceDrawing(board)
  const rawW = drawing.width
  const rawH = drawing.height
  // a card among others, or the part alone on its sheet at a larger scale (decision 0207)
  const scale = sheet ? Math.min(SHEET_SCALE, SHEET_BOARD_PX / Math.max(rawW, rawH)) : Math.min(SCALE, MAX_BOARD_PX / Math.max(rawW, rawH))
  const w = rawW * scale
  const h = rawH * scale
  const dateStr = day

  // Title block: strip below the drawing, two rows
  const tbY = top + h + (showSides ? 34 : 28)
  const tbH = 44
  // Scale bar: 100mm reference bar
  const sbY = top + h + (showSides ? 24 : 16)
  const sbLen = 100 * scale  // 100mm in px
  const sbX = 30

  const svgW = Math.max(w + 60, 220)
  const svgH = tbY + tbH + 2

  // usable width of the wide title-block column; the texts are cut to it
  const colA = svgW * 0.75 - 8
  const colB = svgW * 0.25 - 8
  // the part label as large as the narrow column allows
  const labelPx = Math.max(5, Math.min(9, colB / (Math.max(1, label.length) * 0.56)))
  const matLine = `${names.material} · t=${face.thickness}mm · ${face.u} × ${face.v} mm`

  // Grain arrow along the face axis it follows, on the sheet across or up and down
  let grainLine = ''
  const grainSheet = board.grainDirection === face.uAxis ? drawing.sheetAxis.u : board.grainDirection === face.vAxis ? drawing.sheetAxis.v : null
  if (grainSheet === 'x') {
    const cx = w / 2, cy = h / 2, len = Math.min(w, h) * 0.3
    grainLine = `<line x1="${cx - len}" y1="${cy}" x2="${cx + len}" y2="${cy}" stroke="#57534e" stroke-width="1.5" marker-end="url(#arrow)"/>`
  } else if (grainSheet === 'y') {
    const cx = w / 2, cy = h / 2, len = Math.min(w, h) * 0.3
    grainLine = `<line x1="${cx}" y1="${cy - len}" x2="${cx}" y2="${cy + len}" stroke="#57534e" stroke-width="1.5" marker-end="url(#arrow)"/>`
  }

  // Edge banding marks: E1/E2 run along the first face axis (at v = 0 and v = V),
  // E3/E4 along the second (at u = 0 and u = U), placed on the sheet like the face
  const eb = board.edgeBanding ?? {}
  const edge = (pu: number, pv: number, du: number, dv: number): string => {
    const r = drawing.rect(pu, pv, du, dv)
    return `<line x1="${30 + r.x * scale}" y1="${top + r.y * scale}" x2="${30 + (r.x + r.w) * scale}" y2="${top + (r.y + r.h) * scale}" stroke="#2563eb" stroke-width="3"/>`
  }
  const edgeLines = EDGE_KEYS.map((k) => (eb[k] ? edge(...edgeSegment(board, k)) : '')).join('')

  // Cutouts on the face (utils/geometry), numbered as in the editor and below the drawing
  const cutShapes = numberedCutouts(board).map(({ n, cut: c }) => {
    const r = cutoutOnSheet(drawing, c)
    const x = 30 + r.x * scale, y = top + r.y * scale, cw = r.w * scale, ch = r.h * scale
    const shape = c.shape === 'circle'
      ? `<circle cx="${x + cw / 2}" cy="${y + ch / 2}" r="${cw / 2}" fill="#fff" stroke="#c2410c" stroke-width="0.8"/>`
      : `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" fill="#fff" stroke="#c2410c" stroke-width="0.8"/>`
    return `${shape}<text x="${x + cw / 2}" y="${y + ch / 2 + 2.5}" font-size="7" text-anchor="middle" fill="#c2410c">${n}</text>`
  }).join('')
  // Drillings from every source (joints, hardware, rows), numbered as in the drilling list: dashed when drilled
  // from the face the drawing does not show, a stroke from the outline when into an edge (utils/drillingDiagram)
  const boreShapes = drillingMarks(board, drillings, scale, 1).map((m) => {
    const x = 30 + m.cx, y = top + m.cy, c = drillingColor(m.d)
    const stroke = m.stroke ? `<line x1="${x}" y1="${y}" x2="${30 + m.stroke.x2}" y2="${top + m.stroke.y2}" stroke="${c}" stroke-width="0.8"/>` : ''
    return `${stroke}<circle cx="${x}" cy="${y}" r="${m.r}" fill="none" stroke="${c}" stroke-width="0.8"${m.dashed ? ' stroke-dasharray="1.5 1"' : ''}/>` +
      (m.label ? `<text x="${x + m.r + 0.8}" y="${y - m.r - 0.4}" font-size="4" fill="${c}">${m.label}</text>` : '')
  }).join('')
  // Machining (grooves and rebates as their outline, chamfers and rounds as the line where they start; dashed on
  // the face not shown) and miters (their cut line), numbered as listed below the drawing
  const shown = shownFace(board)
  const sheetRect = (u0: number, u1: number, v0: number, v1: number) => drawing.rect(u0, v0, u1 - u0, v1 - v0)
  const stepShapes = partMachining(board, joints).filter(isBuilt).map((st) => {
    const dash = st.step.face === shown ? '' : ' stroke-dasharray="2 1.2"'
    if (st.step.kind === 'groove' || st.step.kind === 'rebate') {
      const r = sheetRect(st.u0, st.u1, st.v0, st.v1)
      return `<rect x="${30 + r.x * scale}" y="${top + r.y * scale}" width="${Math.max(0.6, r.w * scale)}" height="${Math.max(0.6, r.h * scale)}" fill="#7c3aed" fill-opacity="0.15" stroke="#7c3aed" stroke-width="0.6"${dash}/>`
    }
    const atMax = st.step.edge === 'e2' || st.step.edge === 'e4'
    const inner = st.along === 'u' ? (atMax ? st.v0 : st.v1) : (atMax ? st.u0 : st.u1)
    const r = st.along === 'u' ? sheetRect(st.u0, st.u1, inner, inner) : sheetRect(inner, inner, st.v0, st.v1)
    return `<line x1="${30 + r.x * scale}" y1="${top + r.y * scale}" x2="${30 + (r.x + r.w) * scale}" y2="${top + (r.y + r.h) * scale}" stroke="#7c3aed" stroke-width="0.6"${dash}/>`
  }).join('')
  const miterShapes = (joints?.miters.get(board.id) ?? []).map((m: MiterMark) => {
    const L = m.lengthAxis === 'u' ? face.u : face.v, C = m.lengthAxis === 'u' ? face.v : face.u
    const pos = (p: number): number => (m.atMax ? p : L - p)
    const pt = (along: number, across: number) => {
      const r = m.lengthAxis === 'u' ? drawing.rect(along, across, 0, 0) : drawing.rect(across, along, 0, 0)
      return [30 + r.x * scale, top + r.y * scale]
    }
    const [a, b] = m.across === 'face'
      ? [pt(pos(m.longPoint), m.outsideAtMax ? C : 0), pt(pos(m.shortPoint), m.outsideAtMax ? 0 : C)]
      : [pt(pos(m.shortPoint), 0), pt(pos(m.shortPoint), C)]
    return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#ea580c" stroke-width="0.9"/>`
  }).join('')
  // Ends sawn at an angle (decision 0379): a cut across the width cuts the outline of the face; a cut across the
  // thickness leaves the outline (the long point) and is drawn where it meets a face with its short point, dashed on
  // the face not shown. A part without them keeps its rectangle, byte for byte
  const endCuts = faceCuts(board)
  const onSheet = (u: number, v: number): string => { const r = drawing.rect(u, v, 0, 0); return `${30 + r.x * scale},${top + r.y * scale}` }
  const outline = endCuts.halfPlanes.length
    ? `<polygon data-end-cut-outline points="${clipOutline([[0, 0], [face.u, 0], [face.u, face.v], [0, face.v]], endCuts.halfPlanes).map(([u, v]) => onSheet(u, v)).join(' ')}" fill="#f5f0e8" stroke="#333" stroke-width="0.8"/>`
    : `<rect x="30" y="${top}" width="${w}" height="${h}" fill="#f5f0e8" stroke="#333" stroke-width="0.8"/>`
  const endCutShapes = endCuts.lines.map((l) => {
    const [x1, y1] = onSheet(l.u0, l.v0).split(','), [x2, y2] = onSheet(l.u1, l.v1).split(',')
    return `<line data-end-cut x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#ea580c" stroke-width="0.9"${l.face === shown ? '' : ' stroke-dasharray="2 1.2"'}/>`
  }).join('')
  // Key dimensions along the part's face: a dimension line between the two faces with its toleranced value,
  // red when the model is outside the limits, dashed when it is to be marked on the workpiece (utils/keyDims)
  const keyShapes = keys.map(({ check, text }) => {
    const seg = keyDimensionOnDrawing(board, check)
    if (!seg) return ''
    const c = check.state === 'out' ? STATE_COLORS.critical.print : '#0f766e'
    const dash = check.state === 'mark' ? ' stroke-dasharray="2 1.2"' : ''
    const x1 = 30 + seg.x1 * scale, y1 = top + seg.y1 * scale, x2 = 30 + seg.x2 * scale, y2 = top + seg.y2 * scale
    const vertical = Math.abs(x2 - x1) < Math.abs(y2 - y1)
    const tick = (x: number, y: number) => vertical
      ? `<line x1="${x - 2.5}" y1="${y}" x2="${x + 2.5}" y2="${y}" stroke="${c}" stroke-width="0.7"/>`
      : `<line x1="${x}" y1="${y - 2.5}" x2="${x}" y2="${y + 2.5}" stroke="${c}" stroke-width="0.7"/>`
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2
    const label = vertical
      ? `<text x="${mx + 2}" y="${my}" font-size="4.5" fill="${c}" transform="rotate(-90,${mx + 2},${my})" text-anchor="middle">${escapeHtml(text)}</text>`
      : `<text x="${mx}" y="${my - 1.8}" font-size="4.5" fill="${c}" text-anchor="middle">${escapeHtml(text)}</text>`
    return `<g data-key-dimension="${check.n}"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="0.7"${dash}/>${tick(x1, y1)}${tick(x2, y2)}${label}</g>`
  }).join('')
  // The sides named in the room (hinten, oben …), so drawing and part agree (utils/cutoutText)
  const sideNames = showSides && sides ? `<text x="${30 + w / 2}" y="${top - 14}" font-size="5.5" text-anchor="middle" fill="#888">${escapeHtml(sides.top)}</text>
  <text x="${30 + w / 2}" y="${top + h + 10}" font-size="5.5" text-anchor="middle" fill="#888">${escapeHtml(sides.bottom)}</text>
  <text x="${30 + w + 3}" y="${top + h / 2 + 2}" font-size="5.5" fill="#888">${escapeHtml(sides.right)}</text>
  <text x="5" y="${top + h / 2}" font-size="5.5" text-anchor="middle" fill="#888" transform="rotate(-90,5,${top + h / 2})">${escapeHtml(sides.left)}</text>` : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" style="display:block;margin:auto">
  <defs>
    <marker id="arrow" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto">
      <path d="M0,0 L6,3 L0,6 Z" fill="#57534e"/>
    </marker>
  </defs>
  <!-- Board rect -->
  ${outline}
  ${cutShapes}
  ${stepShapes}
  ${miterShapes}${endCutShapes}
  ${boreShapes}
  ${keyShapes}
  ${edgeLines}
  ${sideNames}
  <g transform="translate(30,${top})">${grainLine}</g>
  <!-- First face dim (top) -->
  <text x="${30 + w / 2}" y="${top - 2}" font-size="7" text-anchor="middle" fill="#333">${rawW}</text>
  <line x1="30" y1="${top - 6}" x2="${30 + w}" y2="${top - 6}" stroke="#333" stroke-width="0.5"/>
  <!-- Second face dim (left) -->
  <text x="16" y="${top + h / 2}" font-size="7" text-anchor="middle" fill="#333" transform="rotate(-90,16,${top + h / 2})">${rawH}</text>
  <line x1="26" y1="${top}" x2="26" y2="${top + h}" stroke="#333" stroke-width="0.5"/>
  <!-- Scale bar: 100mm reference -->
  <line x1="${sbX}" y1="${sbY}" x2="${sbX + sbLen}" y2="${sbY}" stroke="#666" stroke-width="1"/>
  <line x1="${sbX}" y1="${sbY - 3}" x2="${sbX}" y2="${sbY + 3}" stroke="#666" stroke-width="1"/>
  <line x1="${sbX + sbLen}" y1="${sbY - 3}" x2="${sbX + sbLen}" y2="${sbY + 3}" stroke="#666" stroke-width="1"/>
  <text x="${sbX + sbLen / 2}" y="${sbY - 5}" font-size="6" text-anchor="middle" fill="#666">100 mm</text>
  <text x="${sbX + sbLen + 4}" y="${sbY + 2}" font-size="5" fill="#999">${paperScaleText(scale, lang)}</text>
  <!-- Title block: part | rev, then project and material | date -->
  <rect x="0" y="${tbY}" width="${svgW}" height="${tbH}" fill="#f8f8f8" stroke="#333" stroke-width="0.5"/>
  <line x1="0" y1="${tbY + tbH / 2}" x2="${svgW}" y2="${tbY + tbH / 2}" stroke="#ccc" stroke-width="0.4"/>
  <line x1="${svgW * 0.75}" y1="${tbY}" x2="${svgW * 0.75}" y2="${tbY + tbH}" stroke="#ccc" stroke-width="0.4"/>
  <text x="4" y="${tbY + 8}" font-size="6" fill="#666">${lang === 'de' ? 'Bauteil' : 'Part'}</text>
  <!-- part-name-ok: the label stands in the right column of the title block -->
  <text x="4" y="${tbY + 18}" font-size="7.5" font-weight="bold" fill="#1e3a5f">${escapeHtml(fitText(names.part, colA, 7.5))}</text>
  <text x="${svgW * 0.75 + 4}" y="${tbY + 8}" font-size="6" fill="#666">${lang === 'de' ? 'Nr.' : 'No.'}</text>
  <text x="${svgW * 0.75 + 4}" y="${tbY + 18}" font-size="${labelPx.toFixed(1)}" font-weight="bold" fill="#111">${escapeHtml(fitText(label, colB, labelPx))}</text>
  <text x="4" y="${tbY + 30}" font-size="6" fill="#1e3a5f">${escapeHtml(fitText(names.project, colA, 6))}</text>
  <text x="4" y="${tbY + 39}" font-size="6" fill="#666">${escapeHtml(fitText(matLine, colA, 6))}</text>
  <text x="${svgW * 0.75 + 4}" y="${tbY + 30}" font-size="6" fill="#666">${dateStr}</text>
  ${mark ? markSvgText(mark, svgW * 0.75 + 4, tbY + 39, 4.5, (text) => fitText(text, colB, 4.5)) : ''}
</svg>`
}

/**
 * The holes of a part sheet as a table: number, hole, X, Y, where it goes in, source. A row is a hole, one line high.
 * Holes that follow each other and are the same but for their place say what they share once: the cells of the hole,
 * of where it goes in and of its source span their rows, so a long source wraps beside its holes instead of making
 * every row two lines — the table is then no taller than a line of prose per hole was. '' without holes.
 */
function holeTable(holes: { d: Drilling; size: string; into: string; source: string }[], head: string[]): string {
  if (holes.length === 0) return ''
  const rows: string[] = []
  for (let i = 0; i < holes.length;) {
    const first = holes[i]
    let n = 1
    while (i + n < holes.length && holes[i + n].size === first.size && holes[i + n].into === first.into && holes[i + n].source === first.source) n++
    const span = n > 1 ? ` rowspan="${n}"` : ''
    for (let k = 0; k < n; k++) {
      const { d } = holes[i + k]
      rows.push(k === 0
        ? `<tr data-drilling class="g"><td class="n">${d.n}</td><td${span}>${escapeHtml(first.size)}</td><td class="n">${d.x}</td><td class="n">${d.y}</td><td${span}>${escapeHtml(first.into)}</td><td${span}>${escapeHtml(first.source)}</td></tr>`
        : `<tr data-drilling><td class="n">${d.n}</td><td class="n">${d.x}</td><td class="n">${d.y}</td></tr>`)
    }
    i += n
  }
  return `<table class="h" data-drillings><thead><tr>${head.map((h, i) => `<th${i === 0 || i === 2 || i === 3 ? ' class="n"' : ''}>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`
}

/** "Anschlag links (E3)" for a part with hinges (its side named in the room), "Anschlagseite fehlt"
 *  when a hinge has none, '' without hinges. */
function hingeSideText(board: Board, project: Project, t: TFunction): string {
  const hinges = (board.hardware ?? []).filter((h) => h.quantity > 0 && hardwareById(h.hardwareId, project.customHardware)?.category === 'hinges')
  if (hinges.length === 0) return ''
  const edge = hingeEdgeOf(board, project.customHardware)
  if (!edge || hinges.some((h) => !h.edge)) return t('hinge.sideMissing')
  const { sides } = faceDrawing(board)
  return t('hinge.sideShown', { side: t(`cutout.edge.${sides[edgeSides(board)[edge]]}`), edge: edge.toUpperCase() })
}

/** What the part drawings need besides the project: the language, the words, the drillings and machining from the one
 *  list (utils/machiningOutput workshopOutput), and the release mark of the project (utils/releaseText releaseMarkOf):
 *  the one release state every workshop output reads (decisions 0080, 0104). */
export interface DrawingContext {
  lang: 'de' | 'en'
  t: TFunction | T
  workshop: WorkshopOutput
  release: ReleaseMark
  /** the day the drawings are dated (the window: today; a script: the day it is given, so the same day gives the same file) */
  date?: Date
  /** What the optional design module says per part (utils/partNotes): its check list and "not OK yet", under each
   *  drawing and in the parts list; missing without an entries file beside the project, and then nothing shows */
  notes?: PartNotesInput
  /** Part sheets (decision 0207): one part a page, drawn at a larger scale, its lines below in a readable size.
   *  Missing: a sheet when one part is drawn alone, cards side by side for all parts, as before. */
  sheets?: boolean
  /** The print's texts in `lang` (utils/textMarks printTextsOf), handed in by a document that holds the drawings (the
   *  binder) or counts its texts (utils/documentSet), so each text is counted once for the whole document; missing:
   *  the drawings make their own */
  tx?: PrintTexts
}

/** The print's texts of a drawing: the ones handed in, else its own in the drawing's language */
const textsOfDrawing = (project: Project, ctx: Pick<DrawingContext, 'lang' | 'tx'>): PrintTexts => ctx.tx ?? printTextsOf(project, ctx.lang)

/** The head line of a print about its texts and its foot note for "†", as paragraphs (utils/textMarks); '' for none:
 *  a project that states no language for its texts prints them as written, and says nothing */
export function printTextsHtml(tx: PrintTexts, t: T, style: string): { head: string; foot: string } {
  const tally = tx.tally()
  const head = printTextsLine(tally, t), foot = printTextsFoot(tally, t)
  return {
    head: head ? `<p style="${style}" data-texts>${escapeHtml(head)}</p>` : '',
    foot: foot ? `<p style="${style}" data-texts-foot>${escapeHtml(foot)}</p>` : ''
  }
}

/** The design module's lines for a part (utils/partNotes), in the drawing's words; none without the module */
function noteLines(ctx: DrawingContext, id: string): { lines: string[]; warn: boolean } {
  const note = ctx.notes?.notes.get(id)
  return { lines: partNoteLines(note, partNoteWords(ctx.t as T)), warn: partNoteWarn(note) }
}

/** A day as the drawings write it ("29.11.2026", "29/11/2026") */
export const drawingDay = (date: Date, lang: 'de' | 'en'): string => date.toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB')

/**
 * The part drawings: one card per sawn part that counts, with its outline, cutouts, drillings, machining, grain,
 * edges, label, its key dimensions (utils/keyDims) as toleranced dimensions, and the lines below it. Every user
 * string is escaped; the fragment needs no scripts or external resources (printHtml, preview iframe).
 */
export function partDrawingsSection(project: Project, ctx: DrawingContext, only?: string): string {
  const { lang, release } = ctx
  // one part drawn alone is its part sheet; all parts are cards unless sheets are asked for
  const sheet = ctx.sheets ?? only !== undefined
  const day = drawingDay(ctx.date ?? new Date(), lang)
  const t = ctx.t as TFunction
  // every text in the print's language, counted with the document's (spec 13); the lines' part names too
  const tx = textsOfDrawing(project, ctx)
  const workshop = workshopFor(ctx.workshop, project, t, lang, tx)
  const projectName = tx('project', project, 'name')
  // what a cutout is for, with the room element it frees (spec 07), its purpose in the print's language
  const purposeOf = (b: Board) => (c: BoardCutout): string | undefined =>
    cutoutPurposeText(c, project.room, t, { tx, board: b })
  // a fitting's name in the print's language, counted once however many holes name it
  const pair = pairSayOf(tx)
  // "längs – Pflicht (Statik)" where the structural check relies on the direction (utils/cuttingDims grainText)
  const grainText = (b: Board): string =>
    grainWords(cuttingDims(b, getMaterialById(b.materialId, project.customMaterials)), (key, params) => t(key, params ?? {}))

  // sawn parts only: an appliance or bought part gets no part drawing (utils/cuttingDims isSawn), it is named below
  // `only`: the drawing of that one part
  const allBoards: { board: Board; assemblyName: string }[] = activeAssemblies(project).flatMap((a) =>
    a.boards.filter((b) => isSawn(b) && (only === undefined || b.id === only))
      .map((b) => ({ board: b, assemblyName: assemblyPath(project.assemblies, a.id, (x) => tx('assembly', x, 'name')) }))
  )
  // the key dimensions, checked against the model, and the part words they name
  const keyChecks = keyDimensionChecks(project)
  const labels = partLabelsIn(project.assemblies, tx)
  const glueAll = glueProblems(project)
  return allBoards.map(({ board, assemblyName }) => {
    const drillings = workshop.plan.byBoard.get(board.id) ?? []
    const keys = keyDimensionsOf(keyChecks, board.id).map((check) => ({ check, text: `K${check.n} ${toleranceText(check.dim, t, lang)}` }))
    const material = materialName(board, tx, project.customMaterials)
    const names = { part: tx('board', board, 'name'), project: projectName, material }
    const svg = boardSvg(board, names, lang, labels.get(board.id), faceSideNames(board, t), drillings, workshop.fromJoints, keys, release, day, sheet)
    // its machining (own steps, what its joints ask for, miters) and its drillings, as numbered on the drawing
    const machining = workshop.machiningText(board.id)
    // its drillings, as numbered on the drawing: on a part sheet a compact table — number, hole, X, Y, where, source —
    // which reads down its columns (decision 0333); on a card, which is too narrow for six columns, a line per hole
    const drillList = sheet
      ? holeTable(drillings.map((d) => ({ d, size: drillingSizeText(d, t), into: drillingIntoText(board, d, t), source: drillingSourceText(d, t, lang, workshop.name, pair) })),
        [t('drilling.col.nr'), t('drilling.col.kind'), 'X (mm)', 'Y (mm)', t('drilling.col.into'), t('drilling.col.source')])
      : drillings.map((d) => `<div style="color:#374151;text-align:left" data-drilling>${escapeHtml(drillingLine(board, d, t, lang, workshop.name, pair))}</div>`).join('')
    // what is not drilled and which fasteners are in each other's way: whoever drills has this paper, not the list
    const holeNotes = partPaperNotes(workshop.plan, board.id, t, lang, workshop.name, pair)
      .map((n) => `<div style="color:${n.severity === 'critical' ? `${STATE_COLORS.critical.print};font-weight:bold` : n.severity === 'warning' ? STATE_COLORS.warning.print : '#374151'};text-align:left" data-hole-note>${escapeHtml(n.text)}</div>`).join('')
    const cuts = describeCutouts(board, t, purposeOf(board))
    // cutouts a resize cut back or left out: said under the drawing, not dropped silently
    const warnings = cutoutWarnings(board).map((w) => t('cutout.warning', { n: w.n, text: t(cutoutProblemKey(w), { n: w.other }) }))
    // the hinge side, named in the room ("Anschlag links (E3)"), or that it is missing
    const hinge = hingeSideText(board, project, t)
    const matName = escapeHtml(material)
    const face = boardFace(board)
    // each banded edge with its name in the room, as on the drawing's sides: "E1 hinten · E3 links"
    const edges = bandedEdges(board).map((e) => `${e.key.toUpperCase()} ${t(`cutout.edge.${e.room}`)}`).join(' · ')
    const grain = grainText(board)
    // its surface finish, its own or its role's (decision 0136), and the glued joints on a face that takes no glue
    const finish = finishText(finishOf(board, project.roleFinishes), (k, v) => t(k, v ?? {}), board, finishNoteOf(board, project, tx))
    const glue = glueAll.filter((p) => p.boardId === board.id).map((p) => glueProblemText(p, (k, v) => t(k, v ?? {}), workshop.name))
    // the check list and "not OK yet" of the optional design module (utils/partNotes): only with an entries file
    const design = noteLines(ctx, board.id)
    // a part sheet: the part alone on its page; a card: several side by side
    const box = sheet
      ? '<div data-part-sheet style="break-inside:avoid;break-after:page;page-break-after:always;padding:4px 0 12px">'
      : '<div style="break-inside:avoid;border:1px solid #ddd;border-radius:4px;padding:12px;margin:8px;display:inline-block;vertical-align:top;width:240px">'
    return `${box}
  ${svg}
  <div style="font-size:${sheet ? 11 : 9}px;color:#555;margin-top:6px;text-align:center">
    <div><strong>${escapeHtml(assemblyName)}</strong></div>
    <div>${matName} · t=${face.thickness}mm · ${face.u} × ${face.v} mm</div>
    ${finish ? `<div data-finish>${escapeHtml(t('finish.label'))}: ${escapeHtml(finish)}</div>` : ''}
    ${glue.map((g) => `<div style="color:${STATE_COLORS.critical.print};font-weight:bold;text-align:left" data-glue-problem>${escapeHtml(g)}</div>`).join('')}
    ${edges ? `<div style="color:#2563eb">${lang === 'de' ? 'Kantenband' : 'Edge Banding'}: ${edges}</div>` : ''}
    ${grain ? `<div style="color:#57534e">${escapeHtml(t('cutting.grain'))}: ${escapeHtml(grain)}</div>` : ''}
    ${hinge ? `<div style="color:#059669" data-hinge>${escapeHtml(hinge)}</div>` : ''}
    ${cuts.map((c) => `<div style="color:#c2410c;text-align:left">${c.n} ${escapeHtml(c.text)}</div>`).join('')}
    ${warnings.map((w) => `<div style="color:${STATE_COLORS.critical.print};font-weight:bold;text-align:left" data-cutout-warning>${escapeHtml(w)}</div>`).join('')}
    ${machining.map((m) => `<div style="color:${m.warn ? STATE_COLORS.critical.print : '#7c3aed'};text-align:left" data-machining>M${m.n} ${escapeHtml(m.text)}</div>`).join('')}
    ${drillList}${holeNotes}
    ${keys.map(({ check }) => `<div style="color:${check.state === 'out' ? STATE_COLORS.critical.print : '#0f766e'};text-align:left" data-key-dimension>${escapeHtml(keyDimensionLine(check, t, tx, workshop.name))}</div>`).join('')}
    ${design.lines.map((l) => `<div style="color:${design.warn ? STATE_COLORS.warning.print : '#374151'};text-align:left" data-design-note>${escapeHtml(l)}</div>`).join('')}
  </div>
</div>`
  }).join('')
}

/**
 * The parts list of the shop drawings, the key to the drawings: the cut list itself (decision 0390). Its rows come from
 * the cut list's builder (utils/cutListDocument cutList) in the view the cut list opens with — every sawn part that
 * counts, by its number — and are laid out by the one function the cut list's own print uses (cutListBodyHtml): the same
 * columns, sizes as cut, a part with end cuts by its long point, grain, edges, the check list of the design module, the
 * edge banding total, and the parts not sawn with their sizes. Nothing is put together here.
 * `only`: that one part's row of the list (cutListOfPart), without the parts not sawn.
 */
export function partsListSection(project: Project, ctx: DrawingContext, only?: string): string {
  const t = ctx.t as T
  const list = cutList(project, DEFAULT_CUT_LIST_VIEW, t, ctx.lang, ctx.notes)
  // the cut list's words, and the print's texts for the cut list's builder to say its texts through (part P3c1 of
  // spec 13), so the drawings count them once with their own: the rows printed, not the whole list
  const words = { t, lang: ctx.lang, tx: textsOfDrawing(project, ctx) }
  return `<div data-parts-list>${cutListBodyHtml(project, only === undefined ? list : cutListOfPart(list, only), words)}</div>`
}

/** The styles the part drawings need, for the shop drawings and the binder alike; they set the tables of the parts list too. */
export const DRAWING_STYLE = `
  h3{font-size:11px;margin:12px 0 4px}
  table{border-collapse:collapse;width:100%;margin-bottom:12px}
  th,td{border:1px solid #ccc;padding:3px 6px;text-align:left}
  td.n{text-align:right}
  th{background:#f0f0f0;font-weight:bold}`

/** The styles of a part sheet's hole table (holeTable): a row is a line of 10 px, no boxes, a rule above each group of
 *  like holes. Only a document that draws part sheets carries them: the shop drawings' overview and the binder, which
 *  draw cards, are byte for byte what they were. */
export const HOLE_TABLE_STYLE = `
  table.h{margin:4px 0 2px;font-size:10px;line-height:1.15;color:#374151}
  table.h th,table.h td{border:0;padding:0 4px;vertical-align:top}
  table.h th{background:none;font-weight:normal;color:#666;white-space:nowrap;border-bottom:1px solid #999}
  table.h tr.g td{border-top:1px solid #ddd}
  table.h td.n{white-space:nowrap}
  table.h th.n{text-align:right}`

/**
 * The printable shop drawings: one drawing per part, then the cut list as the cut list's own print holds it
 * (partsListSection), with the release mark on top, at the foot of every printed page
 * and in each drawing's title block (utils/releaseText). Every user string is escaped;
 * the page needs no scripts or external resources (printHtml, preview iframe).
 * On paper the drawings stand on portrait pages and the parts list on landscape ones, and nothing is wider than its
 * page: the browser would print the whole document smaller, and the scales on the drawings would be wrong.
 * `only`: a part's id — the shop drawing of that one part, with its row of the list (the panel's choice of a part, and
 * a script's sheet per part); its title names the part.
 */
export function shopDrawingsHtml(project: Project, ctx: DrawingContext, only?: string): string {
  const { lang } = ctx
  const t = ctx.t as TFunction
  // one resolver for the whole document: its drawings and its parts list say their texts through it, and its head line
  // counts them once
  const tx = textsOfDrawing(project, ctx)
  const inner: DrawingContext = { ...ctx, tx }
  // two assemblies with the same short word in this language: their labels are not unique, said on top
  const doubled = doubledWordsIn(activeAssemblies(project), tx)
  const part = only === undefined ? undefined : project.assemblies.flatMap((a) => a.boards).find((b) => b.id === only)
  const partName = part ? partTitle(partLabelsIn(project.assemblies, tx).get(part.id), tx('board', part, 'name')) : ''
  const projectName = tx('project', project, 'name')
  const drawings = partDrawingsSection(project, inner, only)
  const list = partsListSection(project, inner, only)
  const texts = printTextsHtml(tx, t, 'color:#666;font-size:9px')

  return withReleaseMark(`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>${escapeHtml(projectName)} – ${escapeHtml(t('shopDrawings.title'))}${partName ? ` – ${escapeHtml(partName)}` : ''}</title>
<style>
  body{font-family:Arial,sans-serif;font-size:10px;margin:20px;color:#222;background:#fff}
  h1{font-size:16px;margin-bottom:4px}
  h2{font-size:13px;margin-top:20px;border-bottom:2px solid #333;padding-bottom:4px}${DRAWING_STYLE}${ctx.sheets ?? only !== undefined ? HOLE_TABLE_STYLE : ''}
  ${cutListBodyStyle('[data-parts-list]')}
  @media print{@page{size:A4;margin:15mm}@page landscape{size:A4 landscape;margin:15mm}body{margin:0}.parts-page{page:landscape}}
</style>
</head>
<body>
<h1>${escapeHtml(projectName)}${partName ? ` – ${escapeHtml(partName)}` : ''}</h1>
<p style="color:#666;font-size:9px">${drawingDay(ctx.date ?? new Date(), lang)}</p>${texts.head ? `\n${texts.head}` : ''}
${doubled.length ? `<p style="color:${STATE_COLORS.critical.print};font-weight:bold" data-doubled>${escapeHtml(t('partLabel.doubledList', { words: doubled.join(', ') }))}</p>` : ''}
${ctx.notes?.problem ? `<p style="color:${STATE_COLORS.unknown.print};font-weight:bold" data-design-problem>${escapeHtml(ctx.notes.problem)}</p>` : ''}
<h2>${escapeHtml(ctx.sheets ?? only !== undefined ? t('shopDrawings.partSheets') : t('shopDrawings.title'))}</h2>
<p style="color:#666;font-size:8px">${escapeHtml(t('drilling.hidden'))} · ${escapeHtml(t('drilling.sourceGuide'))}</p>
<div>${drawings}</div>
<section class="parts-page">
<h2>${escapeHtml(t('cutting.title'))}</h2>
${list}${texts.foot ? `\n${texts.foot}` : ''}
</section>
</body>
</html>`, ctx.release)
}

/**
 * The parts that get a shop drawing (sawn parts that count), in list order, with their labels and names in the
 * resolver's language — the window's for the panel's choice of a part, a print's for the files of a set; without one, in
 * the language the project's texts are written in. The name as plain text, with its tag and "†" (utils/textMarks
 * plainShown): it stands where no mark can.
 */
export function drawnParts(project: Project, tx: Texts = textsOf(project, project.textLanguage ?? 'de')): { id: string; label: string; name: string }[] {
  const labels = partLabelsIn(project.assemblies, tx)
  return activeAssemblies(project).flatMap((a) => a.boards.filter(isSawn).map((b) => ({ id: b.id, label: labels.get(b.id) ?? '', name: plainShown(tx.shown('board', b, 'name')) })))
}

/** "Regal_shop_drawings_Entwurf.html", or for one part "Regal_shop_drawing_Regal 2_Entwurf.html": the project's name as
 *  the file holds it, the part by its label in the document's language */
export const shopDrawingsFileName = (project: Pick<Project, 'name'>, ctx: { t: T; release: ReleaseMark }, part?: { label: string; id: string }): string =>
  // text-ok: a file name: the project's name as written, whatever the language of the document
  markFileName(part ? `${project.name}_shop_drawing_${part.label || part.id}.html` : `${project.name}_shop_drawings.html`, ctx.release, ctx.t)
