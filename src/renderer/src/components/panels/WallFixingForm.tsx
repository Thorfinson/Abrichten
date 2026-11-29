import { useTranslation } from 'react-i18next'
import type { Board, RoomFacing, WallFixing, WallFixingKind, WallSide } from '../../types/furniture'
import { WALL_FIXING_KINDS, WALL_SIDES } from '../../types/furniture'
import { MAX_LOAD_KG, MAX_MM, MAX_QUANTITY } from '../../utils/validateProject'
import { numberFieldValue } from '../../utils/units'
import { useProjectStore } from '../../store/useProjectStore'
import { usePartLabels } from '../../hooks/usePartLabels'
import { partTitle } from '../../utils/partLabel'

/*
 * The wall fixings of one part, in the joint dialog (components/panels/JointDialog: "Board B" › the wall): a hanger,
 * an anchor or an anti-tip fixing, the side of the part toward the wall, the room's wall it goes into (to name it),
 * how many, what one holds and how high it sits (decision 0091). The statics never reads the room: the side says where
 * the wall is, and choosing a wall of the room sets it from the wall's facing.
 */

const INPUT = 'bg-chrome-deep border border-chrome-border text-chrome-text rounded px-2 py-1.5 text-xs outline-none focus:border-action'

/** The side of a part toward a wall that faces `facing` (a back wall faces +z: the wall behind the part) */
const SIDE_OF: Partial<Record<RoomFacing, WallSide>> = { '+z': 'back', '-z': 'front', '+x': 'left', '-x': 'right' }

export function newWallFixing(kind: WallFixingKind = 'hanger'): WallFixing {
  return { id: crypto.randomUUID(), kind, quantity: 2 }
}

/** A row as the user left it, in the bounds the file accepts: a whole quantity from 1, a capacity and a height only when usable */
export function cleanWallFixing(f: WallFixing): WallFixing {
  const { capacityKg, heightMm, note, ...rest } = f
  const text = note?.trim()
  return {
    ...rest,
    quantity: Number.isFinite(f.quantity) ? Math.min(MAX_QUANTITY, Math.max(1, Math.round(f.quantity))) : 1,
    ...(capacityKg !== undefined && Number.isFinite(capacityKg) && capacityKg > 0 ? { capacityKg: Math.min(MAX_LOAD_KG, capacityKg) } : {}),
    ...(heightMm !== undefined && Number.isFinite(heightMm) && heightMm >= 0 ? { heightMm: Math.min(MAX_MM, heightMm) } : {}),
    ...(text ? { note: text } : {})
  }
}

// design-lock-ok: shown only inside the joint dialog, which the assembly workspace leaves out (JointDialog useDesignLocked)
export function WallFixingFields({ board, list, onChange }: {
  board: Board
  list: WallFixing[]
  onChange: (list: WallFixing[]) => void
}) {
  const { t } = useTranslation()
  const room = useProjectStore((s) => s.project.room)
  const labels = usePartLabels()
  // the walls of the room a fixing can name (a wall element); the room is reference geometry and counts nothing
  const walls = (room?.elements ?? []).filter((e) => e.kind === 'wall')
  const set = (id: string, patch: Partial<WallFixing>): void => onChange(list.map((f) => (f.id === id ? { ...f, ...patch } : f)))
  const num = (v: string): number | undefined => numberFieldValue(v) ?? undefined
  return (
    <div className="flex flex-col gap-2" data-testid="wall-fixings">
      <div className="text-[11px] text-chrome-muted">{t('wallFixing.hint', { part: partTitle(labels.get(board.id), board.name) })}</div>
      {list.length === 0 && <div className="text-[11px] text-chrome-muted">{t('wallFixing.none')}</div>}
      {list.map((f, i) => (
        <div key={f.id} className="flex flex-col gap-1.5 border border-chrome-border rounded p-2" data-testid="wall-fixing-row">
          <div className="grid grid-cols-2 gap-1.5">
            <label className="block min-w-0">
              <span className="block text-[10px] text-chrome-secondary mb-0.5">{t('wallFixing.kind')}</span>
              <select value={f.kind} onChange={(e) => set(f.id, { kind: e.target.value as WallFixingKind })} className={`w-full ${INPUT}`} aria-label={`${t('wallFixing.kind')} ${i + 1}`}>
                {WALL_FIXING_KINDS.map((k) => <option key={k} value={k}>{t(`wallFixing.kinds.${k}`)}</option>)}
              </select>
            </label>
            <label className="block min-w-0">
              <span className="block text-[10px] text-chrome-secondary mb-0.5">{t('wallFixing.wall')}</span>
              <select
                value={f.wallId ?? ''}
                onChange={(e) => {
                  const wall = walls.find((w) => w.id === e.target.value)
                  const side = wall?.facing ? SIDE_OF[wall.facing] : undefined
                  set(f.id, { wallId: wall?.id, ...(side ? { side } : {}) })
                }}
                className={`w-full ${INPUT}`}
                aria-label={`${t('wallFixing.wall')} ${i + 1}`}
              >
                <option value="">{t('wallFixing.wallBehind')}</option>
                {walls.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-[1fr_4rem_5rem_5rem] gap-1.5 items-end">
            <label className="block min-w-0">
              <span className="block text-[10px] text-chrome-secondary mb-0.5">{t('wallFixing.side')}</span>
              <select value={f.side ?? 'back'} onChange={(e) => set(f.id, { side: e.target.value as WallSide })} className={`w-full ${INPUT}`} aria-label={`${t('wallFixing.side')} ${i + 1}`}>
                {WALL_SIDES.map((s) => <option key={s} value={s}>{t(`wallFixing.sides.${s}`)}</option>)}
              </select>
            </label>
            <label className="block min-w-0">
              <span className="block text-[10px] text-chrome-secondary mb-0.5">{t('wallFixing.quantity')}</span>
              <input type="number" min={1} max={MAX_QUANTITY} step={1} value={Number.isFinite(f.quantity) ? f.quantity : ''}
                onChange={(e) => set(f.id, { quantity: num(e.target.value) ?? Number.NaN })} className={`w-full ${INPUT} px-1`} aria-label={`${t('wallFixing.quantity')} ${i + 1}`} />
            </label>
            <label className="block min-w-0">
              <span className="block text-[10px] text-chrome-secondary mb-0.5">{t('wallFixing.capacity')}</span>
              <input type="number" min={0} step={1} value={f.capacityKg ?? ''} placeholder={t('wallFixing.notKnown')}
                onChange={(e) => set(f.id, { capacityKg: num(e.target.value) })} className={`w-full ${INPUT} px-1`} aria-label={`${t('wallFixing.capacity')} ${i + 1}`} data-testid="wall-fixing-capacity" />
            </label>
            <label className="block min-w-0">
              <span className="block text-[10px] text-chrome-secondary mb-0.5">{t('wallFixing.height')}</span>
              <input type="number" min={0} step={1} value={f.heightMm ?? ''} placeholder={t('wallFixing.atTop')}
                onChange={(e) => set(f.id, { heightMm: num(e.target.value) })} className={`w-full ${INPUT} px-1`} aria-label={`${t('wallFixing.height')} ${i + 1}`} />
            </label>
          </div>
          <div className="flex items-center gap-1.5">
            <input type="text" value={f.note ?? ''} maxLength={200} placeholder={t('wallFixing.notePlaceholder')}
              onChange={(e) => set(f.id, { note: e.target.value })} className={`flex-1 min-w-0 ${INPUT} placeholder:text-chrome-hint`} aria-label={`${t('wallFixing.note')} ${i + 1}`} />
            <button type="button" onClick={() => onChange(list.filter((x) => x.id !== f.id))}
              className="text-chrome-muted hover:text-danger text-sm leading-none" title={t('wallFixing.remove')} aria-label={`${t('wallFixing.remove')} ${i + 1}`}>✕</button>
          </div>
          <div className="text-[10px] text-chrome-muted">{t(`wallFixing.statics.${f.kind}`)}</div>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...list, newWallFixing()])} data-testid="wall-fixing-add"
        className="self-start h-6 px-2 rounded text-[11px] bg-chrome-surface hover:bg-chrome-hover text-chrome-text">+ {t('wallFixing.add')}</button>
    </div>
  )
}
