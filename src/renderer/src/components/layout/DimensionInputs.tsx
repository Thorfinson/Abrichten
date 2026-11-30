import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { FIELD_SM_CLASS } from '../ui/Dialog'
import { fromMm, parseInput, parseNumber } from '../../utils/units'
import { evalFormula, isFormula } from '../../utils/formulaEval'
import { isDimension, MAX_MM } from '../../utils/validateProject'
import type { Board, Unit } from '../../types/furniture'

/**
 * Small reusable dimension/transform inputs shared by the property surfaces
 * (currently the FloatingPropertiesCard overlay), on the one dense field (FIELD_SM_CLASS, decision 0297).
 */

function Vec3AxisInput({
  axis, value, onChange, name
}: {
  axis: 'x' | 'y' | 'z'
  name: string
  value: number
  onChange: (v: number) => void
}) {
  const [text, setText] = useState(String(value))
  const [invalid, setInvalid] = useState(false)
  useEffect(() => { setText(String(value)); setInvalid(false) }, [value])

  return (
    <div className="flex-1 flex items-center gap-0.5">
      <span className="section-label text-chrome-hint">{axis}</span>
      <input
        // a text field with the one number rule (utils/units.ts parseNumber): "472,3" and "1243.5" stay
        // as typed, nothing is rounded; a browser number field would drop the comma
        type="text"
        inputMode="decimal"
        aria-label={`${name} ${axis}`}
        data-testid={`vec3-${name}-${axis}`}
        value={text}
        aria-invalid={invalid || undefined}
        onChange={(e) => { setText(e.target.value); setInvalid(false) }}
        onBlur={() => {
          if (text === String(value)) return   // focus + blur alone must not change the value or add an undo step
          const num = parseNumber(text)
          // no number, or beyond what the project can load again: say so, change nothing
          if (num === null || Math.abs(num) > MAX_MM) { setInvalid(true); return }
          setText(String(num))
          if (num !== value) onChange(num)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'Escape') { setText(String(value)); setInvalid(false) }
        }}
        className={`${FIELD_SM_CLASS} w-full ${invalid ? 'border-danger!' : ''}`}
      />
    </div>
  )
}

/** Three fields for x, y, z (position in mm, rotation in degrees). Each keeps exactly what was typed. */
export function Vec3Input({
  value,
  onChange,
  name
}: {
  /** what the three fields are, for labels and tests: "position" or "rotation" */
  name: string
  value: { x: number; y: number; z: number }
  onChange: (v: { x: number; y: number; z: number }) => void
}) {
  return (
    <div className="flex gap-1">
      {(['x', 'y', 'z'] as const).map((axis) => (
        <Vec3AxisInput
          key={axis}
          axis={axis}
          name={name}
          value={value[axis]}
          onChange={(v) => onChange({ ...value, [axis]: v })}
        />
      ))}
    </div>
  )
}

export function DimInput({
  label, value, field, unit, parameters, onUpdate, formula: storedFormula
}: {
  label: string
  value: number
  field: 'width' | 'height' | 'depth'
  unit: Unit
  parameters: Record<string, number>
  lang: 'de' | 'en'
  onUpdate: (updates: Partial<Board>) => void
  /** The board's formula for this field (e.g. board.widthFormula); the field then shows it instead of the number. */
  formula?: string
}) {
  const { t } = useTranslation()
  const shown = storedFormula ?? String(fromMm(value, unit))
  const [text, setText] = useState(shown)
  const [invalid, setInvalid] = useState(false)
  useEffect(() => { setText(shown); setInvalid(false) }, [shown])

  const formula = isFormula(text)
  const formulaKey = `${field}Formula` as const

  /** The board update for the typed text, or null when it is no usable size. */
  const parse = (): Partial<Board> | null => {
    if (formula) {
      const result = evalFormula(text, parameters)
      const mm = result === null ? null : Math.round(result * 10) / 10
      // Save both the resolved value and the raw formula string (without the optional '=')
      return mm !== null && isDimension(mm) ? { [field]: mm, [formulaKey]: text.trim().replace(/^=\s*/, '') } : null
    }
    const mm = parseInput(text, unit)
    // Clear formula string when numeric value is entered
    return mm !== null && isDimension(mm) ? { [field]: mm, [formulaKey]: undefined } : null
  }

  const commit = () => {
    // only an edit commits: focus + blur keeps the formula and adds no undo step
    if (text.trim() === shown.trim()) { setInvalid(false); return }
    const updates = parse()
    setInvalid(!updates)
    if (updates) onUpdate(updates)
  }

  const invalidHint = t('board.dimInvalid')

  return (
    <div className="flex items-center gap-2 mb-1">
      <label
        className="text-meta text-chrome-hint w-14"
        title={t('board.dimFormulaHint')}
      >{label}</label>
      <div className="relative flex-1">
        <input
          data-testid={`dim-${field}`}
          type="text"
          value={text}
          aria-invalid={invalid || undefined}
          onChange={(e) => { setText(e.target.value); setInvalid(false) }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            if (e.key === 'Escape') { e.preventDefault(); setText(shown); setInvalid(false) }
          }}
          className={`${FIELD_SM_CLASS} w-full font-mono ${
            formula || invalid ? 'pr-5 ' : ''}${
            invalid ? 'ring-1 ring-danger border-danger! text-danger! bg-danger/10!'
              : formula ? 'border-action! text-info! bg-action/10!' : ''
          }`}
          title={invalid ? invalidHint : formula ? t('board.dimFormula') : undefined}
        />
        {invalid ? (
          <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-label font-bold text-danger select-none pointer-events-none">
            !
          </span>
        ) : formula && (
          <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-label font-bold text-info select-none pointer-events-none">
            =
          </span>
        )}
      </div>
      <span className="text-meta text-chrome-hint">{formula ? 'mm' : unit}</span>
    </div>
  )
}
