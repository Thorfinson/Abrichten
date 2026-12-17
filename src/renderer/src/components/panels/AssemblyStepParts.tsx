import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { stepIsEmpty, type AssemblyPlan } from '../../utils/assemblySteps'
import { glueLines, type Translate } from '../../utils/assemblyInstructions'
import type { InsertWay } from '../../utils/insertionPaths'
import { partRefs, shortPartName } from '../../utils/partRef'
import { useTexts } from '../../hooks/useTexts'
import type { Project } from '../../types/furniture'
import { CHECK_CLASS, FIELD_SM_CLASS } from '../ui/Dialog'
import { PartRef } from '../ui/PartRef'
import { ShownText } from '../ui/ShownText'
import { BTN, LABEL } from './AssemblyLevels'
import { StateDot, StateMark, StepLineList } from './StepLines'
import { saidText } from '../../utils/saidText'

/** The value of "not planned" among the steps a part can be moved to */
const UNPLANNED = '__unplanned'
const SELECT = `${FIELD_SM_CLASS} min-w-0 flex-1`
const OPTION = 'bg-chrome-deep text-chrome-text'
const ICON = 'shrink-0 w-5 h-5 grid place-items-center rounded text-chrome-muted hover:text-chrome-text hover:bg-white/10'
/** A mark of a row that is no state: two people (the workspace's hue, as in the step list), a compensating part */
const MARK = 'shrink-0 font-mono text-meta leading-4 px-1 rounded'

/** What a row says about its part besides its number and name, from the checks of the step */
export interface PartRowFacts {
  /** the way it comes in (utils/insertionPaths wayIn); missing: no way is free, or not worked out */
  way?: InsertWay
  /** it cannot be put in any more, or it is not known whether it can */
  insert?: 'blocked' | 'unknown'
  /** the part two people are needed for */
  twoPeople?: boolean
  /** made to measure after a site survey: cut only after measuring */
  toMeasure?: boolean
  /** it takes up a tolerance */
  compensates?: boolean
}

/**
 * The parts of the shown step, once, as rows (decisions 0292, 0322): the box to check, the part's number as a chip
 * (a click selects and frames it in the model), its name in short (the whole name on hover; a click opens its hand
 * move), the way it comes in, and marks for two people, a part cut after a survey and a compensating part. Every other
 * line of the step names a part by its chip only. Rows are checked to move several at once with the one "move to step
 * …" of the list, and the checked rows are what "Split" takes; a row's menu (⋯) moves that one part and is shown with
 * the step's other planning tools ("Edit", decision 0324). Which rows are
 * checked is the step panel's (`checked`, of the shown step only), not the model's selection.
 */
export function AssemblyStepParts({ project, plan, index, checked, setChecked, toAdd, facts, editing, onOpen }: {
  project: Project
  plan: AssemblyPlan
  index: number
  /** The checked rows: ids of parts of the shown step */
  checked: readonly string[]
  setChecked: (ids: string[]) => void
  /** The selected parts that are not in the shown step, for "add selection" */
  toAdd: readonly string[]
  /** What each row says about its part, by id */
  facts: ReadonlyMap<string, PartRowFacts>
  /** The planning tools are shown (the step panel's "Edit", decision 0324): each row has its menu */
  editing: boolean
  onOpen: (id: string) => void
}) {
  const { t } = useTranslation()
  const tx = useTexts()
  // the row whose menu is open: one at a time
  const [menu, setMenu] = useState<string | null>(null)
  const current = plan.steps[index]
  if (!current) return null
  const refs = partRefs(project.assemblies, tx)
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
        <option key={s.step.id} value={s.step.id} disabled={i === index} className={OPTION}>{`${i + 1} · ${saidText(tx, 'step', s.step, 'title')}`}</option>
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
          {ids.length > 0 && <span className="font-mono text-meta text-chrome-muted tabular-nums">{ids.length}</span>}
        </div>
        {toAdd.length > 0 && (
          <button type="button" className={BTN} onClick={() => useProjectStore.getState().assignBoardsToStep([...toAdd], current.step.id)}>
            {t('montage.addSelection', { count: toAdd.length })}
          </button>
        )}
      </div>

      {/* the one picker of the list: the checked rows to another step */}
      {checked.length > 0 && (
        <div className="flex items-center gap-1.5 mb-1 text-meta" data-testid="assembly-parts-bulk">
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
          {current.glued.length > 0 ? (
            <>
              <p className="mb-1 text-meta text-chrome-secondary">{t('montage.glue.about', { count: current.glued.length })}</p>
              <StepLineList lines={glueLines(plan, index, t as unknown as Translate)} testId="assembly-step-glued" />
            </>
          ) : <p className="text-meta italic text-chrome-muted">{t('montage.noParts')}</p>}
          {/* E30: an empty step shows the parts not planned yet faint in the view, to be picked and added */}
          {plan.unplanned.length > 0 && stepIsEmpty(project.assemblySteps, index) && (
            <p className="mt-1 text-meta text-chrome-muted" data-testid="assembly-unplanned-shown">{t('montage.unplannedShown')}</p>
          )}
        </>
      ) : (
        <ul data-testid="assembly-step-parts">
          {current.boards.map((p) => {
            const id = p.board.id
            const title = refs.get(id)?.title ?? id
            const f = facts.get(id) ?? {}
            // the row's chip shows the part's label right before the name: in short, in the window's language, with its marks
            const shown = refs.get(id)?.shown
            const short = shown ? <ShownText shown={{ ...shown, text: shortPartName(shown.text) }} /> : id
            const open = menu === id
            return (
              <li key={id} className="text-meta" data-checked={isChecked.has(id) || undefined} data-part={id}>
                <div className="flex items-center gap-1.5 h-5">
                  <input type="checkbox" className={CHECK_CLASS} checked={isChecked.has(id)}
                    onChange={() => setChecked(isChecked.has(id) ? checked.filter((x) => x !== id) : [...checked, id])}
                    aria-label={t('montage.checkPart', { part: title })} data-testid="assembly-part-check" />
                  <PartRef id={id} className="shrink-0" />
                  {/* the name in short; whole on hover; a click opens the hand move of the part (level 3) */}
                  <button type="button" className="flex-1 min-w-0 truncate text-left text-chrome-secondary hover:text-chrome-text"
                    onClick={() => onOpen(id)} title={`${title} – ${t('montage.level.open')}`} aria-label={`${t('montage.level.open')}: ${title}`}
                    data-testid="assembly-open-part">{short}</button>
                  {f.insert && <span className="shrink-0" title={t(f.insert === 'blocked' ? 'montage.markInsert' : 'montage.markInsertUnknown')}><StateDot state={f.insert === 'blocked' ? 'critical' : 'unknown'} /></span>}
                  {f.way && <span className="shrink-0 text-chrome-muted" title={t(`montage.insert.from.${f.way}`)} data-testid="assembly-part-way" data-way={f.way}>{t(`montage.insert.short.${f.way}`)}</span>}
                  {f.twoPeople && <span className={`${MARK} bg-ws-assembly/30 text-chrome-text`} title={t('montage.twoPeopleMark')} aria-label={t('montage.twoPeopleMark')} data-mark="twoPeople">2×</span>}
                  {f.toMeasure && <StateMark state="warning" title={t('montage.mark.toMeasure')} mark="toMeasure">✂</StateMark>}
                  {f.compensates && <span className={`${MARK} bg-white/10 text-chrome-secondary`} title={t('montage.mark.compensates')} aria-label={t('montage.mark.compensates')} data-mark="compensates">±</span>}
                  {editing && (
                    <button type="button" className={`${ICON} ${open ? 'bg-white/10 text-chrome-text' : ''}`} onClick={() => setMenu(open ? null : id)}
                      title={t('montage.partMenu', { part: title })} aria-label={t('montage.partMenu', { part: title })} aria-expanded={open}
                      data-testid="assembly-part-menu">⋯</button>
                  )}
                </div>
                {/* the row's menu: this one part to another step */}
                {open && editing && (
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
