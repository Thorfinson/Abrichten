import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { Dialog, Button } from '../ui/Dialog'
import { useRoomWords } from '../../hooks/useRoomWords'
import { elementBox, keepFreeBox, knownBox, openOf, roomValues } from '../../utils/roomModel'
import { isCutoutProblem, roomReport } from '../../utils/roomChecks'
import { cutoutCheckText, roomFieldWord, roomFindingText, roomValueText } from '../../utils/roomText'
import { formatValue } from '../../utils/units'

/**
 * The room list (spec 07): the room as it was measured — every value exactly as the file holds it, with how
 * it is known and where it comes from, an open value as "open" — and what the check finds against it: the
 * parts that reach into an element or its keep-free zone, the cutouts and what lies behind them, and every
 * check that is unknown. Read only: the room is written through the headless path (scripts/edit-project.mjs).
 */
export function RoomPanel() {
  const show = useUIStore((s) => s.showRoomPanel)
  return show ? <RoomDialog /> : null
}

function RoomDialog() {
  const { t, i18n } = useTranslation()
  const room = useProjectStore((s) => s.project.room)
  const unit = useProjectStore((s) => s.project.displayUnit)
  const report = useProjectStore((s) => roomReport(s.project))
  const setShow = useUIStore((s) => s.setShowRoomPanel)
  const words = useRoomWords()
  const close = (): void => setShow(false)
  const elements = room?.elements ?? []
  // what asks for a look first, the unknown after it
  const rank = (later: boolean): number => (later ? 1 : 0)
  const findings = [...report.findings].sort((a, b) => rank(a.state === 'unknown') - rank(b.state === 'unknown'))
  const answers = [...report.purposes].sort((a, b) => rank(!isCutoutProblem(a)) - rank(!isCutoutProblem(b)))
  const heading = 'text-[11px] font-semibold uppercase tracking-wide text-chrome-muted mt-3 mb-1'

  return (
    <Dialog
      title={t('room.panel.title')}
      titleId="room-panel-title"
      onClose={close}
      className="w-[640px]"
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted">{t('room.panel.count', { count: elements.length })}</span>
        <Button onClick={close}>{t('ui.close')}</Button>
      </>}
    >
      <p className="text-xs text-chrome-muted" data-testid="room-never-counts">{t('room.neverCounts')}</p>

      <div className={heading}>{t('room.panel.elements')}</div>
      {elements.map((e) => {
        const open = openOf(elementBox(e))
        const zone = keepFreeBox(e)
        const zoneOpen = zone ? !knownBox(zone) : false
        return (
          <div key={e.id} className="mb-2 rounded border border-chrome-border px-2 py-1.5 text-xs" data-testid="room-element" data-id={e.id}>
            <div className="flex flex-wrap gap-x-2">
              <span className="font-semibold">{e.name}</span>
              <span className="text-chrome-muted">{t(`room.kind.${e.kind}`)}</span>
              {e.facing && <span className="text-chrome-muted">{t('room.field.facing')}: {t(`room.facing.${e.facing}`)}</span>}
              {e.tolerance !== undefined && <span className="text-chrome-muted">{t('room.panel.tolerance', { tol: formatValue(e.tolerance, unit, i18n.language) })}</span>}
              {open.length > 0 && <span className="text-amber-400" data-testid="room-not-drawn">{t('room.panel.notDrawn', { open: open.map((f) => roomFieldWord(f, words.t)).join(', ') })}</span>}
              {zoneOpen && open.length === 0 && <span className="text-amber-400">{t('room.panel.keepFree')}: {t('room.status.open')}</span>}
            </div>
            <div className="mt-1 grid grid-cols-[auto_1fr] gap-x-3">
              {roomValues(e).map(({ field, value }) => (
                <div key={field} className="contents" data-testid="room-value" data-field={field} data-status={value.status}>
                  <span className="text-chrome-muted">{roomFieldWord(field, words.t)}</span>
                  <span className={value.status === 'open' || (value.life && value.life !== 'valid') ? 'text-amber-400' : ''}>
                    {roomValueText(value, words, field)}
                    {value.source && <span className="text-chrome-muted"> · {t('room.panel.source', { source: value.source })}</span>}
                    {value.reason && <span className="text-chrome-muted"> · {t('room.panel.reason', { reason: value.reason })}</span>}
                    {/* what it replaced: kept, never used */}
                    {[...(value.history ?? [])].reverse().map((h, i) => (
                      <span key={i} className="block text-chrome-muted" data-testid="room-value-before">
                        {t('room.panel.before', { value: roomValueText(h, words, field) })}
                        {h.source && ` · ${t('room.panel.source', { source: h.source })}`}
                        {h.reason && ` · ${t('room.panel.reason', { reason: h.reason })}`}
                      </span>
                    ))}
                  </span>
                </div>
              ))}
            </div>
            {e.note && <div className="mt-1 text-chrome-muted whitespace-pre-wrap">{e.note}</div>}
          </div>
        )
      })}

      <div className={heading}>{t('room.panel.findings')}</div>
      {findings.length === 0 && <div className="text-xs text-chrome-muted">{t('room.panel.noFindings')}</div>}
      {findings.map((f) => (
        <div key={`${f.kind}-${f.boardId}-${f.elementId}`} className={`text-xs ${f.state === 'conflict' ? 'text-danger' : 'text-amber-400'}`} data-testid="room-finding" data-state={f.state}>
          {roomFindingText(f, words)}
        </div>
      ))}

      <div className={heading}>{t('room.panel.purposes')}</div>
      {answers.length === 0 && <div className="text-xs text-chrome-muted">{t('room.panel.noFindings')}</div>}
      {answers.map((c) => (
        <div key={`${c.boardId}-${c.n}`} className={`text-xs ${isCutoutProblem(c) ? 'text-danger' : c.state === 'clear' ? '' : 'text-amber-400'}`} data-testid="room-cutout" data-state={c.state}>
          {cutoutCheckText(c, words)}
        </div>
      ))}
    </Dialog>
  )
}
