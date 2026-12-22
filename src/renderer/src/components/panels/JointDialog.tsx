import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { create } from 'zustand'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { computeJointPosition } from '../../utils/geometry'
import { MAX_MM, MAX_QUANTITY, cleanAcross, cleanPositions } from '../../utils/validateProject'
import { fastenerPlaces, jointContact, jointDrillings } from '../../utils/drillings'
import { isSeatSide, seatEnd, type SeatCandidate } from '../../utils/fastenerSeat'
import { seatWhereText } from '../../utils/fastenerBodyText'
import { activeAssemblies } from '../../utils/activeParts'
import { fastenerRule } from '../../data/fasteners'
import { boardWithFront, partFront, roomEnds } from '../../utils/partFront'
import { parseNumberList, formatPlain } from '../../utils/units'
import { Button, Dialog, FIELD_CLASS } from '../ui/Dialog'
import { usePartTitle } from '../../hooks/usePartTitle'
import { useTexts } from '../../hooks/useTexts'
import { useDraftTexts } from '../../hooks/useDraftTexts'
import { inOneUndoStep } from '../../store/undoStep'
import { PartTitle } from '../ui/PartTitle'
import { TextField } from '../ui/TextField'
import type { Board, Fastener, FastenerType, Joint, JointType, PartFace, WallFixing } from '../../types/furniture'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { WallFixingFields, cleanWallFixing } from './WallFixingForm'

/** The "Board B" choice that is no board: the wall, for the part's wall fixings (decision 0091) */
const WALL_PARTNER = '__wall'

/** The types offered, with what each means in the structural check underneath (joints.statics.*, services/static-sim fastenedJoint) */
const JOINT_TYPES: JointType[] = ['butt', 'miter', 'dado', 'rabbet', 'dowel', 'biscuit', 'screw', 'pocket_screw', 'lap', 'glued', 'bed', 'loose']

/** Fastener kinds with a typical size (diameter × length in mm) to start a new row with. */
const FASTENER_DEFAULTS: Record<FastenerType, { diameter: number; length: number }> = {
  wood_screw: { diameter: 4, length: 40 },
  confirmat: { diameter: 7, length: 50 },
  dowel_pin: { diameter: 8, length: 35 },
  biscuit: { diameter: 4, length: 56 },
  pocket_screw: { diameter: 4, length: 32 },
  angle_bracket: { diameter: 40, length: 40 },
  joist_hanger: { diameter: 60, length: 100 },
  nail: { diameter: 1.2, length: 25 },
  // a flat plate across the seam: width × length; a cam connector: housing Ø × its distance from the edge (data/fasteners.ts)
  flat_connector: { diameter: 40, length: 120 },
  cam_lock: { diameter: 15, length: 34 }
}
const FASTENER_TYPES = Object.keys(FASTENER_DEFAULTS) as FastenerType[]

/** Upper bound for a fastener size; the file validator accepts up to MAX_MM. */
const MAX_FASTENER_MM = 1000

const INPUT = `${FIELD_CLASS}`

// Edit mode lives here, not in the UI store: the card's joint list opens a joint
// with openJointEditor(); the dialog itself still shows via showJointDialog, so
// Esc and the modal stack treat it like any other dialog.
const useJointEdit = create<{ target: { assemblyId: string; jointId: string } | null }>(() => ({ target: null }))

/** Open the joint dialog for an existing joint (type, fasteners, note). */
export function openJointEditor(assemblyId: string, jointId: string): void {
  useJointEdit.setState({ target: { assemblyId, jointId } })
  useUIStore.getState().setShowJointDialog(true)
}

function newFastener(type: FastenerType = 'wood_screw'): Fastener {
  return { id: crypto.randomUUID(), type, ...FASTENER_DEFAULTS[type], quantity: 4, headType: 'countersunk', material: 'steel' }
}

/** A fastener row as the user left it, brought into the bounds the project file accepts. */
function cleanFastener(f: Fastener): Fastener {
  const size = (v: number, fallback: number): number =>
    Number.isFinite(v) && v > 0 ? Math.min(MAX_FASTENER_MM, v) : fallback   // as typed: 3.25 stays 3.25
  const d = FASTENER_DEFAULTS[f.type]
  // stated places along the joint: as many pieces as places (utils/drillings fastenerPlaces)
  const { positions: _p, positionsFrom: _pf, positionsAcross: _pa, intoA: _ia, seat: _st, ...rest } = f
  const positions = cleanPositions(f.positions)
  const quantity = positions ? positions.length : Number.isFinite(f.quantity) ? Math.min(MAX_QUANTITY, Math.max(1, Math.round(f.quantity))) : 1
  // where they sit across it: one for all, or one per piece
  const across = cleanAcross(f.positionsAcross, { type: f.type, quantity })
  // how many of the pieces fixed into each part go into part A: 0 up to the quantity, only on such a fastener
  const intoA = f.fastenFrom === 'each' && typeof f.intoA === 'number' && Number.isFinite(f.intoA) ? Math.min(quantity, Math.max(0, Math.round(f.intoA))) : undefined
  return {
    ...rest,
    diameter: size(f.diameter, d.diameter),
    length: size(f.length, d.length),
    quantity,
    ...(positions && { positions, positionsFrom: f.positionsFrom ?? 'min' }),
    ...(across && { positionsAcross: across }),
    ...(intoA !== undefined && { intoA }),
    // the side a bracket or plate sits on: only on a fastener that has a body (utils/fastenerSeat)
    ...(isSeatSide(f.seat) && fastenerRule(f)?.body && { seat: f.seat })
  }
}

/** "50; 150; 250" in the language's decimals, as the positions field shows them. */
const positionsText = (list: number[] | undefined, lang: string): string =>
  (list ?? []).map((v) => formatPlain(v, lang, { grouping: false })).join('; ')

/**
 * Modal dialog for creating a joint between two boards, or editing one
 * (opened from the properties card's joint list via openJointEditor).
 * Controlled by UIStore.showJointDialog.
 * Create: boardA = first selected board; boardB = second selected or user-picked.
 */
export function JointDialog() {
  const showJointDialog    = useUIStore((s) => s.showJointDialog)
  const setShowJointDialog = useUIStore((s) => s.setShowJointDialog)
  const selectedAssemblyId = useUIStore((s) => s.selectedAssemblyId)
  const selectedBoardIds   = useUIStore((s) => s.selectedBoardIds)
  const editTarget         = useJointEdit((s) => s.target)
  const project            = useProjectStore((s) => s.project)

  // Closed by any route (Esc, backdrop, save): the next opening is a create again
  useEffect(() => {
    if (!showJointDialog) useJointEdit.setState({ target: null })
  }, [showJointDialog])

  const owner = editTarget ? project.assemblies.find((a) => a.id === editTarget.assemblyId) : undefined
  const joint = editTarget ? owner?.joints.find((j) => j.id === editTarget.jointId) : undefined
  const assembly = project.assemblies.find((a) => a.id === selectedAssemblyId)
  const boardA = assembly?.boards.find((b) => b.id === selectedBoardIds[0])

  // The joint or selection it was opened for is gone (deselected, deleted, undone):
  // close for real, or it would pop up again on the next board click
  const stale = showJointDialog && (editTarget ? !joint : !boardA)
  useEffect(() => {
    if (stale) setShowJointDialog(false)
  }, [stale, setShowJointDialog])

  // a tool of the design: not in the assembly workspace (store/designLock.ts)
  const locked = useDesignLocked()
  if (locked || !showJointDialog || stale) return null
  // Fresh form state on every opening: the form unmounts while the dialog is closed
  if (editTarget && owner && joint) {
    return <JointForm key={joint.id} ownerId={owner.id} joint={joint} />
  }
  return <JointForm key="new" ownerId={assembly!.id} />
}

interface JointFormProps {
  /** Assembly that holds (or will hold) the joint */
  ownerId: string
  /** Existing joint in edit mode; absent when creating */
  joint?: Joint
}

// design-lock-ok: shown only inside JointDialog, which the assembly workspace leaves out
function JointForm({ ownerId, joint }: JointFormProps) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const setShowJointDialog = useUIStore((s) => s.setShowJointDialog)
  const selectedBoardIds   = useUIStore((s) => s.selectedBoardIds)
  const project     = useProjectStore((s) => s.project)
  const addJoint    = useProjectStore((s) => s.addJoint)
  const updateJoint = useProjectStore((s) => s.updateJoint)
  const removeJoint = useProjectStore((s) => s.removeJoint)
  const updateBoard = useProjectStore((s) => s.updateBoard)

  const [jointType, setJointType] = useState<JointType>(joint?.type ?? 'butt')
  const [fasteners, setFasteners] = useState<Fastener[]>(joint?.fasteners ?? [])
  // the note, a text of the joint (spec 13): in the window's language, the other behind its chip. A project that states no
  // language for its texts writes the field as before (`note`, read when saving: the field commits on blur, right
  // before the click on "Save"); with a language stated, what the fields write waits in `noteDraft` for "Save"
  // text-ok: the draft starts from the field as written
  const [note, setNoteState] = useState(joint?.note ?? '')
  const noteNow = useRef(note)
  const setNote = (text: string): void => { noteNow.current = text; setNoteState(text) }
  const tx = useTexts()
  const partTitleOf = usePartTitle()
  // the joint as the dialog shows it; a new one is written in the window's language (store/textSource, as addJoint records)
  const noteBase = useMemo((): Pick<Joint, 'note' | 'translations'> => joint
    ? { ...joint, note: note || undefined }
    : { note: note || undefined, ...(tx.textLanguage && tx.lang !== tx.textLanguage ? { translations: { base: tx.lang } } : {}) },
  [joint, note, tx.textLanguage, tx.lang])
  const noteDraft = useDraftTexts('joint', noteBase)
  // which part screws and nails go through first ('' : from the parts, utils/drillings)
  const [fastenFrom, setFastenFrom] = useState<'' | 'a' | 'b'>(joint?.fastenFrom ?? '')
  const [partnerBoardId, setPartnerBoardId] = useState('')
  // the positions fields as typed, per fastener row; an entry that is no distance is named, not taken
  const [placeText, setPlaceText] = useState<Record<string, string>>(() =>
    Object.fromEntries((joint?.fasteners ?? []).map((f) => [f.id, positionsText(f.positions, i18n.language)])))
  const [placeBad, setPlaceBad] = useState<Record<string, string>>({})

  const editing = joint !== undefined
  const owner = project.assemblies.find((a) => a.id === ownerId)
  const allBoards = project.assemblies.flatMap((a) => a.boards)
  const byId = (id: string | undefined): Board | undefined => allBoards.find((b) => b.id === id)

  // Create: A is the first selected board; B the second selected one or picked here
  const boardA = editing ? byId(joint.boardA) : owner?.boards.find((b) => b.id === selectedBoardIds[0])
  const preselectedB = !editing && selectedBoardIds.length === 2
    ? owner?.boards.find((b) => b.id === selectedBoardIds[1])
    : undefined
  const boardB = editing ? byId(joint.boardB) : preselectedB ?? owner?.boards.find((b) => b.id === partnerBoardId)
  const otherBoards = owner?.boards.filter((b) => b.id !== boardA?.id) ?? []
  // "Board B" is the wall: the dialog edits the wall fixings of board A instead of a joint
  const wallMode = !editing && !preselectedB && partnerBoardId === WALL_PARTNER
  const [wallFixings, setWallFixings] = useState<WallFixing[]>(boardA?.wallFixings ?? [])
  // the part with the rows as the dialog holds them: their notes are texts of the part (spec 13), written on "Save"
  const wallBase = useMemo((): Pick<Board, 'wallFixings' | 'translations'> => ({ ...(boardA?.translations ? { translations: boardA.translations } : {}), wallFixings }), [boardA, wallFixings])
  const wallDraft = useDraftTexts('board', wallBase)

  const close = () => setShowJointDialog(false)

  const updateFastener = (id: string, updates: Partial<Fastener>) =>
    setFasteners((list) => list.map((f) => (f.id === id ? { ...f, ...updates } : f)))

  const handleSave = () => {
    if (wallMode) {
      if (!boardA) return
      const list = wallFixings.map(cleanWallFixing)
      // the rows and their notes in either language: one change
      inOneUndoStep(() => {
        updateBoard(ownerId, boardA.id, { wallFixings: list.length ? list : undefined })
        wallDraft.save({ board: boardA.id })
      })
      close()
      return
    }
    const values = {
      type: jointType,
      fasteners: fasteners.map(cleanFastener),
      note: noteNow.current.trim() || undefined,
      fastenFrom: fastenFrom || undefined
    }
    if (editing) {
      // the joint and its note in either language: one change
      inOneUndoStep(() => {
        updateJoint(ownerId, joint.id, values)
        noteDraft.save({ joint: joint.id })
      })
    } else {
      if (!boardA || !boardB) return
      // a new joint is made with its note as written here, in the window's language and, if written, the other
      const made = noteDraft.ownerOf({ ...noteBase, note: values.note })
      addJoint(ownerId, {
        // text-ok: the new joint's own field, as written here
        ...values, note: made.note?.trim() || undefined, ...(made.translations ? { translations: made.translations } : {}),
        boardA: boardA.id, boardB: boardB.id, position: computeJointPosition(boardA, boardB)
      })
    }
    close()
  }

  const handleDelete = () => {
    if (!editing) return
    removeJoint(ownerId, joint.id)
    close()
  }

  const title = editing ? t('func.jointEditTitle') : t('joints.addTitle')
  const readonlyBoard = 'text-xs text-chrome-text bg-chrome-surface border border-chrome-border rounded px-2 py-1.5 truncate'

  return (
    <Dialog
      title={title}
      titleId="joint-dialog-title"
      onClose={close}
      size="sm"
      bodyClassName="p-4 flex flex-col gap-3 overflow-y-auto"
      footer={<>
        {editing && <Button variant="danger" className="mr-auto" onClick={handleDelete}>{t('joints.delete')}</Button>}
        <Button onClick={close}>{t('actions.cancel')}</Button>
        <Button variant="primary" onClick={handleSave} disabled={!boardA || (!boardB && !wallMode)}>
          {editing ? t('func.save') : wallMode ? t('wallFixing.save') : t('sidebar.createJoint')}
        </Button>
      </>}
    >
          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0">
              <div className="text-xs text-chrome-secondary mb-1">{t('joints.partA')}</div>
              <div className={readonlyBoard}>{boardA ? <PartTitle id={boardA.id} /> : '?'}</div>
            </div>
            <div className="min-w-0">
              <div className="text-xs text-chrome-secondary mb-1">{t('joints.partB')}</div>
              {editing || preselectedB ? (
                <div className={readonlyBoard}>{boardB ? <PartTitle id={boardB.id} /> : '?'}</div>
              ) : (
                <select
                  value={partnerBoardId}
                  onChange={(e) => setPartnerBoardId(e.target.value)}
                  className={`w-full ${INPUT}`}
                  aria-label={t('joints.partB')}
                >
                  <option value="">{t('joints.choosePart')}</option>
                  {otherBoards.map((b) => (
                    <option key={b.id} value={b.id}>{partTitleOf(b.id)}</option>
                  ))}
                  <option value={WALL_PARTNER}>{t('wallFixing.partner')}</option>
                </select>
              )}
            </div>
          </div>

          {wallMode && boardA && <WallFixingFields board={boardA} owner={wallDraft.owner} actions={wallDraft.actions} list={wallFixings} onChange={setWallFixings} />}

          {!wallMode && <>
          {/* Joint type */}
          <label className="block">
            <span className="block text-xs text-chrome-secondary mb-1">{t('joints.typeField')}</span>
            <select
              value={jointType}
              onChange={(e) => setJointType(e.target.value as JointType)}
              className={`w-full ${INPUT}`}
              data-testid="joint-type"
            >
              {JOINT_TYPES.map((type) => (
                <option key={type} value={type}>{t(`joints.${type}`)}</option>
              ))}
            </select>
            {/* what the type means in the structural check: whether it holds, pulls, braces, explains a gap */}
            <span className="block mt-1 text-[11px] text-chrome-muted" data-testid="joint-statics-hint">{t(`joints.statics.${jointType}`)}</span>
          </label>

          {/* Fasteners */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-chrome-secondary">{t('joints.fastener')}</span>
              <button
                type="button"
                onClick={() => setFasteners((list) => [...list, newFastener()])}
                className="h-6 px-2 rounded text-[11px] bg-chrome-surface hover:bg-chrome-hover text-chrome-text"
              >
                + {t('func.addFastener')}
              </button>
            </div>
            {fasteners.length === 0 ? (
              <div className="text-[11px] text-chrome-muted">{t('func.noFasteners')}</div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <div className="grid grid-cols-[1fr_3rem_0.6rem_3rem_3rem_1.25rem] gap-1 text-meta text-chrome-muted px-0.5">
                  <span>{t('func.fastenerType')}</span>
                  <span>⌀ mm</span>
                  <span />
                  <span>{t('joints.length')}</span>
                  <span>{t('joints.quantity')}</span>
                  <span />
                </div>
                {fasteners.map((f, i) => (
                  <div key={f.id} className="grid grid-cols-[1fr_3rem_0.6rem_3rem_3rem_1.25rem] gap-1 items-center">
                    <select
                      value={f.type}
                      onChange={(e) => {
                        const type = e.target.value as FastenerType
                        updateFastener(f.id, { type, ...FASTENER_DEFAULTS[type] })
                      }}
                      className={`min-w-0 ${INPUT} px-1`}
                      aria-label={`${t('func.fastenerType')} ${i + 1}`}
                    >
                      {FASTENER_TYPES.map((type) => (
                        <option key={type} value={type}>{t(`joints.f_${type}`)}</option>
                      ))}
                    </select>
                    <input
                      type="number" min={0.1} step={0.1} value={Number.isFinite(f.diameter) ? f.diameter : ''}
                      onChange={(e) => updateFastener(f.id, { diameter: e.target.valueAsNumber })}
                      className={`min-w-0 ${INPUT} px-1`}
                      aria-label={`${t('joints.diameter')} ${i + 1}`}
                    />
                    <span className="text-meta text-chrome-muted text-center">×</span>
                    <input
                      type="number" min={1} step={1} value={Number.isFinite(f.length) ? f.length : ''}
                      onChange={(e) => updateFastener(f.id, { length: e.target.valueAsNumber })}
                      className={`min-w-0 ${INPUT} px-1`}
                      aria-label={`${t('joints.length')} ${i + 1}`}
                    />
                    <input
                      type="number" min={1} max={MAX_QUANTITY} step={1} value={Number.isFinite(f.quantity) ? f.quantity : ''}
                      onChange={(e) => updateFastener(f.id, { quantity: e.target.valueAsNumber })}
                      disabled={!!f.positions?.length}
                      className={`min-w-0 ${INPUT} px-1 disabled:opacity-50`}
                      aria-label={`${t('joints.quantity')} ${i + 1}`}
                    />
                    <button
                      type="button"
                      onClick={() => setFasteners((list) => list.filter((x) => x.id !== f.id))}
                      className="text-chrome-muted hover:text-danger text-sm leading-none"
                      title={t('func.removeFastener')}
                      aria-label={`${t('func.removeFastener')} ${i + 1}`}
                    >✕</button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Which part the fasteners go through first: from the parts, or named (face to face it must be) */}
          {fasteners.length > 0 && (
            <label className="block">
              <span className="block text-xs text-chrome-secondary mb-1">{t('joints.fastenFrom')}</span>
              <select
                value={fastenFrom}
                onChange={(e) => setFastenFrom(e.target.value as '' | 'a' | 'b')}
                className={`w-full ${INPUT}`}
                data-testid="joint-fasten-from"
              >
                <option value="">{t('joints.fastenFromAuto')}</option>
                <option value="a">{boardA ? partTitleOf(boardA.id) : 'A'}</option>
                <option value="b">{boardB ? partTitleOf(boardB.id) : 'B'}</option>
              </select>
              <span className="block mt-1 text-[11px] text-chrome-muted">{t('joints.fastenFromHint')}</span>
            </label>
          )}

          {/* A direction of its own per driven fastener: through A or B, or into each part (a bracket's screws) */}
          {fasteners.some((f) => fastenerRule(f)?.driven) && (
            <div data-testid="joint-fastener-from">
              <span className="block text-xs text-chrome-secondary mb-1">{t('joints.fastenerFrom')}</span>
              <div className="flex flex-col gap-1">
                {fasteners.map((f, i) => fastenerRule(f)?.driven ? (
                  <div key={f.id} className="flex flex-col gap-1">
                    <select
                      value={f.fastenFrom ?? ''}
                      onChange={(e) => updateFastener(f.id, { fastenFrom: (e.target.value || undefined) as Fastener['fastenFrom'] })}
                      className={`w-full ${INPUT} px-1`}
                      aria-label={t('joints.fastenerFromMode', { n: i + 1 })}
                    >
                      <option value="">{`${i + 1} ${t(`joints.f_${f.type}`)}: ${t('joints.fastenerFromJoint')}`}</option>
                      <option value="a">{`${i + 1} ${t(`joints.f_${f.type}`)}: ${t('joints.fastenerFromThrough', { part: boardA ? partTitleOf(boardA.id) : 'A' })}`}</option>
                      <option value="b">{`${i + 1} ${t(`joints.f_${f.type}`)}: ${t('joints.fastenerFromThrough', { part: boardB ? partTitleOf(boardB.id) : 'B' })}`}</option>
                      <option value="each">{`${i + 1} ${t(`joints.f_${f.type}`)}: ${t('joints.fastenerFromEach')}`}</option>
                    </select>
                    {/* into each part: how many of the pieces go into part A, the rest into part B (empty: half each) */}
                    {f.fastenFrom === 'each' && (
                      <label className="flex items-center gap-1.5 pl-3 text-[11px] text-chrome-secondary">
                        <span className="min-w-0 truncate">{t('joints.fastenerIntoA', { part: boardA ? partTitleOf(boardA.id) : 'A' })}</span>
                        <input
                          type="number" min={0} max={Number.isFinite(f.quantity) ? f.quantity : undefined} step={1}
                          value={typeof f.intoA === 'number' && Number.isFinite(f.intoA) ? f.intoA : ''}
                          onChange={(e) => updateFastener(f.id, { intoA: Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : undefined })}
                          placeholder={t('joints.fastenerIntoAHalf')}
                          className={`w-16 shrink-0 ${INPUT} px-1`}
                          aria-label={t('joints.fastenerIntoALabel', { n: i + 1 })}
                          data-testid={`joint-fastener-into-a-${i}`}
                        />
                      </label>
                    )}
                  </div>
                ) : null)}

              </div>
              <span className="block mt-1 text-[11px] text-chrome-muted">{t('joints.fastenerFromHint')}</span>
            </div>
          )}

          {/* Where the pieces sit along the joint: spread evenly, or stated from a named end of the contact */}
          {fasteners.length > 0 && (
            <JointPositions
              fasteners={fasteners}
              boardA={boardA}
              boardB={boardB}
              text={placeText}
              bad={placeBad}
              onMode={(f, mode, len, endMm) => {
                if (mode === 'even') {
                  updateFastener(f.id, { positions: undefined, positionsFrom: undefined })
                  setPlaceBad((m) => ({ ...m, [f.id]: '' }))
                  return
                }
                // start from where the pieces sit now, measured from the chosen end
                const now = f.positions?.length
                  ? f.positions.map((p) => ((f.positionsFrom ?? 'min') === mode ? p : len - p))
                  : fastenerPlaces({ quantity: Number.isFinite(f.quantity) ? f.quantity : 1 }, len, endMm).at.map((s) => (mode === 'min' ? s : len - s))
                const list = now.map((v) => Math.max(0, Math.round(v * 10) / 10))
                updateFastener(f.id, { positions: list, positionsFrom: mode, quantity: list.length })
                setPlaceText((m) => ({ ...m, [f.id]: positionsText(list, lang) }))
                setPlaceBad((m) => ({ ...m, [f.id]: '' }))
              }}
              onText={(f, value) => {
                setPlaceText((m) => ({ ...m, [f.id]: value }))
                const { values, bad } = parseNumberList(value, (n) => n >= 0 && n <= MAX_MM)
                setPlaceBad((m) => ({ ...m, [f.id]: bad ?? '' }))
                if (bad === null && values.length) updateFastener(f.id, { positions: values, quantity: values.length })
              }}
              onAcross={(f, across) => updateFastener(f.id, { positionsAcross: across })}
            />
          )}

          {/* Where each bracket or plate sits: in which inner corner, on which face (utils/fastenerSeat) */}
          {boardA && boardB && fasteners.some((f) => fastenerRule(f)?.body) && (
            <JointSeats
              fasteners={fasteners.map(cleanFastener)}
              jointType={jointType}
              boardA={boardA}
              boardB={boardB}
              onSeat={(id, seat) => updateFastener(id, { seat })}
            />
          )}

          {/* Note: in the window's language, the other behind its chip; written on "Save" */}
          <div className="block">
            <span className="block text-xs text-chrome-secondary mb-1">{t('joints.note')}</span>
            <TextField target={{ joint: joint?.id ?? '' }} owner={noteDraft.owner} path="note" actions={noteDraft.actions} multiline testId="joint-note"
              onPlain={setNote} label={t('joints.note')} placeholder={t('func.notePlaceholder')}
              className={`w-full ${INPUT} placeholder:text-chrome-hint`} />
          </div>
          </>}
    </Dialog>
  )
}

/**
 * Where each bracket or plate of the joint sits (decision 0376): the app's choice in words — "above A2 Boden" — or the
 * side the person states, of the inner corners the two parts form as they lie (a plate: of the sides across the
 * joint). A side another part is in, or where the body does not fit its faces, says so in its line, and stays
 * selectable: the check of the body then names it (utils/fastenerBodyCheck). The drilling list, the 3D body and the
 * reach of the tool read the same rule (utils/fastenerSeat), so what is chosen here is where they put it.
 */
function JointSeats({ fasteners, jointType, boardA, boardB, onSeat }: {
  /** the rows as they would be saved */
  fasteners: Fastener[]
  jointType: JointType
  boardA: Board
  boardB: Board
  onSeat: (fastenerId: string, seat: PartFace | undefined) => void
}) {
  const { t } = useTranslation()
  const assemblies = useProjectStore((s) => s.project.assemblies)
  // a part by its label and name in the window's language (spec 13)
  const part = usePartTitle()
  // the parts as the outputs read them (with their assembly's front): the rule is asked as the drilling list asks it
  const counting = useMemo(() => activeAssemblies({ assemblies }).flatMap((a) => a.boards), [assemblies])
  const byId = useMemo(() => new Map(counting.map((b) => [b.id, b])), [counting])
  const a = byId.get(boardA.id) ?? boardWithFront(assemblies, boardA), b = byId.get(boardB.id) ?? boardWithFront(assemblies, boardB)
  const rows = JSON.stringify(fasteners)
  // as stated, and as the app would choose with nothing stated
  const { stated, chosen } = useMemo(() => {
    const joint = (list: Fastener[]): Joint => ({ id: 'draft', type: jointType, boardA: a.id, boardB: b.id, position: { x: 0, y: 0, z: 0 }, fasteners: list })
    const list: Fastener[] = JSON.parse(rows)
    return {
      stated: jointDrillings(joint(list), a, b, counting).seats,
      chosen: jointDrillings(joint(list.map(({ seat: _s, ...f }) => f)), a, b, counting).seats
    }
  }, [rows, jointType, a, b, counting])
  const where = (c: SeatCandidate): string =>
    seatWhereText(c.seat.kind === 'corner' ? { kind: 'corner', side: c.seat.side, partId: c.seat.stemId } : { kind: 'plate', side: c.seat.side }, byId, t, part, a)
  const wrong = (c: SeatCandidate): string =>
    c.blockedBy.length || c.maybeBlockedBy.length ? ` – ${t('joints.seatTaken', { part: part(c.blockedBy[0] ?? c.maybeBlockedBy[0]) })}` : c.misfits.length ? ` – ${t('joints.seatMisfit')}` : ''
  return (
    <div data-testid="joint-seats">
      <span className="block text-xs text-chrome-secondary mb-1">{t('joints.seat')}</span>
      <div className="flex flex-col gap-1">
        {fasteners.map((f, i) => {
          if (!fastenerRule(f)?.body) return null
          const auto = chosen.get(f.id)
          const now = stated.get(f.id)
          const options = auto?.candidates ?? []
          const lead = `${i + 1} ${t(`joints.f_${f.type}`)}: `
          // a stated side that names no corner as the parts lie: shown as what it is, so it can be changed
          const gone = f.seat && !options.some((c) => c.seat.side === f.seat) ? f.seat : null
          const moved = !f.seat && auto?.how === 'moved' && auto.candidates[0] ? auto.candidates[0] : null
          return (
            <div key={f.id}>
              <select
                value={f.seat ?? ''}
                onChange={(e) => onSeat(f.id, isSeatSide(e.target.value) ? e.target.value : undefined)}
                className={`w-full ${INPUT} px-1`}
                aria-label={t('joints.seatMode', { n: i + 1 })}
                data-testid={`joint-seat-${i}`}
                data-taken={now?.taken?.seat.side ?? ''}
              >
                <option value="">{lead}{auto?.taken ? t('joints.seatAuto', { where: `${where(auto.taken)}${wrong(auto.taken)}` }) : t('joints.seatAutoUnknown')}</option>
                {options.map((c) => <option key={c.seat.side} value={c.seat.side}>{lead}{where(c)}{wrong(c)}</option>)}
                {gone && <option value={gone}>{lead}{t('joints.seatGone', { side: t(`cutout.edge.${seatEnd(gone, a)}`) })}</option>}
              </select>
              {moved && <span className="block mt-0.5 text-[11px] text-chrome-muted" data-testid={`joint-seat-moved-${i}`}>{t('joints.seatMoved', { usual: `${where(moved)}${wrong(moved)}` })}</span>}
            </div>
          )
        })}
      </div>
      <span className="block mt-1 text-[11px] text-chrome-muted">{t('joints.seatHint')}</span>
    </div>
  )
}

/**
 * Where each fastener row's pieces sit along the joint (spec 05): spread evenly between the end distances, or at
 * stated distances from a named end of the contact (Fastener.positions, utils/drillings fastenerPlaces). The ends
 * are named in the room ("from the back") by the axis the contact runs along; the places follow the parts.
 */
function JointPositions({ fasteners, boardA, boardB, text, bad, onMode, onText, onAcross }: {
  fasteners: Fastener[]
  boardA?: Board
  boardB?: Board
  text: Record<string, string>
  bad: Record<string, string>
  onMode: (f: Fastener, mode: 'even' | 'min' | 'max', len: number, endMm: number) => void
  onText: (f: Fastener, value: string) => void
  onAcross: (f: Fastener, across: number[] | undefined) => void
}) {
  const { t } = useTranslation()
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const contact = boardA && boardB ? jointContact(boardA, boardB) : 'noContact'
  const touching = contact !== 'noContact' && contact !== 'turned'
  const len = touching ? contact.lineRange[1] - contact.lineRange[0] : 0
  // the ends of the contact named as seen from in front of part A (utils/partFront)
  const lineEnds = roomEnds(boardA ? partFront(boardWithFront(assemblies, boardA)) : '+z')
  const ends = touching ? lineEnds[contact.line].map((e) => t(`cutout.edge.${e}`)) : null
  const wide = touching ? contact.crossRange[1] - contact.crossRange[0] : 0
  const sides = touching ? lineEnds[contact.cross].map((e) => t(`cutout.edge.${e}`)) : null
  const fromWords = (mode: 'min' | 'max'): string =>
    ends ? t('joints.positionsFrom', { end: ends[mode === 'min' ? 0 : 1] }) : t(mode === 'min' ? 'joints.positionsFromMin' : 'joints.positionsFromMax')
  return (
    <div data-testid="joint-positions">
      <span className="block text-xs text-chrome-secondary mb-1">{t('joints.positions')}</span>
      <span className="block mb-1 text-[11px] text-chrome-muted" data-testid="joint-positions-contact">
        {touching && ends ? t('joints.positionsContact', { mm: Math.round(len * 10) / 10, from: ends[0], to: ends[1] }) : t('joints.positionsNoContact')}
      </span>
      <div className="flex flex-col gap-1">
        {fasteners.map((f, i) => {
          const mode = f.positions?.length ? (f.positionsFrom ?? 'min') : 'even'
          const endMm = fastenerRule(f)?.endMm ?? 0
          return (
            <div key={f.id}>
              <div className="grid grid-cols-[1fr_1fr] gap-1 items-center">
                <select
                  value={mode}
                  onChange={(e) => onMode(f, e.target.value as 'even' | 'min' | 'max', len, endMm)}
                  className={`min-w-0 ${INPUT} px-1`}
                  aria-label={t('joints.positionsMode', { n: i + 1 })}
                >
                  <option value="even">{`${i + 1} ${t(`joints.f_${f.type}`)}: ${t('joints.positionsEven')}`}</option>
                  <option value="min">{`${i + 1} ${t(`joints.f_${f.type}`)}: ${fromWords('min')}`}</option>
                  <option value="max">{`${i + 1} ${t(`joints.f_${f.type}`)}: ${fromWords('max')}`}</option>
                </select>
                {mode !== 'even' && (
                  <input
                    type="text"
                    value={text[f.id] ?? ''}
                    onChange={(e) => onText(f, e.target.value)}
                    className={`min-w-0 ${INPUT} px-1 font-mono`}
                    aria-label={t('joints.positionsField', { n: i + 1 })}
                    aria-invalid={bad[f.id] ? true : undefined}
                  />
                )}
              </div>
              {bad[f.id] ? <span className="block text-[11px] text-danger" role="alert">{t('joints.positionsBad', { entry: bad[f.id] })}</span> : null}
            </div>
          )
        })}
      </div>
      <span className="block mt-1 text-[11px] text-chrome-muted">{t('joints.positionsHint')}</span>
      {/* and across it: in the middle, or stated (a bracket or plate has its seat instead) */}
      {fasteners.some((f) => !fastenerRule(f)?.body) && (
        <div className="mt-2" data-testid="joint-across">
          <span className="block text-xs text-chrome-secondary mb-1">{t('joints.across')}</span>
          {touching && sides && (
            <span className="block mb-1 text-[11px] text-chrome-muted">{t('joints.acrossContact', { mm: Math.round(wide * 10) / 10, from: sides[0], to: sides[1] })}</span>
          )}
          <div className="flex flex-col gap-1">
            {fasteners.map((f, i) => (fastenerRule(f)?.body ? null : <AcrossField key={f.id} n={i + 1} fastener={f} onAcross={(v) => onAcross(f, v)} />))}
          </div>
          <span className="block mt-1 text-[11px] text-chrome-muted">{sides ? t('joints.acrossHint', { from: sides[0] }) : t('joints.acrossHintNoContact')}</span>
        </div>
      )}
    </div>
  )
}

/** One fastener row's place across the joint (Fastener.positionsAcross): empty for the middle, one number for every
 *  piece, or one per piece. A list of another length is said and not taken. */
function AcrossField({ n, fastener, onAcross }: { n: number; fastener: Fastener; onAcross: (across: number[] | undefined) => void }) {
  const { t, i18n } = useTranslation()
  const [text, setText] = useState(() => positionsText(fastener.positionsAcross, i18n.language))
  const { values, bad } = parseNumberList(text, (v) => v >= 0 && v <= MAX_MM)
  const pieces = fastener.positions?.length ?? (Number.isFinite(fastener.quantity) ? fastener.quantity : 1)
  const wrong = bad !== null ? t('joints.positionsBad', { entry: bad })
    : values.length > 1 && values.length !== pieces ? t('joints.acrossCount', { given: values.length, count: pieces }) : null
  return (
    <div>
      <label className="grid grid-cols-[1fr_1fr] gap-1 items-center text-[11px] text-chrome-secondary">
        <span className="min-w-0 truncate">{`${n} ${t(`joints.f_${fastener.type}`)}`}</span>
        <input
          type="text"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            const read = parseNumberList(e.target.value, (v) => v >= 0 && v <= MAX_MM)
            if (read.bad === null) onAcross(read.values.length ? read.values : undefined)
          }}
          placeholder={t('joints.acrossMiddle')}
          className={`min-w-0 ${INPUT} px-1 font-mono`}
          aria-label={t('joints.acrossField', { n })}
          aria-invalid={wrong ? true : undefined}
          data-testid={`joint-across-${n - 1}`}
        />
      </label>
      {wrong ? <span className="block text-[11px] text-danger" role="alert">{wrong}</span> : null}
    </div>
  )
}
