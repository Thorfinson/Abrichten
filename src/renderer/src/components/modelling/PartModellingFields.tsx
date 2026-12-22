import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { CommitInput } from '../ui/CommitInput'
import { TextField } from '../ui/TextField'
import { COMPENSATION_KINDS, type Board, type Compensation, type CompensationKind } from '../../types/furniture'
import { compensationNoteText, compensationNotes, isCompensationWarning } from '../../utils/compensation'
import { numberFieldValue } from '../../utils/units'
import { usePartTitle } from './ToolDialog'
import { useTexts } from '../../hooks/useTexts'
import { STATE_CLASSES } from '../../utils/stateColors'
import { activeAssemblies } from '../../utils/activeParts'
import { pieceNote, pieceOfPart, pieceProblemTexts, pieces } from '../../utils/pieces'
import { onePartOf } from '../../utils/supplyUnits'
import { chainSizes, toleranceChains } from '../../utils/toleranceChains'
import { mmText } from '../../utils/keyDims'
import { cleanMark, MAX_WRITTEN_MARK } from '../../utils/partLabel'
import { CardField, type ShowField } from '../overlays/CardField'
import { FIELD_SM_CLASS } from '../ui/Dialog'

const SELECT = `${FIELD_SM_CLASS} w-full`
const FIELD = `${FIELD_SM_CLASS} w-14 text-right`
const OPTION = 'bg-gray-800 text-white'

/**
 * Fields of the properties card for the modelling tools: whether the part takes up a tolerance (a shim, a foot, a
 * levelling strip: Board.compensation, decision 0153) with how much along which axis, and the key dimensions that name
 * it; whether it carries what rests on it or nothing but itself (Board.carriesNothing, decision 0220); what is written on
 * the cut piece (Board.writtenMark, decision 0467); and why its material differs from the others of its role (Board.materialReason, decision 0152).
 */
// design-lock-ok: shown only inside FloatingPropertiesCard, which the assembly workspace leaves out
export function PartModellingFields({ assemblyId, board, show }: { assemblyId: string; board: Board; show: ShowField }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const project = useProjectStore((s) => s.project)
  const setCompensation = useProjectStore((s) => s.setCompensation)
  const setMaterialReason = useProjectStore((s) => s.setMaterialReason)
  const updateBoard = useProjectStore((s) => s.updateBoard)
  const title = usePartTitle()
  // a note's and a key dimension's name in the window's language (spec 13)
  const tx = useTexts()
  const c = board.compensation
  const put = (next: Partial<Compensation>): void => setCompensation(assemblyId, board.id, { ...(c ?? { kind: 'shim', axis: 'y' }), ...next })
  const mm = (text: string): number | undefined => { const n = numberFieldValue(text); return n !== null && n >= 0 ? n : undefined }
  const notes = compensationNotes(project).filter((n) => n.partId === board.id)
  // the pieces of several plates among the parts that count, and the plates of this part's assembly it can be a leg of
  const counting = activeAssemblies(project).flatMap((a) => a.boards)
  const found = pieces(counting)
  const piece = pieceOfPart(found.pieces, board.id)
  const isMain = piece?.main.id === board.id
  const mains = (project.assemblies.find((a) => a.id === assemblyId)?.boards ?? []).filter((b) => b.id !== board.id && !b.pieceOf)
  const problems = pieceProblemTexts(found, (k, v) => t(k, v ?? {}), title).filter((x) => x.partIds.includes(board.id))
  // the sizes measured after machining (Project.measured, decision 0226), and which of the part's sizes lie in a
  // tolerance chain of a key dimension
  const setMeasured = useProjectStore((s) => s.setMeasured)
  const measured = project.measured?.[board.id]
  const inChains = project.keyDimensions?.length || counting.some((b) => b.installation?.niche) ? chainSizes(toleranceChains(project)).get(board.id) ?? [] : []

  return (
    <div data-testid="part-modelling">
      {/* each field shows when it is set or a check asks about it, else waits under "+ N more" (utils/cardFields);
          what the checks say about the part is said whatever is shown */}
      <CardField id="compensation" show={show}>
      <div className="text-meta text-chrome-hint mt-2 mb-1">{t('modelling.comp.label')}</div>
      <select value={c?.kind ?? ''} aria-label={t('modelling.comp.label')} className={SELECT} data-testid="comp-kind" title={t('modelling.comp.hint')}
        onChange={(e) => (e.target.value ? put({ kind: e.target.value as CompensationKind, ...(c ? {} : { plusMm: 10 }) }) : setCompensation(assemblyId, board.id, null))}>
        <option value="" className={OPTION}>{t('modelling.comp.none')}</option>
        {COMPENSATION_KINDS.map((k) => <option key={k} value={k} className={OPTION}>{t(`modelling.comp.kind.${k}`)}</option>)}
      </select>
      {c && (
        <div className="mt-1 flex flex-wrap items-center gap-1 text-meta text-white/60">
          <select value={c.axis} onChange={(e) => put({ axis: e.target.value as Compensation['axis'] })} aria-label={t('modelling.comp.axisLabel')} className={`${SELECT} w-auto`} data-testid="comp-axis">
            {(['y', 'x', 'z'] as const).map((a) => <option key={a} value={a} className={OPTION}>{t(`modelling.comp.axis.${a}`)}</option>)}
          </select>
          <span>−</span>
          <CommitInput key={`m-${c.minusMm}`} type="number" min={0} value={c.minusMm ?? ''} aria-label={t('modelling.comp.minus')} className={FIELD} data-testid="comp-minus"
            onCommit={(text) => put({ minusMm: mm(text) })} />
          <span>+</span>
          <CommitInput key={`p-${c.plusMm}`} type="number" min={0} value={c.plusMm ?? ''} aria-label={t('modelling.comp.plus')} className={FIELD} data-testid="comp-plus"
            onCommit={(text) => put({ plusMm: mm(text) })} />
          <span>mm</span>
          {/* the note in the window's language, the other behind its chip (spec 13) */}
          <div className="w-full min-w-0">
            <TextField target={{ board: board.id }} owner={board} path="compensation.note" testId="comp-note-field"
              placeholder={t('modelling.comp.note')} label={t('modelling.comp.note')} className={`${FIELD} w-full text-left`}
              onPlain={(text) => put({ note: text.trim() || undefined })} />
          </div>
        </div>
      )}
      </CardField>
      {notes.map((n) => (
        <div key={n.check.dim.id} className={`mt-0.5 text-meta ${isCompensationWarning(n) ? STATE_CLASSES.warning.soft : 'text-white/50'}`} data-testid="comp-note">
          {compensationNoteText(n, (k, v) => t(k, v ?? {}), lang, title, tx)}
        </div>
      ))}
      {/* whether the part carries what rests on it, or nothing but itself (Board.carriesNothing, decision 0220) */}
      <CardField id="carries" show={show}>
      <div className="text-meta text-chrome-hint mt-2 mb-1">{t('modelling.idle.label')}</div>
      <select value={board.carriesNothing === undefined ? '' : board.carriesNothing ? 'nothing' : 'carries'} aria-label={t('modelling.idle.label')} className={SELECT}
        data-testid="carries-nothing" title={t('modelling.idle.hint')}
        onChange={(e) => updateBoard(assemblyId, board.id, { carriesNothing: e.target.value === '' ? undefined : e.target.value === 'nothing' })}>
        <option value="" className={OPTION}>{t('modelling.idle.unset')}</option>
        <option value="carries" className={OPTION}>{t('modelling.idle.carries')}</option>
        <option value="nothing" className={OPTION}>{t('modelling.idle.nothing')}</option>
      </select>
      </CardField>
      {/* a leg of a piece of several plates (an angle, a channel: Board.pieceOf, decision 0223) */}
      <CardField id="pieceOf" show={show}>
      <div className="text-meta text-chrome-hint mt-2 mb-1">{t('modelling.piece.label')}</div>
      <select value={board.pieceOf ?? ''} aria-label={t('modelling.piece.label')} className={SELECT} data-testid="piece-of" title={t('modelling.piece.hint')}
        disabled={isMain}
        onChange={(e) => updateBoard(assemblyId, board.id, { pieceOf: e.target.value || undefined })}>
        <option value="" className={OPTION}>{isMain ? t('modelling.piece.main') : t('modelling.piece.own')}</option>
        {mains.map((b) => <option key={b.id} value={b.id} className={OPTION}>{title(b.id)}</option>)}
        {board.pieceOf && !mains.some((b) => b.id === board.pieceOf) && <option value={board.pieceOf} className={OPTION}>{title(board.pieceOf)}</option>}
      </select>
      </CardField>
      {piece && <div className="mt-0.5 text-meta text-white/50" data-testid="piece-section">{pieceNote(found.pieces, board.id, (k, v) => t(k, v ?? {}), title, onePartOf(project))}</div>}
      {problems.map((x, i) => <div key={i} className={`mt-0.5 text-meta ${STATE_CLASSES.warning.soft}`} data-testid="piece-problem">{x.text}</div>)}
      {/* what was written on the cut piece in the workshop (Board.writtenMark, decision 0467) */}
      <CardField id="writtenMark" show={show}>
      <div className="text-meta text-chrome-hint mt-2 mb-1" title={t('modelling.mark.hint')}>{t('modelling.mark.label')}</div>
      <CommitInput value={board.writtenMark ?? ''} maxLength={MAX_WRITTEN_MARK} placeholder={t('modelling.mark.placeholder')} aria-label={t('modelling.mark.label')}
        title={t('modelling.mark.hint')} className={SELECT} data-testid="written-mark"
        onCommit={(text) => updateBoard(assemblyId, board.id, { writtenMark: cleanMark(text) || undefined })} />
      </CardField>
      <CardField id="measured" show={show}>
      <div className="text-meta text-chrome-hint mt-2 mb-1" title={t('modelling.measured.hint')}>{t('modelling.measured.label')}</div>
      <div className="flex items-center gap-1 text-meta text-white/60" data-testid="measured-sizes">
        {(['width', 'height', 'depth'] as const).map((dim) => (
          <CommitInput key={`${dim}-${measured?.[dim]}`} type="number" min={0} step="0.1" value={measured?.[dim] ?? ''} placeholder={String(board[dim])}
            aria-label={`${t('modelling.measured.label')}: ${t(`keyDims.chain.dim.${dim}`)}`} title={t(`keyDims.chain.dim.${dim}`)} className={FIELD} data-testid={`measured-${dim}`}
            onCommit={(text) => { const n = numberFieldValue(text); setMeasured(board.id, { ...measured, [dim]: n !== null && n > 0 ? n : undefined }) }} />
        ))}
      </div>
      </CardField>
      {inChains.map((r) => (
        <div key={r.dim} className="mt-0.5 text-meta text-white/50" data-testid="chain-size">
          {t(r.exact ? (r.share === null ? 'modelling.measured.exactNoShare' : 'modelling.measured.exact') : 'modelling.measured.free',
            { dim: t(`keyDims.chain.dim.${r.dim}`), dims: r.dims.map((n) => `K${n}`).join(', '), share: r.share === null ? '' : mmText(r.share, lang) })}
        </div>
      ))}
      <CardField id="materialReason" show={show}>
      <div className="text-meta text-chrome-hint mt-2 mb-1">{t('modelling.same.reason')}</div>
      <TextField target={{ board: board.id }} owner={board} path="materialReason" testId="material-reason"
        placeholder={t('modelling.same.reasonPlaceholder')} label={t('modelling.same.reason')}
        className={`${SELECT}`} onPlain={(text) => setMaterialReason(assemblyId, [board.id], text)} />
      </CardField>
    </div>
  )
}
