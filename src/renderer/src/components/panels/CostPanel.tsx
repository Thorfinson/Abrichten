import { useState } from 'react'
import { activeAssemblies } from '../../utils/activeParts'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { getMaterialById, materials } from '../../data/materials'
import { resolvePrice, type PriceSource } from '../../data/defaultPrices'
import { faceAreaSqm } from '../../utils/boardFace'
import { csvCell, escapeHtml } from '../../utils/textSafety'
import { cents, costComplete, costCsvRows, costGaps, costPrintParts, NO_PRICE, type CostGaps, type CostLine, type CostMaterialRow, type CostTable, type CostTableText } from '../../utils/costExport'
import { printHtml } from '../../utils/printHtml'
import { getCsvDelimiter } from '../layout/SettingsDialog'
import { Dialog, Button, FIELD_CLASS, TH_CLASS, TD_CLASS, CHECK_CLASS, SECTION_LABEL_CLASS } from '../ui/Dialog'
import { groupByRole, roleKey, type RoleGroup } from '../../utils/boardRole'
import type { BoardRole } from '../../types/furniture'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { formatMoney, formatPlain, numberFieldValue } from '../../utils/units'
import { STATE_CLASSES, STATE_COLORS, knownClass } from '../../utils/stateColors'
import { hardwareCostRows } from '../../utils/usage'
import { exportFile } from '../../services/exportFile'
import { isSawn } from '../../utils/cuttingDims'
import { supplyUnits, unitName } from '../../utils/supplyUnits'
import { partLabelsIn, partTitle } from '../../utils/partLabel'
import { localName } from '../../utils/localName'
import { hardwareById } from '../../data/hardware'
import { OutputLanguageSwitch } from '../manufacturing/OutputLanguageSwitch'
import { useOutputWords } from '../manufacturing/outputWords'
import { listTextsHtml, listTextsLines, listTitle } from '../../utils/cutListDocument'
import { printTextsOf } from '../../utils/textMarks'

/** Format area (m²) locale-aware */
function formatArea(value: number, lang: 'de' | 'en'): string {
  return formatPlain(value, lang, { digits: 3, minDigits: 3 })
}

type MatRow = CostMaterialRow

/** All rows as one group, or one group per part role (with `byRole`) */
const groupsOf = <T extends { role?: BoardRole }>(rows: T[], byRole: boolean): RoleGroup<T>[] =>
  byRole ? groupByRole(rows, (r) => r.role) : [{ role: undefined, items: rows }]
/** The sum of lines as shown: each line in whole cents (utils/costExport cents) */
const sumCost = (rows: { cost: number }[]): number => cents(rows.reduce((s, r) => s + cents(r.cost), 0))

type Words = (key: string, o?: Record<string, unknown>) => string

/** Small tag telling a guide price ("Richtwert") from the project's own price, in the list's words */
function PriceTag({ source, t }: { source: PriceSource; t: Words }) {
  if (source === 'none') return null
  // a guide price is an estimate: the colour of "with care" (decision 0218), not the craft accent
  return source === 'default'
    ? <span className={`ml-1.5 rounded px-1 py-px text-[11px] font-medium ${STATE_CLASSES.warning.bg} ${knownClass('estimated')}`} title={t('dlg.guidePriceTitle')}>{t('dlg.guidePrice')}</span>
    : <span className="ml-1.5 rounded bg-chrome-surface px-1 py-px text-[11px] font-medium text-chrome-secondary">{t('dlg.ownPrice')}</span>
}

/** "Kein Preis" in a price cell, in the colour of what is not known: the line adds nothing to the total */
function NoPrice({ title, t }: { title: string; t: Words }) {
  return <span className={`italic ${STATE_CLASSES.unknown.soft}`} title={title}>{t('cost.noPrice')}</span>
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

/**
 * The cost list: material, hardware, labour and overhead, with its print and CSV. The list — its tables, sums and notes
 * — is in the outputs' language (outputWords, spec 13), each name as the print says it; the price editor and the
 * labour fields around it in the window's.
 */
export function CostPanel() {
  const { t, i18n } = useTranslation()
  const windowLang = i18n.language as 'de' | 'en'
  const { lang, t: ot } = useOutputWords()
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
  // the list's names as its print says them, in its language (with their tag, or "†"): counted for its head line
  const tx = printTextsOf(project, lang)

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
  const roleLabel = (role: BoardRole | undefined): string => ot(roleKey(role))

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
        name: mat ? tx.printPair(mat) : `${board.materialId} (${ot('calc.unknownMaterial')})`,
        areaSqm: 0,
        cost: 0
      }
      usageMap.set(key, { ...prev, areaSqm: prev.areaSqm + areaSqm, cost: prev.cost + areaSqm * priceOf(board.materialId).price })
    }
  }
  // appliances and bought parts: items without a price, not in the total, and said so; one drawn as several plates once
  const labels = partLabelsIn(project.assemblies, tx)
  const items = supplyUnits(active.flatMap((a) => a.boards), customMaterials, project.materialStock).filter((u) => u.supply.kind === 'ready')
    .map((u) => partTitle(labels.get(u.board.id), unitName(u, (b) => tx('board', b, 'name'))))
  const itemsNote = items.length ? ot('cost.itemsNote', { count: items.length, parts: items.join(', ') }) : ''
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
    ...customMaterials.map((m) => ({ id: m.id, name: localName(m, windowLang) })),
    ...materials.filter((m) => !customMaterials.some((c) => c.id === m.id)).map((m) => ({ id: m.id, name: localName(m, windowLang) }))
  ]
  const priceEditorRows = [
    ...[...usedMaterials].map(([id, name]) => ({ id, name: allMaterials.find((m) => m.id === id)?.name ?? name })),
    ...allMaterials.filter((m) => !usedMaterials.has(m.id))
  ]

  // ── Hardware cost (counted under the role of the board it is attached to) ─
  // An unknown item (deleted, or an older file) stays in the list, marked missing (utils/usage.ts)
  // a fitting by its two names, as the print says it
  const hwRows = hardwareCostRows(active, project.customHardware, { byRole, lang }).map((r) => {
    const item = hardwareById(r.hardwareId, project.customHardware)
    return { ...r, ...(item ? { name: tx.printPair(item) } : {}), cost: cents(r.cost) }
  })
  const missingHw = hwRows.some((r) => r.missing)
  // a hardware item without a price (none given, or missing): "no price", out of the total, and said so
  const hwUnpriced = hwRows.some((r) => r.noPrice)
  // a missing item says what is missing and on which parts, so it can be put back or replaced there
  const carriers = (hardwareId: string): string[] => active.flatMap((a) => a.boards.filter((b) => b.hardware?.some((h) => h.hardwareId === hardwareId)).map((b) => partTitle(labels.get(b.id), tx('board', b, 'name'))))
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
  const pct = (v: number): string => `${formatPlain(v * 100, lang, { digits: 2 })} %`
  const breakdown = [
    { label: ot('cost.materialCost'), value: totalMaterialCost, show: matRows.length > 0, incomplete: unpriced },
    { label: ot('cost.hardwareCost'), value: totalHardwareCost, show: totalHardwareCost > 0 || hwUnpriced, incomplete: hwUnpriced },
    { label: ot('cost.labor'), value: laborSubtotal, show: laborSubtotal > 0 },
    { label: `${ot('cost.overhead')} (${pct(overheadPct)})`, value: overheadAmount, show: overheadAmount > 0 }
  ].filter((r) => r.show)
  const money = (v: number) => formatMoney(v, lang)
  /** A subtotal: "mind. …" when one of its lines has no price */
  const sumText = (v: number, incomplete: boolean): string => (incomplete ? ot('cost.totalAtLeast', { amount: money(v) }) : money(v))

  // print and CSV: one table, the same cells and notes in both (utils/costExport.ts)
  const table: CostTable = {
    byRole,
    groups: lineGroups,
    extras: [
      ...(laborSubtotal > 0 ? [{ label: ot('cost.labor'), detail: `${formatPlain(laborHours, lang, { digits: 2 })} h × ${money(laborRate)}`, amount: laborSubtotal }] : []),
      ...(overheadAmount > 0 ? [{ label: ot('cost.overhead'), detail: pct(overheadPct), amount: overheadAmount }] : [])
    ],
    total: grandTotal,
    extraNotes: itemsNote ? [itemsNote] : []
  }
  // what has no price: named in the notes, counted in the total (decision 0272)
  const gaps = costGaps(table)
  const complete = costComplete(gaps)
  const gapWords = (g: CostGaps): string => [
    ...(g.materials.length ? [ot('cost.gapMaterials', { count: g.materials.length })] : []),
    ...(g.hardware.length ? [ot('cost.gapHardware', { count: g.hardware.length })] : [])
  ].join(', ')
  const unpricedHardwareNames = [...new Set(hwRows.filter((r) => r.noPrice && !r.missing).map((r) => r.name))]
  const unpricedMaterialNames = [...new Set(matRows.filter((r) => noPrice(r.materialId)).map((r) => r.name))]
  const materialNoPriceNote = ot('cost.materialNoPriceNote', { count: unpricedMaterialNames.length, names: unpricedMaterialNames.join(', ') })
  const hardwareNoPriceNote = ot('cost.hardwareNoPriceNote', { count: unpricedHardwareNames.length, names: unpricedHardwareNames.join(', ') })
  const text: CostTableText = {
    money,
    area: (v) => `${formatArea(v, lang)} m²`,
    roleLabel,
    type: { material: ot('cost.typeMaterial'), hardware: ot('cost.typeHardware') },
    missing: ot('cost.hardwareMissing'),
    guidePrice: ot('dlg.guidePrice'),
    noPrice: ot('cost.noPrice'),
    notes: { guide: ot('dlg.guidePriceNote'), missing: ot('cost.hardwareMissingNote'), noPrice: materialNoPriceNote, hardwareNoPrice: hardwareNoPriceNote },
    incompleteTotal: (amount, g) => `${ot('cost.totalAtLeast', { amount })} – ${ot('cost.totalIncomplete', { what: gapWords(g) })}`,
    extrasHeading: ot('cost.laborOverhead')
  }

  // the language of the list's texts and what it said in the other one (spec 13): the print's head line and foot, the
  // CSV's last lines; the project's name in the title counted in the print's
  const textsLine = listTextsLines(tx.tally(), ot)
  const handlePrint = () => {
    const { body, notes, total, complete: printedComplete } = costPrintParts(table, text)
    const title = listTitle(project, lang, tx.tally())
    const texts = listTextsHtml(title.tally, ot)
    // an incomplete total in the print colour of "not known", as on screen
    const totalStyle = printedComplete ? '' : ` style="color:${STATE_COLORS.unknown.print}"`
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${escapeHtml(title.name)} - ${escapeHtml(ot('cost.printTitle'))}</title>
<style>body{font:12px sans-serif;margin:20px}h1{font-size:14px;margin-bottom:4px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left}
th{background:#f0f0f0}tr.g td{font-weight:bold;background:#f7f7f7}tfoot td{font-weight:bold;background:#e8f0fe}p{color:#666;font-size:10px}
@media print{@page{size:A4;margin:15mm}}</style></head>
<body><h1>${escapeHtml(title.name)} — ${escapeHtml(ot('cost.docTitle'))}</h1>${texts.head}
<table><thead><tr>
<th>${escapeHtml(ot('cost.col.type'))}</th>
<th>${escapeHtml(ot('cost.col.name'))}</th>
<th>${escapeHtml(ot('cost.col.qty'))}</th>
<th>${escapeHtml(ot('cost.col.cost'))}</th>
</tr></thead><tbody>${body}</tbody>
<tfoot><tr><td colspan="3">${escapeHtml(ot('cost.total'))}</td><td data-complete="${printedComplete}"${totalStyle}>${escapeHtml(total)}</td></tr></tfoot>
</table>${notes}${texts.foot}</body></html>`
    printHtml(html)
  }

  const handleExportCsv = () => {
    const rows = costCsvRows(table, text,
      { type: ot('cost.col.type'), name: ot('cost.col.name'), qty: ot('cost.col.qty'), unit: ot('cost.col.unit'), total: ot('cost.col.total'), role: ot('role.label') })
    const sep = getCsvDelimiter()
    const textRows = textsLine.head ? [[''], [textsLine.head], ...(textsLine.foot ? [[textsLine.foot]] : [])] : []
    const csv = [...rows, ...textRows].map((r) => r.map(csvCell).join(sep)).join('\n')
    // text-ok: a file name, as the project's file names it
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
      size="lg"
      headerExtra={<>
        {/* the language of the list and its print, the one of every workshop output (spec 13) */}
        <OutputLanguageSwitch />
        <Button variant="ghost" size="sm" aria-pressed={editingPrices} onClick={() => setEditingPrices((v) => !v)}>
          {editingPrices ? t('dlg.donePrices') : t('cost.editPrices')}
        </Button>
      </>}
      footer={<>
        {/* a sum with a missing price is a lower bound and says so, in the colour of what is not known (decision 0272) */}
        <div className="mr-auto flex min-w-0 flex-col" data-testid="cost-total-block" data-complete={complete}>
          <div className="flex items-baseline gap-3">
            <span className="text-sm font-semibold text-chrome-secondary">{ot('cost.totalCost')}</span>
            <span className={`font-mono text-xl font-bold tabular-nums ${complete ? 'text-chrome-text' : STATE_CLASSES.unknown.text}`} data-testid="cost-total">
              {complete ? money(grandTotal) : ot('cost.totalAtLeast', { amount: money(grandTotal) })}
            </span>
          </div>
          {!complete && <span className={`text-xs ${STATE_CLASSES.unknown.soft}`} data-testid="cost-total-incomplete">{ot('cost.totalIncomplete', { what: gapWords(gaps) })}</span>}
        </div>
        <Button onClick={handleExportCsv} disabled={!hasData}>{t('cutting.export')}</Button>
        <Button variant="primary" onClick={handlePrint} disabled={!hasData}>{t('cost.printPdf')}</Button>
        <Button onClick={() => setShowCostPanel(false)}>{t('ui.close')}</Button>
      </>}
    >
      <div className="space-y-5">
        {textsLine.head && <p className="text-meta text-chrome-muted" data-testid="cost-texts-line" data-lang={lang}>{textsLine.head}</p>}
        {/* Price editor */}
        {editingPrices && (
          <section className="rounded border border-chrome-border bg-chrome-deep/60 p-3">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h3 className={SECTION_LABEL_CLASS}>{t('cost.pricePerSqm')} ({cur})</h3>
              <span className="text-[11px] text-chrome-hint">
                <span className={knownClass('estimated')}>{t('dlg.guidePrice')}</span> · {t('dlg.priceEditorHint')}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5">
              {priceEditorRows.map((mat) => {
                const p = priceOf(mat.id)
                return (
                  <label key={mat.id} className="flex items-center gap-2">
                    <span className={`flex-1 truncate text-xs ${usedMaterials.has(mat.id) ? 'text-chrome-text' : 'text-chrome-muted'}`}>{mat.name}</span>
                    {/* guide values in the colour of an estimate, own prices tagged: the editor stays quiet for the common case */}
                    {p.source === 'project' && <span className="text-[11px] text-chrome-hint">{t('dlg.ownPrice')}</span>}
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
                      className={`${numInput} ${p.source === 'default' ? `${knownClass('estimated')}!` : ''}`}
                    />
                  </label>
                )
              })}
            </div>
          </section>
        )}

        {/* Material costs */}
        {matRows.length === 0 ? (
          <p className="text-xs italic text-chrome-hint">{ot('cutting.noBoards')}</p>
        ) : (
          <section>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <h3 className={SECTION_LABEL_CLASS}>{ot('cost.materialCost')}</h3>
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
                  <th className={TH_CLASS}>{ot('board.material')}</th>
                  <th className={`${TH_CLASS} text-right`}>{ot('cost.area')} (m²)</th>
                  <th className={`${TH_CLASS} text-right`}>{ot('cost.pricePerSqm')}</th>
                  <th className={`${TH_CLASS} text-right`}>{ot('cost.total')}</th>
                </tr>
              </thead>
              {matGroups.map((g) => (
                <tbody key={g.role ?? 'none'}>
                  {byRole && <RoleHeaderRow label={roleLabel(g.role)} total={sumText(sumCost(g.items), g.items.some((r) => noPrice(r.materialId)))} />}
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
                            ? <><span className="font-mono tabular-nums">{money(p.price)}</span><PriceTag source={p.source} t={ot} /></>
                            : <NoPrice title={ot('cost.noPriceFix')} t={ot} />}
                        </td>
                        <td className={`${num} font-medium`}>{none ? NO_PRICE : money(v.cost)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              ))}
              <tfoot>
                <tr className="font-semibold">
                  <td className="px-2 py-1.5" colSpan={3}>{ot('cost.materialCost')}</td>
                  <td className={`px-2 py-1.5 text-right font-mono tabular-nums ${unpriced ? STATE_CLASSES.unknown.soft : ''}`}>{sumText(totalMaterialCost, unpriced)}</td>
                </tr>
              </tfoot>
            </table>
            {usesGuidePrices && (
              <p className="mt-1.5 text-[11px] text-chrome-muted">{ot('dlg.guidePriceNote')}</p>
            )}
            {unpriced && (
              <p className={`mt-1.5 text-[11px] ${STATE_CLASSES.unknown.soft}`} data-testid="cost-no-price-note">{materialNoPriceNote}</p>
            )}
            {/* bought parts and appliances: one line, the parts when it is opened (they are no sheet material and have no price here) */}
            {itemsNote && (
              <details className="mt-1.5 text-[11px] text-chrome-muted" data-testid="cost-items-note">
                <summary className="cursor-pointer select-none hover:text-chrome-text">{ot('cost.itemsSummary', { count: items.length })}</summary>
                <p className="mt-1 whitespace-normal">{itemsNote}</p>
              </details>
            )}
          </section>
        )}

        {/* Hardware costs */}
        {hwRows.length > 0 && (
          <section>
            <h3 className={`${SECTION_LABEL_CLASS} mb-1.5`}>{ot('cost.hardwareCost')}</h3>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th className={TH_CLASS}>{ot('hardware.name')}</th>
                  <th className={`${TH_CLASS} text-right`}>{ot('cost.quantity')}</th>
                  <th className={`${TH_CLASS} text-right`}>{ot('hardware.unitPrice')}</th>
                  <th className={`${TH_CLASS} text-right`}>{ot('cost.total')}</th>
                </tr>
              </thead>
              {hwGroups.map((g) => (
                <tbody key={g.role ?? 'none'}>
                  {byRole && <RoleHeaderRow label={roleLabel(g.role)} total={sumText(sumCost(g.items), g.items.some((r) => r.noPrice))} />}
                  {g.items.map((v) => (
                    <tr key={v.hardwareId} className="hover:bg-chrome-surface/40" data-testid={v.missing ? 'cost-hw-missing' : v.noPrice ? 'cost-hw-no-price' : undefined}>
                      <td className={TD_CLASS}>
                        {v.name}
                        {v.missing && <span className="ml-1.5 rounded bg-danger-dim/60 px-1 py-px text-meta font-medium text-danger-text" title={ot('cost.hardwareMissingTitle')}>{ot('cost.hardwareMissing')}</span>}
                        {v.missing && (() => {
                          const parts = carriers(v.hardwareId)
                          return (
                            <div className="mt-0.5 whitespace-normal text-[11px] text-danger-text" data-testid="cost-hw-missing-what">
                              {ot('cost.hardwareMissingWhat', { id: v.hardwareId, count: parts.length, parts: parts.join(', ') })} {ot('cost.hardwareMissingFix')}
                            </div>
                          )
                        })()}
                      </td>
                      <td className={num}>{v.qty}</td>
                      <td className={num}>{v.missing ? NO_PRICE : v.noPrice ? <NoPrice title={ot('cost.hardwareNoPriceFix')} t={ot} /> : money(v.unitPrice)}</td>
                      <td className={`${num} font-medium`}>{v.noPrice ? NO_PRICE : money(v.cost)}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
              <tfoot>
                <tr className="font-semibold">
                  <td className="px-2 py-1.5" colSpan={3}>{ot('cost.hardwareCost')}</td>
                  <td className={`px-2 py-1.5 text-right font-mono tabular-nums ${hwUnpriced ? STATE_CLASSES.unknown.soft : ''}`}>{sumText(totalHardwareCost, hwUnpriced)}</td>
                </tr>
              </tfoot>
            </table>
            {missingHw && (
              <p className="mt-1.5 text-[11px] text-danger-text" data-testid="cost-hw-missing-note">{ot('cost.hardwareMissingNote')}</p>
            )}
            {unpricedHardwareNames.length > 0 && (
              <p className={`mt-1.5 text-[11px] ${STATE_CLASSES.unknown.soft}`} data-testid="cost-hw-no-price-note">{hardwareNoPriceNote}</p>
            )}
          </section>
        )}
        {textsLine.foot && <p className="text-[11px] text-chrome-muted" data-testid="cost-texts-foot">{textsLine.foot}</p>}

        {/* Labor & overhead */}
        <section>
          <h3 className={`${SECTION_LABEL_CLASS} mb-2`}>{t('cost.laborOverhead')}</h3>
          <div className="grid grid-cols-3 gap-x-5 gap-y-2 text-xs">
            <label className="flex items-center gap-2">
              <span className="flex-1 text-chrome-secondary">{t('cost.laborHours')}</span>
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
              <span className="flex-1 text-chrome-secondary">{t('cost.hourlyRate')}</span>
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
              <span className="flex-1 text-chrome-secondary">{t('cost.markup')}</span>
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
                <span className={`font-mono tabular-nums ${r.incomplete ? STATE_CLASSES.unknown.soft : 'text-chrome-text'}`}>{r.incomplete ? ot('cost.totalAtLeast', { amount: money(r.value) }) : money(r.value)}</span>
              </div>
            ))}
          </section>
        )}
      </div>
    </Dialog>
  )
}
