import { contactCountList } from '../../services/contactText'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { useStaticStore, modelFieldMax, DEFORMATION_SCALE, type StaticResultType, type StaticScaleMode } from '../../store/useStaticStore'
import { UTILISATION_GRADIENT_CSS, UTILISATION_STOPS, UNSUPPORTED_COLOR, NEUTRAL_COLOR, SUPPORT_COLOR, JOINT_COLOR, WALL_COLOR } from '../../services/static-calc'
import { MAX_LOAD_KG, MAX_MM } from '../../utils/validateProject'
import { DEFAULT_OUTSIDE_LOAD, type OutsideLoad } from '../../utils/stability'
import { Icon } from '../layout/Icon'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { numberFieldValue } from '../../utils/units'
import { STATE_CLASSES, type UiState } from '../../utils/stateColors'
import { useStatics } from '../../store/useCheckRuns'
import type { StaticSimulation } from '../../services/static-sim'
import { staticAnswer, staticCounts } from '../../utils/staticLevels'
import { COMPUTING_DOT } from './hudLight'

/** What makes the whole result unsure is unknown, not a warning (utils/stateColors, decision 0181) */
const UNSURE_LINE = `mt-1 ${STATE_CLASSES.unknown.soft}`

/** Number field for a kg value that applies every valid entry while typing; empty reports undefined, Esc restores the value it had on focus.
 *  `max`: the highest value taken (MAX_LOAD_KG for a weight; a height in mm takes MAX_MM). */
export function KgInput({ value, onChange, placeholder, ariaLabel, className, max = MAX_LOAD_KG }: {
  value: number | undefined
  onChange: (kg: number | undefined) => void
  placeholder?: string
  ariaLabel: string
  className?: string
  max?: number
}) {
  const shown = value === undefined ? '' : String(value)
  const [draft, setDraft] = useState(shown)
  const [editing, setEditing] = useState(false)
  const onFocusValue = useRef(value)
  useEffect(() => { if (!editing) setDraft(shown) }, [shown, editing])
  return (
    <input
      type="number"
      min={0}
      max={max}
      step={1}
      inputMode="decimal"
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onFocus={() => { onFocusValue.current = value; setEditing(true) }}
      onChange={(e) => {
        setDraft(e.target.value)
        const text = e.target.value.trim()
        const kg = numberFieldValue(text) ?? NaN
        if (text === '') onChange(undefined)
        else if (Number.isFinite(kg) && kg >= 0) onChange(Math.min(max, kg))
      }}
      onBlur={() => { setEditing(false); setDraft(shown) }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        else if (e.key === 'Escape') {
          e.preventDefault()   // Esc reverts the field; it must not also close or deselect
          onChange(onFocusValue.current)
          e.currentTarget.blur()
        }
      }}
      className={className ?? 'w-14 text-right text-[11px] bg-chrome-deep border border-chrome-border text-chrome-text rounded px-1.5 py-0.5 outline-none focus:border-action'}
    />
  )
}

/**
 * Legend of the static heat map, in the canvas' bottom bar (App, decision 0286): its head is the short answer of the
 * statics and a chip per count, in the state colours (decision 0285); unfolded, what it shows (stress or deflection)
 * on one colour scale, the markers, the global payload per shelf, contours and deformation, and the "Last setzen"
 * mode that places loads by clicking. It starts folded to its head, a choice that is remembered; unfolded, its body
 * scrolls within the canvas. Rendered while the static overlay is on.
 */
export function StaticLegend() {
  const { t } = useTranslation()
  const showStaticOverlay = useUIStore((s) => s.showStaticOverlay)
  // worked out in the background (store/useCheckRuns, decision 0260): the last run is shown until the next is there
  const run = useStatics()
  if (!showStaticOverlay) return null
  if (!run.result) {
    return (
      <div data-testid="static-legend-pending" data-canvas-inset="" className="pointer-events-auto bg-chrome-bg/95 text-chrome-muted border border-chrome-border rounded-lg shadow-2xl px-3 py-2 text-[11px] select-none">
        {run.error ? t('layout.hud.staticsFailed', { why: run.error }) : t('layout.hud.staticsPending')}
      </div>
    )
  }
  return <LegendCard sim={run.result} computing={run.computing} />
}

/** The payload typed in the legend applies after this pause (ms): every change reruns the whole simulation. */
const PAYLOAD_DELAY_MS = 300

/** A share as percent for the legend: one decimal below 10 %, whole numbers above. */
const formatPct = (share: number): string => {
  const p = share * 100
  return p < 10 ? p.toLocaleString(undefined, { maximumFractionDigits: 1 }) : String(Math.round(p))
}

/** The answer of the statics as the legend's head says it, in its colour: what fails critical, a doubt unknown, near a
 *  limit a warning, and "holds" in the text's own colour — never green, an OK is no proof (decision 0082) */
const ANSWER_CLASS: Record<ReturnType<typeof staticAnswer>['verdict'], string> = {
  none: 'text-chrome-muted', fails: STATE_CLASSES.critical.soft, unsure: STATE_CLASSES.unknown.soft, warnings: STATE_CLASSES.warning.soft, holds: 'text-chrome-text'
}

function LegendCard({ sim, computing }: { sim: StaticSimulation; computing: boolean }) {
  const { t, i18n } = useTranslation()
  const payloadKg = useUIStore((s) => s.staticLoadKg)
  const setStaticLoadKg = useUIStore((s) => s.setStaticLoadKg)
  const showDeformation = useStaticStore((s) => s.showDeformation)
  const toggleDeformation = useStaticStore((s) => s.toggleDeformation)
  const resultType = useStaticStore((s) => s.resultType)
  const setResultType = useStaticStore((s) => s.setResultType)
  const showContours = useStaticStore((s) => s.showContours)
  const toggleContours = useStaticStore((s) => s.toggleContours)
  const scaleMode = useStaticStore((s) => s.scaleMode)
  const setScaleMode = useStaticStore((s) => s.setScaleMode)
  // the assembly workspace reads the loads; placing them is the design's
  const locked = useDesignLocked()
  const placing = useStaticStore((s) => s.placingLoad) && !locked
  const setPlacing = useStaticStore((s) => s.setPlacingLoad)
  const placeKg = useStaticStore((s) => s.placeKg)
  const setPlaceKg = useStaticStore((s) => s.setPlaceKg)
  const collapsed = useUIStore((s) => s.staticLegendCollapsed)
  const setCollapsed = useUIStore((s) => s.setStaticLegendCollapsed)
  const toggleStaticOverlay = useUIStore((s) => s.toggleStaticOverlay)
  // the payload is applied once typing pauses: every change reruns the whole simulation on this thread
  const payloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const setPayloadSoon = (kg: number): void => {
    if (payloadTimer.current) clearTimeout(payloadTimer.current)
    payloadTimer.current = setTimeout(() => { payloadTimer.current = null; setStaticLoadKg(kg) }, PAYLOAD_DELAY_MS)
  }
  useEffect(() => () => { if (payloadTimer.current) clearTimeout(payloadTimer.current) }, [])
  // the outside load of the stability check (utils/stability), applied as the payload is, once typing pauses
  const outsideLoad = useUIStore((s) => s.staticOutsideLoad)
  const setStaticOutsideLoad = useUIStore((s) => s.setStaticOutsideLoad)
  const outsideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const outsidePending = useRef<Partial<OutsideLoad>>({})
  const setOutsideSoon = (load: Partial<OutsideLoad>): void => {
    outsidePending.current = { ...outsidePending.current, ...load }
    if (outsideTimer.current) clearTimeout(outsideTimer.current)
    outsideTimer.current = setTimeout(() => {
      outsideTimer.current = null
      const next = outsidePending.current
      outsidePending.current = {}
      setStaticOutsideLoad(next)
    }, PAYLOAD_DELAY_MS)
  }
  useEffect(() => () => { if (outsideTimer.current) clearTimeout(outsideTimer.current) }, [])
  const [outsideOpen, setOutsideOpen] = useState(false)
  const hasWall = [...sim.results.values()].some((r) => r.wallLoad)
  const fmtNum = (v: number): string => v.toLocaleString(i18n.language, { maximumFractionDigits: 1 })
  const outsideDefault = outsideLoad.verticalKg === DEFAULT_OUTSIDE_LOAD.verticalKg && outsideLoad.horizontalKg === DEFAULT_OUTSIDE_LOAD.horizontalKg &&
    outsideLoad.heightMm === DEFAULT_OUTSIDE_LOAD.heightMm
  const answer = staticAnswer(sim)
  const counts = staticCounts(sim)
  // one chip per count, in its state's colour: what fails, near its limit, unsure, not checked, contacts to look at
  const chips: { id: string; state: UiState; text: string; title?: string }[] = [
    ...(counts.critical ? [{ id: 'critical', state: 'critical' as const, text: t('sim.level.chip.critical', { count: counts.critical }) }] : []),
    ...(counts.unsupported ? [{ id: 'unsupported', state: 'critical' as const, text: t('sim.level.chip.unsupported', { count: counts.unsupported }) }] : []),
    ...(counts.pathBroken ? [{ id: 'pathBroken', state: 'critical' as const, text: t('sim.countPathBroken', { count: counts.pathBroken }) }] : []),
    ...(counts.warning ? [{ id: 'warning', state: 'warning' as const, text: t('sim.level.chip.warning', { count: counts.warning }) }] : []),
    ...(counts.unsure ? [{ id: 'unsure', state: 'unknown' as const, text: t('sim.countUnsure', { count: counts.unsure }) }] : []),
    ...(counts.notChecked ? [{ id: 'notChecked', state: 'notChecked' as const, text: t('sim.countNotChecked', { count: counts.notChecked }) }] : []),
    ...(sim.unprovenCount ? [{ id: 'contacts', state: 'unknown' as const, text: t('sim.legendContacts', { count: sim.unprovenCount }),
      title: t('sim.countUnproven', { count: sim.unprovenCount, list: contactCountList(sim, (k, p) => t(k, p ?? {})) }) }] : [])
  ]
  const modelMax = modelFieldMax(sim, resultType)
  const types: { id: StaticResultType; label: string }[] = [
    { id: 'stress', label: t('sim.resultStress') },
    { id: 'deflection', label: t('sim.resultDeflection') }
  ]
  return (
    <div
      data-testid="static-legend"
      data-collapsed={collapsed ? 'true' : 'false'}
      // framing keeps the model clear of it (CameraController, decision 0288)
      data-canvas-inset=""
      className={`relative pointer-events-auto ${collapsed ? 'max-w-full' : 'w-[420px] max-w-full'} flex flex-col max-h-[60vh] bg-chrome-bg/95 text-chrome-text border border-chrome-border rounded-lg shadow-2xl px-3 py-2 text-[11px] select-none`}
    >
      <div className="flex items-start gap-2 shrink-0">
        {/* the head: a short sentence and a chip per count (decision 0285) */}
        <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1" data-testid="static-legend-head">
          <span className="font-semibold text-chrome-text whitespace-nowrap">{t('sim.legendTitle')}:</span>
          <span className={`font-semibold whitespace-nowrap ${ANSWER_CLASS[answer.verdict]}`} data-testid="static-legend-answer" data-verdict={answer.verdict}>
            {t(`sim.legendAnswer.${answer.verdict}`)}
          </span>
          {chips.map((c) => (
            <span key={c.id} data-testid={`static-legend-chip-${c.id}`} title={c.title}
              className={`whitespace-nowrap rounded px-1.5 leading-4 tabular-nums ${STATE_CLASSES[c.state].bg} ${STATE_CLASSES[c.state].soft}`}>
              {c.text}
            </span>
          ))}
          {computing && <span data-testid="static-legend-computing" className={`whitespace-nowrap text-chrome-muted ${COMPUTING_DOT}`}>{t('layout.hud.staticsPending')}</span>}
        </div>
        {/* Fold to this row (remembered), or switch the static overlay off */}
        <button
          data-testid="static-legend-fold"
          onClick={() => setCollapsed(!collapsed)}
          aria-expanded={!collapsed}
          aria-label={collapsed ? t('sim.legendUnfold') : t('sim.legendFold')}
          title={collapsed ? t('sim.legendUnfold') : t('sim.legendFold')}
          className="w-5 h-5 shrink-0 flex items-center justify-center rounded text-chrome-muted hover:text-chrome-text hover:bg-chrome-hover transition-colors"
        >
          <Icon name={collapsed ? 'chevronUp' : 'chevronDown'} className="w-3.5 h-3.5" />
        </button>
        <button
          data-testid="static-legend-close"
          onClick={toggleStaticOverlay}
          aria-label={t('sim.legendClose')}
          title={t('sim.legendClose')}
          className="w-5 h-5 shrink-0 flex items-center justify-center rounded text-chrome-muted hover:text-chrome-text hover:bg-chrome-hover transition-colors"
        >
          <Icon name="close" className="w-3.5 h-3.5" />
        </button>
      </div>
      {/* a duplicate id makes every count unsure: said also while folded */}
      {sim.duplicateIds.length > 0 && (
        <div data-testid="static-legend-duplicate-ids" className={UNSURE_LINE}>{t('sim.duplicateIds', { ids: sim.duplicateIds.join(', ') })}</div>
      )}
      {!collapsed && (<div className="min-h-0 overflow-y-auto -mx-3 px-3" data-testid="static-legend-body">
      {/* the self-check of the whole run (services/static-sim StaticBalance) */}
      {sim.balance.droppedN + sim.balance.stuckN > 0.5 * 9.81 && (
        <div data-testid="static-legend-balance" className={UNSURE_LINE}>
          {t('sim.balanceShort', { lost: ((sim.balance.droppedN + sim.balance.stuckN) / 9.81).toLocaleString(i18n.language, { maximumFractionDigits: 1 }), total: (sim.balance.inN / 9.81).toLocaleString(i18n.language, { maximumFractionDigits: 0 }) })}
        </div>
      )}
      {sim.balance.unknownWeight > 0 && (
        <div data-testid="static-legend-unknown-weight" className={UNSURE_LINE}>{t('sim.balanceUnknownWeight', { count: sim.balance.unknownWeight })}</div>
      )}
        {/* what the check does not look at, next to the result */}
        <div data-testid="static-legend-limits" className="mt-1 text-chrome-muted truncate" title={t('sim.limits')}>{t('sim.limitsShort')}</div>
        {/* Result type: what the colours show */}
        <div className="flex items-center gap-2 mt-1.5 mb-1.5">
          <span className="text-chrome-muted">{t('sim.resultType')}</span>
          <div role="radiogroup" aria-label={t('sim.resultType')} className="flex rounded border border-chrome-border overflow-hidden">
            {types.map((ty) => (
              <button
                key={ty.id}
                role="radio"
                aria-checked={resultType === ty.id}
                data-testid={`static-result-${ty.id}`}
                onClick={() => setResultType(ty.id)}
                className={`px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors ${resultType === ty.id ? 'bg-action text-action-text' : 'text-chrome-secondary hover:bg-chrome-hover'}`}
              >
                {ty.label}
              </button>
            ))}
          </div>
        </div>
        {/* Colour scale: per board (where the load sits) or absolute (how close to breaking) */}
        <div className="flex items-center gap-2 mb-1.5">
          <span className="text-chrome-muted">{t('sim.scaleLabel')}</span>
          <div role="radiogroup" aria-label={t('sim.scaleLabel')} className="flex rounded border border-chrome-border overflow-hidden">
            {([['model', t('sim.scaleModel')], ['board', t('sim.scaleRelative')], ['absolute', t('sim.scaleAbsolute')]] as [StaticScaleMode, string][]).map(([id, label]) => {
              const on = id === scaleMode
              return (
                <button
                  key={id}
                  role="radio"
                  aria-checked={on}
                  data-testid={`static-scale-${id}`}
                  onClick={() => setScaleMode(id)}
                  className={`px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors ${on ? 'bg-action text-action-text' : 'text-chrome-secondary hover:bg-chrome-hover'}`}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Utilisation scale */}
        <div className="h-2.5 rounded-sm border border-black/40" style={{ background: UTILISATION_GRADIENT_CSS }} />
        <div className="relative h-4 text-[10px] text-chrome-muted tabular-nums">
          {scaleMode === 'board' ? (
            <>
              <span className="absolute top-0.5 left-0 whitespace-nowrap">0</span>
              <span className="absolute top-0.5 right-0 whitespace-nowrap">{t('sim.scaleBoardMax')}</span>
            </>
          ) : scaleMode === 'model' ? (
            // real numbers, like an FEA legend: 0 … the model's highest value
            [0, 0.25, 0.5, 0.75, 1].map((at) => (
              <span
                key={at}
                className="absolute top-0.5 whitespace-nowrap"
                style={{ left: `${at * 100}%`, transform: at === 1 ? 'translateX(-100%)' : at === 0 ? 'none' : 'translateX(-50%)' }}
              >
                {`${formatPct(at * modelMax)} %`}
              </span>
            ))
          ) : UTILISATION_STOPS.map((s) => (
            <span
              key={s.at}
              className="absolute top-0.5 whitespace-nowrap"
              style={{ left: `${s.at * 100}%`, transform: s.at === 1 ? 'translateX(-100%)' : s.at === 0 ? 'none' : 'translateX(-50%)' }}
            >
              {`${s.at * 100} %`}
            </span>
          ))}
        </div>
        <div className="text-chrome-secondary mt-0.5">
          {scaleMode === 'board'
            ? t('sim.relativeHint')
            : scaleMode === 'model'
            ? t('sim.modelHint')
            : resultType === 'stress'
              ? <><span className={`font-semibold ${STATE_CLASSES.critical.text}`}>{t('sim.scaleBreak')}</span> · {t('sim.utilisationHint')}</>
              : t('sim.deflectionHint')}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-chrome-muted">
          <span className="flex items-center gap-1">
            <span className="inline-block w-2.5 h-2.5 rounded-full border-2 border-white" />
            {t('sim.hotspotLegend')}
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block w-2 h-2 rounded-full" style={{ background: SUPPORT_COLOR }} />
            {t('sim.supportsLegend')}
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block w-2 h-2" style={{ background: JOINT_COLOR }} />
            {t('sim.jointsLegend')}
          </span>
          {/* only where a wall fixing holds a part (decision 0091): the legend stays as small as the model allows */}
          {hasWall && (
            <span className="flex items-center gap-1" data-testid="static-legend-wall">
              <span className="inline-block w-1 h-2.5" style={{ background: WALL_COLOR }} />
              {t('sim.wallLegend')}
            </span>
          )}
          <span className="flex items-center gap-1">
            <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: UNSUPPORTED_COLOR }} />
            {t('sim.unsupported')}
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block w-2.5 h-2.5 rounded-sm opacity-70" style={{ background: NEUTRAL_COLOR }} />
            {t('sim.notChecked')}
          </span>
        </div>

        {/* Controls */}
        <div className="flex items-center justify-between gap-3 mt-2 pt-2 border-t border-chrome-border">
          <label className="flex items-center gap-1.5 text-chrome-secondary">
            {t('sim.payload')}
            <KgInput
              value={payloadKg}
              onChange={(kg) => { if (kg !== undefined) setPayloadSoon(kg) }}
              ariaLabel={t('sim.payload')}
            />
            <span className="text-chrome-muted">kg</span>
          </label>
          <label className="flex items-center gap-1.5 text-chrome-secondary cursor-pointer">
            <input type="checkbox" checked={showContours} onChange={toggleContours} className="accent-[var(--color-action)]" data-testid="static-contours" />
            {t('sim.contours')}
          </label>
          <label className="flex items-center gap-1.5 text-chrome-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={showDeformation}
              onChange={toggleDeformation}
              className="accent-[var(--color-action)]"
            />
            {t('sim.deformation', { factor: DEFORMATION_SCALE })}
          </label>
        </div>

        {/* Placing loads: a click on the top of a lying board puts placeKg there */}
        {/* and, in both workspaces, the outside load of the stability check: it is a setting of the window, not the design */}
        <div className="flex items-center justify-between gap-3 mt-2 pt-2 border-t border-chrome-border">
          {!locked && (
            <button
              data-testid="static-place-load"
              aria-pressed={placing}
              onClick={() => setPlacing(!placing)}
              className={`h-6 px-2.5 rounded text-[11px] font-medium border transition-colors ${placing
                ? 'bg-action text-action-text border-action'
                : 'border-chrome-border text-chrome-secondary hover:bg-chrome-hover'}`}
            >
              ↓ {t('sim.placeLoad')}
            </button>
          )}
          {/* someone leaning on the piece (utils/stability): a button beside the payload, the fields above it, so the legend
              covers no more of the model */}
          <button
            type="button"
            data-testid="static-outside-load-open"
            aria-expanded={outsideOpen}
            onClick={() => setOutsideOpen(!outsideOpen)}
            title={t('sim.outsideLoad.hint', { v: DEFAULT_OUTSIDE_LOAD.verticalKg, h: DEFAULT_OUTSIDE_LOAD.horizontalKg, at: DEFAULT_OUTSIDE_LOAD.heightMm })}
            className={`h-6 px-2 rounded text-[11px] border transition-colors tabular-nums ${outsideOpen ? 'border-action text-chrome-text' : 'border-chrome-border text-chrome-secondary hover:bg-chrome-hover'}`}
          >
            {t('sim.outsideLoad.button', { v: fmtNum(outsideLoad.verticalKg), h: fmtNum(outsideLoad.horizontalKg) })}
          </button>
          {!locked && (
            <label className="flex items-center gap-1.5 text-chrome-secondary">
              {t('sim.placeKg')}
              <KgInput
                value={placeKg}
                onChange={(kg) => { if (kg !== undefined && kg > 0) setPlaceKg(kg) }}
                ariaLabel={t('sim.placeKg')}
              />
              <span className="text-chrome-muted">kg</span>
            </label>
          )}
        </div>
        {placing && (
          <div data-testid="static-place-hint" className="mt-1 text-chrome-secondary">{t('sim.placeLoadHint', { kg: placeKg })}</div>
        )}
      </div>)}
          {/* the fields of the outside load stand above the legend, outside its scrolling body */}
          {!collapsed && outsideOpen && (
            <div
              data-testid="static-outside-load"
              role="group"
              aria-label={t('sim.outsideLoad.label')}
              className="absolute bottom-full right-0 mb-2 w-[300px] max-w-full rounded-lg border border-chrome-border bg-chrome-bg px-3 py-2 shadow-2xl text-chrome-secondary space-y-1.5"
            >
              <div className="font-semibold text-chrome-text">{t('sim.outsideLoad.label')}</div>
              <label className="flex items-center justify-between gap-2">
                {t('sim.outsideLoad.vertical')}
                <span className="flex items-center gap-1">
                  <KgInput value={outsideLoad.verticalKg} onChange={(kg) => { if (kg !== undefined) setOutsideSoon({ verticalKg: kg }) }} ariaLabel={t('sim.outsideLoad.verticalAria')} />
                  <span className="text-chrome-muted">kg</span>
                </span>
              </label>
              <label className="flex items-center justify-between gap-2">
                {t('sim.outsideLoad.horizontal')}
                <span className="flex items-center gap-1">
                  <KgInput value={outsideLoad.horizontalKg} onChange={(kg) => { if (kg !== undefined) setOutsideSoon({ horizontalKg: kg }) }} ariaLabel={t('sim.outsideLoad.horizontalAria')} />
                  <span className="text-chrome-muted">kg</span>
                </span>
              </label>
              <label className="flex items-center justify-between gap-2">
                {t('sim.outsideLoad.height')}
                <span className="flex items-center gap-1">
                  <KgInput value={outsideLoad.heightMm} max={MAX_MM} onChange={(mm) => { if (mm !== undefined) setOutsideSoon({ heightMm: mm }) }} ariaLabel={t('sim.outsideLoad.heightAria')} />
                  <span className="text-chrome-muted">mm</span>
                </span>
              </label>
              <p className="text-[10px] text-chrome-muted">{t('sim.outsideLoad.hint', { v: fmtNum(DEFAULT_OUTSIDE_LOAD.verticalKg), h: fmtNum(DEFAULT_OUTSIDE_LOAD.horizontalKg), at: DEFAULT_OUTSIDE_LOAD.heightMm })}</p>
              {!outsideDefault && (
                <button
                  type="button"
                  data-testid="static-outside-load-reset"
                  onClick={() => { outsidePending.current = {}; if (outsideTimer.current) clearTimeout(outsideTimer.current); setStaticOutsideLoad(DEFAULT_OUTSIDE_LOAD) }}
                  className="h-5 px-1.5 rounded border border-chrome-border text-[10px] text-chrome-muted hover:bg-chrome-hover"
                >
                  {t('sim.outsideLoad.reset')}
                </button>
              )}
            </div>
          )}
    </div>
  )
}
