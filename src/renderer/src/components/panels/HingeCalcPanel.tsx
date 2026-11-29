import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { useProjectStore } from '../../store/useProjectStore'
import { HINGE_CUP_EDGE_MM, hingeEdgeOf, hingePositionsMm, hardwareItems, withHinges } from '../../data/hardware'
import { getMaterialById } from '../../data/materials'
import { usePartLabels } from '../../hooks/usePartLabels'
import { partTitle } from '../../utils/partLabel'
import { boardFace } from '../../utils/boardFace'
import { edgeAtSide, edgeSides, faceDrawing, type SheetSide } from '../../utils/faceDrawing'
import { faceSideNames } from '../../utils/cutoutText'
import { boardWithFront } from '../../utils/partFront'
import type { Board } from '../../types/furniture'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { useNumberField } from '../../hooks/useNumberField'
import { formatNumber } from '../../utils/units'
import { STATE_CLASSES, knownClass } from '../../utils/stateColors'

/**
 * Epic 18a: a rule of thumb for the hinge count from door height and weight — one hinge per
 * 600 mm of height (at least two), one more per 20 kg above 15 kg. It names no manufacturer's
 * table, and the calculator says so; the maker's load chart decides.
 */
function recommendHingeCount(doorHeightMm: number, doorWeightKg: number = 10): number {
  let count = Math.max(2, Math.ceil(doorHeightMm / 600))
  if (doorWeightKg > 15) count += Math.floor((doorWeightKg - 15) / 20)
  return count
}

type OverlayType = 'full' | 'half' | 'inset'

interface HingeSystem {
  id: string
  name: string
  manufacturer: string
  /** Catalogue item (data/hardware.ts) attached to the door by "apply"; cup diameter and depth come from it */
  hardwareId: string
  /** Nominal overlay with the system's standard plate. The real value depends on the plate height
   *  and the side thickness: the maker's table, not this number, decides (the calculator says so). */
  fullOverlayMm: number
  halfOverlayMm: number
  insetOffsetMm: number
}

const HINGE_SYSTEMS: HingeSystem[] = [
  { id: 'blum-clip-top', name: 'Blum CLIP top', manufacturer: 'Blum', hardwareId: 'blum-clip-top-110', fullOverlayMm: 17, halfOverlayMm: 9, insetOffsetMm: -4 },
  { id: 'hettich-sensys', name: 'Hettich Sensys', manufacturer: 'Hettich', hardwareId: 'hettich-sensys-110', fullOverlayMm: 16, halfOverlayMm: 8, insetOffsetMm: -3 },
  { id: 'grass-tiomos', name: 'Grass Tiomos', manufacturer: 'Grass', hardwareId: 'grass-tiomos-110', fullOverlayMm: 16, halfOverlayMm: 8, insetOffsetMm: -3 }
]

const INPUT = 'w-20 text-xs bg-chrome-deep border border-chrome-border text-chrome-text rounded px-2 py-1 outline-none focus:border-action'
const SELECT = 'flex-1 min-w-0 text-xs bg-chrome-deep border border-chrome-border text-chrome-text rounded px-2 py-1 outline-none focus:border-action'
const LABEL = 'text-xs text-chrome-secondary w-36 shrink-0'
const COPY_BTN = 'text-[11px] px-1.5 py-0.5 rounded bg-chrome-surface text-chrome-secondary hover:bg-chrome-hover'
/** A length as the panel writes it: the language's decimals, a space before the unit (utils/units formatNumber) */
const mmOf = (v: number, lang: string): string => `${formatNumber(v, 'mm', lang)} mm`

/** Epic 18b: SVG diagram showing door with hinge positions, on its hinge side (as drawn) */
function HingeDiagram({
  doorHeight, hingePositions, lang, side
}: {
  doorHeight: number
  hingePositions: number[]
  lang: 'de' | 'en'
  side: SheetSide
}) {
  const { t } = useTranslation()
  // SVG dimensions — door rendered proportionally, capped at 200px tall
  const SVG_W = 200
  const SVG_H = 240
  const doorW = 60
  const doorH = 180
  const doorX = 70  // left edge of door in SVG
  const doorY = 20  // top of door
  const flap = side === 'top' || side === 'bottom'

  // Scale factor: the hinge edge in SVG pixels = its length in mm
  const scale = (flap ? doorW : doorH) / doorHeight

  return (
    <div>
      <h3 className="text-xs font-bold text-chrome-muted uppercase mb-1">{t('hinge.diagramTitle')}</h3>
      <svg width={SVG_W} height={SVG_H} className="border border-chrome-border rounded bg-chrome-deep block mx-auto" data-hinge-side={side}>
        {/* Door rectangle */}
        <rect x={doorX} y={doorY} width={doorW} height={doorH}
          fill="#3f3f46" stroke="#a1a1aa" strokeWidth={1.5} />

        {/* Hinge circles + dimension lines */}
        {flap && hingePositions.map((pos, i) => {
          const cx = doorX + pos * scale
          const cy = side === 'top' ? doorY + 8 : doorY + doorH - 8
          return (
            <g key={i}>
              <circle cx={cx} cy={cy} r={5} fill="#3b82f6" stroke="#93c5fd" strokeWidth={1} />
              <circle cx={cx} cy={cy} r={2} fill="#18181b" />
            </g>
          )
        })}
        {!flap && hingePositions.map((pos, i) => {
          const cy = doorY + pos * scale
          const circleX = side === 'right' ? doorX + doorW - 8 : doorX + 8  // near the hinge edge
          const lineX = doorX + doorW + 8

          return (
            <g key={i}>
              {/* Hinge cup circle */}
              <circle cx={circleX} cy={cy} r={5} fill="#3b82f6" stroke="#93c5fd" strokeWidth={1} />
              <circle cx={circleX} cy={cy} r={2} fill="#18181b" />

              {/* Dimension leader line from circle to right margin */}
              <line x1={circleX + 6} y1={cy} x2={lineX - 2} y2={cy}
                stroke="#71717a" strokeWidth={0.75} strokeDasharray="3 2" />

              {/* Value label */}
              <text x={lineX + 2} y={cy + 4} fontSize={9} fill="#93c5fd" fontFamily="monospace">
                {mmOf(pos, lang)}
              </text>
            </g>
          )
        })}

        {/* Door top label */}
        <text x={doorX + doorW / 2} y={doorY - 6} fontSize={8} fill="#a1a1aa"
          textAnchor="middle">{t('hinge.doorTop')}</text>

        {/* Door bottom label */}
        <text x={doorX + doorW / 2} y={doorY + doorH + 12} fontSize={8} fill="#a1a1aa"
          textAnchor="middle">{t('hinge.doorBottom')}</text>

        {/* Door height annotation on left */}
        <line x1={doorX - 12} y1={doorY} x2={doorX - 12} y2={doorY + doorH}
          stroke="#71717a" strokeWidth={1} />
        <line x1={doorX - 16} y1={doorY} x2={doorX - 8} y2={doorY}
          stroke="#71717a" strokeWidth={1} />
        <line x1={doorX - 16} y1={doorY + doorH} x2={doorX - 8} y2={doorY + doorH}
          stroke="#71717a" strokeWidth={1} />
        <text x={doorX - 20} y={doorY + doorH / 2 + 4} fontSize={8} fill="#a1a1aa"
          textAnchor="middle" transform={`rotate(-90, ${doorX - 20}, ${doorY + doorH / 2})`}>
          {mmOf(doorHeight, lang)}
        </text>
      </svg>
    </div>
  )
}

/** The single selected board (the door the calculator acts on), with its assembly. */
function useSelectedDoor(): { assemblyId: string; board: Board } | null {
  const project = useProjectStore((s) => s.project)
  const selectedBoardIds = useUIStore((s) => s.selectedBoardIds)
  const selectedAssemblyId = useUIStore((s) => s.selectedAssemblyId)
  if (selectedBoardIds.length !== 1) return null
  const board = project.assemblies.find((a) => a.id === selectedAssemblyId)?.boards.find((b) => b.id === selectedBoardIds[0])
  // its sides named and drawn as the outputs do: with its assembly's front when it states none (utils/partFront)
  return board && selectedAssemblyId ? { assemblyId: selectedAssemblyId, board: boardWithFront(project.assemblies, board) } : null
}

export function HingeCalcPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const showHingeCalcPanel = useUIStore((s) => s.showHingeCalcPanel)
  const setShowHingeCalcPanel = useUIStore((s) => s.setShowHingeCalcPanel)
  const customMaterials = useProjectStore((s) => s.project.customMaterials)
  const project = useProjectStore((s) => s.project)
  const door = useSelectedDoor()
  const labels = usePartLabels()

  // the fields as typed: an empty one is no number (positions, rule and checks wait for it, never a silent 0)
  const thicknessField = useNumberField(18)
  const heightField = useNumberField(700)
  const weightField = useNumberField(10)
  const countField = useNumberField(2)
  const doorThickness = thicknessField.value, doorHeight = heightField.value, doorWeightKg = weightField.value, hingeCount = countField.value
  const setDoorThickness = thicknessField.set, setDoorHeight = heightField.set, setDoorWeightKg = weightField.set, setHingeCount = countField.set
  const [overlay, setOverlay] = useState<OverlayType>('full')
  const [hingeId, setHingeId] = useState('blum-clip-top')
  // the hinge side as the shop drawing shows the door (utils/faceDrawing): stored on the door as
  // the edge E1–E4 it lies on, so it stays with the door when it is turned
  const [hingeSide, setHingeSide] = useState<SheetSide>('left')
  const flap = hingeSide === 'top' || hingeSide === 'bottom'

  // Opened with one board selected: take height, thickness, weight and hinge side from it
  const doorId = door?.board.id
  useEffect(() => {
    if (!showHingeCalcPanel || !door) return
    const b = door.board
    const edge = hingeEdgeOf(b, project.customHardware)
    const side = edge ? edgeSides(b)[edge] : 'left'
    // the length of the hinge edge as drawn (standing parts upright, utils/faceDrawing)
    const drawn = faceDrawing(b)
    const height = Math.round(side === 'top' || side === 'bottom' ? drawn.width : drawn.height)
    const density = getMaterialById(b.materialId, customMaterials)?.density ?? 700
    const weight = Math.max(0.5, Math.round((b.weightKg ?? (density * b.width * b.height * b.depth) / 1e9) * 2) / 2)
    setHingeSide(side)
    setDoorHeight(height)
    setDoorThickness(Math.round(boardFace(b).thickness * 10) / 10)
    setDoorWeightKg(weight)
    setHingeCount(recommendHingeCount(height, weight))
  }, [showHingeCalcPanel, doorId]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Another hinge side: the hinge edge of the selected door changes its length too. */
  const pickSide = (side: SheetSide): void => {
    setHingeSide(side)
    if (!door) return
    const drawn = faceDrawing(door.board)
    setDoorHeight(Math.round(side === 'top' || side === 'bottom' ? drawn.width : drawn.height))
  }
  // the four sides by their names in the room ("links", or "hinten" on a door turned sideways)
  const sideNames = door ? faceSideNames(door.board, t) : { left: t('cutout.edge.left'), right: t('cutout.edge.right'), top: t('cutout.edge.top'), bottom: t('cutout.edge.bottom') }

  // a tool of the design: not in the assembly workspace (store/designLock.ts)
  const locked = useDesignLocked()
  if (locked || !showHingeCalcPanel) return null

  const close = () => setShowHingeCalcPanel(false)
  const sys = HINGE_SYSTEMS.find((h) => h.id === hingeId) ?? HINGE_SYSTEMS[0]
  // cup diameter and depth from the catalogue item the calculator attaches (one source with the boring list)
  const sysItem = hardwareItems.find((h) => h.id === sys.hardwareId)
  const cupDiameter = sysItem?.drillingDiameter
  const cupDepth = sysItem?.cupDepth

  // Cup bore centre from door edge (shared with the boring list)
  const cupEdge = HINGE_CUP_EDGE_MM

  // Mounting plate position offset (how far the plate arm is from door edge):
  const overlayMm =
    overlay === 'full'  ? sys.fullOverlayMm :
    overlay === 'half'  ? sys.halfOverlayMm :
    sys.insetOffsetMm

  // Hinge positions from the door top: same margin rule as the boring list
  const hingePositions = doorHeight !== null && hingeCount !== null ? hingePositionsMm(doorHeight, hingeCount) : []
  const canApply = !!door && hingeCount !== null && hingeCount >= 1

  const copy = (text: string) => navigator.clipboard?.writeText(text)

  /** Attach the chosen hinges to the selected door (replacing any other hinge type), one undo step. */
  const applyToDoor = () => {
    if (!door || !canApply) return
    const hardware = withHinges(door.board.hardware, sys.hardwareId, hingeCount!, edgeAtSide(door.board, hingeSide))
    useProjectStore.getState().updateBoard(door.assemblyId, door.board.id, { hardware })
    const item = hardwareItems.find((h) => h.id === sys.hardwareId)
    const count = hardware.at(-1)?.quantity ?? hingeCount
    useUIStore.getState().setExportStatus(t('func.hingesApplied', {
      count, hinge: item ? (lang === 'de' ? item.name : item.nameEn) : sys.name, board: partTitle(labels.get(door.board.id), door.board.name),
      side: sideNames[hingeSide]
    }))
    close()
  }

  const rec = doorHeight !== null && doorHeight > 0 && doorWeightKg !== null ? recommendHingeCount(doorHeight, doorWeightKg) : null

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center" onClick={(e) => { if (e.target === e.currentTarget) close() }}>
      <div role="dialog" aria-modal="true" aria-labelledby="hinge-calc-title" className="bg-chrome-bg text-chrome-text border border-chrome-border rounded-lg shadow-2xl w-[500px] max-w-[calc(100vw-2rem)] max-h-[90vh] overflow-hidden flex flex-col">
        <div className="p-4 border-b border-chrome-border flex items-center justify-between">
          <h2 id="hinge-calc-title" className="text-sm font-bold">{t('hinge.title')}</h2>
          <button onClick={close} aria-label={t('calc.close')} className="text-chrome-muted hover:text-chrome-text text-lg">×</button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Door from the selection */}
          <div className="text-xs text-chrome-muted">
            {door
              ? t('func.hingeDoorFrom', { board: partTitle(labels.get(door.board.id), door.board.name) })
              : t('func.hingeSelectDoor')}
          </div>

          {/* Hinge system */}
          <div className="bg-chrome-deep/60 border border-chrome-border rounded p-3 space-y-2">
            <div className="flex items-center gap-2">
              <label className={LABEL}>{t('hinge.system')}</label>
              <select value={hingeId} onChange={(e) => setHingeId(e.target.value)} className={SELECT}>
                {HINGE_SYSTEMS.map((h) => (
                  <option key={h.id} value={h.id}>{h.name} ({h.manufacturer})</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label className={LABEL}>{t('hinge.overlay')}</label>
              <select value={overlay} onChange={(e) => setOverlay(e.target.value as OverlayType)} className={SELECT}>
                <option value="full">{t('hinge.fullOverlay')} ({mmOf(sys.fullOverlayMm, lang)})</option>
                <option value="half">{t('hinge.halfOverlay')} ({mmOf(sys.halfOverlayMm, lang)})</option>
                <option value="inset">{t('hinge.inset')} ({mmOf(sys.insetOffsetMm, lang)})</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label className={LABEL} htmlFor="hinge-side">{t('hinge.side')}</label>
              <select id="hinge-side" value={hingeSide} onChange={(e) => pickSide(e.target.value as SheetSide)} className={SELECT} title={t('hinge.sideTitle')}>
                {(['left', 'right', 'top', 'bottom'] as const).map((s) => <option key={s} value={s}>{sideNames[s]}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label className={LABEL}>{t('hinge.doorThickness')}</label>
              <input type="number" value={thicknessField.text} min={12} onChange={thicknessField.onChange} className={INPUT} />
              <span className="text-xs text-chrome-muted">mm</span>
            </div>
            <div className="flex items-center gap-2">
              <label className={LABEL}>{flap ? t('hinge.doorWidth') : t('hinge.doorHeight')}</label>
              <input type="number" value={heightField.text} min={100} onChange={heightField.onChange} className={INPUT} />
              <span className="text-xs text-chrome-muted">mm</span>
            </div>
            <div className="flex items-center gap-2">
              <label className={LABEL}>{t('hinge.doorWeight')}</label>
              <input type="number" value={weightField.text} min={1} max={100} onChange={weightField.onChange} className={INPUT} />
              <span className="text-xs text-chrome-muted">kg</span>
            </div>
            <div className="flex items-center gap-2">
              <label className={LABEL}>{t('hinge.count')}</label>
              <input type="number" value={countField.text} min={1} max={6} onChange={countField.onChange} className={INPUT} />
            </div>
          </div>

          {/* Epic 18a — a rule of thumb, not a checked result: no "✓", and it says it has no source; fewer hinges than it
              gives are a warning (decision 0181), not the craft accent */}
          <div className={`flex items-center gap-2 rounded px-3 py-2 text-xs border ${
            rec === null || (hingeCount !== null && hingeCount >= rec) ? 'bg-chrome-deep/60 border-chrome-border text-chrome-secondary' : `${STATE_CLASSES.warning.bg} ${STATE_CLASSES.warning.border} ${STATE_CLASSES.warning.soft}`
          }`} data-testid="hinge-rule">
            {rec !== null && (hingeCount === null || hingeCount < rec) && <span className="text-base">⚠</span>}
            <span className="flex-1">
              {rec === null ? t('hinge.fieldEmpty') : t('hinge.ruleOfThumb', { count: rec, height: doorHeight, kg: doorWeightKg })}
            </span>
            {rec !== null && hingeCount !== rec && (
              <button
                onClick={() => setHingeCount(rec)}
                className="shrink-0 text-[11px] px-2 py-0.5 rounded bg-chrome-surface text-chrome-text hover:bg-chrome-hover"
              >
                {t('hinge.applyRule')}
              </button>
            )}
          </div>

          {/* Boring results */}
          <div className="border border-chrome-border rounded p-3 space-y-2">
            <h3 className="text-xs font-bold text-info uppercase mb-1">{t('hinge.boring')}</h3>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-chrome-deep rounded p-2 border border-chrome-border">
                <div className="text-chrome-muted mb-0.5">{t('hinge.cupDiameter')}</div>
                <div className="font-bold text-info-text" data-testid="hinge-cup">{cupDiameter !== undefined && cupDepth !== undefined ? t('hinge.cupValue', { d: formatNumber(cupDiameter, 'mm', lang), depth: formatNumber(cupDepth, 'mm', lang) }) : '—'}</div>
                {/* the cup goes through a door that is not thicker than it is deep */}
                {cupDepth !== undefined && doorThickness !== null && doorThickness > 0 && cupDepth >= doorThickness && (
                  <div className={`mt-0.5 ${STATE_CLASSES.critical.soft}`} data-testid="hinge-cup-through">{t('hinge.cupThrough', { depth: formatNumber(cupDepth, 'mm', lang), door: formatNumber(doorThickness, 'mm', lang) })}</div>
                )}
              </div>
              <div className="bg-chrome-deep rounded p-2 border border-chrome-border">
                <div className="text-chrome-muted mb-0.5">{t('hinge.cupCenter')}</div>
                <div className="font-bold text-info-text flex items-center gap-1">
                  {mmOf(cupEdge, lang)}
                  <button onClick={() => copy(`${cupEdge}`)} className={COPY_BTN}>
                    {t('drawer.copy')}
                  </button>
                </div>
              </div>
              <div className="bg-chrome-deep rounded p-2 border border-chrome-border">
                <div className="text-chrome-muted mb-0.5">{t('hinge.platePos')}</div>
                {/* a guide value, not a firm one: in the colour of an estimate, with what decides it (decision 0218) */}
                <div className={`font-bold ${knownClass('estimated')}`} data-testid="hinge-overlay" data-known="estimated">
                  {t('hinge.overlayValue', { mm: formatNumber(overlayMm, 'mm', lang) })}
                  <span className={`ml-1.5 rounded px-1 text-[11px] font-medium ${STATE_CLASSES.warning.bg}`}>{t('hinge.guide')}</span>
                </div>
                <div className={`mt-0.5 text-[11px] ${knownClass('estimated')}`}>{t('hinge.overlayNominal')}</div>
              </div>
              <div className="bg-chrome-deep rounded p-2 border border-chrome-border">
                <div className="text-chrome-muted mb-0.5">{t('hinge.mountingHoles')}</div>
                <div className="font-bold text-info-text">{t('hinge.plateRow')}</div>
                {/* a gap in the outputs: said as a warning, not in small grey */}
                <div className={`mt-0.5 text-[11px] ${STATE_CLASSES.warning.soft}`} data-testid="hinge-plate-not-listed">⚠ {t('hinge.plateNotListed')}</div>
              </div>
            </div>
          </div>

          {/* Hinge positions */}
          <div>
            <h3 className="text-xs font-bold text-chrome-muted uppercase mb-1">
              {flap ? t('hinge.positionsFromLeft') : t('hinge.positionsFromTop')}
            </h3>
            <div className="space-y-1">
              {hingePositions.map((pos, i) => (
                <div key={i} className="flex items-center justify-between text-xs bg-chrome-deep/60 rounded px-2 py-1">
                  <span className="text-chrome-secondary">{t('hinge.hingeN', { n: i + 1 })}</span>
                  <div className="flex items-center gap-1">
                    <span className="font-bold" data-testid="hinge-position">{mmOf(pos, lang)}</span>
                    <button onClick={() => copy(`${pos}`)} className={COPY_BTN}>
                      {t('drawer.copy')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-chrome-muted mt-1 italic">
              {t('hinge.cupEdgeNote', { mm: HINGE_CUP_EDGE_MM })}
            </p>
          </div>

          {/* Epic 18b — hinge position diagram */}
          <HingeDiagram doorHeight={doorHeight !== null && doorHeight > 0 ? doorHeight : 1} hingePositions={hingePositions} lang={lang} side={hingeSide} />
        </div>

        <div className="p-3 border-t border-chrome-border flex justify-end gap-2">
          <button
            onClick={close}
            className="text-sm px-4 py-1.5 rounded bg-chrome-surface text-chrome-text hover:bg-chrome-hover"
          >
            {t('ui.close')}
          </button>
          <button
            onClick={applyToDoor}
            disabled={!canApply}
            title={!door ? t('func.hingeSelectDoor') : !canApply ? t('hinge.fieldEmpty') : undefined}
            className="text-sm px-4 py-1.5 rounded bg-action text-action-text hover:bg-action-hover disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {t('func.hingeApply')}
          </button>
        </div>
      </div>
    </div>
  )
}
