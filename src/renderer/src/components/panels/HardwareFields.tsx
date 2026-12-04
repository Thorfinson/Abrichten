import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { parseNumber, formatPlain } from '../../utils/units'
import { BOX_RULE_BOUNDS, MAX_QUANTITY } from '../../utils/validateProject'
import { Button, FIELD_CLASS } from '../ui/Dialog'
import type { CustomHardwareItem, DrawerBoxRules, HardwareAccessory } from '../../types/furniture'
import { localName } from '../../utils/localName'
import { TextField } from '../ui/TextField'
import { useTexts } from '../../hooks/useTexts'
import { appWords } from '../../services/appWords'
import { withAppText } from '../../utils/texts'

/**
 * The data of a project hardware item beyond name and price (spec 04): article number, nominal length, load
 * capacity, accessories, and a runner's rules for the drawer box. Edited in place; a field is stored when it
 * loses focus (or on Enter) as one undo step, Esc puts the stored value back, an empty field removes the value,
 * and an entry the store cannot use (utils/validateProject cleanHardwareData) leaves what was stored. Used by the
 * hardware catalogue (Custom tab) and the drawer calculator.
 */

const mmText = (n: number | undefined, lang: string): string => (n === undefined ? '' : formatPlain(n, lang, { digits: 3, grouping: false }))

/** A text field that commits once, on blur or Enter; Esc puts the stored value back */
function CommitField({ value, onCommit, label, disabled, title, className = 'w-20', placeholder = '—', inputMode }: {
  value: string
  onCommit: (text: string) => void
  label: string
  disabled: boolean
  title?: string
  className?: string
  placeholder?: string
  inputMode?: 'decimal' | 'text'
}) {
  const [draft, setDraft] = useState(value)
  const [was, setWas] = useState(value)
  if (was !== value) { setWas(value); setDraft(value) }
  // what the store does not take shows the stored value again; what it takes comes back as `value`
  const commit = (): void => { if (draft !== value) { onCommit(draft); setDraft(value) } }
  return (
    <input
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit()
        if (e.key === 'Escape') { e.preventDefault(); setDraft(value) }
      }}
      aria-label={label}
      title={title}
      disabled={disabled}
      placeholder={placeholder}
      inputMode={inputMode}
      className={`${FIELD_CLASS} ${className}`}
    />
  )
}

/** A number as typed (utils/units parseNumber): empty → undefined (remove), unusable → null (keep what is stored) */
const typedNumber = (text: string): number | undefined | null => (text.trim() === '' ? undefined : parseNumber(text))

const BOX_RULE_KEYS: (keyof DrawerBoxRules)[] = ['sideDeductionMm', 'lengthDeductionMm', 'heightDeductionMm', 'bottomRaiseMm', 'sideThicknessMm', 'pushGapMm']

/** A runner's box rules (DrawerBoxRules), one field each; empty means not given */
export function BoxRulesFields({ item }: { item: CustomHardwareItem }) {
  const { t, i18n } = useTranslation()
  const locked = useDesignLocked()
  const { readOnly } = useDesignHint()
  const update = useProjectStore((s) => s.updateCustomHardware)
  const rules = item.drawerBox ?? {}
  const set = (key: keyof DrawerBoxRules, text: string): void => {
    const v = typedNumber(text)
    // the store would drop a value out of bounds (cleanHardwareData), and with it what was stored: keep that
    const [lo, hi] = BOX_RULE_BOUNDS[key]
    if (v === null || v === rules[key] || (v !== undefined && (v < lo || v > hi || (key === 'sideThicknessMm' && v <= 0)))) return
    const { [key]: _old, ...rest } = rules
    const next: DrawerBoxRules = v === undefined ? rest : { ...rest, [key]: v }
    update(item.id, { drawerBox: next })
  }
  return (
    <div className="grid grid-cols-[auto_auto] items-center gap-x-3 gap-y-1 text-[11px]" data-testid="box-rules">
      {BOX_RULE_KEYS.map((key) => (
        <label key={key} className="contents" title={t(`hardware.rule.${key}Hint`)}>
          <span className="text-chrome-secondary">{t(`hardware.rule.${key}`)}</span>
          <span className="flex items-center gap-1">
            <CommitField value={mmText(rules[key], i18n.language)} onCommit={(text) => set(key, text)} inputMode="decimal"
              label={`${t(`hardware.rule.${key}`)}: ${localName(item, i18n.language)}`} disabled={locked} title={locked ? readOnly : undefined}
              className="w-16 text-right font-mono" />
            <span className="text-chrome-hint">mm</span>
          </span>
        </label>
      ))}
    </div>
  )
}

/** The accessories of an item: name, article number, quantity per piece, price; add and remove */
function AccessoriesFields({ item }: { item: CustomHardwareItem }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const locked = useDesignLocked()
  const { readOnly } = useDesignHint()
  const update = useProjectStore((s) => s.updateCustomHardware)
  const list = item.accessories ?? []
  const store = (next: HardwareAccessory[]): void => update(item.id, { accessories: next })
  const change = (i: number, patch: Partial<HardwareAccessory>, remove?: keyof HardwareAccessory): void => {
    store(list.map((a, k) => {
      if (k !== i) return a
      const merged: HardwareAccessory = { ...a, ...patch }
      if (remove) delete merged[remove]
      return merged
    }))
  }
  const title = locked ? readOnly : undefined
  // a new accessory, named in the app's words in both languages at once (services/appWords, decision 0427): in the item's
  // language, the other beside it in the item's translations, in one change
  const tx = useTexts()
  const addAccessory = (): void => {
    const placed = { ...item, accessories: [...list, { name: '', quantity: 1 }] }
    const named = withAppText('hardware', placed, `accessories[${list.length}].name`, appWords('hardware.newAccessory'), tx.textLanguage, tx.lang)
    update(item.id, { accessories: named.accessories, ...(named.translations ? { translations: named.translations } : {}) })
  }
  return (
    <div className="space-y-1" data-testid="accessories">
      {list.length === 0 && <p className="text-[11px] italic text-chrome-hint">{t('hardware.noAccessories')}</p>}
      {list.map((a, i) => (
        <div key={i} className="flex flex-wrap items-center gap-1 text-[11px]">
          {/* the accessory's name in the window's language, the other behind its chip (spec 13) */}
          <div className="w-44 min-w-0">
            <TextField target={{ hardware: item.id }} owner={item} path={`accessories[${i}].name`} required disabled={locked} title={title}
              label={`${t('hardware.accessoryName')} ${i + 1}`} testId={`accessory-name-${i}`} className={`${FIELD_CLASS} w-full`}
              onPlain={(text) => change(i, { name: text })} />
          </div>
          <CommitField value={a.articleNo ?? ''} label={`${t('hardware.articleNo')} ${i + 1}`} disabled={locked} title={title} className="w-28 font-mono"
            onCommit={(text) => (text.trim() ? change(i, { articleNo: text }) : change(i, {}, 'articleNo'))} />
          <CommitField value={mmText(a.quantity, lang)} label={`${t('hardware.accessoryQty')} ${i + 1}`} disabled={locked} title={title} className="w-14 text-right font-mono" inputMode="decimal"
            onCommit={(text) => { const v = typedNumber(text); if (v && v > 0 && v <= MAX_QUANTITY && v !== a.quantity) change(i, { quantity: v }) }} />
          <span className="text-chrome-hint">{t('hardware.perPiece')}</span>
          <CommitField value={mmText(a.unitPrice, lang)} label={`${t('hardware.unitPrice')} ${i + 1}`} disabled={locked} title={title} className="w-16 text-right font-mono" inputMode="decimal"
            onCommit={(text) => { const v = typedNumber(text); if (v === undefined) change(i, {}, 'unitPrice'); else if (v !== null && v >= 0 && v !== a.unitPrice) change(i, { unitPrice: v }) }} />
          <Button variant="danger" size="sm" disabled={locked} title={title ?? t('hardware.removeAccessory')} aria-label={`${t('hardware.removeAccessory')} ${i + 1}`}
            onClick={() => store(list.filter((_, k) => k !== i))}>×</Button>
        </div>
      ))}
      <Button size="sm" disabled={locked} title={title} onClick={addAccessory}>
        + {t('hardware.addAccessory')}
      </Button>
    </div>
  )
}

/** Article number, nominal length, load capacity, accessories and (for a runner) box rules of a project item */
export function HardwareDetailsFields({ item }: { item: CustomHardwareItem }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const locked = useDesignLocked()
  const { readOnly } = useDesignHint()
  const update = useProjectStore((s) => s.updateCustomHardware)
  const title = locked ? readOnly : undefined
  const name = localName(item, lang)
  const setNumber = (key: 'nominalLengthMm' | 'loadCapacityKg', text: string): void => {
    const v = typedNumber(text)
    if (v === null || v === item[key]) return
    update(item.id, { [key]: v })
  }
  return (
    <div className="space-y-2 rounded border border-chrome-border bg-chrome-deep/40 p-2" data-testid="hardware-details">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
        <label className="flex items-center gap-1">
          <span className="text-chrome-secondary">{t('hardware.articleNo')}</span>
          <CommitField value={item.articleNo ?? ''} label={`${t('hardware.articleNo')}: ${name}`} disabled={locked} title={title} className="w-32 font-mono"
            onCommit={(text) => update(item.id, { articleNo: text.trim() ? text : undefined })} />
        </label>
        <label className="flex items-center gap-1" title={t('hardware.nominalLengthHint')}>
          <span className="text-chrome-secondary">{t('hardware.nominalLength')}</span>
          <CommitField value={mmText(item.nominalLengthMm, lang)} label={`${t('hardware.nominalLength')}: ${name}`} disabled={locked} title={title} inputMode="decimal"
            className="w-16 text-right font-mono" onCommit={(text) => setNumber('nominalLengthMm', text)} />
          <span className="text-chrome-hint">mm</span>
        </label>
        <label className="flex items-center gap-1" title={t('hardware.loadCapacityHint')}>
          <span className="text-chrome-secondary">{t('hardware.loadCapacity')}</span>
          <CommitField value={mmText(item.loadCapacityKg, lang)} label={`${t('hardware.loadCapacity')}: ${name}`} disabled={locked} title={title} inputMode="decimal"
            className="w-16 text-right font-mono" onCommit={(text) => setNumber('loadCapacityKg', text)} />
          <span className="text-chrome-hint">kg</span>
        </label>
      </div>
      <div>
        <p className="mb-1 section-label text-chrome-hint">{t('hardware.accessories')}</p>
        <AccessoriesFields item={item} />
      </div>
      {item.category === 'slides' && (
        <div>
          <p className="mb-1 section-label text-chrome-hint" title={t('hardware.rulesHint')}>{t('hardware.rules')}</p>
          <BoxRulesFields item={item} />
        </div>
      )}
    </div>
  )
}
