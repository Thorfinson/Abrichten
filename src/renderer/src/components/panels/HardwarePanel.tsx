import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { Dialog, Button, FIELD_CLASS, TH_CLASS, TD_CLASS } from '../ui/Dialog'
import { useProjectStore } from '../../store/useProjectStore'
import { hardwareById, getHardwareByCategory, cleanBridgesMm, HARDWARE_CATEGORIES, isKnownCategory, ownCopyOf } from '../../data/hardware'
import type { HardwareCategory, HardwareItem } from '../../data/hardware'
import type { CustomHardwareItem } from '../../types/furniture'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { parseNumber, numberFieldValue, formatValue } from '../../utils/units'
import { askRemoval } from '../../services/confirmRemoval'
import { edgeAtSide, type SheetSide } from '../../utils/faceDrawing'
import { faceSideNames } from '../../utils/cutoutText'
import { HardwareDetailsFields } from './HardwareFields'

/** Why adding is off in the assembly workspace, else nothing (store/designLock.ts). */
function useLockedTitle(): string | undefined {
  const locked = useDesignLocked()
  const { readOnly } = useDesignHint()
  return locked ? readOnly : undefined
}

const CATEGORIES: readonly HardwareCategory[] = HARDWARE_CATEGORIES
type TabType = HardwareCategory | 'custom'
const NUM = `${TD_CLASS} text-right font-mono tabular-nums`

/** A price in the locale's currency format: "3,20 €", "€3.20" (the catalogue's prices are in euros) */
const priceText = (n: number, lang: string): string =>
  n.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { style: 'currency', currency: 'EUR' })
/** A load in kg in the locale's numbers, with a space before the unit ("30 kg"); sizes take utils/units formatValue ("35 mm") */
const kgText = (n: number, lang: string): string => `${n.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: 1 })} kg`

/** Which optional columns the catalogue table shows (one of its items has the value). */
interface HardwareColumns { article: boolean; drilling: boolean; angle: boolean; length: boolean; nominal: boolean; load: boolean; ownCopy: boolean }

function HardwareRow({
  item, lang, canAdd, onAdd, columns
}: {
  item: HardwareItem
  lang: 'de' | 'en'
  canAdd: boolean
  onAdd: () => void
  columns: HardwareColumns
}) {
  const { t } = useTranslation()
  const name = lang === 'de' ? item.name : item.nameEn
  const lockedTitle = useLockedTitle()

  return (
    <tr className="text-xs hover:bg-chrome-surface/40">
      <td className={TD_CLASS}>{name}</td>
      <td className={`${TD_CLASS} text-chrome-muted`}>{item.manufacturer}</td>
      {/* a cell for every column the table shows, empty when this item has no value (rows stay aligned) */}
      {columns.article && <td className={`${TD_CLASS} font-mono`}>{item.articleNo ?? '—'}</td>}
      {columns.drilling && <td className={NUM}>{item.drillingDiameter !== undefined ? formatValue(item.drillingDiameter, 'mm', lang) : '—'}</td>}
      {columns.angle && <td className={NUM}>{item.openingAngle !== undefined ? `${item.openingAngle}°` : '—'}</td>}
      {columns.length && <td className={NUM}>{item.length !== undefined ? formatValue(item.length, 'mm', lang) : '—'}</td>}
      {columns.nominal && <td className={NUM}>{item.nominalLengthMm !== undefined ? formatValue(item.nominalLengthMm, 'mm', lang) : '—'}</td>}
      {columns.load && <td className={NUM}>{item.loadCapacityKg !== undefined ? kgText(item.loadCapacityKg, lang) : '—'}</td>}
      <td className={`${TD_CLASS} whitespace-nowrap`}><CatalogBridges item={item} lang={lang} /></td>
      <td className={`${NUM} font-medium`} data-testid="hardware-price">
        {priceText(item.unitPrice, lang)}
      </td>
      <td className={`${TD_CLASS} text-center`}>
        <Button
          variant="ghost"
          size="sm"
          disabled={!canAdd}
          onClick={onAdd}
          className="font-bold"
          aria-label={`${t('hardware.addToBoard')}: ${name}`}
          title={lockedTitle ?? (canAdd ? t('hardware.addToBoard') : t('dlg.hardwareSelectBoard'))}
        >+</Button>
      </td>
      {/* a runner copied as the project's own gets its box rules (the catalogue gives none); the column only for runners */}
      {columns.ownCopy && <td className={`${TD_CLASS} text-center`}>{item.category === 'slides' && <CopyAsOwn item={item} name={name} />}</td>}
    </tr>
  )
}

/** A catalogue item copied as the project's own, to give it what the catalogue leaves out (data/hardware ownCopyOf) */
function CopyAsOwn({ item, name }: { item: HardwareItem; name: string }) {
  const { t } = useTranslation()
  const locked = useDesignLocked()
  const lockedTitle = useLockedTitle()
  const add = useProjectStore((s) => s.addCustomHardware)
  const bridges = useProjectStore((s) => s.project.hardwareBridges)
  const [done, setDone] = useState(false)
  return (
    <Button variant="ghost" size="sm" disabled={locked} aria-label={`${t('hardware.copyAsOwn')}: ${name}`}
      title={lockedTitle ?? (done ? t('hardware.copiedAsOwn') : t('hardware.copyAsOwnTitle'))}
      onClick={() => { if (add(ownCopyOf(item, bridges))) setDone(true) }}>{done ? '✓' : '⧉'}</Button>
  )
}

const mmText = (n: number, lang: string): string => n.toLocaleString(lang, { maximumFractionDigits: 3 })
const mmNumber = (v: string): number | null => {
  const n = parseNumber(v) ?? NaN
  return v.trim() !== '' && Number.isFinite(n) ? n : null
}

/**
 * The gap a hardware item bridges between its board and the neighbour (from–to mm), edited
 * in place: only such a range lets the statics count a support or a joint across air
 * (services/static-sim). Stored when focus leaves the pair (or on Enter), as one undo step;
 * "to" empty means exactly "from"; both empty removes it; a wrong entry falls back to what
 * is stored; leaving it unchanged stores nothing. Without a range it reads "kein Spalt", with an action that opens the
 * pair ("Spalt angeben …"): two empty fields with a dash between read as missing data (review notes, panel 26).
 */
function BridgesField({ range, name, lang, locked, onCommit }: {
  range: [number, number] | undefined
  name: string
  lang: string
  locked: boolean
  onCommit: (range: [number, number] | undefined) => void
}) {
  const { t } = useTranslation()
  const shown = (i: 0 | 1): string => (range ? mmText(range[i], lang) : '')
  const [from, setFrom] = useState(shown(0))
  const [to, setTo] = useState(shown(1))
  const [was, setWas] = useState(range)
  // the pair is open to type a range into; without one it is closed to the words "kein Spalt"
  const [editing, setEditing] = useState(false)
  if (was !== range) { setWas(range); setFrom(shown(0)); setTo(shown(1)) }
  const commit = () => {
    if (from.trim() === '' && to.trim() === '') { setEditing(false); if (range) onCommit(undefined); return }
    if (from === shown(0) && to === shown(1)) return
    const a = mmNumber(from), b = mmNumber(to.trim() === '' ? from : to)
    const next = a !== null && b !== null ? cleanBridgesMm([a, b]) : undefined
    if (next && (next[0] !== range?.[0] || next[1] !== range?.[1])) onCommit(next)
    else { setFrom(shown(0)); setTo(shown(1)) }
  }
  const field = (value: string, set: (v: string) => void, which: string, first = false) => (
    <input
      value={value} onChange={(e) => set(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') commit() }}
      autoFocus={first && editing && !range}
      disabled={locked} inputMode="decimal" aria-label={`${t('hardware.bridges')} ${which}: ${name}`}
      className={`${FIELD_CLASS} w-12 text-right font-mono`}
    />
  )
  if (!range && !editing) {
    return (
      <span className="inline-flex items-center gap-1.5" title={t('hardware.bridgesHint')} data-testid="hardware-bridges">
        <span className="text-chrome-muted" data-testid="hardware-no-gap">{t('hardware.noGap')}</span>
        <Button variant="ghost" size="sm" disabled={locked} onClick={() => setEditing(true)} aria-label={`${t('hardware.setGap')}: ${name}`}
          data-testid="hardware-set-gap">{t('hardware.setGap')}</Button>
      </span>
    )
  }
  return (
    <span
      className="inline-flex items-center gap-1" title={t('hardware.bridgesHint')} data-testid="hardware-bridges"
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commit() }}
    >
      {field(from, setFrom, t('hardware.bridgesFrom'), true)}
      <span className="text-chrome-muted">–</span>
      {field(to, setTo, t('hardware.bridgesTo'))}
    </span>
  )
}

/** The range of a project hardware item (its bridgesMm). */
function CustomBridges({ item, lang }: { item: CustomHardwareItem; lang: string }) {
  const locked = useDesignLocked()
  const update = useProjectStore((s) => s.updateCustomHardware)
  return <BridgesField range={item.bridgesMm} name={lang === 'de' ? item.name : item.nameEn} lang={lang} locked={locked}
    onCommit={(bridgesMm) => update(item.id, { bridgesMm })} />
}

/** The range a catalogue item bridges in this project (Project.hardwareBridges). */
function CatalogBridges({ item, lang }: { item: HardwareItem; lang: string }) {
  const locked = useDesignLocked()
  const range = useProjectStore((s) => s.project.hardwareBridges?.[item.id])
  const set = useProjectStore((s) => s.setHardwareBridges)
  return <BridgesField range={range ?? item.bridgesMm} name={lang === 'de' ? item.name : item.nameEn} lang={lang} locked={locked}
    onCommit={(r) => set(item.id, r)} />
}

/** Epic 13c — Custom hardware entry form */
function CustomHardwareSection({
  lang, canAdd, onAdd
}: {
  lang: 'de' | 'en'
  canAdd: boolean
  onAdd: (id: string) => void
}) {
  const customHardwareRaw = useProjectStore((s) => s.project.customHardware)
  const customHardware = customHardwareRaw ?? []
  const addCustomHardware = useProjectStore((s) => s.addCustomHardware)
  const locked = useDesignLocked()
  const { readOnly } = useDesignHint()
  const lockedTitle = locked ? readOnly : undefined

  const [name, setName] = useState('')
  const [nameEn, setNameEn] = useState('')
  const [manufacturer, setManufacturer] = useState('')
  const [drillingDiam, setDrillingDiam] = useState('')
  const [unitPrice, setUnitPrice] = useState('')
  const [bridgesFrom, setBridgesFrom] = useState('')
  const [bridgesTo, setBridgesTo] = useState('')
  const [articleNo, setArticleNo] = useState('')
  const [nominal, setNominal] = useState('')
  const [capacity, setCapacity] = useState('')
  const [category, setCategory] = useState<HardwareCategory>('hinges')
  const [showForm, setShowForm] = useState(false)
  // the item whose article number, nominal length, capacity, accessories and box rules are open (HardwareFields)
  const [open, setOpen] = useState<string | null>(null)

  const { t } = useTranslation()

  const handleCreate = () => {
    if (!name.trim()) return
    const from = mmNumber(bridgesFrom), to = mmNumber(bridgesTo === '' ? bridgesFrom : bridgesTo)
    const bridgesMm = from !== null && to !== null ? cleanBridgesMm([from, to]) : undefined
    const nominalMm = mmNumber(nominal), capacityKg = mmNumber(capacity)
    const item: Omit<CustomHardwareItem, 'id'> = {
      name: name.trim(),
      nameEn: nameEn.trim() || name.trim(),
      category,
      manufacturer: manufacturer.trim() || undefined,
      drillingDiameter: drillingDiam ? (numberFieldValue(drillingDiam) ?? undefined) : undefined,
      unitPrice: unitPrice ? (numberFieldValue(unitPrice) ?? 0) : 0,
      ...(bridgesMm ? { bridgesMm } : {}),
      // the store keeps what is usable of these (utils/validateProject cleanHardwareData)
      ...(articleNo.trim() ? { articleNo } : {}),
      ...(nominalMm !== null ? { nominalLengthMm: nominalMm } : {}),
      ...(capacityKg !== null ? { loadCapacityKg: capacityKg } : {})
    }
    const id = addCustomHardware(item)
    setName(''); setNameEn(''); setManufacturer(''); setDrillingDiam(''); setUnitPrice(''); setBridgesFrom(''); setBridgesTo('')
    setArticleNo(''); setNominal(''); setCapacity('')
    setShowForm(false)
    if (id) setOpen(id)
  }

  return (
    <div className="space-y-2">
      {customHardware.length === 0 && !showForm && (
        <p className="text-xs italic text-chrome-hint">{t('hardware.noCustom')}</p>
      )}

      {customHardware.length > 0 && (
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>
              <th className={TH_CLASS}>{t('hardware.name')}</th>
              <th className={TH_CLASS}>{t('hardware.manufacturer')}</th>
              <th className={TH_CLASS}>{t('hardware.category')}</th>
              <th className={TH_CLASS}>{t('hardware.articleNo')}</th>
              <th className={TH_CLASS} title={t('hardware.bridgesHint')}>{t('hardware.bridges')}</th>
              <th className={`${TH_CLASS} text-right`}>{t('hardware.priceColumn')}</th>
              <th className={`${TH_CLASS} text-center`}>{t('hardware.addColumn')}</th>
              <th className={`${TH_CLASS} w-8`}><span className="sr-only">{t('hardware.remove')}</span></th>
              <th className={`${TH_CLASS} w-8`}><span className="sr-only">{t('hardware.details')}</span></th>
            </tr>
          </thead>
          <tbody>
            {customHardware.map((item) => (
              <Fragment key={item.id}>
              <tr className="hover:bg-chrome-surface/40">
                <td className={TD_CLASS}>
                  {lang === 'de' ? item.name : item.nameEn}
                </td>
                <td className={`${TD_CLASS} text-chrome-muted`}>{item.manufacturer ?? '—'}</td>
                {/* a category the app does not know is kept as it is and shown as "other" (data/hardware isKnownCategory) */}
                <td className={`${TD_CLASS} text-chrome-muted`} data-testid="hardware-category">
                  {isKnownCategory(item.category) ? t(`hardware.${item.category}`) : <span title={item.category}>{t('hardware.otherCategory', { category: item.category })}</span>}
                </td>
                <td className={`${TD_CLASS} font-mono`}>{item.articleNo ?? '—'}</td>
                <td className={`${TD_CLASS} whitespace-nowrap`}><CustomBridges item={item} lang={lang} /></td>
                <td className={NUM}>{priceText(item.unitPrice, lang)}</td>
                <td className={`${TD_CLASS} text-center`}>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!canAdd}
                    onClick={() => onAdd(item.id)}
                    className="font-bold"
                    title={lockedTitle ?? (canAdd ? t('hardware.addToBoard') : t('dlg.hardwareSelectBoard'))}
                    aria-label={t('hardware.addToBoard')}
                  >+</Button>
                </td>
                <td className={`${TD_CLASS} text-center`}>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={locked}
                    onClick={() => askRemoval('hardware', item.id, lang === 'de' ? item.name : item.nameEn)}
                    aria-label={t('hardware.remove')}
                    title={t('hardware.remove')}
                  >×</Button>
                </td>
                <td className={`${TD_CLASS} text-center`}>
                  <Button variant="ghost" size="sm" aria-expanded={open === item.id}
                    aria-label={`${t('hardware.details')}: ${lang === 'de' ? item.name : item.nameEn}`} title={t('hardware.detailsTitle')}
                    onClick={() => setOpen(open === item.id ? null : item.id)}>{open === item.id ? '▾' : '▸'}</Button>
                </td>
              </tr>
              {open === item.id && (
                <tr><td colSpan={9} className="px-2 py-1.5"><HardwareDetailsFields item={item} /></td></tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}

      {showForm ? (
        <div className="space-y-2 rounded border border-action/50 bg-chrome-deep/60 p-3">
          <p className="text-xs font-semibold text-chrome-text">{t('hardware.newItem')}</p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-0.5 block text-[11px] text-chrome-muted">{t('hardware.nameDe')}</label>
              <input value={name} onChange={(e) => setName(e.target.value)}
                className={`${FIELD_CLASS} w-full`} />
            </div>
            <div>
              <label className="mb-0.5 block text-[11px] text-chrome-muted">{t('hardware.nameEn')}</label>
              <input value={nameEn} onChange={(e) => setNameEn(e.target.value)}
                className={`${FIELD_CLASS} w-full`} />
            </div>
            <div>
              <label className="mb-0.5 block text-[11px] text-chrome-muted">{t('hardware.manufacturer')}</label>
              <input value={manufacturer} onChange={(e) => setManufacturer(e.target.value)}
                className={`${FIELD_CLASS} w-full`} />
            </div>
            <div>
              <label className="mb-0.5 block text-[11px] text-chrome-muted">{t('hardware.category')}</label>
              <select value={category} onChange={(e) => setCategory(e.target.value as HardwareCategory)}
                className={`${FIELD_CLASS} w-full`}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{t(`hardware.${c}`)}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-0.5 block text-[11px] text-chrome-muted">{t('hardware.drillingDiameter')} (opt.)</label>
              <input type="number" value={drillingDiam} onChange={(e) => setDrillingDiam(e.target.value)}
                className={`${FIELD_CLASS} w-full`} />
            </div>
            <div>
              <label className="mb-0.5 block text-[11px] text-chrome-muted">{t('hardware.unitPrice')}</label>
              <input type="number" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)}
                className={`${FIELD_CLASS} w-full`} />
            </div>
            <div>
              <label className="mb-0.5 block text-[11px] text-chrome-muted">{t('hardware.articleNo')} (opt.)</label>
              <input value={articleNo} onChange={(e) => setArticleNo(e.target.value)} aria-label={t('hardware.articleNo')} className={`${FIELD_CLASS} w-full font-mono`} />
            </div>
            <div title={t('hardware.nominalLengthHint')}>
              <label className="mb-0.5 block text-[11px] text-chrome-muted">{t('hardware.nominalLength')} (mm, opt.)</label>
              <input value={nominal} onChange={(e) => setNominal(e.target.value)} inputMode="decimal" aria-label={t('hardware.nominalLength')} className={`${FIELD_CLASS} w-full text-right font-mono`} />
            </div>
            <div title={t('hardware.loadCapacityHint')}>
              <label className="mb-0.5 block text-[11px] text-chrome-muted">{t('hardware.loadCapacity')} (kg, opt.)</label>
              <input value={capacity} onChange={(e) => setCapacity(e.target.value)} inputMode="decimal" aria-label={t('hardware.loadCapacity')} className={`${FIELD_CLASS} w-full text-right font-mono`} />
            </div>
            <div className="col-span-2" title={t('hardware.bridgesHint')}>
              <label className="mb-0.5 block text-[11px] text-chrome-muted">{t('hardware.bridges')} (opt.)</label>
              <span className="inline-flex items-center gap-1">
                <input value={bridgesFrom} onChange={(e) => setBridgesFrom(e.target.value)} inputMode="decimal"
                  aria-label={`${t('hardware.bridges')} ${t('hardware.bridgesFrom')}: ${t('hardware.newItem')}`} className={`${FIELD_CLASS} w-16 text-right font-mono`} />
                <span className="text-chrome-muted">–</span>
                <input value={bridgesTo} onChange={(e) => setBridgesTo(e.target.value)} inputMode="decimal"
                  aria-label={`${t('hardware.bridges')} ${t('hardware.bridgesTo')}: ${t('hardware.newItem')}`} className={`${FIELD_CLASS} w-16 text-right font-mono`} />
              </span>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" onClick={() => setShowForm(false)}>{t('actions.cancel')}</Button>
            <Button size="sm" variant="primary" onClick={handleCreate} disabled={!name.trim()}>
              {t('hardware.create')}
            </Button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setShowForm(true)} disabled={locked} title={locked ? readOnly : undefined}
          className="w-full rounded border border-dashed border-chrome-divider px-3 py-1.5 text-xs text-chrome-secondary outline-none hover:border-action hover:text-chrome-text focus-visible:ring-2 focus-visible:ring-action disabled:opacity-40 disabled:pointer-events-none">
          + {t('hardware.addCustom')}
        </button>
      )}
    </div>
  )
}

export function HardwarePanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const showHardwarePanel = useUIStore((s) => s.showHardwarePanel)
  const setShowHardwarePanel = useUIStore((s) => s.setShowHardwarePanel)
  const selectedBoardIds = useUIStore((s) => s.selectedBoardIds)
  const selectedAssemblyId = useUIStore((s) => s.selectedAssemblyId)
  const addHardwareToBoard = useProjectStore((s) => s.addHardwareToBoard)
  const project = useProjectStore((s) => s.project)
  const [activeCategory, setActiveCategory] = useState<TabType>('hinges')
  // a hinge goes on with its hinge side (AttachedHardware.edge), picked as the shop drawing shows the part
  const [hingeSide, setHingeSide] = useState<SheetSide>('left')
  // the catalogue reads in the assembly workspace; adding to a part is the design's
  const locked = useDesignLocked()
  const { readOnly } = useDesignHint()

  if (!showHardwarePanel) return null

  const items: HardwareItem[] = activeCategory !== 'custom' ? getHardwareByCategory(activeCategory) : []
  const canAdd = !locked && selectedBoardIds.length === 1 && selectedAssemblyId !== null
  const target = canAdd ? project.assemblies.find((a) => a.id === selectedAssemblyId)?.boards.find((b) => b.id === selectedBoardIds[0]) : undefined
  const sideNames = target ? faceSideNames(target, t) : { left: t('cutout.edge.left'), right: t('cutout.edge.right'), top: t('cutout.edge.top'), bottom: t('cutout.edge.bottom') }
  const isHinge = (id: string): boolean => hardwareById(id, project.customHardware)?.category === 'hinges'
  /** "+": one piece on the selected part (as the store does), a hinge with its side */
  const attach = (id: string): void => {
    if (!isHinge(id) || !target) { addHardwareToBoard(selectedAssemblyId!, selectedBoardIds[0], id, 1); return }
    const hardware = [...(target.hardware ?? []).filter((h) => h.hardwareId !== id), { hardwareId: id, quantity: 1, edge: edgeAtSide(target, hingeSide) }]
    useProjectStore.getState().updateBoard(selectedAssemblyId!, target.id, { hardware })
  }
  const hingeSidePicker = (
    <label className="mb-3 flex items-center gap-2 text-xs text-chrome-secondary" title={t('hinge.sideTitle')}>
      {t('hinge.side')}
      <select value={hingeSide} onChange={(e) => setHingeSide(e.target.value as SheetSide)} className={FIELD_CLASS} disabled={locked}>
        {(['left', 'right', 'top', 'bottom'] as const).map((s) => <option key={s} value={s}>{sideNames[s]}</option>)}
      </select>
    </label>
  )

  const tabClass = (active: boolean) =>
    `-mb-px rounded-t border-b-2 px-3 py-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-action ${
      active ? 'border-accent font-medium text-chrome-text' : 'border-transparent text-chrome-muted hover:text-chrome-text'
    }`

  return (
    <Dialog
      title={t('hardware.title')}
      titleId="hardware-title"
      onClose={() => setShowHardwarePanel(false)}
      className="w-[760px]"
      bodyClassName="flex flex-col"
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted">{locked ? readOnly : canAdd ? t('dlg.hardwareTarget') : t('dlg.hardwareSelectBoard')}</span>
        <Button onClick={() => setShowHardwarePanel(false)}>{t('ui.close')}</Button>
      </>}
    >
      {/* Category tabs + Custom tab */}
      <div role="tablist" className="flex shrink-0 flex-wrap gap-1 border-b border-chrome-border px-4 pt-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={activeCategory === cat}
            onClick={() => setActiveCategory(cat)}
            className={tabClass(activeCategory === cat)}
          >
            {t(`hardware.${cat}`)}
          </button>
        ))}
        <button
          type="button"
          role="tab"
          aria-selected={activeCategory === 'custom'}
          onClick={() => setActiveCategory('custom')}
          className={tabClass(activeCategory === 'custom')}
        >
          {t('hardware.customTab')}
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {(activeCategory === 'hinges' || activeCategory === 'custom') && hingeSidePicker}
        {activeCategory === 'custom' ? (
          <CustomHardwareSection
            lang={lang}
            canAdd={canAdd}
            onAdd={attach}
          />
        ) : items.length === 0 ? (
          <p className="text-xs italic text-chrome-hint">{t('hardware.noItems')}</p>
        ) : (
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr>
                <th className={TH_CLASS}>{t('hardware.name')}</th>
                <th className={TH_CLASS}>{t('hardware.manufacturer')}</th>
                {items.some((i) => i.articleNo !== undefined) && (
                  <th className={TH_CLASS}>{t('hardware.articleNo')}</th>
                )}
                {items.some((i) => i.drillingDiameter !== undefined) && (
                  <th className={`${TH_CLASS} text-right`}>{t('hardware.drillingDiameter')}</th>
                )}
                {items.some((i) => i.openingAngle !== undefined) && (
                  <th className={`${TH_CLASS} text-right`}>{t('hardware.openingAngle')}</th>
                )}
                {items.some((i) => i.length !== undefined) && (
                  <th className={`${TH_CLASS} text-right`}>{t('hardware.length')}</th>
                )}
                {items.some((i) => i.nominalLengthMm !== undefined) && (
                  <th className={`${TH_CLASS} text-right`} title={t('hardware.nominalLengthHint')}>{t('hardware.nominalLength')}</th>
                )}
                {items.some((i) => i.loadCapacityKg !== undefined) && (
                  <th className={`${TH_CLASS} text-right`}>{t('hardware.loadCapacityKg')}</th>
                )}
                <th className={TH_CLASS} title={t('hardware.bridgesHint')}>{t('hardware.bridges')}</th>
                <th className={`${TH_CLASS} text-right`}>{t('hardware.priceColumn')}</th>
                <th className={`${TH_CLASS} text-center`}>{t('hardware.addColumn')}</th>
                {activeCategory === 'slides' && <th className={`${TH_CLASS} text-center`}>{t('hardware.ownCopyColumn')}</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <HardwareRow
                  key={item.id}
                  item={item}
                  lang={lang}
                  canAdd={canAdd}
                  onAdd={() => attach(item.id)}
                  columns={{
                    article: items.some((i) => i.articleNo !== undefined),
                    nominal: items.some((i) => i.nominalLengthMm !== undefined),
                    drilling: items.some((i) => i.drillingDiameter !== undefined),
                    angle: items.some((i) => i.openingAngle !== undefined),
                    length: items.some((i) => i.length !== undefined),
                    load: items.some((i) => i.loadCapacityKg !== undefined),
                    ownCopy: activeCategory === 'slides'
                  }}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>

    </Dialog>
  )
}
