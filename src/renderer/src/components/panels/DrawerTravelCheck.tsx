import { useState } from 'react'
import { STATE_CLASSES } from '../../utils/stateColors'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { useProjectStore } from '../../store/useProjectStore'
import { usePartLabels } from '../../hooks/usePartLabels'
import { partTitle } from '../../utils/partLabel'
import { numberFieldValue } from '../../utils/units'
import { drawerMotion, insertionCheck, pulledOutCheck, runnerName, type TravelCheck, type TravelHit } from '../../utils/drawerTravel'
import type { Assembly } from '../../types/furniture'

const BTN = 'text-[11px] px-2 py-1 rounded bg-chrome-surface text-chrome-text hover:bg-chrome-hover disabled:opacity-40'

/**
 * The pulled-out check of the selected drawer (utils/drawerTravel), in the drawer calculator: one selected part
 * stands for its whole assembly (box and front stored together move together), several selected parts move as
 * they are. The travel starts at the runner's nominal length (full extension), else the drawer's own length, and
 * can be typed. In use the drawer moves from pushed in (push-to-open gap) to pulled out; during assembly only what
 * is installed up to its step is there. The result belongs to the model it was computed for: after a change it
 * says so instead of showing an old answer.
 */
export function DrawerTravelCheck() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const project = useProjectStore((s) => s.project)
  const selectedBoardIds = useUIStore((s) => s.selectedBoardIds)
  const selectedAssemblyId = useUIStore((s) => s.selectedAssemblyId)
  const labels = usePartLabels()
  const [travelText, setTravelText] = useState('')
  const [result, setResult] = useState<{ assemblies: Assembly[]; key: string; use: TravelCheck | null; put: ReturnType<typeof insertionCheck>; travel: number } | null>(null)

  const ids = selectedBoardIds.length === 1
    ? (project.assemblies.find((a) => a.id === selectedAssemblyId)?.boards.map((b) => b.id) ?? selectedBoardIds)
    : selectedBoardIds
  const motion = drawerMotion(project, ids)
  const nameOf = (id: string): string => {
    const b = project.assemblies.flatMap((a) => a.boards).find((x) => x.id === id)
    return b ? partTitle(labels.get(id), b.name) : id
  }
  const defaultTravel = motion.runner?.nominalLengthMm ?? Math.round(motion.lengthMm)
  const typed = numberFieldValue(travelText)
  const travel = travelText.trim() === '' ? defaultTravel : typed
  const key = `${motion.boardIds.join(',')}|${travel}`
  const fresh = result && result.assemblies === project.assemblies && result.key === key

  const check = (): void => {
    if (travel === null || !(travel >= 0)) return
    setResult({ assemblies: project.assemblies, key, use: pulledOutCheck(project, motion, travel), put: insertionCheck(project, motion, travel), travel })
  }
  const hitLine = (h: TravelHit): string => t(h.atMm < 0 ? 'drawer.travel.hitIn' : 'drawer.travel.hit', {
    moving: nameOf(h.movingId), other: nameOf(h.otherId), at: Math.abs(h.atMm).toLocaleString(lang), depth: h.depthMm.toLocaleString(lang)
  })
  const list = (c: TravelCheck, free: string, testId: string) => (
    <div className="space-y-0.5" data-testid={testId}>
      {c.closed.map((h) => <p key={`c${h.movingId}${h.otherId}`} className="text-danger-text">{t('drawer.travel.closed', { moving: nameOf(h.movingId), other: nameOf(h.otherId) })}</p>)}
      {c.hits.map((h) => <p key={`h${h.movingId}${h.otherId}`} className="text-danger-text">{hitLine(h)}</p>)}
      {c.closed.length === 0 && c.hits.length === 0 && <p className={STATE_CLASSES.ok.soft}>{free}</p>}
    </div>
  )

  return (
    <section className="border border-chrome-border rounded p-3 space-y-2 text-[11px]" data-testid="drawer-travel">
      <h3 className="text-xs font-bold text-chrome-muted uppercase">{t('drawer.travel.title')}</h3>
      {motion.boardIds.length === 0 ? <p className="text-chrome-muted">{t('drawer.travel.selectDrawer')}</p> : (
        <>
          <p className="text-chrome-muted" data-testid="drawer-travel-parts">
            {t('drawer.travel.moving', { count: motion.boardIds.length, parts: motion.boardIds.map(nameOf).join(', ') })}
          </p>
          <p className="text-chrome-muted">
            {motion.axis ? t('drawer.travel.direction', { axis: motion.axis }) : t('drawer.travel.noDirection')}
            {' · '}{runnerName(motion, lang) ? t('drawer.travel.runner', { name: runnerName(motion, lang), nl: motion.runner?.nominalLengthMm ?? '—' }) : t('drawer.travel.noRunner')}
          </p>
          <div className="flex items-center gap-2">
            <label htmlFor="drawer-travel-mm" className="text-chrome-secondary">{t('drawer.travel.travel')}</label>
            <input id="drawer-travel-mm" type="number" value={travelText} placeholder={String(defaultTravel)} onChange={(e) => setTravelText(e.target.value)}
              className="w-20 text-xs bg-chrome-deep border border-chrome-border text-chrome-text rounded px-2 py-1 outline-none focus:border-action" />
            <span className="text-chrome-muted">mm</span>
            <button type="button" className={BTN} onClick={check} disabled={!motion.axis || travel === null || !(travel >= 0)}>{t('drawer.travel.check')}</button>
          </div>
          {result && !fresh && <p className="text-chrome-hint">{t('drawer.travel.stale')}</p>}
          {result && fresh && (
            <div className="space-y-1.5">
              {result.use ? (
                <div>
                  <p className="font-semibold text-chrome-secondary">{t('drawer.travel.inUse', { from: Math.abs(result.use.fromMm), to: result.use.toMm })}</p>
                  {list(result.use, t('drawer.travel.free'), 'drawer-travel-use')}
                </div>
              ) : <p className="text-chrome-muted">{t('drawer.travel.noDirection')}</p>}
              <div>
                <p className="font-semibold text-chrome-secondary">{t('drawer.travel.assembly')}</p>
                {!result.put ? <p className="text-chrome-muted" data-testid="drawer-travel-put">{t('drawer.travel.noSteps')}</p>
                  : result.put.check ? (<>
                    <p className="text-chrome-muted">{t('drawer.travel.atStep', { n: result.put.step + 1, count: result.put.moving.length })}</p>
                    {list(result.put.check, t('drawer.travel.freeAssembly'), 'drawer-travel-put')}
                  </>) : <p className="text-chrome-muted">{t('drawer.travel.noDirection')}</p>}
              </div>
              <p className="text-chrome-hint">{t('drawer.travel.limits', { step: result.use?.stepMm ?? '—' })}</p>
            </div>
          )}
        </>
      )}
    </section>
  )
}
