import { useTranslation } from 'react-i18next'
import { activeAssemblies } from '../../utils/activeParts'
import { assemblyPath } from '../../utils/assemblyTree'
import { escapeHtml } from '../../utils/textSafety'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { getMaterialById } from '../../data/materials'
import { exportDxf } from '../../utils/dxf'
import { boardFace } from '../../utils/boardFace'
import { printHtml } from '../../utils/printHtml'
import { cuttingDims, grainText as grainWords, isSawn } from '../../utils/cuttingDims'
import { doubledWords, partLabels, partTitle } from '../../utils/partLabel'
import { Dialog, Button } from '../ui/Dialog'
import type { TFunction } from 'i18next'
import type { Board, BoardCutout, Material, Project } from '../../types/furniture'
import { clampCutouts, cutoutProblemKey, cutoutWarnings, numberedCutouts } from '../../utils/geometry'
import { describeCutouts, faceSideNames } from '../../utils/cutoutText'
import { cutoutPurposeText } from '../../utils/roomText'
import { EDGE_KEYS, bandedEdges, cutoutOnSheet, edgeSegment, edgeSides, faceDrawing } from '../../utils/faceDrawing'
import { exportFile } from '../../services/exportFile'
import { formatNumber } from '../../utils/units'
import { hardwareBoring, type InferredBore } from '../../services/boring-calc'
import { hardwareById, hingeEdgeOf } from '../../data/hardware'

const SCALE = 0.25          // 1mm → 0.25px (approx 1:4 for print preview)
const MAX_BOARD_PX = 200    // max rendered board face in px

/** Material name for print; unknown ids fall back to the raw id. Not escaped. */
function materialName(board: Board, lang: 'de' | 'en', customMaterials?: Material[]): string {
  const mat = getMaterialById(board.materialId, customMaterials)
  return mat ? (lang === 'de' ? mat.name : mat.nameEn) : board.materialId
}

/** Shorten text to roughly fit widthPx at fontPx (SVG text does not wrap). Not escaped. */
function fitText(text: string, widthPx: number, fontPx: number): string {
  const max = Math.max(4, Math.floor(widthPx / (fontPx * 0.56)))
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** `label`: the part label ("Regal 2", utils/partLabel), in the title block's right column;
 *  `bores`: the bores of its hardware (services/boring-calc), drawn as circles */
function boardSvg(board: Board, projectName: string, lang: 'de' | 'en', customMaterials?: Material[], label = '', sides?: { left: string; right: string; top: string; bottom: string }, bores: InferredBore[] = []): string {
  // Show the face (boardFace): the two dimensions besides the thickness
  const face = boardFace(board)
  // the sides are named only where they are read: on parts with cutouts ("0 von oben")
  const showSides = !!sides && clampCutouts(board).length > 0
  const top = showSides ? 24 : 10
  // laid on the sheet as the part stands (utils/faceDrawing): standing parts upright, lying ones from above
  const drawing = faceDrawing(board)
  const rawW = drawing.width
  const rawH = drawing.height
  const scale = Math.min(SCALE, MAX_BOARD_PX / Math.max(rawW, rawH))
  const w = rawW * scale
  const h = rawH * scale
  const dateStr = new Date().toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB')
  const scaleN = Math.round(1 / scale)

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
  const matLine = `${materialName(board, lang, customMaterials)} · t=${face.thickness}mm · ${face.u} × ${face.v} mm`

  // Grain arrow along the face axis it follows, on the sheet across or up and down
  let grainLine = ''
  const grainSheet = board.grainDirection === face.uAxis ? drawing.sheetAxis.u : board.grainDirection === face.vAxis ? drawing.sheetAxis.v : null
  if (grainSheet === 'x') {
    const cx = w / 2, cy = h / 2, len = Math.min(w, h) * 0.3
    grainLine = `<line x1="${cx - len}" y1="${cy}" x2="${cx + len}" y2="${cy}" stroke="#d97706" stroke-width="1.5" marker-end="url(#arrow)"/>`
  } else if (grainSheet === 'y') {
    const cx = w / 2, cy = h / 2, len = Math.min(w, h) * 0.3
    grainLine = `<line x1="${cx}" y1="${cy - len}" x2="${cx}" y2="${cy + len}" stroke="#d97706" stroke-width="1.5" marker-end="url(#arrow)"/>`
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
  // Hardware bores (hinge cups, runner holes): x from the left, y from the bottom of the part as drawn
  const boreShapes = bores.map((b) =>
    `<circle cx="${30 + b.x * scale}" cy="${top + (rawH - b.y) * scale}" r="${Math.max(1, (b.diameter * scale) / 2)}" fill="none" stroke="#059669" stroke-width="0.8"/>`
  ).join('')
  // The sides named in the room (hinten, oben …), so drawing and part agree (utils/cutoutText)
  const sideNames = showSides && sides ? `<text x="${30 + w / 2}" y="${top - 14}" font-size="5.5" text-anchor="middle" fill="#888">${escapeHtml(sides.top)}</text>
  <text x="${30 + w / 2}" y="${top + h + 10}" font-size="5.5" text-anchor="middle" fill="#888">${escapeHtml(sides.bottom)}</text>
  <text x="${30 + w + 3}" y="${top + h / 2 + 2}" font-size="5.5" fill="#888">${escapeHtml(sides.right)}</text>
  <text x="5" y="${top + h / 2}" font-size="5.5" text-anchor="middle" fill="#888" transform="rotate(-90,5,${top + h / 2})">${escapeHtml(sides.left)}</text>` : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" style="display:block;margin:auto">
  <defs>
    <marker id="arrow" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto">
      <path d="M0,0 L6,3 L0,6 Z" fill="#d97706"/>
    </marker>
  </defs>
  <!-- Board rect -->
  <rect x="30" y="${top}" width="${w}" height="${h}" fill="#f5f0e8" stroke="#333" stroke-width="0.8"/>
  ${cutShapes}
  ${boreShapes}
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
  <text x="${sbX + sbLen + 4}" y="${sbY + 2}" font-size="5" fill="#999">1:${scaleN}</text>
  <!-- Title block: part | rev, then project and material | date -->
  <rect x="0" y="${tbY}" width="${svgW}" height="${tbH}" fill="#f8f8f8" stroke="#333" stroke-width="0.5"/>
  <line x1="0" y1="${tbY + tbH / 2}" x2="${svgW}" y2="${tbY + tbH / 2}" stroke="#ccc" stroke-width="0.4"/>
  <line x1="${svgW * 0.75}" y1="${tbY}" x2="${svgW * 0.75}" y2="${tbY + tbH}" stroke="#ccc" stroke-width="0.4"/>
  <text x="4" y="${tbY + 8}" font-size="6" fill="#666">${lang === 'de' ? 'Bauteil' : 'Part'}</text>
  <!-- part-name-ok: the label stands in the right column of the title block -->
  <text x="4" y="${tbY + 18}" font-size="7.5" font-weight="bold" fill="#1e3a5f">${escapeHtml(fitText(board.name, colA, 7.5))}</text>
  <text x="${svgW * 0.75 + 4}" y="${tbY + 8}" font-size="6" fill="#666">${lang === 'de' ? 'Nr.' : 'No.'}</text>
  <text x="${svgW * 0.75 + 4}" y="${tbY + 18}" font-size="${labelPx.toFixed(1)}" font-weight="bold" fill="#111">${escapeHtml(fitText(label, colB, labelPx))}</text>
  <text x="4" y="${tbY + 30}" font-size="6" fill="#1e3a5f">${escapeHtml(fitText(projectName, colA, 6))}</text>
  <text x="4" y="${tbY + 39}" font-size="6" fill="#666">${escapeHtml(fitText(matLine, colA, 6))}</text>
  <text x="${svgW * 0.75 + 4}" y="${tbY + 30}" font-size="6" fill="#666">${dateStr}</text>
</svg>`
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

/**
 * The printable shop drawings: one drawing per part, then the cutting list
 * (length × width × thickness, utils/cuttingDims). Every user string is escaped;
 * the page needs no scripts or external resources (printHtml, preview iframe).
 */
function shopDrawingsHtml(project: Project, lang: 'de' | 'en', t: TFunction): string {
  // what a cutout is for, with the room element it frees (spec 07)
  const purposeOf = (c: BoardCutout): string | undefined => cutoutPurposeText(c, project.room, t)
  // "längs – Pflicht (Statik)" where the structural check relies on the direction (utils/cuttingDims grainText)
  const grainText = (b: Board): string =>
    grainWords(cuttingDims(b, getMaterialById(b.materialId, project.customMaterials)), (key, params) => t(key, params ?? {}))

  // sawn parts only: an appliance or bought part gets no part drawing (utils/cuttingDims isSawn), it is named below
  const allBoards: { board: Board; assemblyName: string }[] = activeAssemblies(project).flatMap((a) =>
    a.boards.filter(isSawn).map((b) => ({ board: b, assemblyName: assemblyPath(project.assemblies, a.id) }))
  )
  const items = activeAssemblies(project).flatMap((a) => a.boards.filter((b) => !isSawn(b)))

  const labels = partLabels(project.assemblies)
  // two assemblies with the same short word: their labels are not unique, said on top
  const doubled = doubledWords(activeAssemblies(project))
  const rows = allBoards.map(({ board, assemblyName }) => {
    const bored = hardwareBoring(board, project.customHardware)
    const svg = boardSvg(board, project.name, lang, project.customMaterials, labels.get(board.id), faceSideNames(board, t), bored.bores)
    const cuts = describeCutouts(board, t, purposeOf)
    // cutouts a resize cut back or left out: said under the drawing, not dropped silently
    const warnings = cutoutWarnings(board).map((w) => t('cutout.warning', { n: w.n, text: t(cutoutProblemKey(w), { n: w.other }) }))
    // the hinge side, named in the room ("Anschlag links (E3)"), or that it is missing
    const hinge = hingeSideText(board, project, t)
    const matName = escapeHtml(materialName(board, lang, project.customMaterials))
    const face = boardFace(board)
    // each banded edge with its name in the room, as on the drawing's sides: "E1 hinten · E3 links"
    const edges = bandedEdges(board).map((e) => `${e.key.toUpperCase()} ${t(`cutout.edge.${e.room}`)}`).join(' · ')
    const grain = grainText(board)
    return `<div style="break-inside:avoid;border:1px solid #ddd;border-radius:4px;padding:12px;margin:8px;display:inline-block;vertical-align:top;width:240px">
  ${svg}
  <div style="font-size:9px;color:#555;margin-top:6px;text-align:center">
    <div><strong>${escapeHtml(assemblyName)}</strong></div>
    <div>${matName} · t=${face.thickness}mm · ${face.u} × ${face.v} mm</div>
    ${edges ? `<div style="color:#2563eb">${lang === 'de' ? 'Kantenband' : 'Edge Banding'}: ${edges}</div>` : ''}
    ${grain ? `<div style="color:#d97706">${escapeHtml(t('cutting.grain'))}: ${escapeHtml(grain)}</div>` : ''}
    ${hinge ? `<div style="color:#059669" data-hinge>${escapeHtml(hinge)}</div>` : ''}
    ${cuts.map((c) => `<div style="color:#c2410c;text-align:left">${c.n} ${escapeHtml(c.text)}</div>`).join('')}
    ${warnings.map((w) => `<div style="color:#b91c1c;font-weight:bold;text-align:left" data-cutout-warning>${escapeHtml(w)}</div>`).join('')}
  </div>
</div>`
  }).join('')

  // the parts list in the display unit (as the cut list), with edges and cutouts; one row per part
  const unit = project.displayUnit
  const dim = (mm: number): string => formatNumber(mm, unit, lang)
  const head = [t('partLabel.nr'), t('board.name'), t('board.material'), `${t('dlg.length')} (${unit})`, `${t('dlg.width')} (${unit})`, `${t('dlg.thickness')} (${unit})`, t('cutting.grain'), t('cutting.edgeBanding'), t('cutout.column')]
  const assemblyGroups = activeAssemblies(project).filter((a) => a.boards.some(isSawn)).map((a) => {
    const boards = a.boards.filter(isSawn).map((b) => {
      const d = cuttingDims(b)
      const matName = escapeHtml(materialName(b, lang, project.customMaterials))
      const edges = bandedEdges(b).map((e) => `${e.key.toUpperCase()} ${t(`cutout.edge.${e.room}`)}`).join(' + ')
      const cutoutText = describeCutouts(b, t, purposeOf).map((c) => `${c.n} ${c.text}`).join('; ')
      return `<tr><td style="white-space:nowrap;font-weight:bold">${escapeHtml(labels.get(b.id) ?? '')}</td><td>${escapeHtml(b.name)}</td><td>${matName}</td><td class="n">${dim(d.length)}</td><td class="n">${dim(d.width)}</td><td class="n">${dim(d.thickness)}</td><td>${escapeHtml(grainText(b))}</td><td>${escapeHtml(edges)}</td><td>${escapeHtml(cutoutText)}</td></tr>`
    }).join('')
    return `<h3>${escapeHtml(assemblyPath(project.assemblies, a.id))}</h3><table><tr>${head.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr>${boards}</table>`
  }).join('')

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>${escapeHtml(project.name)} – ${lang === 'de' ? 'Werkstattzeichnung' : 'Shop Drawings'}</title>
<style>
  body{font-family:Arial,sans-serif;font-size:10px;margin:20px;color:#222;background:#fff}
  h1{font-size:16px;margin-bottom:4px}
  h2{font-size:13px;margin-top:20px;border-bottom:2px solid #333;padding-bottom:4px}
  h3{font-size:11px;margin:12px 0 4px}
  table{border-collapse:collapse;width:100%;margin-bottom:12px}
  th,td{border:1px solid #ccc;padding:3px 6px;text-align:left}
  td.n{text-align:right}
  th{background:#f0f0f0;font-weight:bold}
  @media print{@page{size:A4;margin:15mm}}
</style>
</head>
<body>
<h1>${escapeHtml(project.name)}</h1>
<p style="color:#666;font-size:9px">${new Date().toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB')}</p>
${doubled.length ? `<p style="color:#b91c1c;font-weight:bold" data-doubled>${escapeHtml(t('partLabel.doubledList', { words: doubled.join(', ') }))}</p>` : ''}
<h2>${lang === 'de' ? 'Bauteilzeichnungen' : 'Part Drawings'}</h2>
<div>${rows}</div>
<div style="page-break-before:always"></div>
<h2>${lang === 'de' ? 'Zuschnittliste' : 'Cutting List'}</h2>
${assemblyGroups}
${items.length ? `<h3>${escapeHtml(t('cutting.items'))}</h3><p>${escapeHtml(items.map((b) => partTitle(labels.get(b.id), b.name)).join(', '))}</p>` : ''}
</body>
</html>`
}

export function ShopDrawingsPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const project = useProjectStore((s) => s.project)
  const showShopDrawingsPanel = useUIStore((s) => s.showShopDrawingsPanel)
  const setShowShopDrawingsPanel = useUIStore((s) => s.setShowShopDrawingsPanel)

  if (!showShopDrawingsPanel) return null

  // the part drawings: sawn parts only (utils/cuttingDims isSawn)
  const totalBoards = activeAssemblies(project).reduce((s, a) => s + a.boards.filter(isSawn).length, 0)
  const html = shopDrawingsHtml(project, lang, t)

  const handleDxf = () => {
    const boards = activeAssemblies(project).flatMap((a) => a.boards)
    // the DXF names edges in the room in the UI language ("E1 hinten")
    const content = exportDxf(boards, partLabels(project.assemblies), {
      edge: (n) => t(`cutout.edge.${n}`), grainThickness: `${t('cutting.grain')}: ${t('dlg.grainThickness')}`,
      cutoutWarning: (w) => t('cutout.warning', { n: w.n, text: t(cutoutProblemKey(w), { n: w.other }) }),
      cutoutPurpose: (c) => cutoutPurposeText(c, project.room, t),
      grainRequired: t('dlg.grainRequiredNote')
    }, project.customMaterials)
    const filename = `${project.name}_shop_drawings.dxf`
    void exportFile(content, filename, 'application/dxf')
  }

  return (
    <Dialog
      title={t('shopDrawings.title')}
      titleId="shop-drawings-title"
      onClose={() => setShowShopDrawingsPanel(false)}
      className="h-[85vh] w-[960px]"
      bodyClassName="flex flex-col bg-chrome-deep p-3"
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted">{t('dlg.shopSummary', { count: totalBoards })}</span>
        <Button onClick={handleDxf} disabled={totalBoards === 0}>{lang === 'de' ? 'Als DXF exportieren' : 'Export as DXF'}</Button>
        <Button variant="primary" onClick={() => printHtml(html)} disabled={totalBoards === 0}>{lang === 'de' ? 'PDF drucken' : 'Print PDF'}</Button>
        <Button onClick={() => setShowShopDrawingsPanel(false)}>{t('ui.close')}</Button>
      </>}
    >
      {totalBoards === 0 ? (
        <p className="m-auto text-sm italic text-chrome-hint">{t('cutting.noBoards')}</p>
      ) : (
        // sandbox="" : no scripts, no same-origin access; tabIndex -1 keeps focus
        // (and with it Esc and the focus trap) in the dialog
        <iframe
          title={t('dlg.shopPreview')}
          sandbox=""
          srcDoc={html}
          tabIndex={-1}
          className="min-h-0 w-full flex-1 rounded border border-chrome-border bg-white"
        />
      )}
    </Dialog>
  )
}
