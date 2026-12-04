import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { topModal, useUIStore } from '../../store/useUIStore'
import { Dialog, Button, SECTION_LABEL_CLASS } from '../ui/Dialog'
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
import { ShownText, TextMarkKey } from '../ui/ShownText'
import { wordsAround } from '../ui/WordsAround'
import { useTexts } from '../../hooks/useTexts'
import { Icon } from '../layout/Icon'
import { roomSummary } from '../../utils/roomSummary'
import { saidText } from '../../utils/saidText'
import { appWords } from '../../services/appWords'

/**
 * The room list (spec 07): the room as it was measured — every value exactly as the file holds it, with how
 * it is known and where it comes from, an open value as "open" — and what the check finds against it: the
 * parts that reach into an element or its keep-free zone, the cutouts and what lies behind them, and every
 * check that is unknown. It says first what it finds — a line of counts, the findings, the cutouts — and then the
 * elements, each folded to its header and its open values until clicked (decision 0282). The room is edited here
 * too: an element added, changed or removed (components/room/RoomElementEditor), or a room read from a JSON
 * description (components/room/RoomImport); in the assembly workspace the list is read only (the design lock).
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
  // the room's texts in the window's language (spec 13): names, notes, zones, where a value comes from and why
  const tx = useTexts()
  /** The app's words around a text with its marks: "Quelle: " before it, as each language orders them */
  const said = (key: string, name: string, text: ReactNode): ReactNode => wordsAround(t, key, name, text)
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
    // the walls' and the floor's names and where the corner comes from, the app's words in both languages
    // (services/appWords, decision 0427)
    const corner = cornerRoomElements({ back: appWords('room.corner.back'), left: appWords('room.corner.left'), floor: appWords('room.corner.floor') },
      appWords('room.corner.source'), new Set(elements.map((e) => e.id)), { textLanguage: tx.textLanguage, writing: tx.lang })
    setRoom({ ...(room ?? {}), elements: [...elements, ...corner] })
    setMessage(t('room.corner.added'))
  }
  // what asks for a look first, the unknown after it
  const rank = (later: boolean): number => (later ? 1 : 0)
  const findings = [...report.findings].sort((a, b) => rank(a.state === 'unknown') - rank(b.state === 'unknown'))
  const answers = [...report.purposes].sort((a, b) => rank(!isCutoutProblem(a)) - rank(!isCutoutProblem(b)))
  const summary = roomSummary(report)
  // one section style for every list (components/ui/Dialog SECTION_LABEL_CLASS)
  const heading = `${SECTION_LABEL_CLASS} mt-3 mb-1`
  // the cards unfolded by a click, and the values whose history is shown
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [histories, setHistories] = useState<Set<string>>(() => new Set())
  const flip = (set: Set<string>, id: string): Set<string> => { const next = new Set(set); if (next.has(id)) next.delete(id); else next.add(id); return next }
  // the element whose row was unfolded last says its open values in full on the model (decision 0295)
  const setRoomFocus = useUIStore((s) => s.setRoomFocus)
  const toggle = (id: string): void => {
    const unfolding = !expanded.has(id)
    setExpanded((s) => flip(s, id))
    if (unfolding) setRoomFocus(id)
    else if (useUIStore.getState().roomFocus === id) setRoomFocus(null)
  }
  const toggleHistory = (key: string): void => setHistories((s) => flip(s, key))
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
      size={mode.kind === 'list' ? 'md' : 'lg'}
      footer={mode.kind === 'list' ? <>
        <span className="mr-auto text-xs text-chrome-muted">{t('room.panel.count', { count: elements.length })}</span>
        {canStartCorner && <Button onClick={startCorner} disabled={locked} title={locked ? readOnly : t('room.corner.title')} data-testid="room-corner-start">{t('room.corner.start')}</Button>}
        <Button onClick={() => { setMessage(null); setMode({ kind: 'import' }) }} disabled={locked} title={locked ? readOnly : undefined} data-testid="room-import-open">{t('room.import.open')}</Button>
        <Button onClick={() => { setMessage(null); setMode({ kind: 'edit', element: null }) }} disabled={locked} title={locked ? readOnly : undefined} data-testid="room-add">{t('room.edit.add')}</Button>
        <Button onClick={close}>{t('ui.close')}</Button>
      </> : undefined}
    >
      {mode.kind === 'edit' && (
        <RoomElementEditor element={mode.element} onDone={(id) => {
          // an element just saved is shown unfolded, so what changed can be read at once
          if (id) { setMessage(t('room.edit.saved')); setExpanded((s) => new Set(s).add(id)) }
          setMode({ kind: 'list' })
        }} />
      )}
      {mode.kind === 'import' && <RoomImport onDone={(m) => { setMessage(m); setMode({ kind: 'list' }) }} />}
      {mode.kind === 'list' && <>
      <p className="text-xs text-chrome-muted" data-testid="room-never-counts">{t('room.neverCounts')}</p>
      {/* how the values below are known: one key, the same colours in every view (decision 0218), read before the values */}
      {elements.length > 0 && <KnownKey className="mt-1" />}
      {/* and the marks of a text in two languages, where the project states the language of its texts (decision 0431) */}
      {elements.length > 0 && tx.textLanguage && <TextMarkKey className="mt-1" />}
      {message && <p role="status" className="mt-1 text-xs text-chrome-secondary" data-testid="room-message">{message}</p>}

      {/* what the room check finds comes first: "does it fit?" is why the list is opened (decision 0282) */}
      {elements.length > 0 && (
        <p className="mt-3 text-xs font-medium" aria-label={t('room.panel.summaryLabel')} data-testid="room-summary"
          data-conflicts={summary.conflicts} data-tolerance={summary.tolerance} data-unknown={summary.unknown}>
          <span className={summary.conflicts ? STATE_CLASSES.critical.soft : 'text-chrome-secondary'}>{t('room.panel.summaryConflicts', { count: summary.conflicts })}</span>
          <span className="text-chrome-hint"> · </span>
          <span className={summary.tolerance ? STATE_CLASSES.warning.soft : 'text-chrome-secondary'}>{t('room.panel.summaryTolerance', { count: summary.tolerance })}</span>
          <span className="text-chrome-hint"> · </span>
          <span className={summary.unknown ? STATE_CLASSES.unknown.soft : 'text-chrome-secondary'}>{t('room.panel.summaryUnknown', { count: summary.unknown })}</span>
        </p>
      )}

      <h3 className={heading}>{t('room.panel.findings')}</h3>
      {findings.length === 0 && <div className="text-xs text-chrome-muted">{t('room.panel.noFindings')}</div>}
      {findings.map((f) => (
        <div key={`${f.kind}-${f.boardId}-${f.elementId}-${f.zone ?? ''}`} className={`text-xs ${STATE_CLASSES[f.state === 'conflict' ? 'critical' : f.state === 'tolerance' ? 'warning' : 'unknown'].soft}`} data-testid="room-finding" data-state={f.state}>
          {roomFindingText(f, words)}
        </div>
      ))}

      <h3 className={heading}>{t('room.panel.purposes')}</h3>
      {answers.length === 0 && <div className="text-xs text-chrome-muted">{t('room.panel.noFindings')}</div>}
      {answers.map((c) => (
        <div key={`${c.boardId}-${c.n}`} className={`text-xs ${isCutoutProblem(c) ? STATE_CLASSES.critical.soft : c.state === 'clear' ? '' : isCutoutUnknown(c) ? STATE_CLASSES.unknown.soft : STATE_CLASSES.warning.soft}`} data-testid="room-cutout" data-state={c.state}>
          {cutoutCheckText(c, words)}
        </div>
      ))}

      <h3 className={heading}>{t('room.panel.elements')}</h3>
      {elements.length === 0 && <div className="text-xs text-chrome-muted" data-testid="room-empty">{t('room.edit.empty')}</div>}
      {elements.map((e) => {
        const open = openOf(elementBox(e))
        const zone = keepFreeBox(e)
        const zoneOpen = zone ? !knownBox(zone) : false
        // folded, a card shows its header and the values still open; a click on its name shows the rest
        const unfolded = expanded.has(e.id)
        const values = roomValues(e)
        const isOpen = (v: (typeof values)[number]): boolean => knownKind(v.value.status, v.value.life) === 'open'
        const shown = unfolded ? values : values.filter(isOpen)
        const hidden = values.length - shown.length
        return (
          <div key={e.id} className="mb-2 rounded border border-chrome-border px-2 py-1.5 text-xs" data-testid="room-element" data-id={e.id} data-expanded={unfolded}>
            <div className="flex flex-wrap items-center gap-x-2">
              <button type="button" onClick={() => toggle(e.id)} aria-expanded={unfolded} aria-label={t('room.panel.toggle', { name: saidText(tx, 'roomElement', e, 'name') })}
                data-testid="room-element-toggle" className="-ml-1 flex items-center gap-1 rounded px-1 outline-none hover:bg-chrome-hover focus-visible:ring-2 focus-visible:ring-action">
                <Icon name={unfolded ? 'chevronDown' : 'chevronRight'} className="h-3 w-3 text-chrome-muted" />
                <ShownText kind="roomElement" owner={e} path="name" className="font-semibold" testId="room-element-name" />
              </button>
              <span className="text-chrome-muted">{t(`room.kind.${e.kind}`)}</span>
              {e.facing && <span className="text-chrome-muted">{t('room.field.facing')}: {t(`room.facing.${e.facing}`)}</span>}
              {e.tolerance !== undefined && <span className="text-chrome-muted">{t('room.panel.tolerance', { tol: formatValue(e.tolerance, unit, i18n.language) })}</span>}
              {/* a tolerance of its own on some sides (decision 0133) */}
              {e.toleranceSides && <span className="text-chrome-muted" data-testid="room-tolerance-sides">{t('room.panel.toleranceSides', {
                sides: Object.entries(e.toleranceSides).map(([side, v]) => `${side} ± ${formatValue(v ?? 0, unit, i18n.language)}`).join(', ')
              })}</span>}
              {e.keepFreeZones?.length ? <span className="text-chrome-muted">{t('room.panel.zones', { names: e.keepFreeZones.map((_z, i) => saidText(tx, 'roomElement', e, `keepFreeZones[${i}].name`) || t('room.zone', { n: i + 2 })).join(', ') })}</span> : null}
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
                  onClick={() => { setMessage(null); setRoomFocus(e.id); setMode({ kind: 'edit', element: e }) }}>{t('room.edit.edit')}</Button>
                {removing === e.id
                  ? <Button variant="danger" size="sm" data-testid="room-element-remove-confirm" onClick={() => remove(e.id)}>{t('room.edit.removeConfirm')}</Button>
                  : <Button variant="ghost" size="sm" disabled={locked} title={locked ? readOnly : undefined} data-testid="room-element-remove" onClick={() => setRemoving(e.id)}>{t('room.edit.remove')}</Button>}
              </span>
            </div>
            {shown.length > 0 && (
              <div className="mt-1 grid grid-cols-[auto_1fr] gap-x-3">
                {shown.map(({ field, value }) => {
                  // newest first; each record keeps its place in the file's history for the path of its texts
                  const count = value.history?.length ?? 0
                  const history = [...(value.history ?? [])].map((h, k) => ({ h, at: `${field}.history[${k}]` })).reverse()
                  const historyKey = `${e.id}:${field}`
                  const historyOpen = histories.has(historyKey)
                  // where a value comes from and why it replaced the one before, in the window's language with their marks
                  const text = (path: string) => (tx(`roomElement`, e, path).trim() ? <ShownText kind="roomElement" owner={e} path={path} /> : null)
                  const source = text(`${field}.source`), reason = text(`${field}.reason`)
                  return (
                    <div key={field} className="contents" data-testid="room-value" data-field={field} data-status={value.status} data-history={count || undefined}>
                      <span className="text-chrome-muted">{roomFieldWord(field, words.t)}</span>
                      <span className={knownClass(knownKind(value.status, value.life))} data-known={knownKind(value.status, value.life)}>
                        {roomValueText(value, words, field)}
                        {source && <span className="text-chrome-muted" data-testid="room-value-source"> · {said('room.panel.source', 'source', source)}</span>}
                        {reason && <span className="text-chrome-muted" data-testid="room-value-reason"> · {said('room.panel.reason', 'reason', reason)}</span>}
                        {/* what it replaced: kept, never used; behind its own fold */}
                        {history.length > 0 && <>
                          {' '}
                          <button type="button" onClick={() => toggleHistory(historyKey)} aria-expanded={historyOpen} data-testid="room-value-history"
                            className="rounded px-1 text-chrome-muted underline decoration-chrome-divider underline-offset-2 outline-none hover:text-chrome-text focus-visible:ring-2 focus-visible:ring-action">
                            {t('room.panel.history', { count: history.length })}
                          </button>
                          {historyOpen && history.map(({ h, at }) => {
                            const hSource = text(`${at}.source`), hReason = text(`${at}.reason`)
                            return (
                              <span key={at} className="block text-chrome-muted" data-testid="room-value-before">
                                {t('room.panel.before', { value: roomValueText(h, words, field) })}
                                {hSource && <> · {said('room.panel.source', 'source', hSource)}</>}
                                {hReason && <> · {said('room.panel.reason', 'reason', hReason)}</>}
                              </span>
                            )
                          })}
                        </>}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
            {unfolded && tx('roomElement', e, 'note').trim() && <div className="mt-1 text-chrome-muted whitespace-pre-wrap" data-testid="room-element-note"><ShownText kind="roomElement" owner={e} path="note" /></div>}
            {hidden > 0 && (
              <button type="button" onClick={() => toggle(e.id)} data-testid="room-element-more"
                className="mt-1 rounded px-1 text-[11px] text-chrome-muted outline-none hover:text-chrome-text focus-visible:ring-2 focus-visible:ring-action">
                + {t('room.panel.showValues', { count: hidden })}
              </button>
            )}
            {unfolded && (
              <button type="button" onClick={() => toggle(e.id)} data-testid="room-element-fold"
                className="mt-1 rounded px-1 text-[11px] text-chrome-muted outline-none hover:text-chrome-text focus-visible:ring-2 focus-visible:ring-action">
                {t('room.panel.fold')}
              </button>
            )}
          </div>
        )
      })}
      </>}
    </Dialog>
  )
}
