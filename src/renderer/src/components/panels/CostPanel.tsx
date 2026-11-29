import { useState } from 'react'
import { activeAssemblies } from '../../utils/activeParts'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { getMaterialById, materials } from '../../data/materials'
import { resolvePrice, type PriceSource } from '../../data/defaultPrices'
import { faceAreaSqm } from '../../utils/boardFace'
import { csvCell, escapeHtml } from '../../utils/textSafety'
import { cents, costCsvRows, costPrintParts, NO_PRICE, type CostLine, type CostMaterialRow, type CostTable, type CostTableText } from '../../utils/costExport'
import { printHtml } from '../../utils/printHtml'
import { getCsvDelimiter } from '../layout/SettingsDialog'
import { Dialog, Button, FIELD_CLASS, TH_CLASS, TD_CLASS, CHECK_CLASS, SECTION_LABEL_CLASS } from '../ui/Dialog'
import { groupByRole, roleKey, type RoleGroup } from '../../utils/boardRole'
import type { BoardRole } from '../../types/furniture'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { numberFieldValue } from '../../utils/units'
import { hardwareCostRows } from '../../utils/usage'
import { exportFile } from '../../services/exportFile'
import { isSawn } from '../../utils/cuttingDims'
import { partLabels, partTitle } from '../../utils/partLabel'

/** Format a number as currency, locale-aware */
function formatCurrency(value: number, lang: 'de' | 'en'): string {
  return value.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
}

/** Format area (m²) locale-aware */
function formatArea(value: number, lang: 'de' | 'en'): string {
  return value.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3
  })
}

type MatRow = CostMaterialRow

/** All rows as one group, or one group per part role (with `byRole`) */
const groupsOf = <T extends { role?: BoardRole }>(rows: T[], byRole: boolean): RoleGroup<T>[] =>
  byRole ? groupByRole(rows, (r) => r.role) : [{ role: undefined, items: rows }]
/** The sum of lines as shown: each line in whole cents (utils/costExport cents) */
const sumCost = (rows: { cost: number }[]): number => cents(rows.reduce((s, r) => s + cents(r.cost), 0))

/** Small tag telling a guide price ("Richtwert") from the project's own price */
function PriceTag({ source }: { source: PriceSource }) {
  const { t } = useTranslation()
  if (source === 'none') return null
  return source === 'default'
    ? <span className="ml-1.5 rounded bg-accent-dim/60 px-1 py-px text-[10px] font-medium text-accent-text" title={t('dlg.guidePriceTitle')}>{t('dlg.guidePrice')}</span>
    : <span className="ml-1.5 rounded bg-chrome-surface px-1 py-px text-[10px] font-medium text-chrome-secondary">{t('dlg.ownPrice')}</span>
}

/** Section row above a role's lines: its name and what its lines add up to */
function RoleHeaderRow({ label, total }: { label: string; total: string }) {
  return (
    <tr data-testid="role-group" className="bg-chrome-surface/60 text-chrome-text">
      <th colSpan={3} scope="rowgroup" className="border-b border-chrome-border px-2 py-1 text-left text-xs font-semibold">{label}</th>
      <td className="border-b border-chrome-border px-2 py-1 text-right font-mono text-xs font-semibold tabular-nums">{total}</td>
    </tr>
  )
}

export function CostPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const project = useProjectStore((s) => s.project)
  const setMaterialPrice = useProjectStore((s) => s.setMaterialPrice)
  const setLaborDetails = useProjectStore((s) => s.setLaborDetails)
  // prices and labour are project data of the design: read only in the assembly workspace
  const locked = useDesignLocked()
  const { readOnly } = useDesignHint()
  const showCostPanel = useUIStore((s) => s.showCostPanel)
  const setShowCostPanel = useUIStore((s) => s.setShowCostPanel)
  const [editingPrices, setEditingPrices] = useState(false)
  const [byRoleState, setByRole] = useState(false)

  if (!showCostPanel) return null

  const cur = t('cost.currency')
  // project price first, then the built-in guide value (data/defaultPrices)
  const priceOf = (id: string) => resolvePrice(id, project.materialPrices)
  const customMaterials = project.customMaterials ?? []
  const laborHours   = project.laborHours   ?? 0
  const laborRate    = project.laborRate     ?? 0
  const overheadPct  = project.overheadPct  ?? 0

  // ── By part role ─────────────────────────────────────────────────────────
  // Offered once a part has a role; then every row is per role as well
  const active = activeAssemblies(project)
  const rolesUsed = active.some((a) => a.boards.some((b) => b.role))
  const byRole = rolesUsed && byRoleState
  /** Map key per material / hardware item, per role too when grouped (roles contain no '|') */
  const keyOf = (role: BoardRole | undefined, id: string): string => (byRole ? `${role ?? ''}|${id}` : id)
  const roleLabel = (role: BoardRole | undefined): string => t(roleKey(role))

  // ── Material cost ────────────────────────────────────────────────────────
  // Maps, not objects keyed by id: ids come from project files.
  // Boards with an unknown material (older files) still count, under their raw id.
  const usageMap = new Map<string, MatRow>()
  for (const assembly of active) {
    for (const board of assembly.boards) {
      if (!isSawn(board)) continue   // an appliance or bought part is no sheet material (listed below as an item)
      const mat = getMaterialById(board.materialId, customMaterials)
      const areaSqm = faceAreaSqm(board)
      const role = byRole ? board.role : undefined
      const key = keyOf(role, board.materialId)
      const prev = usageMap.get(key) ?? {
        materialId: board.materialId,
        role,
        name: mat ? (lang === 'de' ? mat.name : mat.nameEn) : `${board.materialId} (${t('calc.unknownMaterial')})`,
        areaSqm: 0,
        cost: 0
      }
      usageMap.set(key, { ...prev, areaSqm: prev.areaSqm + areaSqm, cost: prev.cost + areaSqm * priceOf(board.materialId).price })
    }
  }
  // appliances and bought parts: items without a price, not in the total, and said so
  const labels = partLabels(project.assemblies)
  const items = active.flatMap((a) => a.boards.filter((b) => !isSawn(b)).map((b) => partTitle(labels.get(b.id), b.name)))
  const itemsNote = items.length ? t('cost.itemsNote', { count: items.length, parts: items.join(', ') }) : ''
  // every line in whole cents, so the headings and totals add up what is shown
  const matRows = [...usageMap.values()].map((r) => ({ ...r, cost: cents(r.cost) }))
  const usedMaterials = new Map(matRows.map((r) => [r.materialId, r.name]))
  const totalMaterialCost = sumCost(matRows)
  const usesGuidePrices = matRows.some((r) => priceOf(r.materialId).source === 'default')
  // no price at all (neither the project's nor a guide price): "no price", out of the total, and said so
  const noPrice = (materialId: string): boolean => priceOf(materialId).source === 'none'
  const unpriced = matRows.some((r) => noPrice(r.materialId))

  // Price editor: materials in use first, then the other project and built-in
  // materials (a project material overrides a built-in one with the same id)
  const allMaterials = [
    ...customMaterials.map((m) => ({ id: m.id, name: lang === 'de' ? m.name : m.nameEn })),
    ...materials.filter((m) => !customMaterials.some((c) => c.id === m.id)).map((m) => ({ id: m.id, name: lang === 'de' ? m.name : m.nameEn }))
  ]
  const priceEditorRows = [
    ...[...usedMaterials].map(([id, name]) => ({ id, name: allMaterials.find((m) => m.id === id)?.name ?? name })),
    ...allMaterials.filter((m) => !usedMaterials.has(m.id))
  ]

  // ── Hardware cost (counted under the role of the board it is attached to) ─
  // An unknown item (deleted, or an older file) stays in the list, marked missing (utils/usage.ts)
  const hwRows = hardwareCostRows(active, project.customHardware, { byRole, lang }).map((r) => ({ ...r, cost: cents(r.cost) }))
  const missingHw = hwRows.some((r) => r.missing)
  // a missing item says what is missing and on which parts, so it can be put back or replaced there
  const carriers = (hardwareId: string): string[] => active.flatMap((a) => a.boards.filter((b) => b.hardware?.some((h) => h.hardwareId === hardwareId)).map((b) => partTitle(labels.get(b.id), b.name)))
  const totalHardwareCost = sumCost(hwRows)
  const matGroups = groupsOf(matRows, byRole)
  const hwGroups = groupsOf(hwRows, byRole)
  // print and CSV: per role its material, then its hardware (one table, utils/costExport.ts)
  const lineGroups = groupsOf<CostLine & { role?: BoardRole }>([
    ...matRows.map((row) => { const p = priceOf(row.materialId); return { kind: 'material' as const, row, unitPrice: p.price, guide: p.source === 'default', noPrice: p.source === 'none', role: row.role } }),
    ...hwRows.map((row) => ({ kind: 'hardware' as const, row, role: row.role }))
  ], byRole)

  // ── Labor & overhead ─────────────────────────────────────────────────────
  const laborSubtotal = cents(laborHours * laborRate)
  const baseForOverhead = cents(totalMaterialCost + totalHardwareCost + laborSubtotal)
  const overheadAmount = cents(baseForOverhead * overheadPct)
  const grandTotal = cents(baseForOverhead + overheadAmount)

  const hasData = matRows.length > 0 || hwRows.length > 0
  const breakdown = [
    { label: t('cost.materialCost'), value: totalMaterialCost, show: matRows.length > 0 },
    { label: t('cost.hardwareCost'), value: totalHardwareCost, show: totalHardwareCost > 0 },
    { label: lang === 'de' ? 'Arbeit' : 'Labor', value: laborSubtotal, show: laborSubtotal > 0 },
    { label: `Overhead (${(overheadPct * 100).toFixed(0)} %)`, value: overheadAmount, show: overheadAmount > 0 }
  ].filter((r) => r.show)
  const money = (v: number) => `${cur}${formatCurrency(v, lang)}`

  // print and CSV: one table, the same cells and notes in both (utils/costExport.ts)
  const table: CostTable = {
    byRole,
    groups: lineGroups,
    extras: [
      ...(laborSubtotal > 0 ? [{ label: lang === 'de' ? 'Arbeit' : 'Labor', detail: `${laborHours}h × ${money(laborRate)}`, amount: laborSubtotal }] : []),
      ...(overheadAmount > 0 ? [{ label: 'Overhead', detail: `${(overheadPct * 100).toFixed(0)}%`, amount: overheadAmount }] : [])
    ],
    total: grandTotal,
    extraNotes: itemsNote ? [itemsNote] : []
  }
  const text: CostTableText = {
    money,
    area: (v) => `${formatArea(v, lang)} m²`,
    roleLabel,
    type: { material: 'Material', hardware: lang === 'de' ? 'Beschlag' : 'Hardware' },
    missing: t('cost.hardwareMissing'),
    guidePrice: t('dlg.guidePrice'),
    noPrice: t('cost.noPrice'),
    notes: { guide: t('dlg.guidePriceNote'), missing: t('cost.hardwareMissingNote'), noPrice: t('cost.materialNoPriceNote') },
    extrasHeading: lang === 'de' ? 'Arbeitskosten & Overhead' : 'Labor & Overhead'
  }

  const handlePrint = () => {
    const { body, notes } = costPrintParts(table, text)
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${escapeHtml(project.name)} - ${lang === 'de' ? 'Kosten' : 'Cost'}</title>
<style>body{font:12px sans-serif;margin:20px}h1{font-size:14px;margin-bottom:4px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left}
th{background:#f0f0f0}tr.g td{font-weight:bold;background:#f7f7f7}tfoot td{font-weight:bold;background:#e8f0fe}p{color:#666;font-size:10px}
@media print{@page{size:A4;margin:15mm}}</style></head>
<body><h1>${escapeHtml(project.name)} — ${lang === 'de' ? 'Kostenkalkulation' : 'Cost Summary'}</h1>
<table><thead><tr>
<th>${lang === 'de' ? 'Typ' : 'Type'}</th>
<th>${lang === 'de' ? 'Name' : 'Name'}</th>
<th>${lang === 'de' ? 'Menge' : 'Quantity'}</th>
<th>${lang === 'de' ? 'Kosten' : 'Cost'}</th>
</tr></thead><tbody>${body}</tbody>
<tfoot><tr><td colspan="3">${lang === 'de' ? 'Gesamt' : 'Total'}</td><td>${escapeHtml(money(grandTotal))}</td></tr></tfoot>
</table>${notes}</body></html>`
    printHtml(html)
  }

  const handleExportCsv = () => {
    const rows = costCsvRows(table, text, lang === 'de'
      ? { type: 'Typ', name: 'Name', qty: 'Menge', unit: 'Einheitspreis', total: 'Gesamt', role: t('role.label') }
      : { type: 'Type', name: 'Name', qty: 'Quantity', unit: 'Unit Price', total: 'Total', role: t('role.label') })
    const sep = getCsvDelimiter()
    const csv = rows.map((r) => r.map(csvCell).join(sep)).join('\n')
    const filename = `${project.name}_cost.csv`
    void exportFile(csv, filename, 'text/csv')
  }

  const num = `${TD_CLASS} text-right font-mono tabular-nums`
  const numInput = `${FIELD_CLASS} w-20 text-right`

  return (
    <Dialog
      title={t('cost.title')}
      titleId="cost-panel-title"
      onClose={() => setShowCostPanel(false)}
      className="w-[680px]"
      headerExtra={
        <Button variant="ghost" size="sm" aria-pressed={editingPrices} onClick={() => setEditingPrices((v) => !v)}>
          {editingPrices ? t('dlg.donePrices') : t('cost.editPrices')}
        </Button>
      }
      footer={<>
        <div className="mr-auto flex items-baseline gap-3">
          <span className="text-sm font-semibold text-chrome-secondary">{t('cost.totalCost')}</span>
          <span className="font-mono text-xl font-bold tabular-nums text-chrome-text" data-testid="cost-total">{money(grandTotal)}</span>
        </div>
        <Button onClick={handleExportCsv} disabled={!hasData}>{t('cutting.export')}</Button>
        <Button variant="primary" onClick={handlePrint} disabled={!hasData}>{lang === 'de' ? 'PDF drucken' : 'Print PDF'}</Button>
        <Button onClick={() => setShowCostPanel(false)}>{t('ui.close')}</Button>
      </>}
    >
      <div className="space-y-5">
        {/* Price editor */}
        {editingPrices && (
          <section className="rounded border border-chrome-border bg-chrome-deep/60 p-3">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h3 className={SECTION_LABEL_CLASS}>{t('cost.pricePerSqm')} ({cur})</h3>
              <span className="text-[11px] text-chrome-hint">
                <span className="text-accent">{t('dlg.guidePrice')}</span> · {t('dlg.priceEditorHint')}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5">
              {priceEditorRows.map((mat) => {
                const p = priceOf(mat.id)
                return (
                  <label key={mat.id} className="flex items-center gap-2">
                    <span className={`flex-1 truncate text-xs ${usedMaterials.has(mat.id) ? 'text-chrome-text' : 'text-chrome-muted'}`}>{mat.name}</span>
                    {/* guide values in accent, own prices tagged: the editor stays quiet for the common case */}
                    {p.source === 'project' && <span className="text-[10px] text-chrome-hint">{t('dlg.ownPrice')}</span>}
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      key={`${mat.id}:${p.price}:${p.source}`} /* remount so undo shows the restored value */
                      aria-label={`${t('cost.pricePerSqm')} ${mat.name}`}
                      defaultValue={p.price || ''}
                      placeholder="0"
                      onBlur={(e) => {
                        const v = numberFieldValue(e.target.value) ?? NaN
                        // only an actual change becomes an own price; tabbing past keeps the guide value
                        if (!isNaN(v) && v !== p.price) setMaterialPrice(mat.id, v)
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                      disabled={locked}
                      title={locked ? readOnly : p.source === 'default' ? t('dlg.guidePriceTitle') : undefined}
                      className={`${numInput} ${p.source === 'default' ? 'text-accent!' : ''}`}
                    />
                  </label>
                )
              })}
            </div>
          </section>
        )}

        {/* Material costs */}
        {matRows.length === 0 ? (
          <p className="text-xs italic text-chrome-hint">{t('cutting.noBoards')}</p>
        ) : (
          <section>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <h3 className={SECTION_LABEL_CLASS}>{t('cost.materialCost')}</h3>
              {rolesUsed && (
                <label className="flex cursor-pointer select-none items-center gap-1.5 text-xs text-chrome-secondary" title={t('role.groupTitle')}>
                  <input type="checkbox" checked={byRole} onChange={(e) => setByRole(e.target.checked)} className={CHECK_CLASS} />
                  {t('role.groupBy')}
                </label>
              )}
            </div>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th className={TH_CLASS}>{t('board.material')}</th>
                  <th className={`${TH_CLASS} text-right`}>{t('cost.area')} (m²)</th>
                  <th className={`${TH_CLASS} text-right`}>{t('cost.pricePerSqm')}</th>
                  <th className={`${TH_CLASS} text-right`}>{t('cost.total')}</th>
                </tr>
              </thead>
              {matGroups.map((g) => (
                <tbody key={g.role ?? 'none'}>
                  {byRole && <RoleHeaderRow label={roleLabel(g.role)} total={money(sumCost(g.items))} />}
                  {g.items.map((v) => {
                    const p = priceOf(v.materialId)
                    const none = noPrice(v.materialId)
                    return (
                      <tr key={v.materialId} className="hover:bg-chrome-surface/40" data-testid={none ? 'cost-no-price' : undefined}>
                        <td className={TD_CLASS}>{v.name}</td>
                        <td className={num}>{formatArea(v.areaSqm, lang)}</td>
                        <td className={`${TD_CLASS} text-right`}>
                          {/* an own price of 0 is the user's choice and shown; only a missing one reads "no price" */}
                          {!none
                            ? <><span className="font-mono tabular-nums">{money(p.price)}</span><PriceTag source={p.source} /></>
                            : <span className="italic text-danger-text" title={t('cost.noPriceFix')}>{t('cost.noPrice')}</span>}
                        </td>
                        <td className={`${num} font-medium`}>{none ? NO_PRICE : money(v.cost)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              ))}
              <tfoot>
                <tr className="font-semibold">
                  <td className="px-2 py-1.5" colSpan={3}>{t('cost.materialCost')}</td>
                  <td className="px-2 py-1.5 text-right font-mono tabular-nums">{money(totalMaterialCost)}</td>
                </tr>
              </tfoot>
            </table>
            {usesGuidePrices && (
              <p className="mt-1.5 text-[11px] text-chrome-muted">{t('dlg.guidePriceNote')}</p>
            )}
            {unpriced && (
              <p className="mt-1.5 text-[11px] text-danger-text" data-testid="cost-no-price-note">{t('cost.materialNoPriceNote')}</p>
            )}
            {itemsNote && <p className="mt-1.5 text-[11px] text-accent-text" data-testid="cost-items-note">{itemsNote}</p>}
          </section>
        )}

        {/* Hardware costs */}
        {hwRows.length > 0 && (
          <section>
            <h3 className={`${SECTION_LABEL_CLASS} mb-1.5`}>{t('cost.hardwareCost')}</h3>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th className={TH_CLASS}>{t('hardware.name')}</th>
                  <th className={`${TH_CLASS} text-right`}>{t('cost.quantity')}</th>
                  <th className={`${TH_CLASS} text-right`}>{t('hardware.unitPrice')}</th>
                  <th className={`${TH_CLASS} text-right`}>{t('cost.total')}</th>
                </tr>
              </thead>
              {hwGroups.map((g) => (
                <tbody key={g.role ?? 'none'}>
                  {byRole && <RoleHeaderRow label={roleLabel(g.role)} total={money(sumCost(g.items))} />}
                  {g.items.map((v) => (
                    <tr key={v.hardwareId} className="hover:bg-chrome-surface/40" data-testid={v.missing ? 'cost-hw-missing' : undefined}>
                      <td className={TD_CLASS}>
                        {v.name}
                        {v.missing && <span className="ml-1.5 rounded bg-danger-dim/60 px-1 py-px text-[10px] font-medium text-danger-text" title={t('cost.hardwareMissingTitle')}>{t('cost.hardwareMissing')}</span>}
                        {v.missing && (() => {
                          const parts = carriers(v.hardwareId)
                          return (
                            <div className="mt-0.5 whitespace-normal text-[11px] text-danger-text" data-testid="cost-hw-missing-what">
                              {t('cost.hardwareMissingWhat', { id: v.hardwareId, count: parts.length, parts: parts.join(', ') })} {t('cost.hardwareMissingFix')}
                            </div>
                          )
                        })()}
                      </td>
                      <td className={num}>{v.qty}</td>
                      <td className={num}>{v.missing ? NO_PRICE : money(v.unitPrice)}</td>
                      <td className={`${num} font-medium`}>{v.missing ? NO_PRICE : money(v.cost)}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
              <tfoot>
                <tr className="font-semibold">
                  <td className="px-2 py-1.5" colSpan={3}>{t('cost.hardwareCost')}</td>
                  <td className="px-2 py-1.5 text-right font-mono tabular-nums">{money(totalHardwareCost)}</td>
                </tr>
              </tfoot>
            </table>
            {missingHw && (
              <p className="mt-1.5 text-[11px] text-danger-text" data-testid="cost-hw-missing-note">{t('cost.hardwareMissingNote')}</p>
            )}
          </section>
        )}

        {/* Labor & overhead */}
        <section>
          <h3 className={`${SECTION_LABEL_CLASS} mb-2`}>
            {lang === 'de' ? 'Arbeitskosten & Overhead' : 'Labor & Overhead'}
          </h3>
          <div className="grid grid-cols-3 gap-x-5 gap-y-2 text-xs">
            <label className="flex items-center gap-2">
              <span className="flex-1 text-chrome-secondary">{lang === 'de' ? 'Arbeitsstunden' : 'Labor hours'}</span>
              <input
                type="number"
                min="0"
                step="0.5"
                value={laborHours}
                onChange={(e) => setLaborDetails(numberFieldValue(e.target.value) ?? 0, laborRate, overheadPct)}
                disabled={locked}
                title={locked ? readOnly : undefined}
                className={`${FIELD_CLASS} w-16 text-right`}
              />
              <span className="text-chrome-hint">h</span>
            </label>
            <label className="flex items-center gap-2">
              <span className="flex-1 text-chrome-secondary">{lang === 'de' ? 'Stundensatz' : 'Hourly rate'}</span>
              <input
                type="number"
                min="0"
                step="1"
                value={laborRate}
                onChange={(e) => setLaborDetails(laborHours, numberFieldValue(e.target.value) ?? 0, overheadPct)}
                disabled={locked}
                title={locked ? readOnly : undefined}
                className={`${FIELD_CLASS} w-16 text-right`}
              />
              <span className="text-chrome-hint">{cur}/h</span>
            </label>
            <label className="flex items-center gap-2">
              <span className="flex-1 text-chrome-secondary">{lang === 'de' ? 'Aufschlag' : 'Markup'}</span>
              <input
                type="number"
                min="0"
                max="100"
                step="1"
                value={Math.round(overheadPct * 10000) / 100}   // as typed: 12.5 % stays 12.5
                onChange={(e) => setLaborDetails(laborHours, laborRate, (numberFieldValue(e.target.value) ?? 0) / 100)}
                disabled={locked}
                title={locked ? readOnly : undefined}
                className={`${FIELD_CLASS} w-16 text-right`}
              />
              <span className="text-chrome-hint">%</span>
            </label>
          </div>
        </section>

        {/* Breakdown — only when the total is made of more than the material */}
        {breakdown.length > 1 && (
          <section className="rounded border border-chrome-border bg-chrome-deep/60 px-3 py-2 text-xs">
            {breakdown.map((r) => (
              <div key={r.label} className="flex justify-between py-0.5 text-chrome-secondary">
                <span>{r.label}</span>
                <span className="font-mono tabular-nums text-chrome-text">{money(r.value)}</span>
              </div>
            ))}
          </section>
        )}
      </div>
    </Dialog>
  )
}
