import { useTranslation } from 'react-i18next'
import { STATE_CLASSES } from '../../utils/stateColors'
import { SURFACE_FINISHES, type Board, type SurfaceFinish, type SurfaceFinishKind } from '../../types/furniture'
import { useProjectStore } from '../../store/useProjectStore'
import { FACE_SIDES, finishOf, finishText, glueProblemText, glueProblems, isOpenEdgeWarning, openCutEdges, openCutEdgesText } from '../../utils/surfaceFinish'
import { faceRoomName } from '../../utils/machiningFace'
import { usePartTitle } from '../../hooks/usePartTitle'
import { useTexts } from '../../hooks/useTexts'
import { plainShown } from '../../utils/textMarks'
import { roleKey } from '../../utils/boardRole'
import { CardField, type ShowField } from './CardField'
import { FIELD_SM_CLASS } from '../ui/Dialog'

const OPTION_DARK = 'bg-gray-800 text-white'
const SELECT = `${FIELD_SM_CLASS} w-full`

/**
 * The selected part's surface finish (decision 0136): its own, or its role's for every part of that role; whether its
 * edges are sealed; and the glued joints on a face that takes no glue (utils/surfaceFinish glueProblems).
 */
// design-lock-ok: shown only inside FloatingPropertiesCard, which the assembly workspace leaves out
export function PartFinishField({ assemblyId, board, show }: { assemblyId: string; board: Board; show: ShowField }) {
  const { t } = useTranslation()
  const project = useProjectStore((s) => s.project)
  const updateBoard = useProjectStore((s) => s.updateBoard)
  const setRoleFinish = useProjectStore((s) => s.setRoleFinish)
  const name = usePartTitle()
  const tx = useTexts()
  const tt = (k: string, v?: Record<string, unknown>): string => t(k, v ?? {})
  const own = board.finish
  // a finish's note in the window's language, with its tag where it has none there (spec 13): the part's own, or its role's
  const roleFinish = board.role ? project.roleFinishes?.[board.role] : undefined
  const roleNote = board.role ? plainShown(tx.shown('project', project, `roleFinishes.${board.role}.note`)) : ''
  const roleShown = roleFinish && { ...roleFinish, note: roleNote || undefined }
  const finish = finishOf(board, project.roleFinishes)
  const shown = finish && { ...finish, note: (own ? plainShown(tx.shown('board', board, 'finish.note')) : roleNote) || undefined }
  const problems = glueProblems(project).filter((p) => p.boardId === board.id)
  const setOwn = (f: SurfaceFinish | undefined): void => updateBoard(assemblyId, board.id, { finish: f })
  // one face with a finish of its own (SurfaceFinish.faces, decision 0228); '' takes the part's
  const setFace = (side: 'min' | 'max', kind: string): void => {
    if (!own) return
    const { [side]: _old, ...others } = own.faces ?? {}
    const faces = kind && kind !== own.kind ? { ...others, [side]: kind as SurfaceFinishKind } : others
    const { faces: _all, ...rest } = own
    setOwn(Object.keys(faces).length ? { ...rest, faces } : rest)
  }
  const open = openCutEdges(project).filter((o) => o.boardId === board.id)
  return (
    <div data-testid="part-finish">
      {/* its own finish, and its role's: each shows when set, else waits under "+ N more" (utils/cardFields); what the
          finish asks for (open cut edges, glue on a face that takes none) is said whatever is shown */}
      <CardField id="finish" show={show}>
      <div className="text-meta text-chrome-hint mt-2 mb-1">{t('finish.label')}</div>
      <select
        value={own?.kind ?? ''}
        onChange={(e) => setOwn(e.target.value ? { ...(own ?? {}), kind: e.target.value as SurfaceFinishKind } : undefined)}
        className={SELECT}
        aria-label={t('finish.label')}
      >
        <option value="" className={OPTION_DARK}>{roleShown ? t('finish.asRole', { finish: finishText(roleShown, tt) }) : t('finish.none')}</option>
        {SURFACE_FINISHES.map((k) => <option key={k} value={k} className={OPTION_DARK}>{t(`finish.kind.${k}`)}</option>)}
      </select>
      {own && (
        <label className="mt-1 flex items-center gap-1 text-meta text-white/60">
          <input type="checkbox" checked={!!own.sealedEdges} onChange={(e) => setOwn({ ...own, sealedEdges: e.target.checked || undefined })} aria-label={t('finish.edgesSealed')} />
          {t('finish.edgesSealed')}
        </label>
      )}
      {own && FACE_SIDES.map((side) => (
        <label key={side} className="mt-1 flex items-center gap-1 text-meta text-white/60">
          <span className="w-12 shrink-0">{t(`cutout.edge.${faceRoomName(board, side)}`)}</span>
          <select value={own.faces?.[side] ?? ''} onChange={(e) => setFace(side, e.target.value)} className={SELECT} data-testid={`finish-face-${side}`}
            aria-label={t('finish.ofFace', { face: t(`cutout.edge.${faceRoomName(board, side)}`) })}>
            <option value="" className={OPTION_DARK}>{t('finish.asPart')}</option>
            {SURFACE_FINISHES.filter((k) => k !== own.kind).map((k) => <option key={k} value={k} className={OPTION_DARK}>{t(`finish.kind.${k}`)}</option>)}
          </select>
        </label>
      ))}
      </CardField>
      {board.role && (
        <CardField id="roleFinish" show={show}>
          <div className="text-meta text-chrome-hint mt-2 mb-1">{t('finish.ofRole', { role: t(roleKey(board.role)) })}</div>
          <select
            value={roleFinish?.kind ?? ''}
            onChange={(e) => setRoleFinish(board.role!, e.target.value ? { ...(roleFinish ?? {}), kind: e.target.value as SurfaceFinishKind } : undefined)}
            className={SELECT}
            aria-label={t('finish.ofRole', { role: t(roleKey(board.role)) })}
          >
            <option value="" className={OPTION_DARK}>{t('finish.none')}</option>
            {SURFACE_FINISHES.map((k) => <option key={k} value={k} className={OPTION_DARK}>{t(`finish.kind.${k}`)}</option>)}
          </select>
        </CardField>
      )}
      {shown && <div className="text-meta text-chrome-hint mt-0.5" data-testid="part-finish-shown">{finishText(shown, tt, board)}</div>}
      {open.map((o) => (
        <div key={o.boardId} className={`mt-1 text-meta ${isOpenEdgeWarning(o) ? STATE_CLASSES.warning.soft : 'text-white/50'}`} data-testid="open-cut-edges">{openCutEdgesText(o, tt)}</div>
      ))}
      {problems.map((p, i) => (
        <div key={i} className={`mt-1 text-meta ${STATE_CLASSES.critical.soft}`} role="alert" data-testid="glue-problem">{glueProblemText(p, tt, name)}</div>
      ))}
    </div>
  )
}
