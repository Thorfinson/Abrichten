import { useEffect, useMemo, useRef, useState } from 'react'
import { activeAssemblies } from '../../utils/activeParts'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { usePartLabels } from '../../hooks/usePartLabels'
import { partTitle } from '../../utils/partLabel'
import { exportFile } from '../../services/exportFile'
import { LEFT_OUT_REASONS, type NestingResult, type NestingGroup, type SheetGrain } from '../../utils/nesting'
import { Dialog, Button, FIELD_CLASS, LABEL_CLASS, CHECK_CLASS, segmentClass } from '../ui/Dialog'
import { useNumberField, type NumberField } from '../../hooks/useNumberField'
import { numberFieldValue } from '../../utils/units'
import { cuttingDims } from '../../utils/cuttingDims'
import { getMaterialById } from '../../data/materials'
import { ReleaseMark, useReleaseMark } from '../release/ReleaseMark'
import { nestingFileName, nestingLayout, nestingSheetSvg, sheetGroupNotes, unplacedNames as unplacedOf } from '../../utils/nestingDocument'

const SHEET_PRESETS = [
  { label: 'standard', w: 2800, h: 2070 },
  { label: 'euro',     w: 2440, h: 1220 },
  { label: 'small',   w: 1220, h: 610  }
]

const CUSTOM_SIZE_KEY = 'abrichten-nesting-custom-size'
/** Inputs settle for this long before the layout is recomputed */
const RECOMPUTE_DEBOUNCE_MS = 300

function efficiencyColor(pct: number): string {
  if (pct >= 0.8) return 'text-success'
  if (pct >= 0.6) return 'text-accent'
  return 'text-danger'
}

function efficiencyBar(pct: number): string {
  if (pct >= 0.8) return 'bg-success'
  if (pct >= 0.6) return 'bg-accent'
  return 'bg-danger'
}

export function NestingPanel() {
  const { t, i18n } = useTranslation()
  const project = useProjectStore((s) => s.project)
  const showNestingPanel = useUIStore((s) => s.showNestingPanel)
  const setShowNestingPanel = useUIStore((s) => s.setShowNestingPanel)

  // the fields as typed: an empty or zero sheet size, or an empty kerf, lays out nothing (never a silent 0)
  const sheetWField = useNumberField(2800)
  const sheetHField = useNumberField(2070)
  const kerfField = useNumberField(3)
  const sheetW = sheetWField.value ?? 0, sheetH = sheetHField.value ?? 0, kerf = kerfField.value ?? 0
  const fieldsOk = sheetW > 0 && sheetH > 0 && kerfField.value !== null && kerf >= 0
  const setSheetW = sheetWField.set, setSheetH = sheetHField.set
  const [allowRotation, setAllowRotation] = useState(false)
  // which sheet dimension carries the sheet's grain: the parts with a grain direction follow it
  const [sheetGrain, setSheetGrain] = useState<SheetGrain>('width')
  const [result, setResult] = useState<NestingResult | null>(null)
  const [pending, setPending] = useState(false)
  const [activeGroup, setActiveGroup] = useState(0)
  const [activeSheet, setActiveSheet] = useState(0)

  const allBoards = useMemo(() => activeAssemblies(project).flatMap((a) => a.boards), [project])
  // parts whose grain the structural check relies on keep it also with rotation allowed (utils/nesting sheetRect)
  const anyRequired = useMemo(() => allBoards.some((b) => cuttingDims(b, getMaterialById(b.materialId, project.customMaterials)).grainRequired), [allBoards, project.customMaterials])
  const labels = usePartLabels()
  // draft or released for cutting (decision 0080): on the screen and on the exported sheet
  const release = useReleaseMark(showNestingPanel)

  // Optimise on open (at once) and whenever an input or the project changes
  // (debounced, so typing a sheet size does not recompute on every key)
  const wasOpen = useRef(false)
  useEffect(() => {
    if (!showNestingPanel) { wasOpen.current = false; return }
    const delay = wasOpen.current ? RECOMPUTE_DEBOUNCE_MS : 0
    wasOpen.current = true
    setPending(true)
    const timer = setTimeout(() => {
      // the layout a script makes too (utils/nestingDocument), for the same sizes
      setResult(fieldsOk ? nestingLayout(project, { widthMm: sheetW, heightMm: sheetH, kerfMm: kerf, allowRotation, grain: sheetGrain }) : null)
      setPending(false)
    }, delay)
    return () => clearTimeout(timer)
  }, [showNestingPanel, allBoards, sheetW, sheetH, kerf, fieldsOk, allowRotation, sheetGrain, project])

  const isPreset = SHEET_PRESETS.some((p) => p.w === sheetW && p.h === sheetH)

  const handleSetCustom = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(CUSTOM_SIZE_KEY) ?? 'null')
      if (saved?.w && saved?.h) { setSheetW(saved.w); setSheetH(saved.h) }
    } catch { /* ignore */ }
  }

  /** A typed sheet size; a usable pair is remembered as the custom size */
  const handleSheetChange = (field: NumberField, e: { target: { value: string } }) => {
    field.onChange(e)
    const v = numberFieldValue(e.target.value)
    const w = field === sheetWField ? v : sheetWField.value, h = field === sheetHField ? v : sheetHField.value
    if (w && h && w > 0 && h > 0) {
      try { localStorage.setItem(CUSTOM_SIZE_KEY, JSON.stringify({ w, h })) } catch { /* ignore */ }
    }
  }

  if (!showNestingPanel) return null

  // A recomputed layout may have fewer groups or sheets: stay on the last one
  const groupIdx = result ? Math.min(activeGroup, Math.max(0, result.groups.length - 1)) : 0
  const group: NestingGroup | undefined = result?.groups[groupIdx]
  const sheetIdx = group ? Math.min(activeSheet, Math.max(0, group.sheets.length - 1)) : 0
  const currentSheet = group?.sheets[sheetIdx]
  // the parts of this group that fit on no sheet, by label: in the panel and written into the exported sheet
  const unplacedNames = (g: NestingGroup): string => unplacedOf(g, labels)
  // the sheet as a script writes it (utils/nestingDocument): its parts, what fits on no sheet, the release mark
  const svgContent = group && currentSheet ? nestingSheetSvg(group, sheetIdx, labels, t, release) : null

  const handleExportSvg = () => {
    if (!svgContent || !group) return
    void exportFile(svgContent, nestingFileName(project, group, sheetIdx, { t, release }), 'image/svg+xml')
  }

  return (
    <Dialog
      title={t('nesting.title')}
      titleId="nesting-panel-title"
      onClose={() => setShowNestingPanel(false)}
      className="h-[85vh] w-[1180px]"
      bodyClassName="flex flex-col"
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted" role="status">
          {pending ? t('dlg.computing') : result
            ? <>{t('cutting.total')}: <span className="font-mono text-chrome-text">{result.totalSheets}</span> {t('nesting.sheets')} · {t('nesting.efficiency')} <span className={`font-mono font-semibold ${efficiencyColor(result.overallEfficiency)}`}>{(result.overallEfficiency * 100).toFixed(1)} %</span></>
            : null}
        </span>
        <Button variant="primary" onClick={handleExportSvg} disabled={!svgContent}>{t('nesting.export')}</Button>
        <Button onClick={() => setShowNestingPanel(false)}>{t('ui.close')}</Button>
      </>}
    >
      <ReleaseMark mark={release} />
      {/* Settings */}
      <div className="flex shrink-0 flex-wrap items-end gap-4 border-b border-chrome-border px-4 py-3">
        <div>
          <span className={LABEL_CLASS}>{t('dlg.sheetPreset')}</span>
          <div className="flex gap-1">
            {SHEET_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                aria-pressed={sheetW === p.w && sheetH === p.h}
                onClick={() => { setSheetW(p.w); setSheetH(p.h) }}
                className={segmentClass(sheetW === p.w && sheetH === p.h)}
              >
                {t(`nesting.presets.${p.label}`)}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={!isPreset}
              onClick={handleSetCustom}
              className={segmentClass(!isPreset)}
              title={i18n.language === 'de' ? 'Zuletzt verwendete benutzerdefinierte Größe' : 'Last used custom size'}
            >
              {i18n.language === 'de' ? 'Eigen' : 'Custom'}
            </button>
          </div>
        </div>
        <label>
          <span className={LABEL_CLASS}>{t('nesting.sheetWidth')}</span>
          <input type="number" min={1} value={sheetWField.text} onChange={(e) => handleSheetChange(sheetWField, e)} aria-invalid={!(sheetW > 0) || undefined}
            className={`${FIELD_CLASS} w-24 text-right`} />
        </label>
        <label>
          <span className={LABEL_CLASS}>{t('nesting.sheetHeight')}</span>
          <input type="number" min={1} value={sheetHField.text} onChange={(e) => handleSheetChange(sheetHField, e)} aria-invalid={!(sheetH > 0) || undefined}
            className={`${FIELD_CLASS} w-24 text-right`} />
        </label>
        <label>
          <span className={LABEL_CLASS}>{t('nesting.sawKerf')}</span>
          <input type="number" min={0} value={kerfField.text} onChange={kerfField.onChange} aria-invalid={!fieldsOk && (kerfField.value === null || kerf < 0) || undefined}
            className={`${FIELD_CLASS} w-16 text-right`} />
        </label>
        <label className="flex cursor-pointer items-center gap-1.5 pb-1.5 text-xs text-chrome-secondary" title={t('nesting.allowRotationTitle')}>
          <input
            type="checkbox"
            checked={allowRotation}
            onChange={(e) => setAllowRotation(e.target.checked)}
            className={CHECK_CLASS}
          />
          {i18n.language === 'de' ? '90° Drehung erlauben' : 'Allow 90° rotation'}
        </label>
        <div title={t('nesting.sheetGrainTitle')}>
          {/* label and select side by side, so the options' words do not become part of the label */}
          <label htmlFor="nesting-sheet-grain" className={LABEL_CLASS}>{t('nesting.sheetGrain')}</label>
          <select id="nesting-sheet-grain" value={sheetGrain} onChange={(e) => setSheetGrain(e.target.value as SheetGrain)} className={FIELD_CLASS} disabled={allowRotation && !anyRequired}>
            <option value="width">{t('nesting.sheetGrainWidth')}</option>
            <option value="height">{t('nesting.sheetGrainHeight')}</option>
          </select>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Left nav: groups + sheets */}
        <nav aria-label={t('nesting.result')} className="w-60 shrink-0 overflow-y-auto border-r border-chrome-border p-3">
          {!result ? (
            <p className="text-xs italic text-chrome-hint">
              {allBoards.length === 0 ? t('nesting.noBoards') : !fieldsOk ? t('nesting.fieldEmpty') : t('dlg.computing')}
            </p>
          ) : result.groups.map((g, gi) => (
            <div key={gi} className="mb-3">
              <button
                type="button"
                aria-pressed={groupIdx === gi}
                onClick={() => { setActiveGroup(gi); setActiveSheet(0) }}
                className={`w-full rounded px-2 py-1.5 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-action ${groupIdx === gi ? 'bg-chrome-surface text-chrome-text' : 'text-chrome-secondary hover:bg-chrome-hover/50'}`}
              >
                <div className="truncate font-medium">
                  {g.materialName}
                  {!g.materialKnown && <span className="text-danger"> ⚠ {t('calc.unknownMaterial')}</span>}
                </div>
                <div className="flex items-center gap-1 text-chrome-muted">
                  <span>{g.thickness} mm · {g.sheets.length} {t(g.sheets.length === 1 ? 'nesting.sheet' : 'nesting.sheets')}{g.ownSize ? ` · ${g.sheetWidth} × ${g.sheetHeight}` : ''}{g.fromStock ? ` · ${t('origin.stock')}` : ''}</span>
                  <span className={`font-semibold ${efficiencyColor(g.efficiency)}`}>· {(g.efficiency * 100).toFixed(0)} %</span>
                </div>
                <div className="mt-1 h-1 overflow-hidden rounded-full bg-chrome-deep">
                  <div className={`h-full rounded-full ${efficiencyBar(g.efficiency)}`} style={{ width: `${Math.min(100, g.efficiency * 100)}%` }} />
                </div>
                {g.oneOff && <div className="mt-0.5" data-testid="nesting-one-off">{t('nesting.oneOff')}</div>}
                {(g.allowanceMm > 0 || g.trimMm > 0) && (
                  <div className="mt-0.5" data-testid="nesting-rough">{sheetGroupNotes({ ...g, oneOff: false }, t).join(' ')}</div>
                )}
                {g.unplacedCount > 0 && (
                  <div className="mt-0.5 text-danger" data-testid="nesting-unplaced">⚠ {t('dlg.unplaced', { count: g.unplacedCount })}: {unplacedNames(g)}</div>
                )}
              </button>
              {groupIdx === gi && g.sheets.map((sh, si) => (
                <button
                  key={si}
                  type="button"
                  aria-current={sheetIdx === si ? 'true' : undefined}
                  onClick={() => setActiveSheet(si)}
                  className={`w-full rounded px-3 py-0.5 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-action ${sheetIdx === si ? 'font-medium text-accent' : 'text-chrome-muted hover:text-chrome-text'}`}
                >
                  {t('nesting.sheet')} {si + 1} <span className="text-chrome-hint">({sh.placed.length} {t('cutting.pieces')})</span>
                </button>
              ))}
            </div>
          ))}
          {/* what is not laid out on sheets, and why (utils/nesting leftOut): never left out silently */}
          {result && LEFT_OUT_REASONS.map((reason) => {
            const parts = result.leftOut.filter((p) => p.reason === reason)
            if (parts.length === 0) return null
            return (
              <p key={reason} className="mb-2 text-[11px] text-chrome-muted" data-testid={`nesting-left-out-${reason}`}>
                {t(`nesting.leftOut.${reason}`, { count: parts.length })}: {parts.map((p) => partTitle(labels.get(p.boardId), p.name)).join(', ')}
              </p>
            )
          })}
        </nav>

        {/* Sheet preview: the SVG scales to the free space (labels with it) */}
        <div className="flex min-w-0 flex-1 flex-col bg-chrome-deep p-4">
          {group && currentSheet && (
            <p className="mb-2 shrink-0 text-center text-xs text-chrome-muted">
              <span className="text-chrome-text">{group.materialName}</span> · {group.thickness} mm · {t('nesting.sheet')} {sheetIdx + 1}/{group.sheets.length}
              {' · '}{currentSheet.width} × {currentSheet.height} mm
              {' · '}{t('nesting.waste')} <span className="text-danger">{group.wastePercent.toFixed(1)} %</span>
            </p>
          )}
          {svgContent ? (
            <div
              className="min-h-0 flex-1 [&>svg]:h-full [&>svg]:w-full"
              data-testid="nesting-preview"
              dangerouslySetInnerHTML={{ __html: svgContent }}
            />
          ) : (
            <p className="m-auto text-xs italic text-chrome-hint">
              {allBoards.length === 0 || result?.groups.length === 0 ? t('nesting.noBoards') : !fieldsOk ? t('nesting.fieldEmpty') : t('dlg.computing')}
            </p>
          )}
        </div>
      </div>
    </Dialog>
  )
}
