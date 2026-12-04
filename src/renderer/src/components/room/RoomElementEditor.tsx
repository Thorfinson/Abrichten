import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { madeIn } from '../../store/textActions'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { useTexts } from '../../hooks/useTexts'
import { useDraftTexts } from '../../hooks/useDraftTexts'
import { Button, CHECK_CLASS, FIELD_CLASS } from '../ui/Dialog'
import { TextField } from '../ui/TextField'
import { outputT } from '../manufacturing/outputWords'
import {
  ROOM_ELEMENT_KINDS, ROOM_FACINGS, ROOM_VALUE_LIVES, ROOM_VALUE_STATUSES,
  type Lang, type RoomElement, type RoomElementKind, type RoomFacing, type RoomValue, type RoomValueLife, type RoomValueStatus, type Unit
} from '../../types/furniture'
import { MAX_ROOM_TOLERANCE_MM } from '../../utils/roomModel'
import { roomReadingChanges } from '../../utils/roomImport'
import { roomFieldWord, roomValueText } from '../../utils/roomText'
import { baseOf, isLang, textAt, withAppText, writeText } from '../../utils/texts'
import { appWords } from '../../services/appWords'
import { MAX_MM } from '../../utils/validateProject'
import { formatNumber, parseInput } from '../../utils/units'
import { saidText } from '../../utils/saidText'

/**
 * Creating and editing one room element in the window (spec 07): its kind, name, position, size, the side facing
 * the room, its tolerance, a keep-free zone, and for each value how it is known (measured, from a photo, estimated,
 * computed, assumed, open) and where it comes from. A value that changes keeps the one it replaces in its history
 * (the store, utils/roomModel withHistory); replacing a measured value asks for the reason. Written through the
 * store's setRoomElement, which reads the element as a file is read and keeps to the design lock; a description
 * that reading would change is refused here with each change, as the headless path refuses it.
 *
 * The element's texts — its name, its note, where each value comes from — are edited in the window's language through
 * the text field (components/ui/TextField, spec 13), the other language a click away, on a draft of the element: they
 * are written with the rest when it is saved, one undo step. A new element is written in the window's language (it
 * says so where the project's texts are in the other, store/textActions madeIn). The reason a changed value gives is
 * typed in the window's language too: where that is not the element's, it stands as the reason's text in that language.
 */

type Field = 'position.x' | 'position.y' | 'position.z' | 'width' | 'height' | 'depth' | 'keepFree.depth' | 'keepFree.margin'
const POSITION: Field[] = ['position.x', 'position.y', 'position.z']
const SIZE: Field[] = ['width', 'height', 'depth']
const KEEP: Field[] = ['keepFree.depth', 'keepFree.margin']

/** One value as the form holds it: the number as typed, how it is known ('' not chosen yet); where it comes from is a
 *  text of the draft (TextDraft) */
interface ValueForm {
  text: string
  status: RoomValueStatus | ''
  /** Why it replaces the value before it: asked for when it changes, typed in the window's language */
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
  if (!v) return { text: '', status: '', reason: '', at: 'min', life: 'valid' }
  return {
    // the number in the display unit, as plain as the field reads it back (utils/units parseInput)
    text: typeof v.value === 'number' && v.status !== 'open' ? formatNumber(v.value, unit, lang) : '',
    status: v.status, reason: '', at: v.at ?? 'min', life: v.life ?? 'valid'
  }
}

const OPEN: RoomValue = { status: 'open' }

/**
 * The element's texts as the form edits them, with their translations: the element as it is (a new one: its fields
 * empty, in the window's language where the project's texts are in the other), every value the form edits held — one
 * the element has not yet as open — so where it comes from can be typed in either language.
 */
function textDraft(element: RoomElement | null, textLanguage: Lang | undefined, windowLang: Lang): RoomElement {
  const e = element ?? madeIn<RoomElement>({ id: crypto.randomUUID(), kind: 'wall', name: '', position: { x: OPEN, y: OPEN, z: OPEN }, width: OPEN, height: OPEN, depth: OPEN }, textLanguage, windowLang)
  return { ...e, keepFree: { ...(e.keepFree ?? {}), depth: e.keepFree?.depth ?? OPEN, margin: e.keepFree?.margin ?? OPEN } }
}

/** An element with the reason of one of its values set in its field */
function withReason(e: RoomElement, f: Field, reason: string): RoomElement {
  const v = valueOfField(e, f)
  if (!v) return e
  const next: RoomValue = { ...v, reason }
  if (f.startsWith('position.')) return { ...e, position: { ...e.position, [f.slice(9)]: next } }
  if (f.startsWith('keepFree.')) return e.keepFree ? { ...e, keepFree: { ...e.keepFree, [f.slice(9)]: next } } : e
  return { ...e, [f]: next }
}

/** The draft with one text written as typed, for a project that states no language for its texts (as before) */
function withPlainText(d: RoomElement, path: string, text: string): RoomElement {
  if (path === 'name') return { ...d, name: text }
  if (path === 'note') return { ...d, note: text }
  const f = path.replace(/\.source$/, '') as Field
  const v = valueOfField(d, f) ?? OPEN
  const next: RoomValue = { ...v, source: text }
  if (f.startsWith('position.')) return { ...d, position: { ...d.position, [f.slice(9)]: next } }
  if (f.startsWith('keepFree.')) return { ...d, keepFree: { ...(d.keepFree ?? { depth: OPEN }), [f.slice(9)]: next } }
  return { ...d, [f]: next }
}

/** What a value must be: a position within ±100 m, a size above 0, a zone's depth or margin 0 or more */
const usable = (f: Field, n: number): boolean =>
  f.startsWith('position.') ? Math.abs(n) <= MAX_MM : f.startsWith('keepFree.') ? n >= 0 && n <= MAX_MM : n > 0 && n <= MAX_MM

export function RoomElementEditor({ element, onDone }: { element: RoomElement | null; onDone: (saved: string | null) => void }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const unit = useProjectStore((s) => s.project.displayUnit)
  const setRoomElement = useProjectStore((s) => s.setRoomElement)
  const stated = useProjectStore((s) => s.project.textLanguage)
  const textLanguage = isLang(stated) ? stated : undefined
  const tx = useTexts()
  const locked = useDesignLocked()
  const { readOnly } = useDesignHint()
  const [kind, setKind] = useState<RoomElementKind>(element?.kind ?? 'wall')
  // the element's texts as typed, and what its text fields did in both languages, held until the form is saved
  // (hooks/useDraftTexts); the ref is the draft as last typed: a field commits on blur, right before a click on "save"
  const [held, setHeldState] = useState<RoomElement>(() => textDraft(element, textLanguage, tx.lang))
  const heldNow = useRef(held)
  const setHeld = (next: RoomElement): void => { heldNow.current = next; setHeldState(next) }
  const texts = useDraftTexts<RoomElement>('roomElement', held)
  const current = (): RoomElement => texts.ownerOf(heldNow.current)
  const draft = texts.owner
  const textField = (path: string, label: string, testId: string, extra: { placeholder?: string; className?: string; multiline?: boolean } = {}) => (
    <TextField target={{ roomElement: draft.id }} owner={draft} path={path} actions={texts.actions} label={label} testId={testId} disabled={locked}
      onPlain={(text) => setHeld(withPlainText(heldNow.current, path, text))} className={extra.className ?? FIELD_CLASS} placeholder={extra.placeholder} multiline={extra.multiline} />
  )
  const [facing, setFacing] = useState<RoomFacing | ''>(element?.facing ?? '')
  const [tolerance, setTolerance] = useState(element?.tolerance !== undefined ? formatNumber(element.tolerance, 'mm', lang) : '')
  // a tolerance of its own per side (decision 0133); empty: the one tolerance
  const [sideTol, setSideTol] = useState<Record<RoomFacing, string>>(() => Object.fromEntries(ROOM_FACINGS.map((f) => {
    const v = element?.toleranceSides?.[f]
    return [f, v !== undefined ? formatNumber(v, 'mm', lang) : '']
  })) as Record<RoomFacing, string>)
  const [keepFree, setKeepFree] = useState(!!element?.keepFree)
  // the form as it opened: a number whose text is not touched keeps its exact value (the field shows it rounded)
  const [initial] = useState<Record<Field, ValueForm>>(() =>
    Object.fromEntries([...POSITION, ...SIZE, ...KEEP].map((f) => [f, formOf(valueOfField(element, f), unit, lang)])) as Record<Field, ValueForm>)
  const [values, setValues] = useState<Record<Field, ValueForm>>(initial)
  const [errors, setErrors] = useState<string[]>([])

  const edit = (f: Field, patch: Partial<ValueForm>): void => setValues((v) => ({ ...v, [f]: { ...v[f], ...patch } }))
  const word = (f: Field): string => roomFieldWord(f, (k, p) => t(k, p ?? {}))

  /** The value the form gives, or why not; `changed`: it is not the value the element holds now. `reason`: the reason
   *  typed for a changed value, to be written in the window's language (save) */
  function read(f: Field): { value?: RoomValue; error?: string; reason?: string } {
    const v = values[f], old = valueOfField(element, f)
    const position = f.startsWith('position.')
    // text-ok: where it comes from, as the draft's field holds it (its other language is in the draft's translations)
    const source = (valueOfField(current(), f)?.source ?? '').trim()
    const extra = {
      ...(source ? { source } : {}),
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
    // text-ok: an unchanged value keeps its reason as the file holds it (its translation stays in the draft's)
    if (!changed) return { value: { ...value, ...(old?.reason ? { reason: old.reason } : {}) } }
    // a measured value is not replaced without a word why: it stays in the history with this reason beside it
    if (old?.status === 'measured' && !v.reason.trim()) return { error: t('room.edit.needReason', { field: word(f) }) }
    return { value, ...(v.reason.trim() ? { reason: v.reason.trim() } : {}) }
  }

  const save = (): void => {
    const problems: string[] = []
    const got = {} as Record<Field, RoomValue>
    const reasons: Partial<Record<Field, string>> = {}
    for (const f of [...POSITION, ...SIZE, ...(keepFree ? KEEP : [])]) {
      const r = read(f)
      if (r.error) problems.push(r.error)
      else if (r.value) got[f] = r.value
      if (r.reason) reasons[f] = r.reason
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
    // the element as it was, with its unknown fields kept (and its further zones); what the form says replaces the rest.
    // text-ok: the fields left out of the copy (the draft gives the texts, in both languages)
    const { keepFree: _k, facing: _f, tolerance: _t, toleranceSides: _ts, note: _n, translations: _tr, ...rest } = element ?? ({} as Partial<RoomElement>)
    // a margin left empty and never given is no margin (not an open one)
    const m = values['keepFree.margin']
    const margin = m.status === '' && m.text.trim() === '' && !element?.keepFree?.margin ? undefined : got['keepFree.margin']
    // the texts as the draft holds them: its fields, in the language they are written in, and their translations
    const d = current()
    const fieldLang = baseOf(d, textLanguage) ?? tx.lang
    // text-ok: the draft's fields, written back as they are (the field of a text is in the element's language)
    const name = d.name.trim(), note = d.note ?? ''
    let raw: RoomElement = {
      ...rest,
      id: d.id,
      kind,
      // no name: the kind's word, in the language the element's fields are in
      name: name || outputT(fieldLang)(`room.kind.${kind}`),
      position: { ...(element?.position ?? {}), x: got['position.x'], y: got['position.y'], z: got['position.z'] },
      width: got.width, height: got.height, depth: got.depth,
      ...(facing ? { facing } : {}),
      ...(typeof tol === 'number' ? { tolerance: tol } : {}),
      ...(Object.keys(sides).length ? { toleranceSides: sides } : {}),
      ...(keepFree ? { keepFree: { ...(element?.keepFree ?? {}), depth: got['keepFree.depth'], ...(margin ? { margin } : {}) } } : {}),
      ...(note.trim() ? { note } : {})
    }
    // its translations, of the texts it still holds (a keep-free zone taken away takes its source's with it)
    if (d.translations) {
      const kept = Object.fromEntries(Object.entries(d.translations).map(([k, block]) => [k, isLang(k) && block
        ? Object.fromEntries(Object.entries(block).filter(([path]) => textAt(raw, path).holds)) : block]))
      raw = { ...raw, translations: kept }
    }
    // no name: the kind's word is the app's, in both languages at once (services/appWords, decision 0427)
    if (!name && textLanguage) raw = withAppText('roomElement', raw, 'name', appWords(`room.kind.${kind}`), textLanguage, tx.lang)
    // the reason a changed value gives, in the window's language: the field where that is the element's language, else
    // its text in that language beside an empty field (utils/texts writeText)
    for (const [f, reason] of Object.entries(reasons) as [Field, string][]) {
      if (!textLanguage || fieldLang === tx.lang) raw = withReason(raw, f, reason)
      else raw = writeText('roomElement', raw, `${f}.reason`, tx.lang, reason, { by: 'person' }, textLanguage)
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
        {/* where it comes from: a text, in the window's language, the other a click away (TextField) */}
        {textField(`${f}.source`, t('room.edit.sourceOf', { field: word(f) }), `room-edit-source-${f}`, { placeholder: t('room.edit.sourcePlaceholder'), className: `${FIELD_CLASS} w-32` })}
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
      <h3 className="mb-2 text-sm font-semibold">{element ? t('room.edit.titleEdit', { name: saidText(tx, 'roomElement', element, 'name') }) : t('room.edit.titleNew')}</h3>
      <div className="mb-3 grid grid-cols-[auto_1fr_auto_1fr] items-center gap-x-3 gap-y-2">
        <label htmlFor="room-edit-kind" className="text-chrome-muted">{t('room.edit.kind')}</label>
        <select id="room-edit-kind" data-testid="room-edit-kind" value={kind} disabled={locked} onChange={(e) => setKind(e.target.value as RoomElementKind)} className={FIELD_CLASS}>
          {ROOM_ELEMENT_KINDS.map((k) => <option key={k} value={k}>{t(`room.kind.${k}`)}</option>)}
        </select>
        <span className="text-chrome-muted">{t('room.edit.name')}</span>
        {textField('name', t('room.edit.name'), 'room-edit-name', { placeholder: t(`room.kind.${kind}`) })}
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

      <span className="mt-3 block text-chrome-muted">{t('room.edit.note')}</span>
      <div className="mt-1">{textField('note', t('room.edit.note'), 'room-edit-note', { className: `${FIELD_CLASS} w-full`, multiline: true })}</div>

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
