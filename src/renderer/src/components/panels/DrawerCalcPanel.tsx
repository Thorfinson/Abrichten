import { useState } from 'react'
import { STATE_CLASSES, knownClass } from '../../utils/stateColors'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { useProjectStore } from '../../store/useProjectStore'
import { getMaterialById } from '../../data/materials'
import { hardwareName, ownCopyOf, runnerItems, type AnyHardwareItem, type HardwareItem } from '../../data/hardware'
import { DRAWER_BOTTOM_MM, planDrawerBox, plannedBoxParts, type DrawerBoxIssue, type DrawerBoxPlan } from '../../utils/drawerBox'
import { boardBox } from '../../utils/snap'
import { beginDragHistory, endDragHistory } from '../../utils/dragHistory'
import type { CustomHardwareItem, Vec3 } from '../../types/furniture'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { formatNumber, numberFieldValue } from '../../utils/units'
import { BoxRulesFields } from './HardwareFields'
import { DrawerTravelCheck } from './DrawerTravelCheck'

/** Generated drawers are birch plywood; the gap to the selection they are placed next to */
const DRAWER_MATERIAL_ID = 'multiplex-birke'
const PLACEMENT_GAP_MM = 50
/** "No runner": the box has the size of the opening as typed */
const NO_RUNNER = ''

const INPUT = 'w-24 text-xs bg-chrome-deep border border-chrome-border text-chrome-text rounded px-2 py-1 outline-none focus:border-action'
const SELECT = 'flex-1 min-w-0 text-xs bg-chrome-deep border border-chrome-border text-chrome-text rounded px-2 py-1 outline-none focus:border-action'
const COPY_BTN = 'text-[11px] px-2 py-0.5 rounded bg-chrome-surface text-chrome-secondary hover:bg-chrome-hover'
/** What the box cannot be worked out without: an input not given, or a rule the runner does not name. Not a misfit:
 *  said as a prompt next to its field, or as not known — never in the red of what does not fit (decision 0181) */
const NOT_DETERMINED: ReadonlySet<DrawerBoxIssue['kind']> = new Set(['noWidthRule', 'noLength', 'noHeight'])
const BTN = 'text-[11px] px-2 py-1 rounded bg-chrome-surface text-chrome-text hover:bg-chrome-hover disabled:opacity-40'

/** Where a new drawer goes: right of the selection's whole group (so it never lands
 *  inside the cabinet), level with the selection; at the origin without a selection. */
function placementOrigin(): Vec3 {
  const { selectedBoardIds, selectedAssemblyId } = useUIStore.getState()
  const assemblies = useProjectStore.getState().project.assemblies
  const selected = assemblies.flatMap((a) => a.boards).filter((b) => selectedBoardIds.includes(b.id))
  if (selected.length === 0) return { x: 0, y: 0, z: 0 }
  const group = (assemblies.find((a) => a.id === selectedAssemblyId)?.boards ?? selected).map(boardBox)
  const sel = selected.map(boardBox)
  return {
    x: Math.max(...group.map((b) => b.max.x)) + PLACEMENT_GAP_MM,
    y: Math.min(...sel.map((b) => b.min.y)),
    z: Math.min(...sel.map((b) => b.min.z))
  }
}

/** The runner the calculator starts with: the first that gives a deduction per side, else none */
const firstWithRules = (list: AnyHardwareItem[]): string => list.find((r) => r.drawerBox?.sideDeductionMm !== undefined)?.id ?? NO_RUNNER

/** A typed number field's value: empty or no number → null (never a silent 0) */
const fieldValue = (text: string): number | null => numberFieldValue(text)

/**
 * The drawer calculator (spec 04): the box for a clear opening, from the rules of the chosen runner
 * (utils/drawerBox planDrawerBox), with what does not fit and what the runner does not say. The project's own
 * runner's rules are edited here too; a catalogue runner gives none and can be copied as the project's own.
 * "Create drawer box" builds the planned box as a new assembly, its parts with the role drawer box and the
 * runner once (one set) on the bottom. Below: the pulled-out check of the selected drawer (DrawerTravelCheck).
 */
export function DrawerCalcPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const showDrawerCalcPanel = useUIStore((s) => s.showDrawerCalcPanel)
  const setShowDrawerCalcPanel = useUIStore((s) => s.setShowDrawerCalcPanel)
  const customHardware = useProjectStore((s) => s.project.customHardware)
  const hardwareBridges = useProjectStore((s) => s.project.hardwareBridges)

  const [openingW, setOpeningW] = useState('500')
  const [openingH, setOpeningH] = useState('150')
  const [openingD, setOpeningD] = useState('')
  const [boxH, setBoxH] = useState('')
  const runners = runnerItems(customHardware)
  const [runnerChoice, setRunnerId] = useState<string>(() => firstWithRules(runners))
  // each time it opens: the first runner of this project that gives its rules
  const [wasOpen, setWasOpen] = useState(showDrawerCalcPanel)
  if (wasOpen !== showDrawerCalcPanel) {
    setWasOpen(showDrawerCalcPanel)
    if (showDrawerCalcPanel) setRunnerId(firstWithRules(runners))
  }

  // a tool of the design: not in the assembly workspace (store/designLock.ts)
  const locked = useDesignLocked()
  if (locked || !showDrawerCalcPanel) return null

  const close = () => setShowDrawerCalcPanel(false)
  const runner = runners.find((r) => r.id === runnerChoice)
  const runnerId = runner?.id ?? NO_RUNNER
  const own = runner && customHardware?.some((h) => h.id === runner.id) ? runner as CustomHardwareItem : undefined
  const w = fieldValue(openingW), h = fieldValue(openingH), d = fieldValue(openingD)
  const typedHeight = fieldValue(boxH)
  const openingOk = w !== null && w > 0 && h !== null && h > 0 && (openingD.trim() === '' || (d !== null && d > 0))
  const plan: DrawerBoxPlan | null = openingOk
    ? planDrawerBox({ width: w!, height: h!, ...(d !== null ? { depth: d } : {}) }, typedHeight, runner)
    : null
  const rules = runner?.drawerBox ?? {}

  const copy = (text: string) => navigator.clipboard?.writeText(text)
  // the language's decimals, a space before the unit (utils/units formatNumber)
  const num = (v: number): string => formatNumber(v, 'mm', lang)
  const mm = (v: number): string => `${num(v)} mm`
  const issueText = (i: DrawerBoxIssue): string => t(`drawer.issue.${i.kind}`, 'width' in i || 'length' in i || 'height' in i
    ? { value: mm('width' in i ? i.width : 'length' in i ? i.length : i.height), limit: mm('min' in i ? i.min : i.max) } : {})

  /** The catalogue runner as the project's own (to enter its rules), then chosen */
  const copyAsOwn = (): void => {
    // the chosen runner is the catalogue's when it is not the project's own (runnerItems: the project's first)
    if (!runner || own) return
    const item = runner as HardwareItem
    const id = useProjectStore.getState().addCustomHardware(ownCopyOf(item, hardwareBridges))
    if (id) setRunnerId(id)
  }

  /** The planned box as a new assembly — one undo step — with its first part selected. */
  const createDrawer = () => {
    if (!plan) return
    const parts = plannedBoxParts(plan, placementOrigin())
    if (!parts || plan.width === undefined || plan.height === undefined || plan.length === undefined) return
    const store = useProjectStore.getState()
    const material = getMaterialById(DRAWER_MATERIAL_ID, store.project.customMaterials)
    beginDragHistory()   // groups the two store calls into one undo step
    let assemblyId = ''
    let ids: string[] = []
    try {
      assemblyId = store.addAssembly(t('func.drawerAssembly', { w: plan.width, h: plan.height }))
      ids = store.addBoardsBatch(assemblyId, parts.map((p) => ({
        name: t(`func.drawer_${p.key}`),
        width: p.width,
        height: p.height,
        depth: p.depth,
        position: p.position,
        rotation: { x: 0, y: 0, z: 0 },
        materialId: DRAWER_MATERIAL_ID,
        color: material?.color ?? '#E8D5B7',
        grainDirection: p.grainDirection,
        role: 'drawer' as const,
        // the runner once, as one set, on the bottom it carries: the order list and the assembly steps count it
        ...(p.key === 'bottom' && runner ? { hardware: [{ hardwareId: runner.id, quantity: 1 }] } : {})
      })))
    } finally {
      endDragHistory()
    }
    const ui = useUIStore.getState()
    ui.selectBoard(assemblyId, ids[0] ?? null)
    ui.setExportStatus(t('func.drawerCreated', { count: ids.length, w: plan.width, h: plan.height, d: plan.length }))
    close()
  }

  const row = (label: string, value: number | undefined, detail: string, testId: string) => (
    <div className="flex items-center justify-between">
      <div>
        <span className="text-xs text-chrome-secondary">{label}: </span>
        <span className="text-sm font-bold text-info-text" data-testid={testId}>{value !== undefined ? mm(value) : '—'}</span>
        {value !== undefined && detail && <span className="text-xs text-chrome-muted ml-1">({detail})</span>}
      </div>
      {value !== undefined && <button onClick={() => copy(String(value))} className={COPY_BTN}>{t('drawer.copy')}</button>}
    </div>
  )
  // an optional field left empty that the box needs: a neutral prompt next to it, not an error. Without a runner the
  // length is the clear depth; with one it is the runner's nominal length, which the runner names or not
  const asked = (i: DrawerBoxIssue): boolean => i.kind === 'noHeight' || (i.kind === 'noLength' && !runner)
  const prompt = (kind: 'noLength' | 'noHeight'): string | undefined => (!plan?.issues.some((i) => i.kind === kind && asked(i)) ? undefined
    : kind === 'noHeight' ? t('drawer.prompt.height') : t('drawer.prompt.depth'))
  const numberRow = (id: string, label: string, value: string, set: (v: string) => void, hint?: string, ask?: string) => (
    <div className="flex items-center gap-2">
      <label className="text-xs text-chrome-secondary w-32" htmlFor={id}>{label}</label>
      <input id={id} type="number" value={value} onChange={(e) => set(e.target.value)} className={INPUT} placeholder={hint ? '—' : undefined}
        aria-invalid={value.trim() !== '' && !(fieldValue(value)! > 0) || undefined} aria-describedby={ask ? `${id}-prompt` : undefined} />
      <span className="text-xs text-chrome-muted">mm</span>
      {ask
        ? <span id={`${id}-prompt`} className="text-[11px] text-chrome-secondary" data-testid="drawer-prompt">{ask}</span>
        : hint && <span className="text-[11px] text-chrome-muted">{hint}</span>}
    </div>
  )
  const misfits = plan?.issues.filter((i) => !NOT_DETERMINED.has(i.kind)) ?? []
  // a rule the runner does not name is not known; a missing input is asked for at its field
  const undetermined = plan?.issues.filter((i) => NOT_DETERMINED.has(i.kind) && !asked(i)) ?? []

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center" onClick={(e) => { if (e.target === e.currentTarget) close() }}>
      <div role="dialog" aria-modal="true" aria-labelledby="drawer-calc-title" className="bg-chrome-bg text-chrome-text border border-chrome-border rounded-lg shadow-2xl w-[520px] max-w-[calc(100vw-2rem)] max-h-[90vh] overflow-hidden flex flex-col">
        <div className="p-4 border-b border-chrome-border flex items-center justify-between">
          <h2 id="drawer-calc-title" className="text-sm font-bold">{t('drawer.title')}</h2>
          <button onClick={close} aria-label={t('calc.close')} className="text-chrome-muted hover:text-chrome-text text-lg">×</button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto">
          {/* Inputs */}
          <div className="bg-chrome-deep/60 border border-chrome-border rounded p-3 space-y-2">
            <h3 className="text-xs font-bold text-chrome-muted uppercase mb-1">{t('drawer.opening')}</h3>
            {numberRow('drawer-opening-w', t('drawer.openingWidth'), openingW, setOpeningW)}
            {numberRow('drawer-opening-h', t('drawer.openingHeight'), openingH, setOpeningH)}
            {numberRow('drawer-opening-d', t('drawer.openingDepth'), openingD, setOpeningD, t('drawer.optional'), prompt('noLength'))}
            <div className="flex items-center gap-2">
              <label className="text-xs text-chrome-secondary w-32" htmlFor="drawer-runner">{t('drawer.runner')}</label>
              <select id="drawer-runner" value={runnerId} onChange={(e) => setRunnerId(e.target.value)} className={SELECT}>
                <option value={NO_RUNNER}>{t('drawer.noRunner')}</option>
                {runners.map((r) => (
                  <option key={r.id} value={r.id}>
                    {customHardware?.some((c) => c.id === r.id) ? t('drawer.ownRunner', { name: hardwareName(r, lang) }) : hardwareName(r, lang)}
                  </option>
                ))}
              </select>
            </div>
            {numberRow('drawer-box-h', t('drawer.boxHeight'), boxH, setBoxH, t('drawer.boxHeightHint'), prompt('noHeight'))}
          </div>

          {/* The runner's rules: edited on the project's own runner; a catalogue runner gives none */}
          {runner && (
            <div className="border border-chrome-border rounded p-3 space-y-2" data-testid="drawer-rules">
              <h3 className="text-xs font-bold text-chrome-muted uppercase">{t('drawer.rules')}</h3>
              <p className="text-[11px] text-chrome-muted">
                {t('drawer.nominalLength')}: {runner.nominalLengthMm !== undefined ? mm(runner.nominalLengthMm) : t('drawer.notGivenShort')}
              </p>
              {own ? <BoxRulesFields item={own} /> : (
                <div className="space-y-1.5">
                  <p className="text-[11px] text-chrome-muted" data-testid="drawer-no-rules">{t('drawer.catalogueNoRules')}</p>
                  <button type="button" className={BTN} onClick={copyAsOwn}>{t('drawer.copyAsOwn')}</button>
                </div>
              )}
            </div>
          )}

          {/* Results */}
          <div className="border border-chrome-border rounded p-3 space-y-2">
            <h3 className="text-xs font-bold text-info uppercase mb-1">{t('drawer.box')}</h3>
            {!plan ? <p className="text-xs text-chrome-secondary" data-testid="drawer-opening-missing">{t('drawer.openingMissing')}</p> : (
              <>
                {row(t('drawer.boxWidth'), plan.width, runner && rules.sideDeductionMm !== undefined ? `${num(w!)} − 2 × ${num(rules.sideDeductionMm)}` : '', 'drawer-box-width')}
                {row(t('drawer.boxHeight'), plan.height, typedHeight === null && plan.maxHeight !== undefined && runner && rules.heightDeductionMm !== undefined ? `${num(h!)} − ${num(rules.heightDeductionMm)}` : '', 'drawer-box-height')}
                {row(t('drawer.boxLength'), plan.length, runner && runner.nominalLengthMm !== undefined ? `${num(runner.nominalLengthMm)} − ${num(rules.lengthDeductionMm ?? 0)}` : '', 'drawer-box-length')}
                {misfits.length + undetermined.length > 0 && (
                  <ul className="space-y-0.5 text-xs" data-testid="drawer-issues">
                    {/* what does not fit is critical; what the runner does not name is not known */}
                    {misfits.map((i, k) => <li key={k} className={STATE_CLASSES.critical.soft} data-kind={i.kind}>{issueText(i)}</li>)}
                    {undetermined.map((i, k) => <li key={`u${k}`} className={knownClass('open')} data-kind={i.kind}>{issueText(i)}</li>)}
                  </ul>
                )}
                {plan.fits && <p className={`text-xs ${STATE_CLASSES.ok.soft}`} data-testid="drawer-fits">{t('drawer.fits')}</p>}
                {plan.notGiven.length > 0 && (
                  <ul className="space-y-0.5 text-[11px] text-chrome-muted border-t border-chrome-border pt-1" data-testid="drawer-not-given">
                    {plan.notGiven.map((n) => <li key={n}>{t(`drawer.notGiven.${n}`, { wall: plan.wallMm })}</li>)}
                  </ul>
                )}
              </>
            )}
          </div>

          {/* What "create" builds */}
          <p className="text-[11px] text-chrome-muted">
            {t('func.drawerBuildNote', { wall: plan?.wallMm ?? '—', bottom: DRAWER_BOTTOM_MM, raise: plan?.bottomRaiseMm ?? 0 })}
          </p>

          {/* the selected drawer moved along its travel: what it hits (utils/drawerTravel) */}
          <DrawerTravelCheck />

        </div>

        <div className="p-3 border-t border-chrome-border flex justify-end gap-2">
          <button
            onClick={close}
            className="text-sm px-4 py-1.5 rounded bg-chrome-surface text-chrome-text hover:bg-chrome-hover"
          >
            {t('ui.close')}
          </button>
          <button
            onClick={createDrawer}
            disabled={!plan?.fits}
            className="text-sm px-4 py-1.5 rounded bg-action text-action-text hover:bg-action-hover disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {t('func.drawerCreate')}
          </button>
        </div>
      </div>
    </div>
  )
}
