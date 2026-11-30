import { useTranslation } from 'react-i18next'
import { STATE_CLASSES } from '../../utils/stateColors'
import type { Board, MachiningKind, MachiningStep } from '../../types/furniture'
import { MACHINING_KINDS } from '../../types/furniture'
import { CommitInput } from '../ui/CommitInput'
import { boardFace } from '../../utils/boardFace'
import { EDGE_KEYS, edgeRoomNames, type EdgeKey } from '../../utils/faceDrawing'
import { faceRoomName } from '../../utils/machiningFace'
import { describeMachining, placeStep, type JointMachining } from '../../utils/machining'
import { numberFieldValue } from '../../utils/units'
import { FIELD_SM_CLASS } from '../ui/Dialog'

const FIELD = `${FIELD_SM_CLASS} w-12 shrink-0 text-right`
const SELECT = `${FIELD_SM_CLASS} min-w-0`
const OPTION = 'bg-gray-800 text-white'

/** A new step of a kind, sized to fit the part: a groove 8 × 8 mm, 20 mm in from E1; a rebate 10 × 10; a chamfer 2, a round 3. */
function newStep(kind: MachiningKind, board: Board, from?: MachiningStep): MachiningStep {
  const T = boardFace(board).thickness
  const base = { id: from?.id ?? crypto.randomUUID(), kind, edge: from?.edge ?? 'e1', face: from?.face ?? 'max' } as const
  const fit = (mm: number): number => Math.max(0.5, Math.min(mm, Math.floor(T / 2)))
  if (kind === 'groove') return { ...base, offset: 20, width: 8, depth: fit(8) }
  if (kind === 'rebate') return { ...base, width: 10, depth: fit(10) }
  return { ...base, size: fit(kind === 'chamfer' ? 2 : 3) }
}

/**
 * The machining steps of one part (spec 08), edited as the workshop marks them out: a kind, the edge it runs
 * along (E1–E4, named in the room), the face it is on, its sizes, and for a groove its distance from that edge and
 * whether it runs through. Below, what the part's joints ask for (a dado's groove, a miter), read-only: it follows
 * the parts. A step that does not fit is said under it (utils/machining placeStep).
 */
export function MachiningEditor({ board, joints, label, onChange }: {
  board: Board
  joints: JointMachining
  label: (id: string) => string
  onChange: (steps: MachiningStep[]) => void
}) {
  const { t } = useTranslation()
  const steps = board.machining ?? []
  const rooms = edgeRoomNames(board)
  const put = (id: string, next: MachiningStep): void => onChange(steps.map((s) => (s.id === id ? next : s)))
  const num = (text: string, min = 0): number | null => { const n = numberFieldValue(text); return n !== null && n >= min ? n : null }
  const edgeWord = (k: EdgeKey): string => `${k.toUpperCase()} ${t(`cutout.edge.${rooms[k]}`)}`
  // what its joints ask for; the cuts of its ends have a section of their own (EndCutEditor)
  const derived = describeMachining(board, joints, t, label).slice(steps.length).filter((d) => !d.endCut)

  const numberField = (s: MachiningStep, key: 'offset' | 'width' | 'depth' | 'size' | 'length' | 'start', min = 0.1) => (
    <label className="flex items-center gap-1">
      <span className="text-chrome-hint">{t(`machining.field.${key}`)}</span>
      <CommitInput key={`${s.id}-${key}-${s[key] ?? ''}`} type="number" min={key === 'offset' || key === 'start' ? 0 : min} value={s[key] ?? ''}
        aria-label={`${t(`machining.field.${key}`)} ${t(`machining.kind.${s.kind}`)}`}
        onCommit={(text) => { const n = num(text, key === 'offset' || key === 'start' ? 0 : min); if (n !== null) put(s.id, { ...s, [key]: n }) }} className={FIELD} />
    </label>
  )

  return (
    <div data-testid="machining-editor" className="text-meta">
      {steps.map((s, i) => {
        const placed = placeStep(board, s, i + 1)
        return (
          <div key={s.id} className="mb-2 pb-2 border-b border-white/10" data-testid="machining-row" data-kind={s.kind} data-problem={placed.problems.join(' ') || undefined}>
            <div className="flex items-center gap-1 mb-1">
              <span className="text-chrome-hint w-3 shrink-0">{i + 1}</span>
              <select aria-label={t('machining.field.kind')} value={s.kind} className={SELECT}
                onChange={(e) => put(s.id, newStep(e.target.value as MachiningKind, board, s))}>
                {MACHINING_KINDS.map((k) => <option key={k} className={OPTION} value={k}>{t(`machining.kind.${k}`)}</option>)}
              </select>
              <select aria-label={t('machining.field.edge')} value={s.edge} className={SELECT} onChange={(e) => put(s.id, { ...s, edge: e.target.value as EdgeKey })}>
                {EDGE_KEYS.map((k) => <option key={k} className={OPTION} value={k}>{edgeWord(k)}</option>)}
              </select>
              <select aria-label={t('machining.field.face')} value={s.face} className={SELECT} onChange={(e) => put(s.id, { ...s, face: e.target.value as 'min' | 'max' })}>
                {(['min', 'max'] as const).map((f) => <option key={f} className={OPTION} value={f}>{t(`cutout.edge.${faceRoomName(board, f)}`)}</option>)}
              </select>
              <span className="flex-1" />
              <button onClick={() => onChange(steps.filter((x) => x.id !== s.id))} className="text-chrome-hint hover:text-danger text-[11px] leading-none shrink-0"
                title={t('machining.field.remove')} aria-label={t('machining.field.remove')}>✕</button>
            </div>
            <div className="flex items-center gap-1.5 pl-4 flex-wrap">
              {s.kind === 'groove' && numberField(s, 'offset')}
              {(s.kind === 'groove' || s.kind === 'rebate') && <>{numberField(s, 'width')}{numberField(s, 'depth')}</>}
              {(s.kind === 'chamfer' || s.kind === 'round') && numberField(s, 'size')}
            </div>
            {s.kind === 'groove' && (
              <div className="flex items-center gap-1.5 pl-4 mt-1 flex-wrap">
                <label className="flex items-center gap-1 text-white/60">
                  <input type="checkbox" checked={s.length === undefined}
                    onChange={(e) => {
                      const { length: _l, start: _s, startFrom: _f, ...rest } = s
                      put(s.id, e.target.checked ? rest : { ...rest, length: Math.max(1, Math.round(placed.length / 2)), start: 0 })
                    }} />
                  {t('machining.field.through')}
                </label>
                {s.length !== undefined && <>
                  {numberField(s, 'length')}
                  {numberField(s, 'start')}
                  <select aria-label={t('machining.field.start')} value={s.startFrom ?? 'min'} className={SELECT}
                    onChange={(e) => put(s.id, { ...s, startFrom: e.target.value === 'max' ? 'max' : undefined })}>
                    <option className={OPTION} value="min">{t('machining.field.fromStart')}</option>
                    <option className={OPTION} value="max">{t('machining.field.fromEnd')}</option>
                  </select>
                </>}
              </div>
            )}
            {placed.problems.length > 0 && (
              <div className={`pl-4 mt-0.5 ${STATE_CLASSES.warning.soft}`} data-testid="machining-problem">{placed.problems.map((p) => t(`machining.problem.${p}`)).join(', ')}</div>
            )}
          </div>
        )
      })}
      {derived.length > 0 && (
        <ul className="mb-1.5 space-y-0.5" data-testid="machining-derived">
          {derived.map((d) => <li key={d.n} className={d.warn ? STATE_CLASSES.warning.soft : 'text-white/55'}>{d.n} {d.text}</li>)}
        </ul>
      )}
      <button onClick={() => onChange([...steps, newStep('groove', board)])} className="text-meta text-blue-400 hover:text-blue-300">+ {t('machining.add')}</button>
    </div>
  )
}
