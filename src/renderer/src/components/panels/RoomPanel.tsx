import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { topModal, useUIStore } from '../../store/useUIStore'
import { Dialog, Button } from '../ui/Dialog'
import { useRoomWords } from '../../hooks/useRoomWords'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { cornerRoomElements, elementBox, keepFreeBox, knownBox, openOf, roomValues } from '../../utils/roomModel'
import { partsExtent, roomDrawing } from '../../utils/roomDrawing'
import { isCutoutProblem, isCutoutUnknown, roomReport } from '../../utils/roomChecks'
import { cutoutCheckText, roomFieldWord, roomFindingText, roomValueText } from '../../utils/roomText'
import { formatValue } from '../../utils/units'
import type { RoomElement } from '../../types/furniture'
import { RoomElementEditor } from '../room/RoomElementEditor'
import { RoomImport } from '../room/RoomImport'
import { STATE_CLASSES, knownClass, knownKind } from '../../utils/stateColors'
import { KnownKey } from '../ui/KnownKey'

/**
 * The room list (spec 07): the room as it was measured — every value exactly as the file holds it, with how
 * it is known and where it comes from, an open value as "open" — and what the check finds against it: the
 * parts that reach into an element or its keep-free zone, the cutouts and what lies behind them, and every
 * check that is unknown. The room is edited here too: an element added, changed or removed
 * (components/room/RoomElementEditor), or a room read from a JSON description (components/room/RoomImport);
 * in the assembly workspace the list is read only (the design lock).
 */
export function RoomPanel() {
  const show = useUIStore((s) => s.showRoomPanel)
  return show ? <RoomDialog /> : null
}

type Mode = { kind: 'list' } | { kind: 'edit'; element: RoomElement | null } | { kind: 'import' }

function RoomDialog() {
  const { t, i18n } = useTranslation()
  const room = useProjectStore((s) => s.project.room)
  const unit = useProjectStore((s) => s.project.displayUnit)
  const report = useProjectStore((s) => roomReport(s.project))
  const removeRoomElement = useProjectStore((s) => s.removeRoomElement)
  const setRoom = useProjectStore((s) => s.setRoom)
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const setShow = useUIStore((s) => s.setShowRoomPanel)
  const words = useRoomWords()
  const locked = useDesignLocked()
  const { readOnly } = useDesignHint()
  const [mode, setMode] = useState<Mode>({ kind: 'list' })
  const [removing, setRemoving] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const close = (): void => setShow(false)
  const elements = room?.elements ?? []
  // what the views draw of an element with an open value (utils/roomDrawing, decision 0255)
  const drawn = new Map(roomDrawing(room, partsExtent(assemblies)).map((d) => [d.element.id, d.shape]))
  // a new room starts from its corner: the back wall, the left wall and the floor (decision 0257), while it has none
  const canStartCorner = !elements.some((e) => e.kind === 'wall' || e.kind === 'floor')
  const startCorner = (): void => {
    if (locked) return
    const corner = cornerRoomElements({ back: t('room.corner.back'), left: t('room.corner.left'), floor: t('room.corner.floor') },
      t('room.corner.source'), new Set(elements.map((e) => e.id)))
    setRoom({ ...(room ?? {}), elements: [...elements, ...corner] })
    setMessage(t('room.corner.added'))
  }
  // what asks for a look first, the unknown after it
  const rank = (later: boolean): number => (later ? 1 : 0)
  const findings = [...report.findings].sort((a, b) => rank(a.state === 'unknown') - rank(b.state === 'unknown'))
  const answers = [...report.purposes].sort((a, b) => rank(!isCutoutProblem(a)) - rank(!isCutoutProblem(b)))
  const heading = 'text-[11px] font-semibold uppercase tracking-wide text-chrome-muted mt-3 mb-1'
  const remove = (id: string): void => {
    setRemoving(null)
    if (!locked) removeRoomElement(id)
  }
  // Esc while an element is edited or a room is read goes back to the list (the draft is dropped), not out of the room
  useEffect(() => {
    if (mode.kind === 'list') return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented || topModal(useUIStore.getState()) !== 'showRoomPanel') return
      e.preventDefault()
      setMode({ kind: 'list' })
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [mode.kind])

  return (
    <Dialog
      title={t('room.panel.title')}
      titleId="room-panel-title"
      onClose={close}
      className={mode.kind === 'list' ? 'w-[640px]' : 'w-[900px]'}
      footer={mode.kind === 'list' ? <>
        <span className="mr-auto text-xs text-chrome-muted">{t('room.panel.count', { count: elements.length })}</span>
        {canStartCorner && <Button onClick={startCorner} disabled={locked} title={locked ? readOnly : t('room.corner.title')} data-testid="room-corner-start">{t('room.corner.start')}</Button>}
        <Button onClick={() => { setMessage(null); setMode({ kind: 'import' }) }} disabled={locked} title={locked ? readOnly : undefined} data-testid="room-import-open">{t('room.import.open')}</Button>
        <Button onClick={() => { setMessage(null); setMode({ kind: 'edit', element: null }) }} disabled={locked} title={locked ? readOnly : undefined} data-testid="room-add">{t('room.edit.add')}</Button>
        <Button onClick={close}>{t('ui.close')}</Button>
      </> : undefined}
    >
      {mode.kind === 'edit' && (
        <RoomElementEditor element={mode.element} onDone={(id) => { if (id) setMessage(t('room.edit.saved')); setMode({ kind: 'list' }) }} />
      )}
      {mode.kind === 'import' && <RoomImport onDone={(m) => { setMessage(m); setMode({ kind: 'list' }) }} />}
      {mode.kind === 'list' && <>
      <p className="text-xs text-chrome-muted" data-testid="room-never-counts">{t('room.neverCounts')}</p>
      {message && <p role="status" className="mt-1 text-xs text-chrome-secondary" data-testid="room-message">{message}</p>}

      <div className={heading}>{t('room.panel.elements')}</div>
      {elements.length === 0 && <div className="text-xs text-chrome-muted" data-testid="room-empty">{t('room.edit.empty')}</div>}
      {elements.map((e) => {
        const open = openOf(elementBox(e))
        const zone = keepFreeBox(e)
        const zoneOpen = zone ? !knownBox(zone) : false
        return (
          <div key={e.id} className="mb-2 rounded border border-chrome-border px-2 py-1.5 text-xs" data-testid="room-element" data-id={e.id}>
            <div className="flex flex-wrap items-center gap-x-2">
              <span className="font-semibold">{e.name}</span>
              <span className="text-chrome-muted">{t(`room.kind.${e.kind}`)}</span>
              {e.facing && <span className="text-chrome-muted">{t('room.field.facing')}: {t(`room.facing.${e.facing}`)}</span>}
              {e.tolerance !== undefined && <span className="text-chrome-muted">{t('room.panel.tolerance', { tol: formatValue(e.tolerance, unit, i18n.language) })}</span>}
              {/* a tolerance of its own on some sides (decision 0133) */}
              {e.toleranceSides && <span className="text-chrome-muted" data-testid="room-tolerance-sides">{t('room.panel.toleranceSides', {
                sides: Object.entries(e.toleranceSides).map(([side, v]) => `${side} ± ${formatValue(v ?? 0, unit, i18n.language)}`).join(', ')
              })}</span>}
              {e.keepFreeZones?.length ? <span className="text-chrome-muted">{t('room.panel.zones', { names: e.keepFreeZones.map((z, i) => z.name ?? t('room.zone', { n: i + 2 })).join(', ') })}</span> : null}
              {open.length > 0 && (() => {
                // drawn past the model (a wall, a floor), flat where known (a marker), or not drawn
                const shape = drawn.get(e.id)
                const key = shape === 'surface' ? 'drawnSurface' : shape === 'marker' ? 'drawnMarker' : 'notDrawn'
                return <span className={knownClass('open')} data-testid={shape ? 'room-drawn-open' : 'room-not-drawn'} data-shape={shape}>
                  {t(`room.panel.${key}`, { open: open.map((f) => roomFieldWord(f, words.t)).join(', ') })}</span>
              })()}
              {zoneOpen && open.length === 0 && <span className={knownClass('open')}>{t('room.panel.keepFree')}: {t('room.status.open')}</span>}
              <span className="ml-auto flex gap-1">
                <Button variant="ghost" size="sm" disabled={locked} title={locked ? readOnly : undefined} data-testid="room-element-edit"
                  onClick={() => { setMessage(null); setMode({ kind: 'edit', element: e }) }}>{t('room.edit.edit')}</Button>
                {removing === e.id
                  ? <Button variant="danger" size="sm" data-testid="room-element-remove-confirm" onClick={() => remove(e.id)}>{t('room.edit.removeConfirm')}</Button>
                  : <Button variant="ghost" size="sm" disabled={locked} title={locked ? readOnly : undefined} data-testid="room-element-remove" onClick={() => setRemoving(e.id)}>{t('room.edit.remove')}</Button>}
              </span>
            </div>
            <div className="mt-1 grid grid-cols-[auto_1fr] gap-x-3">
              {roomValues(e).map(({ field, value }) => (
                <div key={field} className="contents" data-testid="room-value" data-field={field} data-status={value.status}>
                  <span className="text-chrome-muted">{roomFieldWord(field, words.t)}</span>
                  <span className={knownClass(knownKind(value.status, value.life))} data-known={knownKind(value.status, value.life)}>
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

      {/* how the values above are known: one key, the same colours in every view (decision 0218) */}
      {elements.length > 0 && <KnownKey className="mt-2" />}

      <div className={heading}>{t('room.panel.findings')}</div>
      {findings.length === 0 && <div className="text-xs text-chrome-muted">{t('room.panel.noFindings')}</div>}
      {findings.map((f) => (
        <div key={`${f.kind}-${f.boardId}-${f.elementId}-${f.zone ?? ''}`} className={`text-xs ${STATE_CLASSES[f.state === 'conflict' ? 'critical' : f.state === 'tolerance' ? 'warning' : 'unknown'].soft}`} data-testid="room-finding" data-state={f.state}>
          {roomFindingText(f, words)}
        </div>
      ))}

      <div className={heading}>{t('room.panel.purposes')}</div>
      {answers.length === 0 && <div className="text-xs text-chrome-muted">{t('room.panel.noFindings')}</div>}
      {answers.map((c) => (
        <div key={`${c.boardId}-${c.n}`} className={`text-xs ${isCutoutProblem(c) ? STATE_CLASSES.critical.soft : c.state === 'clear' ? '' : isCutoutUnknown(c) ? STATE_CLASSES.unknown.soft : STATE_CLASSES.warning.soft}`} data-testid="room-cutout" data-state={c.state}>
          {cutoutCheckText(c, words)}
        </div>
      ))}
      </>}
    </Dialog>
  )
}
