import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { STATE_CLASSES } from '../../utils/stateColors'
import type { Board, EndCut, EndCutFace } from '../../types/furniture'
import { CommitInput } from '../ui/CommitInput'
import { FIELD_SM_CLASS } from '../ui/Dialog'
import { numberFieldValue } from '../../utils/units'
import { turnedAtAngle } from '../../utils/orientedBox'
import {
  END_CUT_ACROSS, END_CUT_MAX_ANGLE, END_SIDES, acrossSize, endCutStates, endCutsProblem, partFrame, roomCut,
  type EndCutAcross, type EndCutProblem, type EndSide, type RoomCutKind
} from '../../utils/endCuts'
import { endEdge, sideName } from '../../utils/endCutText'
import { endCutNames } from '../../utils/machining'

const FIELD = `${FIELD_SM_CLASS} w-14 shrink-0 text-right`
const SELECT = `${FIELD_SM_CLASS} min-w-0`
const OPTION = 'bg-gray-800 text-white'
const LINK = 'text-meta text-blue-400 hover:text-blue-300 disabled:text-chrome-hint disabled:hover:text-chrome-hint disabled:cursor-not-allowed'

const other = (side: EndSide): EndSide => (side === 'min' ? 'max' : 'min')
const round1 = (v: number): number => Math.round(v * 10) / 10

/**
 * The ends of one part sawn at an angle (Board.endCuts, decision 0378), edited as the workshop sets the saw: per end
 * square, one cut or two that meet in a ridge; across the width or the thickness; the angle from the square end and
 * the side of the long point; for two cuts where the ridge sits. On a part turned at an angle each cut can be filled
 * so that its face is plumb or level in the room (utils/endCuts roomCut): the buttons show the angle that gives, or
 * say why one cut cannot do it. A cut that does not read or does not fit the part is not taken, and its rule is said
 * under the end; a cut the part outgrew (it was resized) says so here and in every output.
 */
export function EndCutEditor({ board, onChange }: { board: Board; onChange: (cuts: EndCut[] | undefined) => void }) {
  const { t } = useTranslation()
  const statements = board.endCuts ?? []
  const frame = partFrame(board)
  const names = endCutNames(board, t)
  const states = endCutStates(board)
  const turned = turnedAtAngle(board)
  // what was last not taken, with its rule: said under its end until the part or its cuts change
  const [refused, setRefused] = useState<{ end: EndSide; problem: EndCutProblem } | null>(null)
  useEffect(() => { setRefused(null) }, [board.id, board.endCuts])

  /** The statements with that of one end replaced (null: the end is square); refused with its rule when it does not fit */
  const put = (end: EndSide, next: EndCut | null): void => {
    const list = END_SIDES.flatMap((e) => (e === end ? (next ? [next] : []) : statements.filter((s) => s.end === e)))
    const bad = endCutsProblem({ ...board, endCuts: list })
    if (bad) { setRefused({ end, problem: bad.problem }); return }
    setRefused(null)
    onChange(list.length ? list : undefined)
  }

  /** A first cut that fits the part: 45°, or the largest of a few smaller angles that leaves something of it */
  const firstCut = (end: EndSide): EndCut => {
    for (const angle of [45, 30, 15, 5, 1]) {
      const s: EndCut = { end, across: 'width', cuts: [{ angle, long: 'max' }] }
      const list = [...statements.filter((x) => x.end !== end), s]
      if (!endCutsProblem({ ...board, endCuts: list })) return s
    }
    return { end, across: 'width', cuts: [{ angle: 45, long: 'max' }] }
  }

  const setShape = (end: EndSide, s: EndCut | undefined, shape: 'none' | 'one' | 'two'): void => {
    if (shape === 'none') return put(end, null)
    const base = s ?? firstCut(end)
    if (shape === 'one') {
      const { ridge: _ridge, ...rest } = base
      return put(end, { ...rest, cuts: [base.cuts[0]] })
    }
    if (base.cuts.length === 2) return put(end, base)
    const [first] = base.cuts
    put(end, { ...base, cuts: [first, { angle: first.angle, long: other(first.long) }], ridge: round1(acrossSize(frame, base.across) / 2) })
  }

  const setAcross = (s: EndCut, across: EndCutAcross): void => {
    const size = acrossSize(frame, across)
    // a ridge that the other section size does not hold moves to its middle
    put(s.end, { ...s, across, ...(s.cuts.length === 2 && (s.ridge ?? 0) >= size ? { ridge: round1(size / 2) } : {}) })
  }

  const setCut = (s: EndCut, index: number, cut: EndCutFace, across: EndCutAcross = s.across): void => {
    // two cuts always have their long point toward different sides: setting one's side sets the other's
    const cuts = s.cuts.map((c, i) => (i === index ? cut : s.cuts.length === 2 ? { ...c, long: other(cut.long) } : c))
    if (across === s.across) return put(s.end, { ...s, cuts })
    const size = acrossSize(frame, across)
    put(s.end, { ...s, across, cuts, ...(s.cuts.length === 2 && (s.ridge ?? 0) >= size ? { ridge: round1(size / 2) } : {}) })
  }

  /** The two buttons that fill a cut so that its face is plumb or level in the room, as the part stands now */
  const roomButtons = (s: EndCut, index: number) => (
    <span className="flex items-center gap-2" title={t('endCut.room.hint')}>
      {(['plumb', 'level'] as RoomCutKind[]).map((kind) => {
        const r = roomCut(board, s.end, kind)
        const bad = 'problem' in r
        return (
          <button key={kind} type="button" className={LINK} disabled={bad} data-testid={`end-cut-${kind}`} data-problem={bad ? r.problem : undefined}
            title={bad ? `${t(`endCut.room.${kind}None`)}: ${t(`endCut.room.problem.${r.problem}`)}` : t('endCut.room.hint')}
            onClick={() => { if (!bad) setCut(s, index, { ...s.cuts[index], angle: r.angle, long: r.long }, r.across) }}>
            {bad ? t(`endCut.room.${kind}None`) : t(`endCut.room.${kind}`, { angle: Math.round(r.angle * 100) / 100 })}
          </button>
        )
      })}
    </span>
  )

  const angleField = (s: EndCut, index: number, label: string) => (
    <label className="flex items-center gap-1">
      <span className="text-chrome-hint">{label}</span>
      <CommitInput key={`${s.end}-${index}-${s.cuts[index].angle}`} type="number" min={0} max={END_CUT_MAX_ANGLE} step="any" value={s.cuts[index].angle}
        aria-label={`${label} · ${names.edge[endEdge(board, s.end)]}`} data-testid="end-cut-angle"
        onCommit={(text) => { const n = numberFieldValue(text); if (n !== null) setCut(s, index, { ...s.cuts[index], angle: n }) }} className={FIELD} />
      <span className="text-chrome-hint">°</span>
    </label>
  )

  return (
    <div data-testid="end-cut-editor" className="text-meta">
      <p className="mb-1.5 text-chrome-hint">{t('endCut.hint')}</p>
      {END_SIDES.map((end) => {
        const s = statements.find((x) => x.end === end)
        const state = states.find((x) => x.statement.end === end)
        const edge = names.edge[endEdge(board, end)]
        const shape = !s ? 'none' : s.cuts.length === 2 ? 'two' : 'one'
        const said = refused?.end === end ? refused.problem : state?.problem
        // of two cuts the one that falls toward the 'min' side first, as the ridge is measured from there
        const order = s && s.cuts.length === 2 && s.cuts[0].long === 'min' ? [1, 0] : [0, 1]
        return (
          <div key={end} className="mb-2 pb-2 border-b border-white/10" data-testid="end-cut-end" data-end={end} data-shape={shape} data-problem={said}>
            <div className="flex items-center gap-1 mb-1">
              <span className="text-white/70 shrink-0">{t('endCut.endAt', { edge })}</span>
              <select aria-label={`${t('endCut.field.shape')} · ${edge}`} data-testid="end-cut-shape" value={shape} className={`${SELECT} flex-1`}
                onChange={(e) => setShape(end, s, e.target.value as 'none' | 'one' | 'two')}>
                {(['none', 'one', 'two'] as const).map((k) => <option key={k} className={OPTION} value={k}>{t(`endCut.shape.${k}`)}</option>)}
              </select>
            </div>
            {s && (
              <div className="flex items-center gap-1.5 pl-2 mb-1">
                <select aria-label={`${t('endCut.field.across')} · ${edge}`} data-testid="end-cut-across" value={s.across} className={`${SELECT} flex-1`}
                  onChange={(e) => setAcross(s, e.target.value as EndCutAcross)}>
                  {END_CUT_ACROSS.map((a) => <option key={a} className={OPTION} value={a}>{t(`endCut.across.${a}`)}</option>)}
                </select>
              </div>
            )}
            {s && s.cuts.length === 1 && (
              <div className="flex items-center gap-1.5 pl-2 flex-wrap" data-testid="end-cut-row">
                {angleField(s, 0, t('endCut.field.angle'))}
                <select aria-label={`${t('endCut.field.long')} · ${edge}`} data-testid="end-cut-long" value={s.cuts[0].long} className={`${SELECT} w-full`}
                  onChange={(e) => setCut(s, 0, { ...s.cuts[0], long: e.target.value as EndSide })}>
                  {END_SIDES.map((side) => <option key={side} className={OPTION} value={side}>{t('endCut.longAt', { side: sideName(board, s.across, side, names) })}</option>)}
                </select>
                {turned && roomButtons(s, 0)}
              </div>
            )}
            {s && s.cuts.length === 2 && (
              <>
                <div className="flex items-center gap-1.5 pl-2 flex-wrap">
                  <label className="flex items-center gap-1">
                    <span className="text-chrome-hint">{t('endCut.field.ridgeFrom', { side: sideName(board, s.across, 'min', names) })}</span>
                    <CommitInput key={`${end}-ridge-${s.ridge ?? ''}`} type="number" min={0} step="any" value={s.ridge ?? ''} data-testid="end-cut-ridge"
                      aria-label={`${t('endCut.field.ridge')} · ${edge}`}
                      onCommit={(text) => { const n = numberFieldValue(text); if (n !== null) put(end, { ...s, ridge: n }) }} className={FIELD} />
                  </label>
                </div>
                {order.map((index) => (
                  <div key={index} className="flex items-center gap-1.5 pl-2 mt-1 flex-wrap" data-testid="end-cut-row">
                    {angleField(s, index, t('endCut.field.angleToward', { side: sideName(board, s.across, other(s.cuts[index].long), names) }))}
                    {turned && roomButtons(s, index)}
                  </div>
                ))}
              </>
            )}
            {said && (
              <div className={`pl-2 mt-0.5 ${STATE_CLASSES.warning.soft}`} data-testid={refused?.end === end ? 'end-cut-refused' : 'end-cut-problem'}>
                {refused?.end === end ? t('endCut.refused', { why: t(`endCut.problem.${said}`) }) : t('endCut.line.notBuilt', { end: edge, why: t(`endCut.problem.${said}`) })}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
