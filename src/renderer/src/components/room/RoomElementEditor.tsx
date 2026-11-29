import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { Button, CHECK_CLASS, FIELD_CLASS } from '../ui/Dialog'
import {
  ROOM_ELEMENT_KINDS, ROOM_FACINGS, ROOM_VALUE_LIVES, ROOM_VALUE_STATUSES,
  type RoomElement, type RoomElementKind, type RoomFacing, type RoomValue, type RoomValueLife, type RoomValueStatus, type Unit
} from '../../types/furniture'
import { MAX_ROOM_TOLERANCE_MM } from '../../utils/roomModel'
import { roomReadingChanges } from '../../utils/roomImport'
import { roomFieldWord, roomValueText } from '../../utils/roomText'
import { MAX_MM } from '../../utils/validateProject'
import { formatNumber, parseInput } from '../../utils/units'

/**
 * Creating and editing one room element in the window (spec 07): its kind, name, position, size, the side facing
 * the room, its tolerance, a keep-free zone, and for each value how it is known (measured, from a photo, estimated,
 * computed, assumed, open) and where it comes from. A value that changes keeps the one it replaces in its history
 * (the store, utils/roomModel withHistory); replacing a measured value asks for the reason. Written through the
 * store's setRoomElement, which reads the element as a file is read and keeps to the design lock; a description
 * that reading would change is refused here with each change, as the headless path refuses it.
 */

type Field = 'position.x' | 'position.y' | 'position.z' | 'width' | 'height' | 'depth' | 'keepFree.depth' | 'keepFree.margin'
const POSITION: Field[] = ['position.x', 'position.y', 'position.z']
const SIZE: Field[] = ['width', 'height', 'depth']
const KEEP: Field[] = ['keepFree.depth', 'keepFree.margin']

/** One value as the form holds it: the number as typed, how it is known ('' not chosen yet), where it comes from */
interface ValueForm {
  text: string
  status: RoomValueStatus | ''
  source: string
  /** Why it replaces the value before it: asked for when it changes */
  reason: string
  at: 'min' | 'middle' | 'max'
  life: RoomValueLife
}

const valueOfField = (e: RoomElement | null, f: Field): RoomValue | undefined => {
  if (!e) return undefined
  if (f.startsWith('position.')) return e.position[f.slice(9) as 'x' | 'y' | 'z']
  if (f === 'keepFree.depth') return e.keepFree?.depth
  if (f === 'keepFree.margin') return e.keepFree?.margin
  return e[f as 'width' | 'height' | 'depth']
}

function formOf(v: RoomValue | undefined, unit: Unit, lang: string): ValueForm {
  if (!v) return { text: '', status: '', source: '', reason: '', at: 'min', life: 'valid' }
  return {
    // the number in the display unit, as plain as the field reads it back (utils/units parseInput)
    text: typeof v.value === 'number' && v.status !== 'open' ? formatNumber(v.value, unit, lang) : '',
    status: v.status, source: v.source ?? '', reason: '', at: v.at ?? 'min', life: v.life ?? 'valid'
  }
}

/** What a value must be: a position within ±100 m, a size above 0, a zone's depth or margin 0 or more */
const usable = (f: Field, n: number): boolean =>
  f.startsWith('position.') ? Math.abs(n) <= MAX_MM : f.startsWith('keepFree.') ? n >= 0 && n <= MAX_MM : n > 0 && n <= MAX_MM

export function RoomElementEditor({ element, onDone }: { element: RoomElement | null; onDone: (saved: string | null) => void }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const unit = useProjectStore((s) => s.project.displayUnit)
  const setRoomElement = useProjectStore((s) => s.setRoomElement)
  const locked = useDesignLocked()
  const { readOnly } = useDesignHint()
  const [kind, setKind] = useState<RoomElementKind>(element?.kind ?? 'wall')
  const [name, setName] = useState(element?.name ?? '')
  const [facing, setFacing] = useState<RoomFacing | ''>(element?.facing ?? '')
  const [tolerance, setTolerance] = useState(element?.tolerance !== undefined ? formatNumber(element.tolerance, 'mm', lang) : '')
  // a tolerance of its own per side (decision 0133); empty: the one tolerance
  const [sideTol, setSideTol] = useState<Record<RoomFacing, string>>(() => Object.fromEntries(ROOM_FACINGS.map((f) => {
    const v = element?.toleranceSides?.[f]
    return [f, v !== undefined ? formatNumber(v, 'mm', lang) : '']
  })) as Record<RoomFacing, string>)
  const [note, setNote] = useState(element?.note ?? '')
  const [keepFree, setKeepFree] = useState(!!element?.keepFree)
  // the form as it opened: a number whose text is not touched keeps its exact value (the field shows it rounded)
  const [initial] = useState<Record<Field, ValueForm>>(() =>
    Object.fromEntries([...POSITION, ...SIZE, ...KEEP].map((f) => [f, formOf(valueOfField(element, f), unit, lang)])) as Record<Field, ValueForm>)
  const [values, setValues] = useState<Record<Field, ValueForm>>(initial)
  const [errors, setErrors] = useState<string[]>([])

  const edit = (f: Field, patch: Partial<ValueForm>): void => setValues((v) => ({ ...v, [f]: { ...v[f], ...patch } }))
  const word = (f: Field): string => roomFieldWord(f, (k, p) => t(k, p ?? {}))

  /** The value the form gives, or why not; `changed`: it is not the value the element holds now */
  function read(f: Field): { value?: RoomValue; error?: string } {
    const v = values[f], old = valueOfField(element, f)
    const position = f.startsWith('position.')
    const extra = {
      ...(v.source.trim() ? { source: v.source.trim() } : {}),
      ...(position && v.at !== 'min' ? { at: v.at } : {}),
      ...(v.life !== 'valid' ? { life: v.life } : {})
    }
    const typed = v.text.trim()
    let value: RoomValue
    if (v.status === 'open' || (v.status === '' && typed === '')) {
      if (typed !== '') return { error: t('room.edit.openHasNoNumber', { field: word(f) }) }
      value = { status: 'open', ...extra }
    } else {
      if (v.status === '') return { error: t('room.edit.needStatus', { field: word(f) }) }
      const untouched = typeof old?.value === 'number' && old.status !== 'open' && v.text === initial[f].text
      const n = untouched ? old.value as number : parseInput(typed, unit)
      if (n === null) return { error: t('room.edit.needNumber', { field: word(f) }) }
      if (!usable(f, n)) return { error: t(position ? 'room.edit.badPosition' : f.startsWith('keepFree.') ? 'room.edit.badReach' : 'room.edit.badSize', { field: word(f) }) }
      value = { value: n, status: v.status, ...extra }
    }
    const changed = !old || old.value !== value.value || old.status !== value.status || (old.at ?? 'min') !== (value.at ?? 'min')
    if (!changed) return { value: { ...value, ...(old?.reason ? { reason: old.reason } : {}) } }
    // a measured value is not replaced without a word why: it stays in the history with this reason beside it
    if (old?.status === 'measured' && !v.reason.trim()) return { error: t('room.edit.needReason', { field: word(f) }) }
    return { value: { ...value, ...(v.reason.trim() ? { reason: v.reason.trim() } : {}) } }
  }

  const save = (): void => {
    const problems: string[] = []
    const got = {} as Record<Field, RoomValue>
    for (const f of [...POSITION, ...SIZE, ...(keepFree ? KEEP : [])]) {
      const r = read(f)
      if (r.error) problems.push(r.error)
      else if (r.value) got[f] = r.value
    }
    const tol = tolerance.trim() === '' ? undefined : parseInput(tolerance, 'mm')
    if (tol === null || (tol !== undefined && (tol < 0 || tol > MAX_ROOM_TOLERANCE_MM))) problems.push(t('room.edit.badTolerance', { max: MAX_ROOM_TOLERANCE_MM }))
    const sides: Partial<Record<RoomFacing, number>> = {}
    for (const f of ROOM_FACINGS) {
      if (sideTol[f].trim() === '') continue
      const n = parseInput(sideTol[f], 'mm')
      if (n === null || n < 0 || n > MAX_ROOM_TOLERANCE_MM) problems.push(t('room.edit.badSideTolerance', { side: f, max: MAX_ROOM_TOLERANCE_MM }))
      else sides[f] = n
    }
    if (problems.length) { setErrors(problems); return }
    // the element as it was, with its unknown fields kept (and its further zones); what the form says replaces the rest
    const { keepFree: _k, facing: _f, tolerance: _t, toleranceSides: _ts, note: _n, ...rest } = element ?? ({} as Partial<RoomElement>)
    // a margin left empty and never given is no margin (not an open one)
    const m = values['keepFree.margin']
    const margin = m.status === '' && m.text.trim() === '' && !element?.keepFree?.margin ? undefined : got['keepFree.margin']
    const raw = {
      ...rest,
      id: element?.id ?? crypto.randomUUID(),
      kind,
      name: name.trim() || t(`room.kind.${kind}`),
      position: { ...(element?.position ?? {}), x: got['position.x'], y: got['position.y'], z: got['position.z'] },
      width: got.width, height: got.height, depth: got.depth,
      ...(facing ? { facing } : {}),
      ...(tol !== undefined ? { tolerance: tol } : {}),
      ...(Object.keys(sides).length ? { toleranceSides: sides } : {}),
      ...(keepFree ? { keepFree: { ...(element?.keepFree ?? {}), depth: got['keepFree.depth'], ...(margin ? { margin } : {}) } } : {}),
      ...(note.trim() ? { note } : {})
    }
    // the same reading as a file and the headless path: what it would change is said, and nothing is written
    const changes = roomReadingChanges({ elements: [raw] }, lang)
    if (changes.length) { setErrors([t('room.edit.wouldChange'), ...changes]); return }
    const id = locked ? '' : setRoomElement(raw)
    if (!id) { setErrors([locked ? readOnly : t('room.edit.refused')]); return }
    onDone(id)
  }

  const row = (f: Field) => {
    const v = values[f], old = valueOfField(element, f)
    const position = f.startsWith('position.')
    const changes = old && (v.text !== initial[f].text || v.status !== old.status || (position && v.at !== (old.at ?? 'min')))
    return (
      <div key={f} className="contents" data-testid="room-edit-value" data-field={f}>
        <label htmlFor={`room-edit-number-${f}`} className="self-center text-xs text-chrome-muted">{word(f)}</label>
        <input
          id={`room-edit-number-${f}`}
          data-testid={`room-edit-number-${f}`}
          type="text" inputMode="decimal" value={v.text} disabled={locked}
          placeholder={v.status === 'open' ? t('room.status.open') : unit}
          onChange={(e) => edit(f, { text: e.target.value })}
          className={`${FIELD_CLASS} w-24 text-right`}
        />
        <select data-testid={`room-edit-status-${f}`} aria-label={t('room.edit.statusOf', { field: word(f) })} value={v.status} disabled={locked}
          onChange={(e) => edit(f, { status: e.target.value as RoomValueStatus | '' })} className={FIELD_CLASS}>
          {v.status === '' && <option value="">{t('room.edit.chooseStatus')}</option>}
          {ROOM_VALUE_STATUSES.map((s) => <option key={s} value={s}>{t(`room.status.${s}`)}</option>)}
        </select>
        <input data-testid={`room-edit-source-${f}`} aria-label={t('room.edit.sourceOf', { field: word(f) })} type="text" value={v.source} disabled={locked}
          placeholder={t('room.edit.sourcePlaceholder')} onChange={(e) => edit(f, { source: e.target.value })} className={`${FIELD_CLASS} w-32`} />
        {position ? (
          <select data-testid={`room-edit-at-${f}`} aria-label={t('room.edit.atOf', { field: word(f) })} value={v.at} disabled={locked}
            onChange={(e) => edit(f, { at: e.target.value as ValueForm['at'] })} className={FIELD_CLASS}>
            <option value="min">{t(`room.edit.at.min.${f.slice(9)}`)}</option>
            <option value="middle">{t('room.at.middle')}</option>
            <option value="max">{t(`room.edit.at.max.${f.slice(9)}`)}</option>
          </select>
        ) : <span />}
        <select data-testid={`room-edit-life-${f}`} aria-label={t('room.edit.lifeOf', { field: word(f) })} value={v.life} disabled={locked}
          onChange={(e) => edit(f, { life: e.target.value as RoomValueLife })} className={FIELD_CLASS}>
          {ROOM_VALUE_LIVES.map((l) => <option key={l} value={l}>{l === 'valid' ? t('room.edit.valid') : t(`room.life.${l}`)}</option>)}
        </select>
        {changes && (
          <div className="col-span-6 -mt-1 mb-1 flex items-center gap-2 pl-24 text-[11px] text-chrome-muted">
            <span>{t('room.edit.replaces', { value: roomValueText(old, { t: (k, p) => t(k, p ?? {}), unit, lang }, f) })}</span>
            <input data-testid={`room-edit-reason-${f}`} aria-label={t('room.edit.reasonOf', { field: word(f) })} type="text" value={v.reason} disabled={locked}
              placeholder={old.status === 'measured' ? t('room.edit.reasonNeeded') : t('room.edit.reasonPlaceholder')}
              onChange={(e) => edit(f, { reason: e.target.value })} className={`${FIELD_CLASS} flex-1`} />
          </div>
        )}
      </div>
    )
  }

  return (
    <div data-testid="room-edit-form" className="text-xs">
      <h3 className="mb-2 text-sm font-semibold">{element ? t('room.edit.titleEdit', { name: element.name }) : t('room.edit.titleNew')}</h3>
      <div className="mb-3 grid grid-cols-[auto_1fr_auto_1fr] items-center gap-x-3 gap-y-2">
        <label htmlFor="room-edit-kind" className="text-chrome-muted">{t('room.edit.kind')}</label>
        <select id="room-edit-kind" data-testid="room-edit-kind" value={kind} disabled={locked} onChange={(e) => setKind(e.target.value as RoomElementKind)} className={FIELD_CLASS}>
          {ROOM_ELEMENT_KINDS.map((k) => <option key={k} value={k}>{t(`room.kind.${k}`)}</option>)}
        </select>
        <label htmlFor="room-edit-name" className="text-chrome-muted">{t('room.edit.name')}</label>
        <input id="room-edit-name" data-testid="room-edit-name" type="text" value={name} disabled={locked} placeholder={t(`room.kind.${kind}`)}
          onChange={(e) => setName(e.target.value)} className={FIELD_CLASS} />
        <label htmlFor="room-edit-facing" className="text-chrome-muted">{t('room.field.facing')}</label>
        <select id="room-edit-facing" data-testid="room-edit-facing" value={facing} disabled={locked} onChange={(e) => setFacing(e.target.value as RoomFacing | '')} className={FIELD_CLASS}>
          <option value="">{t('room.edit.noFacing')}</option>
          {ROOM_FACINGS.map((f) => <option key={f} value={f}>{t(`room.facing.${f}`)}</option>)}
        </select>
        <label htmlFor="room-edit-tolerance" className="text-chrome-muted">{t('room.edit.tolerance')}</label>
        <input id="room-edit-tolerance" data-testid="room-edit-tolerance" type="text" inputMode="decimal" value={tolerance} disabled={locked}
          placeholder={t('room.edit.toleranceNone')} onChange={(e) => setTolerance(e.target.value)} className={`${FIELD_CLASS} w-24 text-right`} />
      </div>
      {/* the tolerance of one side where it differs (a box on the wall: exact how far it stands out, ±10 along the wall) */}
      <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1" data-testid="room-edit-tolerance-sides">
        <span className="text-chrome-muted" title={t('room.edit.toleranceSidesHint')}>{t('room.edit.toleranceSides')}</span>
        {ROOM_FACINGS.map((f) => (
          <label key={f} className="flex items-center gap-1">
            <span className="text-chrome-muted">{f}</span>
            <input data-testid={`room-edit-tolerance-${f}`} aria-label={t('room.edit.toleranceOf', { side: f })} type="text" inputMode="decimal"
              value={sideTol[f]} disabled={locked} placeholder={tolerance.trim() || t('room.edit.toleranceNone')}
              onChange={(e) => setSideTol((s) => ({ ...s, [f]: e.target.value }))} className={`${FIELD_CLASS} w-14 text-right`} />
          </label>
        ))}
      </div>

      <p className="mb-1 text-[11px] text-chrome-muted">{t('room.edit.valuesHint', { unit })}</p>
      <div className="grid grid-cols-[auto_auto_auto_auto_auto_auto] items-center gap-x-2 gap-y-1.5">
        {[...POSITION, ...SIZE].map(row)}
      </div>

      <label className="mt-3 flex cursor-pointer items-center gap-1.5">
        <input type="checkbox" data-testid="room-edit-keepfree" checked={keepFree} disabled={locked} onChange={(e) => setKeepFree(e.target.checked)} className={CHECK_CLASS} />
        {t('room.edit.keepFree')}
      </label>
      {keepFree && (
        <div className="mt-1.5 grid grid-cols-[auto_auto_auto_auto_auto_auto] items-center gap-x-2 gap-y-1.5">
          {KEEP.map(row)}
        </div>
      )}

      <label htmlFor="room-edit-note" className="mt-3 block text-chrome-muted">{t('room.edit.note')}</label>
      <textarea id="room-edit-note" data-testid="room-edit-note" value={note} disabled={locked} rows={2} onChange={(e) => setNote(e.target.value)} className={`${FIELD_CLASS} mt-1 w-full`} />

      {errors.length > 0 && (
        <div role="alert" data-testid="room-edit-error" className="mt-2 rounded border border-danger/50 bg-danger-dim/30 px-2 py-1.5 text-danger-text">
          {errors.map((e, i) => <div key={i}>{e}</div>)}
        </div>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <Button onClick={() => onDone(null)} data-testid="room-edit-cancel">{t('room.edit.cancel')}</Button>
        <Button variant="primary" onClick={save} disabled={locked} title={locked ? readOnly : undefined} data-testid="room-edit-save">{t('room.edit.save')}</Button>
      </div>
    </div>
  )
}
