import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { stepIsEmpty, type AssemblyPlan, type PlacedBoard } from '../../utils/assemblySteps'
import { assemblyPath } from '../../utils/assemblyTree'
import type { Project } from '../../types/furniture'
import { CHECK_CLASS } from '../ui/Dialog'
import { BTN, LABEL } from './AssemblyLevels'

/** The value of "not planned" among the steps a part can be moved to */
const UNPLANNED = '__unplanned'
const SELECT = 'min-w-0 flex-1 text-[11px] bg-chrome-deep border border-chrome-border text-chrome-text rounded px-1 py-0.5 outline-none focus:border-action'
const OPTION = 'bg-chrome-deep text-chrome-text'
const ICON = 'shrink-0 w-5 h-5 grid place-items-center rounded text-chrome-muted hover:text-chrome-text hover:bg-white/10'

/**
 * The parts of the shown step (decision 0292). A row picks its part in the model, opens its hand move (›) and has a
 * menu (⋯) that moves that one part to another step. Rows are checked to move several at once with the one
 * "move to step …" of the list (where every row had its own picker before), and the checked rows are what "Split"
 * takes. Which rows are checked is the step panel's (`checked`, of the shown step only), not the model's selection.
 */
export function AssemblyStepParts({ project, plan, index, checked, setChecked, toAdd, labels, titleOf, dims, onOpen }: {
  project: Project
  plan: AssemblyPlan
  index: number
  /** The checked rows: ids of parts of the shown step */
  checked: readonly string[]
  setChecked: (ids: string[]) => void
  /** The selected parts that are not in the shown step, for "add selection" */
  toAdd: readonly string[]
  /** The part labels (hooks/usePartLabels) */
  labels: ReadonlyMap<string, string>
  titleOf: (p: PlacedBoard) => string
  dims: (p: PlacedBoard) => string
  onOpen: (id: string) => void
}) {
  const { t } = useTranslation()
  const selectBoard = useUIStore((s) => s.selectBoard)
  // the row whose menu is open: one at a time
  const [menu, setMenu] = useState<string | null>(null)
  const current = plan.steps[index]
  if (!current) return null
  const ids = current.boards.map((p) => p.board.id)
  const isChecked = new Set(checked)
  const all = ids.length > 0 && ids.every((id) => isChecked.has(id))
  const move = (boardIds: string[], to: string): void => {
    if (!to || to === current.step.id) return
    useProjectStore.getState().assignBoardsToStep(boardIds, to === UNPLANNED ? null : to)
    setChecked(checked.filter((id) => !boardIds.includes(id)))
    setMenu(null)
  }
  const options = (
    <>
      {plan.steps.map((s, i) => (
        <option key={s.step.id} value={s.step.id} disabled={i === index} className={OPTION}>{`${i + 1} · ${s.step.title}`}</option>
      ))}
      <option value={UNPLANNED} className={OPTION}>{t('montage.unplan')}</option>
    </>
  )

  return (
    <section data-testid="assembly-step-parts-section">
      <div className="flex items-center justify-between gap-1.5 mb-1">
        <div className="flex items-center gap-1.5 min-w-0">
          {ids.length > 0 && (
            <input type="checkbox" className={CHECK_CLASS} checked={all}
              ref={(el) => { if (el) el.indeterminate = !all && checked.length > 0 }}
              onChange={() => setChecked(all ? [] : ids)}
              aria-label={t('montage.checkAllParts')} title={t('montage.checkAllParts')} data-testid="assembly-parts-check-all" />
          )}
          <h4 className={LABEL}>{t('montage.parts')}</h4>
        </div>
        {toAdd.length > 0 && (
          <button type="button" className={BTN} onClick={() => useProjectStore.getState().assignBoardsToStep([...toAdd], current.step.id)}>
            {t('montage.addSelection', { count: toAdd.length })}
          </button>
        )}
      </div>

      {/* the one picker of the list: the checked rows to another step */}
      {checked.length > 0 && (
        <div className="flex items-center gap-1.5 mb-1 text-[11px]" data-testid="assembly-parts-bulk">
          <span className="shrink-0 text-chrome-secondary" data-testid="assembly-parts-checked">{t('montage.partsChecked', { count: checked.length })}</span>
          <select value="" onChange={(e) => move([...checked], e.target.value)} className={SELECT}
            aria-label={t('montage.moveCheckedTo', { count: checked.length })} data-testid="assembly-parts-move">
            <option value="" disabled className={OPTION}>{t('montage.moveToPick')}</option>
            {options}
          </select>
          <button type="button" className={ICON} onClick={() => setChecked([])} title={t('montage.uncheckParts')} aria-label={t('montage.uncheckParts')}>×</button>
        </div>
      )}

      {current.boards.length === 0 ? (
        <>
          <p className="text-[11px] italic text-chrome-muted">{t('montage.noParts')}</p>
          {/* E30: an empty step shows the parts not planned yet faint in the view, to be picked and added */}
          {plan.unplanned.length > 0 && stepIsEmpty(project.assemblySteps, index) && (
            <p className="mt-1 text-[11px] text-chrome-muted" data-testid="assembly-unplanned-shown">{t('montage.unplannedShown')}</p>
          )}
        </>
      ) : (
        <ul className="space-y-0.5" data-testid="assembly-step-parts">
          {current.boards.map((p) => {
            const id = p.board.id
            const title = titleOf(p)
            const open = menu === id
            return (
              <li key={id} className="text-[11px]" data-checked={isChecked.has(id) || undefined}>
                <div className="flex items-center gap-1.5">
                  <input type="checkbox" className={CHECK_CLASS} checked={isChecked.has(id)}
                    onChange={() => setChecked(isChecked.has(id) ? checked.filter((x) => x !== id) : [...checked, id])}
                    aria-label={t('montage.checkPart', { part: title })} data-testid="assembly-part-check" />
                  <button
                    type="button"
                    className="flex-1 min-w-0 text-left truncate hover:text-action"
                    onClick={() => selectBoard(p.assemblyId, id)}
                    title={assemblyPath(project.assemblies, p.assemblyId)}
                  >
                    <span className="font-mono text-chrome-secondary">{labels.get(id)}</span> {p.board.name} <span className="text-chrome-muted font-mono">{dims(p)}</span>
                  </button>
                  <button type="button" className={ICON} onClick={() => onOpen(id)}
                    title={t('montage.level.open')} aria-label={`${t('montage.level.open')}: ${title}`} data-testid="assembly-open-part">›</button>
                  <button type="button" className={`${ICON} ${open ? 'bg-white/10 text-chrome-text' : ''}`} onClick={() => setMenu(open ? null : id)}
                    title={t('montage.partMenu', { part: title })} aria-label={t('montage.partMenu', { part: title })} aria-expanded={open}
                    data-testid="assembly-part-menu">⋯</button>
                </div>
                {/* the row's menu: this one part to another step */}
                {open && (
                  <div className="mt-0.5 mb-1 ml-5 flex items-center gap-1.5" data-testid="assembly-part-menu-body" data-escape-own
                    onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setMenu(null) } }}>
                    <span className="shrink-0 text-chrome-muted">{t('montage.moveTo')}</span>
                    <select autoFocus value={current.step.id} onChange={(e) => move([id], e.target.value)} className={SELECT}
                      aria-label={`${t('montage.moveTo')}: ${title}`} data-testid="assembly-part-move">
                      {options}
                    </select>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
