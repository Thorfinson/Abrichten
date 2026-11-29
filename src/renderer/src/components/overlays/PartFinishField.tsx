import { useTranslation } from 'react-i18next'
import { STATE_CLASSES } from '../../utils/stateColors'
import { SURFACE_FINISHES, type Board, type SurfaceFinish, type SurfaceFinishKind } from '../../types/furniture'
import { useProjectStore } from '../../store/useProjectStore'
import { finishOf, finishText, glueProblemText, glueProblems } from '../../utils/surfaceFinish'
import { usePartLabels } from '../../hooks/usePartLabels'
import { partTitle } from '../../utils/partLabel'
import { roleKey } from '../../utils/boardRole'

const OPTION_DARK = 'bg-gray-800 text-white'
const SELECT = 'w-full text-[10px] bg-white/8 border border-white/15 text-white rounded px-1.5 py-1 outline-none'

/**
 * The selected part's surface finish (decision 0136): its own, or its role's for every part of that role; whether its
 * edges are sealed; and the glued joints on a face that takes no glue (utils/surfaceFinish glueProblems).
 */
// design-lock-ok: shown only inside FloatingPropertiesCard, which the assembly workspace leaves out
export function PartFinishField({ assemblyId, board }: { assemblyId: string; board: Board }) {
  const { t } = useTranslation()
  const project = useProjectStore((s) => s.project)
  const updateBoard = useProjectStore((s) => s.updateBoard)
  const setRoleFinish = useProjectStore((s) => s.setRoleFinish)
  const labels = usePartLabels()
  const tt = (k: string, v?: Record<string, unknown>): string => t(k, v ?? {})
  const roleFinish = board.role ? project.roleFinishes?.[board.role] : undefined
  const own = board.finish
  const shown = finishOf(board, project.roleFinishes)
  const name = (id: string): string => { const b = project.assemblies.flatMap((a) => a.boards).find((x) => x.id === id); return b ? partTitle(labels.get(id), b.name) : id }
  const problems = glueProblems(project).filter((p) => p.boardId === board.id)
  const setOwn = (f: SurfaceFinish | undefined): void => updateBoard(assemblyId, board.id, { finish: f })
  return (
    <div data-testid="part-finish">
      <div className="text-[9px] text-white/40 mt-2 mb-1">{t('finish.label')}</div>
      <select
        value={own?.kind ?? ''}
        onChange={(e) => setOwn(e.target.value ? { ...(own ?? {}), kind: e.target.value as SurfaceFinishKind } : undefined)}
        className={SELECT}
        aria-label={t('finish.label')}
      >
        <option value="" className={OPTION_DARK}>{roleFinish ? t('finish.asRole', { finish: finishText(roleFinish, tt) }) : t('finish.none')}</option>
        {SURFACE_FINISHES.map((k) => <option key={k} value={k} className={OPTION_DARK}>{t(`finish.kind.${k}`)}</option>)}
      </select>
      {own && (
        <label className="mt-1 flex items-center gap-1 text-[10px] text-white/60">
          <input type="checkbox" checked={!!own.sealedEdges} onChange={(e) => setOwn({ ...own, sealedEdges: e.target.checked || undefined })} aria-label={t('finish.edgesSealed')} />
          {t('finish.edgesSealed')}
        </label>
      )}
      {board.role && (
        <>
          <div className="text-[9px] text-white/40 mt-2 mb-1">{t('finish.ofRole', { role: t(roleKey(board.role)) })}</div>
          <select
            value={roleFinish?.kind ?? ''}
            onChange={(e) => setRoleFinish(board.role!, e.target.value ? { ...(roleFinish ?? {}), kind: e.target.value as SurfaceFinishKind } : undefined)}
            className={SELECT}
            aria-label={t('finish.ofRole', { role: t(roleKey(board.role)) })}
          >
            <option value="" className={OPTION_DARK}>{t('finish.none')}</option>
            {SURFACE_FINISHES.map((k) => <option key={k} value={k} className={OPTION_DARK}>{t(`finish.kind.${k}`)}</option>)}
          </select>
        </>
      )}
      {shown && <div className="text-[9px] text-white/40 mt-0.5" data-testid="part-finish-shown">{finishText(shown, tt)}</div>}
      {problems.map((p, i) => (
        <div key={i} className={`mt-1 text-[10px] ${STATE_CLASSES.critical.soft}`} role="alert" data-testid="glue-problem">{glueProblemText(p, tt, name)}</div>
      ))}
    </div>
  )
}
