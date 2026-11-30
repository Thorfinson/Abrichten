import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { dockedOutput, useUIStore, type OutputFlag, type UIState } from '../../store/useUIStore'
import { useProjectStore } from '../../store/useProjectStore'
import { keyCombo } from '../../utils/shortcutKeys'
import { STATE_CLASSES, STATE_RANK, type UiState } from '../../utils/stateColors'
import { ATTENTION, SEVERITY_STATE, type Finding, type FindingKind, type CrossCheckFinding } from '../../utils/findings'
import { releaseCardState } from './releaseCard'
import { dxfDocument, dxfFileName } from '../../utils/dxfDocument'
import { currentRowSettings } from '../../utils/drillingRows'
import { exportFile } from '../../services/exportFile'
import { useReleaseMark } from '../release/ReleaseMark'
import { useFindings } from '../findings/useFindings'
import { readCrossChecks } from '../findings/crossCheckSource'
import { useFileChecks } from '../onboarding/FileChecksDialog'
import { openFindingDetail, showFindingPart } from '../findings/findingJump'
import { Icon, type IconName } from '../layout/Icon'

/*
 * The manufacturing workspace (decision 0182): a third way to work on the same model, beside design and assembly. It
 * gathers what the workshop gets — the outputs, the DXF exported at once — with the release gate and the cross-checks
 * of the outputs, and the findings that concern the workshop. Like the assembly workspace it reads the design and
 * changes nothing of it (store/designLock.ts); releasing waits for the design workspace (decision 0081). A cyan band
 * under the toolbar, the column on the left. The column is the index of the outputs: the one it opens docks in the main
 * area beside the model (OutputDock, OutputFrame, decision 0328), one at a time, and is marked in the column.
 */

const on = (s: Pick<UIState, 'workspace'>): boolean => s.workspace === 'manufacturing'

/** The kinds of findings the workshop acts on */
const WORKSHOP_KINDS: readonly FindingKind[] = ['collision', 'drilling', 'machining', 'cutout', 'glue', 'keyDimension', 'installation', 'release', 'crossCheck']
/** How many of them the column lists; the rest are in the list of findings */
const SHOWN = 8

/** Cyan band under the toolbar: the manufacturing workspace is on, the release state with the way to the release gate
 *  (an output docked below it has no band of its own, decision 0329), the design read only, how to leave */
export function ManufacturingBand() {
  const { t } = useTranslation()
  const shown = useUIStore(on)
  const setWorkspace = useUIStore((s) => s.setWorkspace)
  // the model coloured by role (decision 0208): a view of the 3D model, also in the command palette
  const colorByRole = useUIStore((s) => s.colorByRole)
  const toggleColorByRole = useUIStore((s) => s.toggleColorByRole)
  const mark = useReleaseMark(shown)
  const openRelease = useUIStore((s) => s.setShowReleasePanel)
  if (!shown) return null
  return (
    <div className="h-8 shrink-0 flex items-center gap-3 px-3 bg-ws-manufacturing text-ws-manufacturing-text text-xs select-none" role="status" data-testid="manufacturing-band">
      <strong className="font-semibold">{t('manufacturing.title')}</strong>
      <span className="truncate font-medium" data-testid="manufacturing-release" data-state={mark.state}>{mark.title}</span>
      {/* the way to the release gate, in the words every output's own band uses */}
      <button type="button" onClick={() => openRelease(true)} data-testid="manufacturing-band-release"
        className="shrink-0 rounded px-1 font-medium underline underline-offset-2 outline-none hover:bg-ws-manufacturing-text/10 focus-visible:ring-2 focus-visible:ring-ws-manufacturing-text">
        {mark.state === 'released' ? t('release.manage') : t('release.toGate')}
      </button>
      <span className="ml-auto opacity-80 hidden md:inline">{t('manufacturing.readOnly', { key: keyCombo('1', ['cmd']) })}</span>
      <label className="flex items-center gap-1 cursor-pointer" title={t('manufacturing.colorByRoleHint')}>
        <input type="checkbox" checked={colorByRole} onChange={toggleColorByRole} data-testid="manufacturing-color-by-role" />
        {t('manufacturing.colorByRole')}
      </label>
      <button type="button" onClick={() => setWorkspace('design')}
        className="h-6 px-2.5 rounded border border-ws-manufacturing-text/60 font-semibold hover:bg-ws-manufacturing-text/10">
        {t('workspace.leave')}
      </button>
    </div>
  )
}

/** The cross-checks of the outputs, worked out a moment after the workspace opens or the model changes */
function useCrossChecks(active: boolean): { list: CrossCheckFinding[] | null; pending: boolean } {
  const { t, i18n } = useTranslation()
  const lang = i18n.language === 'en' ? 'en' : 'de'
  const project = useProjectStore((s) => s.project)
  const [result, setResult] = useState<{ project: unknown; list: CrossCheckFinding[] } | null>(null)
  useEffect(() => {
    if (!active) return
    const timer = setTimeout(() => setResult({ project, list: readCrossChecks(project, (k, v) => t(k, v ?? {}), lang) }), 300)
    return () => clearTimeout(timer)
  }, [active, project, t, lang])
  return { list: result?.list ?? null, pending: !result || result.project !== project }
}

/** An output of the column: `flag` is its panel's show-flag (the DXF has none: it is exported at once) */
interface Output { id: string; icon: IconName; open: () => void; flag?: OutputFlag; kinds?: FindingKind[] }

/** Left column of the manufacturing workspace: the release, the outputs, the cross-checks, the workshop's findings */
export function ManufacturingColumn() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language === 'en' ? 'en' : 'de'
  const shown = useUIStore(on)
  const ui = useUIStore.getState
  const project = useProjectStore((s) => s.project)
  const mark = useReleaseMark(shown)
  const findings = useFindings()
  const cross = useCrossChecks(shown)
  // the output docked in the main area: marked in the column, which is its index (decision 0328)
  const docked = useUIStore(dockedOutput)
  const [exported, setExported] = useState<string | null>(null)
  const workshop = useMemo(() => (findings?.findings ?? []).filter((f) => WORKSHOP_KINDS.includes(f.kind) && ATTENTION.includes(f.severity)), [findings])
  if (!shown) return null

  const of = (kinds: FindingKind[] | undefined): Finding[] => (kinds ? workshop.filter((f) => kinds.includes(f.kind)) : [])
  /** The state of the worst of them: the colour of an output's dot */
  const worst = (list: Finding[]): UiState => list.map((f) => SEVERITY_STATE[f.severity]).reduce((a, b) => (STATE_RANK[b] < STATE_RANK[a] ? b : a))
  const exportDxf = (): void => {
    // the same builder and settings as the cut list's "Export DXF" (utils/dxfDocument): the same bytes
    const file = dxfFileName(project, 'cutList', { t, release: mark })
    void exportFile(dxfDocument(project, { t, lang, release: mark, rows: currentRowSettings() }), file, 'application/dxf')
      .then((done) => { if (done) setExported(file) })
  }
  const outputs: Output[] = [
    { id: 'cutList', icon: 'table', flag: 'showCuttingList', open: () => ui().setShowCuttingList(true), kinds: ['cutout', 'machining', 'glue'] },
    { id: 'nesting', icon: 'nesting', flag: 'showNestingPanel', open: () => ui().setShowNestingPanel(true) },
    { id: 'drilling', icon: 'boring', flag: 'showBoringPanel', open: () => ui().setShowBoringPanel(true), kinds: ['drilling'] },
    { id: 'drawings', icon: 'drawings', flag: 'showShopDrawingsPanel', open: () => ui().setShowShopDrawingsPanel(true), kinds: ['keyDimension'] },
    { id: 'dxf', icon: 'drawings', open: exportDxf },
    { id: 'order', icon: 'cost', flag: 'showOrderListPanel', open: () => ui().setShowOrderListPanel(true) },
    { id: 'binder', icon: 'table', flag: 'showBinderPanel', open: () => ui().setShowBinderPanel(true) },
    { id: 'planSet', icon: 'drawings', flag: 'showPlanSetPanel', open: () => ui().setShowPlanSetPanel(true) },
    { id: 'keyDims', icon: 'tolerance', flag: 'showKeyDimensionsPanel', open: () => ui().setShowKeyDimensionsPanel(true), kinds: ['keyDimension'] }
  ]
  // the release card: neutral for a draft never released, the warning state when a release no longer holds, the
  // released state while it does (decision 0329)
  const relState = releaseCardState(mark.state)
  const rel = relState ? STATE_CLASSES[relState] : null
  const crossCounts = cross.list ? { ok: cross.list.filter((c) => c.state === 'ok').length, differs: cross.list.filter((c) => c.state === 'differs').length, unknown: cross.list.filter((c) => c.state === 'unknown').length } : null
  const row = (f: Finding) => {
    const c = STATE_CLASSES[SEVERITY_STATE[f.severity]]
    return (
      <li key={f.key} className="flex items-start gap-1.5" data-testid="manufacturing-finding" data-kind={f.kind} data-severity={f.severity}>
        <span aria-hidden="true" className={`mt-1 w-1.5 h-1.5 rounded-full shrink-0 ${c.dot}`} />
        <button type="button" className="flex-1 min-w-0 text-left text-chrome-secondary hover:text-chrome-text break-words" onClick={() => showFindingPart(f)}>{f.text}</button>
        <button type="button" className="shrink-0 text-chrome-muted hover:text-chrome-text" onClick={() => openFindingDetail(f)} title={t(`findings.detail.${f.detail.view}`)}>{t('findings.toDetail')}</button>
      </li>
    )
  }

  return (
    <aside aria-label={t('manufacturing.title')} data-testid="manufacturing-column"
      className="w-72 shrink-0 bg-chrome-bg text-chrome-text border-r border-chrome-border flex flex-col min-h-0 overflow-y-auto text-[11px]"
      onPointerDown={(e) => e.stopPropagation()}>
      {/* The release gate: the state every output carries */}
      <section className={`m-2 rounded border p-2 ${rel ? rel.border : 'border-chrome-border'}`} data-testid="manufacturing-release-card" data-state={mark.state} data-look={relState ?? 'neutral'}>
        <h3 className="section-label text-chrome-hint mb-1">{t('manufacturing.release')}</h3>
        <p className={`font-medium ${rel ? rel.soft : 'text-chrome-text'}`} data-testid="manufacturing-release-title">{mark.title}</p>
        {mark.changes.length > 0 && <p className="mt-1 text-chrome-secondary" data-testid="manufacturing-release-changes">{t('release.changedSince', { list: mark.changes.join('; ') })}</p>}
        <p className="mt-1 text-meta text-chrome-hint">{t('manufacturing.releaseHere', { key: keyCombo('1', ['cmd']) })}</p>
        <button type="button" onClick={() => ui().setShowReleasePanel(true)} className="mt-1.5 rounded px-2 py-0.5 bg-chrome-surface hover:bg-chrome-hover text-meta" data-testid="manufacturing-open-release">
          {t('manufacturing.openRelease')}
        </button>
      </section>

      {/* The outputs: the column is their index. The one opened docks beside the model and is marked here */}
      <section className="px-2">
        <h3 className="px-1 section-label text-chrome-hint mb-1">{t('manufacturing.outputs')}</h3>
        <ul className="space-y-0.5">
          {outputs.map((o) => {
            const mine = of(o.kinds)
            const n = mine.length
            const current = !!o.flag && o.flag === docked
            return (
              <li key={o.id}>
                <button type="button" onClick={o.open} data-testid={`manufacturing-out-${o.id}`} title={t(`manufacturing.out.${o.id}Desc`)}
                  aria-current={current ? 'true' : undefined}
                  className={`w-full flex items-center gap-2 px-1.5 py-1 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-action ${current ? 'bg-chrome-surface shadow-[inset_2px_0_0_var(--color-ws-manufacturing)]' : 'hover:bg-chrome-surface'}`}>
                  <Icon name={o.icon} className={`w-3.5 h-3.5 shrink-0 ${current ? 'text-chrome-text' : 'text-chrome-muted'}`} />
                  <span className="flex-1 min-w-0">
                    <span className="block truncate">{t(`manufacturing.out.${o.id}`)}{o.id === 'dxf' ? ` – ${t('manufacturing.export')}` : ''}</span>
                    <span className="block truncate text-meta text-chrome-hint">{t(`manufacturing.out.${o.id}Desc`)}</span>
                  </span>
                  {/* how many findings concern it: a number with the dot of the worst of them, quiet; the words on hover */}
                  {n > 0 && (
                    <span className="flex shrink-0 items-center gap-1 font-mono text-meta tabular-nums text-chrome-muted" title={t('manufacturing.notes', { count: n })}
                      data-testid="manufacturing-out-count" data-state={worst(mine)}>
                      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${STATE_CLASSES[worst(mine)].dot}`} />
                      <span aria-hidden="true">{n}</span>
                      <span className="sr-only">{t('manufacturing.notes', { count: n })}</span>
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
        {exported && <p className="px-1 mt-1 text-meta text-chrome-muted" data-testid="manufacturing-exported">{t('manufacturing.exported', { file: exported })}</p>}
      </section>

      {/* The cross-checks of the outputs (utils/outputCrossCheck): how many agree, differ, are not known; all of them in the file checks */}
      <section className="px-3 mt-3" data-testid="manufacturing-cross">
        <h3 className="section-label text-chrome-hint mb-1">{t('manufacturing.crossChecks')}</h3>
        {cross.pending || !crossCounts ? <p className="text-chrome-hint">{t('manufacturing.crossPending')}</p>
          : <p className={crossCounts.differs ? STATE_CLASSES.critical.soft : crossCounts.unknown ? STATE_CLASSES.unknown.soft : 'text-chrome-secondary'} data-testid="manufacturing-cross-summary"
            data-differs={crossCounts.differs} data-unknown={crossCounts.unknown}>{t('manufacturing.crossSummary', crossCounts)}</p>}
        <button type="button" onClick={() => useFileChecks.getState().show('cross')} className="mt-1.5 rounded px-2 py-0.5 bg-chrome-surface hover:bg-chrome-hover text-meta" data-testid="manufacturing-cross-open">
          {t('fileChecks.crossTab')}
        </button>
      </section>

      {/* The findings the workshop acts on, worst first */}
      <section className="px-3 mt-3 mb-3">
        <h3 className="section-label text-chrome-hint mb-1">{t('manufacturing.findings')}</h3>
        {!findings ? <p className="text-chrome-hint">{t('findings.hudPending')}</p>
          : workshop.length === 0 ? <p className="text-chrome-hint">{t('manufacturing.findingsNone')}</p>
          : <ul className="space-y-1">{workshop.slice(0, SHOWN).map(row)}</ul>}
        {workshop.length > SHOWN && <p className="mt-1 text-chrome-hint">{t('manufacturing.more', { count: workshop.length - SHOWN })}</p>}
        <button type="button" onClick={() => ui().setShowFindingsPanel(true)} className="mt-1.5 rounded px-2 py-0.5 bg-chrome-surface hover:bg-chrome-hover text-meta">
          {t('manufacturing.allFindings')}
        </button>
      </section>
    </aside>
  )
}
