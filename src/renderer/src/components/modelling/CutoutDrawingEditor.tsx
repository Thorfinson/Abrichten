import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { FIELD_CLASS } from '../ui/Dialog'
import { CommitInput } from '../ui/CommitInput'
import { drawingShapes, movedCutout, sheetToFace } from '../../utils/cutoutDrawing'
import { faceDrawing, cutoutOnSheet } from '../../utils/faceDrawing'
import { faceCutout, numberedCutouts, cutoutProblems, cutoutProblemKey } from '../../utils/geometry'
import { faceAxesInRoom, placementOf, storedPlacement, switchEdge, type EdgePlacement } from '../../utils/cutoutPlace'
import { numberFieldValue } from '../../utils/units'
import { STATE_COLORS } from '../../utils/stateColors'

const PAD = 40

/**
 * Edit cutouts on the part drawing (decision 0158), in the shop drawings when one part is shown: the part as the shop
 * drawing lays it, its outline with its notches and its holes as the DXF cuts them (utils/cutoutDrawing drawingShapes);
 * a cutout is dragged to its place (one change when it is let go) and its distances from its reference edges are typed
 * below — it keeps those edges, so the drawing, the DXF and the card show the same. In the assembly workspace it only
 * shows.
 */
export function CutoutDrawingEditor({ boardId }: { boardId: string }) {
  const { t } = useTranslation()
  const project = useProjectStore((s) => s.project)
  const updateCutout = useProjectStore((s) => s.updateCutout)
  const locked = useDesignLocked()
  const { readOnly } = useDesignHint()
  const svgRef = useRef<SVGSVGElement>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ id: string; x0: number; y0: number; dx: number; dy: number } | null>(null)
  const assembly = project.assemblies.find((a) => a.boards.some((b) => b.id === boardId))
  const board = assembly?.boards.find((b) => b.id === boardId)
  if (!assembly || !board) return null
  const d = faceDrawing(board)
  const shapes = drawingShapes(board)
  const problems = cutoutProblems(board)
  const cut = (board.cutouts ?? []).find((c) => c.id === selected)
  const { u, v } = faceAxesInRoom(board)

  const toSheet = (e: ReactPointerEvent): { x: number; y: number } => {
    const m = svgRef.current?.getScreenCTM()
    if (!m) return { x: 0, y: 0 }
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return { x: p.x, y: p.y }
  }
  const down = (e: ReactPointerEvent, id: string): void => {
    setSelected(id)
    if (locked) return
    const p = toSheet(e)
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    setDrag({ id, x0: p.x, y0: p.y, dx: 0, dy: 0 })
  }
  const move = (e: ReactPointerEvent): void => {
    if (!drag) return
    const p = toSheet(e)
    setDrag({ ...drag, dx: p.x - drag.x0, dy: p.y - drag.y0 })
  }
  const up = (): void => {
    if (!drag) return
    const raw = (board.cutouts ?? []).find((c) => c.id === drag.id)
    if (raw && (Math.abs(drag.dx) >= 0.5 || Math.abs(drag.dy) >= 0.5)) {
      const { du, dv } = sheetToFace(board, drag.dx, drag.dy)
      updateCutout(assembly.id, board.id, raw.id, movedCutout(board, raw, du, dv))
    }
    setDrag(null)
  }
  const place = cut ? placementOf(board, faceCutout(board, cut)) : null
  const putPlace = (p: EdgePlacement): void => { if (cut && !locked) updateCutout(assembly.id, board.id, cut.id, storedPlacement(cut, p)) }
  const num = (text: string): number | null => { const n = numberFieldValue(text); return n !== null && n >= 0 ? n : null }
  const edge = (a: typeof u, end: 'min' | 'max'): string => t(`cutout.edge.${end === 'min' ? a.minEdge : a.maxEdge}`)
  const points = (pts: [number, number][]): string => pts.map(([x, y]) => `${x},${y}`).join(' ')

  return (
    <div className="mb-3 rounded border border-chrome-border bg-white p-2 text-gray-900" data-testid="cutout-drawing">
      <svg ref={svgRef} viewBox={`${-PAD} ${-PAD} ${d.width + 2 * PAD} ${d.height + 2 * PAD}`} className="mx-auto block max-h-[45vh] w-full touch-none select-none"
        onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} role="img" aria-label={t('modelling.drawing.title')}>
        <polygon points={points(shapes.outline.points)} fill="#f5f0e8" stroke="#333" strokeWidth={1.5} vectorEffect="non-scaling-stroke" data-testid="drawing-outline" />
        {shapes.holes.map((h, i) => <polygon key={i} points={points(h.points)} fill="#fff" stroke="#c2410c" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
        {shapes.circles.map((c) => <circle key={c.id} cx={c.cx} cy={c.cy} r={c.r} fill="#fff" stroke="#c2410c" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
        {numberedCutouts(board).map(({ n, cut: c }) => {
          const r = cutoutOnSheet(d, c)
          const moving = drag?.id === c.id
          const x = r.x + (moving ? drag!.dx : 0), y = r.y + (moving ? drag!.dy : 0)
          const on = selected === c.id
          return (
            <g key={c.id} onPointerDown={(e) => down(e, c.id)} className={locked ? 'cursor-default' : 'cursor-move'} data-testid={`drawing-cutout-${n}`} data-cutout-id={c.id}>
              {c.shape === 'circle'
                ? <circle cx={x + r.w / 2} cy={y + r.h / 2} r={r.w / 2} fill={on ? 'rgba(234,88,12,0.25)' : 'rgba(234,88,12,0.08)'} stroke="#ea580c" strokeWidth={on ? 2 : 1} vectorEffect="non-scaling-stroke" />
                : <rect x={x} y={y} width={r.w} height={r.h} fill={on ? 'rgba(234,88,12,0.25)' : 'rgba(234,88,12,0.08)'} stroke="#ea580c" strokeWidth={on ? 2 : 1} vectorEffect="non-scaling-stroke" />}
              <text x={x + r.w / 2} y={y + r.h / 2} fontSize={Math.max(12, Math.min(d.width, d.height) / 30)} textAnchor="middle" dominantBaseline="middle" fill="#c2410c" pointerEvents="none">{n}</text>
            </g>
          )
        })}
        {/* the room's names of the four sides, as the shop drawing writes them */}
        <text x={d.width / 2} y={-PAD / 3} fontSize={14} textAnchor="middle" fill="#888">{t(`cutout.edge.${d.sides.top}`)}</text>
        <text x={d.width / 2} y={d.height + PAD * 0.75} fontSize={14} textAnchor="middle" fill="#888">{t(`cutout.edge.${d.sides.bottom}`)}</text>
      </svg>
      <p className="mt-1 text-[11px] text-gray-600">{locked ? readOnly : t('modelling.drawing.hint')}</p>
      {cut && place && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs" data-testid="drawing-fields">
          <span className="font-medium">{t('modelling.drawing.cutout', { n: (board.cutouts ?? []).indexOf(cut) + 1 })}</span>
          <CommitInput key={`u-${place.uDist}-${place.uFrom}`} type="number" min={0} value={place.uDist} disabled={locked} aria-label={`${t('cutout.from')} ${edge(u, place.uFrom)}`}
            className={`${FIELD_CLASS} w-20 text-right`} data-testid="drawing-u" onCommit={(text) => { const n = num(text); if (n !== null) putPlace({ ...place, uDist: n }) }} />
          <select value={place.uFrom} disabled={locked} aria-label={t('cutout.from')} className={FIELD_CLASS} onChange={(e) => { if (e.target.value !== place.uFrom) putPlace(switchEdge(board, cut, 'u')) }}>
            <option value="min">{t('cutout.fromShort')} {edge(u, 'min')}</option>
            <option value="max">{t('cutout.fromShort')} {edge(u, 'max')}</option>
          </select>
          <CommitInput key={`v-${place.vDist}-${place.vFrom}`} type="number" min={0} value={place.vDist} disabled={locked} aria-label={`${t('cutout.from')} ${edge(v, place.vFrom)}`}
            className={`${FIELD_CLASS} w-20 text-right`} data-testid="drawing-v" onCommit={(text) => { const n = num(text); if (n !== null) putPlace({ ...place, vDist: n }) }} />
          <select value={place.vFrom} disabled={locked} aria-label={t('cutout.from')} className={FIELD_CLASS} onChange={(e) => { if (e.target.value !== place.vFrom) putPlace(switchEdge(board, cut, 'v')) }}>
            <option value="min">{t('cutout.fromShort')} {edge(v, 'min')}</option>
            <option value="max">{t('cutout.fromShort')} {edge(v, 'max')}</option>
          </select>
          {problems[(board.cutouts ?? []).indexOf(cut)]?.problem && (
            <span style={{ color: STATE_COLORS.warning.print }}>{t(cutoutProblemKey({ problem: problems[(board.cutouts ?? []).indexOf(cut)].problem!, other: problems[(board.cutouts ?? []).indexOf(cut)].other }), { n: problems[(board.cutouts ?? []).indexOf(cut)].other })}</span>
          )}
        </div>
      )}
    </div>
  )
}
