import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { Dialog, Button, FIELD_CLASS, TH_CLASS, TD_CLASS, SECTION_LABEL_CLASS } from '../ui/Dialog'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { formatNumber, parseNumber } from '../../utils/units'

/** One usual gap or clearance; its name and note are text keys (tolerance.preset.<key>) */
interface TolerancePreset {
  key: string
  valueMm: number
}

const PRESETS: TolerancePreset[] = [
  { key: 'door_reveal', valueMm: 2 },
  { key: 'door_reveal_3', valueMm: 3 },
  { key: 'drawer_side_blum', valueMm: 12.5 },
  { key: 'drawer_side_grass', valueMm: 17 },
  { key: 'drawer_height', valueMm: 15 },
  { key: 'shelf_pin', valueMm: 2 },
  { key: 'back_panel_groove', valueMm: 8 },
  { key: 'domino_gap', valueMm: 0.1 },
  { key: 'hinge_overlay', valueMm: 17 },
  { key: 'hinge_overlay_half', valueMm: 9 }
]

/*
 * The sketches are drawn with the chrome's own tokens: parts in the surface grey with a muted outline, the measure
 * as a dimension line with end ticks in the craft accent. No light tiles, no state colour: a reference table is
 * not a list of errors (review notes, panel 24).
 */
const PART = 'fill-chrome-surface stroke-chrome-muted'
const OPEN = 'fill-none stroke-chrome-muted'
const MEASURE = 'stroke-accent'

/** A dimension line from (x1, y1) to (x2, y2), horizontal or vertical, with a tick across each end */
function Dim({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) {
  const across = y1 === y2 ? { dx: 0, dy: 3 } : { dx: 3, dy: 0 }
  return (
    <g className={MEASURE} strokeWidth={1.25} strokeLinecap="round">
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
      <line x1={x1 - across.dx} y1={y1 - across.dy} x2={x1 + across.dx} y2={y1 + across.dy} />
      <line x1={x2 - across.dx} y1={y2 - across.dy} x2={x2 + across.dx} y2={y2 + across.dy} />
    </g>
  )
}

const SKETCHES: Record<string, ReactNode> = {
  // a door inside its opening, the reveal on the left
  door_reveal: <><rect x={2} y={2} width={34} height={34} className={OPEN} /><rect x={7} y={7} width={24} height={24} className={PART} /><Dim x1={2} y1={19} x2={7} y2={19} /></>,
  door_reveal_3: <><rect x={2} y={2} width={34} height={34} className={OPEN} /><rect x={8} y={8} width={22} height={22} className={PART} /><Dim x1={2} y1={19} x2={8} y2={19} /></>,
  // the cabinet side and the drawer box beside it
  drawer_side_blum: <><rect x={2} y={4} width={8} height={30} className={PART} /><rect x={16} y={8} width={20} height={22} className={PART} /><Dim x1={10} y1={19} x2={16} y2={19} /></>,
  drawer_side_grass: <><rect x={2} y={4} width={8} height={30} className={PART} /><rect x={19} y={8} width={17} height={22} className={PART} /><Dim x1={10} y1={19} x2={19} y2={19} /></>,
  // the opening and the drawer below its top
  drawer_height: <><rect x={2} y={2} width={34} height={34} className={OPEN} /><rect x={5} y={12} width={28} height={21} className={PART} /><Dim x1={19} y1={2} x2={19} y2={12} /></>,
  // a side panel and the shelf beside it
  shelf_pin: <><rect x={2} y={2} width={9} height={34} className={PART} /><rect x={15} y={16} width={21} height={6} className={PART} /><Dim x1={11} y1={11} x2={15} y2={11} /></>,
  // a side in section, the back in its groove: the depth of the groove
  back_panel_groove: <><rect x={4} y={2} width={16} height={34} className={PART} /><rect x={13} y={6} width={4} height={26} className="fill-chrome-deep stroke-chrome-muted" /><Dim x1={13} y1={34} x2={20} y2={34} /></>,
  // two boards and the tenon between them
  domino_gap: <><rect x={2} y={12} width={14} height={14} className={PART} /><rect x={14} y={16} width={10} height={6} className="fill-chrome-deep stroke-chrome-muted" /><rect x={22} y={12} width={14} height={14} className={PART} /><Dim x1={14} y1={8} x2={24} y2={8} /></>,
  // a cabinet side and the door over it: how far the door covers the side
  hinge_overlay: <><rect x={2} y={2} width={10} height={34} className={PART} /><rect x={2} y={7} width={24} height={24} className="fill-none stroke-chrome-secondary" /><Dim x1={2} y1={33} x2={12} y2={33} /></>,
  hinge_overlay_half: <><rect x={2} y={2} width={10} height={34} className={PART} /><rect x={7} y={7} width={24} height={24} className="fill-none stroke-chrome-secondary" /><Dim x1={7} y1={33} x2={12} y2={33} /></>
}

function ToleranceSketch({ toleranceKey }: { toleranceKey: string }) {
  const sketch = SKETCHES[toleranceKey]
  if (!sketch) return null
  return <svg width={38} height={38} viewBox="0 0 38 38" strokeWidth={1} aria-hidden="true" className="shrink-0" data-testid="tolerance-sketch">{sketch}</svg>
}

/** One control that moves the selected parts by a value along an axis; a row of the table hands it its value */
function NudgeControl({ text, setText, count, nudge }: {
  text: string
  setText: (v: string) => void
  count: number
  nudge: (valueMm: number, axis: 'x' | 'y' | 'z', dir: 1 | -1) => void
}) {
  const { t } = useTranslation()
  const [axis, setAxis] = useState<'x' | 'y' | 'z'>('x')
  const value = parseNumber(text)
  const usable = value !== null && value > 0
  const by = (sign: '−' | '+') => t('tolerance.nudgeBy', { value: `${sign}${text}`, axis: axis.toUpperCase() })
  return (
    <div className="border-t border-chrome-border px-4 py-3" data-testid="tolerance-nudge">
      <span className={SECTION_LABEL_CLASS}>{t('tolerance.nudge')}</span>
      <div className="mt-1.5 flex items-center gap-2">
        <input
          type="text"
          inputMode="decimal"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label={t('tolerance.nudgeValue')}
          data-testid="tolerance-nudge-value"
          className={`${FIELD_CLASS} w-20 text-right font-mono`}
        />
        <span className="text-xs text-chrome-hint">mm</span>
        <select
          value={axis}
          onChange={(e) => setAxis(e.target.value as 'x' | 'y' | 'z')}
          aria-label={t('tolerance.nudgeAxis')}
          className={`${FIELD_CLASS} w-14`}
        >
          <option value="x">X</option>
          <option value="y">Y</option>
          <option value="z">Z</option>
        </select>
        <Button size="sm" onClick={() => usable && nudge(value, axis, -1)} disabled={!usable} aria-label={by('−')} title={by('−')} className="font-mono">−</Button>
        <Button size="sm" onClick={() => usable && nudge(value, axis, 1)} disabled={!usable} aria-label={by('+')} title={by('+')} className="font-mono">+</Button>
        <span className="ml-auto text-xs text-chrome-muted">{t('dlg.toleranceNudgeTarget', { count })}</span>
      </div>
    </div>
  )
}

export function TolerancePanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const showTolerancePanel = useUIStore((s) => s.showTolerancePanel)
  const setShowTolerancePanel = useUIStore((s) => s.setShowTolerancePanel)
  const selectedBoardIds = useUIStore((s) => s.selectedBoardIds)
  const selectedAssemblyId = useUIStore((s) => s.selectedAssemblyId)
  const nudgeBoards = useProjectStore((s) => s.nudgeBoards)
  const [text, setText] = useState(() => formatNumber(1, 'mm', lang))

  // a tool of the design: not in the assembly workspace (store/designLock.ts)
  const locked = useDesignLocked()
  if (locked || !showTolerancePanel) return null

  const canNudge = selectedBoardIds.length > 0 && selectedAssemblyId !== null

  const nudge = (valueMm: number, axis: 'x' | 'y' | 'z', dir: 1 | -1) => {
    if (!canNudge || !selectedAssemblyId) return
    const delta = { x: 0, y: 0, z: 0 }
    delta[axis] = valueMm * dir
    nudgeBoards(selectedAssemblyId, selectedBoardIds, delta)
  }

  return (
    <Dialog
      title={t('tolerance.title')}
      titleId="tolerance-title"
      onClose={() => setShowTolerancePanel(false)}
      className="w-[680px]"
      bodyClassName="overflow-y-auto"
      footer={<>
        {!canNudge && <span className="mr-auto text-xs text-chrome-muted" data-testid="tolerance-select-hint">{t('tolerance.selectToNudge')}</span>}
        <Button onClick={() => setShowTolerancePanel(false)}>{t('ui.close')}</Button>
      </>}
    >
      <table className="w-full border-collapse text-xs">
        <thead className="sticky top-0 z-10">
          <tr>
            <th className={`${TH_CLASS} w-12 text-center`}>{t('tolerance.colDiagram')}</th>
            <th className={TH_CLASS}>{t('tolerance.colName')}</th>
            <th className={`${TH_CLASS} w-20 text-right`}>{t('tolerance.colValue')}</th>
            <th className={TH_CLASS}>{t('tolerance.colNote')}</th>
          </tr>
        </thead>
        <tbody>
          {PRESETS.map((p) => {
            const value = formatNumber(p.valueMm, 'mm', lang)
            return (
              <tr key={p.key} className="hover:bg-chrome-surface/40" data-testid="tolerance-row" data-key={p.key}>
                <td className={`${TD_CLASS} text-center`}><ToleranceSketch toleranceKey={p.key} /></td>
                <td className={`${TD_CLASS} font-medium`}>{t(`tolerance.preset.${p.key}.label`)}</td>
                <td className={`${TD_CLASS} text-right font-mono font-semibold text-accent`}>
                  {/* with a part selected the value is handed to the one control below */}
                  {canNudge
                    ? <Button variant="ghost" size="sm" onClick={() => setText(value)} aria-label={t('tolerance.pick', { value })} title={t('tolerance.pick', { value })} className="font-mono text-accent">{value}</Button>
                    : <span data-testid="tolerance-value">{value}</span>}
                </td>
                <td className={`${TD_CLASS} text-chrome-muted`}>{t(`tolerance.preset.${p.key}.note`)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {canNudge && <NudgeControl text={text} setText={setText} count={selectedBoardIds.length} nudge={nudge} />}
    </Dialog>
  )
}
