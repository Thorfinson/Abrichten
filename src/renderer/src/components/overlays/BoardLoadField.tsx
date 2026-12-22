import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { isLoadKg, MAX_LOAD_KG } from '../../utils/validateProject'
import { getMaterialById } from '../../data/materials'
import { boardWeightKg, bulkOf, solidWeightKg, takesPayload } from '../../services/static-sim'
import { DEFLECTION_CASES, type Board, type DeflectionCase, type PlacedLoad } from '../../types/furniture'
import { DEFLECTION_CASES as DEFLECTION_CASES_LIMITS, isDeflectionLimit, OWN_DEFLECTION_RANGE } from '../../services/static-calc'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { formatPlain, numberFieldValue } from '../../utils/units'
import { FIELD_SM_CLASS } from '../ui/Dialog'
import { EstimatedMark } from '../ui/EstimatedMark'

interface BoardLoadFieldProps {
  assemblyId: string
  board: Board
}

interface KgFieldProps {
  id?: string
  /** Stored value; undefined = empty (the global payload) */
  value: number | undefined
  /** Empty is allowed (commits undefined) */
  optional?: boolean
  placeholder?: string
  ariaLabel?: string
  /** Input step; 'any' for weights with decimals (a datasheet's 37.8 kg) */
  step?: number | 'any'
  testId: string
  onCommit: (kg: number | undefined) => void
  /** Which numbers it takes (default: a load in kg, utils/validateProject isLoadKg) and its bounds */
  valid?: (v: number) => boolean
  min?: number
  max?: number
}

/**
 * A kg field that commits on blur or Enter (one undo step); Esc puts the stored value
 * back. A half-typed or out-of-range number keeps the stored value.
 */
function KgField({ id, value, optional, placeholder, ariaLabel, step = 1, testId, onCommit, valid = isLoadKg, min = 0, max = MAX_LOAD_KG }: KgFieldProps) {
  const stored = value === undefined ? '' : String(value)
  const [draft, setDraft] = useState(stored)
  const editing = useRef(false)
  useEffect(() => { if (!editing.current) setDraft(stored) }, [stored])

  const commit = (input: HTMLInputElement): void => {
    // A half-typed number ("1e", "-") reads as "": keep the stored value instead of clearing it
    if (input.validity.badInput) { setDraft(stored); return }
    const text = draft.trim()
    const kg = text === '' ? undefined : (numberFieldValue(text) ?? NaN)
    if ((kg === undefined && !optional) || (kg !== undefined && !valid(kg))) { setDraft(stored); return }
    if (kg !== value) onCommit(kg)
  }

  return (
    <input
      id={id}
      type="number"
      min={min}
      max={max}
      step={step}
      inputMode="decimal"
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      data-testid={testId}
      onFocus={() => { editing.current = true }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => {
        if (!editing.current) return   // Esc already reverted
        editing.current = false
        commit(e.currentTarget)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        else if (e.key === 'Escape') {
          e.preventDefault()   // Esc reverts the field; it must not also deselect the board
          editing.current = false
          setDraft(stored)
          e.currentTarget.blur()
        }
      }}
      className={`${FIELD_SM_CLASS} w-16 text-right`}
    />
  )
}

/**
 * Loads on one board for the load simulation: its payload (Board.loadKg; empty = the
 * global payload per shelf, shown as the placeholder) and the loads placed on it with
 * "Last setzen" (Board.loads), each with its weight and a remove button.
 */
export function BoardLoadField({ assemblyId, board }: BoardLoadFieldProps) {
  const { t } = useTranslation()
  const id = useId()
  const globalKg = useUIStore((s) => s.staticLoadKg)
  const customMaterials = useProjectStore((s) => s.project.customMaterials)
  // empty: the payload per shelf, unless the part role holds nothing (a rail, a plinth …: then none)
  const material = getMaterialById(board.materialId, customMaterials)
  const takes = takesPayload(board, material)
  const hint = takes ? t('sim.boardLoadHint', { kg: globalKg })
    // thick metal of which nothing says whether it is a part at all (decision 0471): not its role keeps the payload off
    : bulkOf(board, material) === 'unclear' ? t('sim.boardLoadHintThick')
    : t('sim.boardLoadHintNone', { role: board.role ? t(`role.${board.role}`) : '' })
  // a load is part of the design: no field in the assembly workspace (store/designLock.ts)
  const locked = useDesignLocked()
  const update = (patch: Partial<Board>): void => useProjectStore.getState().updateBoard(assemblyId, board.id, patch)
  const setLoad = (loadId: string, next: PlacedLoad | null): void => {
    const loads = (board.loads ?? []).flatMap((l) => (l.id !== loadId ? [l] : next ? [next] : []))
    update({ loads: loads.length ? loads : undefined })
  }

  if (locked) return null
  return (
    <div>
      <div className="flex items-center gap-2" title={hint}>
        <label htmlFor={id} className="section-label text-chrome-hint shrink-0">
          {t('sim.boardLoad')}
        </label>
        <KgField
          id={id}
          value={board.loadKg}
          optional
          placeholder={takes ? String(globalKg) : '0'}
          testId="board-load-field"
          onCommit={(kg) => update({ loadKg: kg })}
        />
        <span className="text-meta text-chrome-muted">kg</span>
      </div>
      {board.loads && board.loads.length > 0 && (
        <div className="mt-2" data-testid="board-placed-loads">
          <div className="section-label text-chrome-hint mb-1">{t('sim.placedLoads')}</div>
          {board.loads.map((l) => (
            <div key={l.id} className="flex items-center gap-2 py-0.5" data-testid="board-placed-load">
              <span className="text-meta text-chrome-secondary tabular-nums flex-1">
                {t('sim.placedLoadAt', { x: Math.round(l.x + l.w / 2), z: Math.round(l.z + l.d / 2) })}
              </span>
              <KgField
                value={l.kg}
                ariaLabel={t('sim.placedLoads')}
                testId="board-placed-load-kg"
                onCommit={(kg) => { if (kg !== undefined) setLoad(l.id, { ...l, kg }) }}
              />
              <span className="text-meta text-chrome-muted">kg</span>
              <button
                onClick={() => setLoad(l.id, null)}
                aria-label={t('sim.deleteLoad')}
                title={t('sim.deleteLoad')}
                data-testid="board-placed-load-delete"
                className="w-5 h-5 rounded text-chrome-muted hover:text-danger hover:bg-chrome-hover leading-none"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * The part's weight for the load simulation (Board.weightKg; empty = volume × density,
 * shown as the placeholder), e.g. an appliance from its datasheet. Thick metal or glass that may be solid or hollow has no
 * weight while the field is empty (services/static-sim bulkOf 'unclear'): it shows "?", and the hint names what it weighs
 * solid, the number the reason of "not checked" asks for.
 */
export function BoardWeightField({ assemblyId, board }: BoardLoadFieldProps) {
  const { t, i18n } = useTranslation()
  const id = useId()
  const locked = useDesignLocked()
  const customMaterials = useProjectStore((s) => s.project.customMaterials)
  const material = getMaterialById(board.materialId, customMaterials)
  const empty = { ...board, weightKg: undefined }
  const unclear = bulkOf(empty, material) === 'unclear'
  const fromMaterial = Math.round((unclear ? solidWeightKg(board, material) : boardWeightKg(empty, material)) * 10) / 10
  const hint = t(unclear ? 'sim.boardWeightHintThick' : 'sim.boardWeightHint', { kg: formatPlain(fromMaterial, i18n.language) })

  // a weight is part of the design: no field in the assembly workspace (store/designLock.ts)
  if (locked) return null
  // with the weight, the deflection limit the part is checked against (decision 0163), for every part
  return (
    <>
    <div className="flex items-center gap-2" title={hint}>
      <label htmlFor={id} className="section-label text-chrome-hint shrink-0">
        {t('sim.boardWeight')}
      </label>
      <KgField
        id={id}
        value={board.weightKg}
        optional
        step="any"
        placeholder={unclear ? '?' : String(fromMaterial)}
        testId="board-weight-field"
        // a weight taken away takes what was said of where it came from with it (decision 0364)
        onCommit={(kg) => useProjectStore.getState().updateBoard(assemblyId, board.id, kg === undefined && board.weightBasis ? { weightKg: kg, weightBasis: undefined } : { weightKg: kg })}
      />
      <span className="text-meta text-chrome-muted">kg</span>
    </div>
    {/* a weight the assistant filled in, confirmed by no person yet: estimated, and said here (decision 0364) */}
    {board.weightKg !== undefined && <EstimatedMark kind="weight" owner={board} testId="board-weight-estimated" />}
    <BoardDeflectionField assemblyId={assemblyId} board={board} />
    </>
  )
}

/**
 * The part's deflection limit for the load simulation (Board.deflectionLimit, decision 0163): empty = by its material
 * (span/300, stone and what carries it span/720), a case with its sourced limit, or its own span divisor N (span/N).
 */
export function BoardDeflectionField({ assemblyId, board }: BoardLoadFieldProps) {
  const { t } = useTranslation()
  const id = useId()
  const locked = useDesignLocked()
  // a limit is part of the design: no field in the assembly workspace (store/designLock.ts)
  if (locked) return null
  const v = board.deflectionLimit
  const choice = v === undefined ? '' : typeof v === 'number' ? 'own' : v
  const set = (next: Board['deflectionLimit']): void => useProjectStore.getState().updateBoard(assemblyId, board.id, { deflectionLimit: next })
  return (
    <div className="flex items-center gap-2 mt-2" title={t('sim.deflectionLimitHint')}>
      <label htmlFor={id} className="section-label text-chrome-hint shrink-0">
        {t('sim.deflectionLimit')}
      </label>
      <select
        id={id}
        value={choice}
        data-testid="board-deflection-limit"
        onChange={(e) => {
          const c = e.target.value
          set(c === '' ? undefined : c === 'own' ? (typeof v === 'number' ? v : DEFLECTION_CASES_LIMITS.shelf.warning) : (c as DeflectionCase))
        }}
        className={`${FIELD_SM_CLASS} min-w-0 flex-1`}
      >
        <option value="">{t('sim.deflectionCase.default')}</option>
        {DEFLECTION_CASES.map((c) => <option key={c} value={c}>{t(`sim.deflectionCase.${c}`)}</option>)}
        <option value="own">{t('sim.deflectionCase.own')}</option>
      </select>
      {typeof v === 'number' && (
        <>
          <span className="text-meta text-chrome-muted">L /</span>
          <KgField
            value={v}
            ariaLabel={t('sim.deflectionCase.own')}
            testId="board-deflection-own"
            valid={(n) => typeof n === 'number' && isDeflectionLimit(n)}
            min={OWN_DEFLECTION_RANGE[0]}
            max={OWN_DEFLECTION_RANGE[1]}
            onCommit={(n) => { if (n !== undefined) set(n) }}
          />
        </>
      )}
    </div>
  )
}
