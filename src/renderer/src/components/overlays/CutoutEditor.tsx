import { useTranslation } from 'react-i18next'
import { STATE_CLASSES } from '../../utils/stateColors'
import type { Board, BoardCutout } from '../../types/furniture'
import { CommitInput } from '../ui/CommitInput'
import { boardFace } from '../../utils/boardFace'
import { clampCutouts, cutoutProblems, cutoutsTouch, faceCutout } from '../../utils/geometry'
import { cutoutInRoom, cutoutKind, faceAxesInRoom, placementOf, storedFromFace, storedPlacement, switchEdge, type EdgePlacement, type FaceAxisInRoom } from '../../utils/cutoutPlace'
import { numberFieldValue } from '../../utils/units'
import { CutoutPurposeFields } from './CutoutPurposeFields'

const FIELD = 'w-14 shrink-0 text-meta bg-white/8 border border-white/15 text-white rounded px-1 py-0.5 outline-none text-right'
const SELECT = 'min-w-0 text-meta bg-white/8 border border-white/15 text-white rounded px-0.5 py-0.5 outline-none'
const OPTION = 'bg-gray-800 text-white'
const round1 = (n: number): string => String(Math.round(n * 10) / 10)

/**
 * The cutouts of one board, edited as the workshop marks them out: a shape (rectangle —
 * a hole or, at the edge, a notch — or round), its size, and its place measured from two
 * named edges (Bezugskanten: "20 from the top, 0 from the back"). Below each, the same
 * place in the one reference system, the room (utils/cutoutPlace): it reads there as a
 * plan of the room counts it ("height 750–790 from the floor").
 */
export function CutoutEditor({ board, onChange }: { board: Board; onChange: (cutouts: BoardCutout[]) => void }) {
  const { t } = useTranslation()
  const cutouts = board.cutouts ?? []
  const face = boardFace(board)
  const { u, v } = faceAxesInRoom(board)
  const problems = cutoutProblems(board)

  const put = (id: string, next: BoardCutout): void => onChange(cutouts.map((c) => (c.id === id ? next : c)))
  /** Stored with its distances from the reference edges (a round hole: to its centre), so it
   *  stays there when its size changes and when the board does (types BoardCutout) */
  const placed = (c: BoardCutout, size: { width: number; depth: number }, p: EdgePlacement): BoardCutout =>
    ({ ...c, ...size, ...storedPlacement({ shape: c.shape, width: size.width }, p) })

  const add = (): void => {
    const lying = face.thicknessAxis === 'height'
    // lying: a cooktop-sized opening in the middle; standing: 100 × 100 in the middle; on a
    // small board smaller, with board left round it (never a cut through the board)
    const fit = (want: number, len: number): number => Math.max(1, Math.round(Math.min(want, len - 80 >= 50 ? len - 80 : len / 2)))
    const w = fit(lying ? 560 : 100, face.u)
    const d = fit(lying ? 490 : 100, face.v)
    // in the middle, or the nearest free place next to the cutouts already there (stepping
    // out from the middle), so a second click does not stack two cutouts on one spot
    const taken = clampCutouts(board)
    const at = (i: number, j: number): BoardCutout => ({ id: '', x: Math.round((face.u - w) / 2 + i * (w + 20)), z: Math.round((face.v - d) / 2 + j * (d + 20)), width: w, depth: d })
    const fits = (c: BoardCutout): boolean => c.x >= 0 && c.z >= 0 && c.x + w <= face.u && c.z + d <= face.v && !taken.some((t) => cutoutsTouch(t, c))
    const steps: [number, number][] = [[0, 0]]
    for (let r = 1; r <= 4; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) steps.push([i, j])
    const spot = steps.map(([i, j]) => at(i, j)).find(fits) ?? at(0, 0)
    onChange([...cutouts, { ...spot, id: crypto.randomUUID() }])
  }

  const axisWord = (a: FaceAxisInRoom): string => t(`cutout.size.${a.room}`)
  const edgeWord = (a: FaceAxisInRoom, end: 'min' | 'max'): string => t(`cutout.edge.${end === 'min' ? a.minEdge : a.maxEdge}`)
  const roomWord = (a: FaceAxisInRoom): string => t(`cutout.room.${a.room}`)

  return (
    <div data-testid="cutout-editor">
      {cutouts.map((c, idx) => {
        const fc = faceCutout(board, c)
        const p = placementOf(board, fc)
        const room = cutoutInRoom(board, fc)
        const { problem, other } = problems[idx]
        const round = c.shape === 'circle'
        // not built: not called a notch (it is at no edge of the part); the hint says why
        const kind = problem === 'outside' || problem === 'splits' || problem === 'overlaps' ? (round ? 'round' : 'hole') : cutoutKind(board, fc)
        // browser number fields (type=number): the browser has read the input already
        const num = (text: string): number | null => { const n = numberFieldValue(text); return n !== null && n >= 0 ? n : null }
        const edgePick = (a: FaceAxisInRoom, which: 'u' | 'v') => (
          <select
            aria-label={t('cutout.from')}
            value={which === 'u' ? p.uFrom : p.vFrom}
            // the cutout stays where it is; only the distance is now counted from the other edge
            onChange={(e) => { if (e.target.value !== (which === 'u' ? p.uFrom : p.vFrom)) put(c.id, placed(c, fc, switchEdge(board, c, which))) }}
            className={SELECT}
          >
            <option className={OPTION} value="min">{edgeWord(a, 'min')}</option>
            <option className={OPTION} value="max">{edgeWord(a, 'max')}</option>
          </select>
        )
        return (
          <div key={c.id} className="mb-2 pb-2 border-b border-white/10 text-meta" data-testid="cutout-row" data-kind={kind} data-problem={problem ?? undefined}>
            {/* 1: number, shape, what the workshop calls it */}
            <div className="flex items-center gap-1.5 mb-1">
              <span className="text-chrome-hint w-3 shrink-0">{idx + 1}</span>
              <select
                aria-label={t('cutout.shape')}
                value={round ? 'circle' : 'rect'}
                onChange={(e) => {
                  // round: the largest circle on the same centre; rectangle: the circle's square
                  const d = Math.min(fc.width, fc.depth)
                  const next: BoardCutout = e.target.value === 'circle'
                    ? { ...fc, shape: 'circle', x: fc.x + (fc.width - d) / 2, z: fc.z + (fc.depth - d) / 2, width: d, depth: d, uFrom: p.uFrom, vFrom: p.vFrom }
                    : { ...fc, shape: undefined, uFrom: p.uFrom, vFrom: p.vFrom }
                  put(c.id, storedFromFace(board, next))
                }}
                className={SELECT}
              >
                <option className={OPTION} value="rect">{t('cutout.rect')}</option>
                <option className={OPTION} value="circle">{t('cutout.circle')}</option>
              </select>
              <span className="flex-1 min-w-0 truncate text-white/60" data-testid="cutout-kind">{t(`cutout.kind.${kind}`)}</span>
              <button onClick={() => onChange(cutouts.filter((x) => x.id !== c.id))} className="text-chrome-hint hover:text-danger text-[11px] leading-none shrink-0" title={t('board.removeCutout')} aria-label={t('board.removeCutout')}>✕</button>
            </div>
            {/* 2: size */}
            <div className="flex items-center gap-1.5 mb-1 pl-4">
              {round ? (
                <label className="flex items-center gap-1">
                  <span className="text-chrome-hint">Ø</span>
                  <CommitInput key={`${c.id}-d-${c.width}`} type="number" min={1} value={c.width} aria-label={t('cutout.diameter')}
                    onCommit={(text) => { const n = num(text); if (n) put(c.id, placed(c, { width: n, depth: n }, p)) }} className={FIELD} />
                </label>
              ) : (
                <>
                  <label className="flex items-center gap-1">
                    <span className="text-chrome-hint">{axisWord(u)}</span>
                    <CommitInput key={`${c.id}-w-${c.width}`} type="number" min={1} value={c.width} aria-label={axisWord(u)}
                      onCommit={(text) => { const n = num(text); if (n) put(c.id, placed(c, { width: n, depth: fc.depth }, p)) }} className={FIELD} />
                  </label>
                  <span className="text-chrome-hint">×</span>
                  <label className="flex items-center gap-1">
                    <span className="text-chrome-hint">{axisWord(v)}</span>
                    <CommitInput key={`${c.id}-h-${c.depth}`} type="number" min={1} value={c.depth} aria-label={axisWord(v)}
                      onCommit={(text) => { const n = num(text); if (n) put(c.id, placed(c, { width: fc.width, depth: n }, p)) }} className={FIELD} />
                  </label>
                </>
              )}
            </div>
            {/* 3: place, from two named edges (Bezugskanten) */}
            <div className="flex items-center gap-1 mb-0.5 pl-4 flex-wrap">
              <CommitInput key={`${c.id}-u-${p.uDist}-${p.uFrom}`} type="number" min={0} value={p.uDist} aria-label={`${t('cutout.from')} ${edgeWord(u, p.uFrom)}`}
                onCommit={(text) => { const n = num(text); if (n !== null) put(c.id, placed(c, fc, { ...p, uDist: n })) }} className={FIELD} />
              <span className="text-chrome-hint">{t('cutout.fromShort')}</span>
              {edgePick(u, 'u')}
              <span className="w-1" />
              <CommitInput key={`${c.id}-v-${p.vDist}-${p.vFrom}`} type="number" min={0} value={p.vDist} aria-label={`${t('cutout.from')} ${edgeWord(v, p.vFrom)}`}
                onCommit={(text) => { const n = num(text); if (n !== null) put(c.id, placed(c, fc, { ...p, vDist: n })) }} className={FIELD} />
              <span className="text-chrome-hint">{t('cutout.fromShort')}</span>
              {edgePick(v, 'v')}
            </div>
            {/* why it is not built: off the board, or it would cut the board in two */}
            {problem && <div className={`pl-4 mb-0.5 ${STATE_CLASSES.warning.soft}`} data-testid="cutout-problem">{t(`cutout.problem.${problem === 'splits' && other ? 'splitsWith' : problem}`, { n: other })}</div>}
            {/* 4: the same place in the room — the one reference system */}
            <div className="pl-4 text-chrome-hint" data-testid="cutout-room">
              {t('cutout.inRoom')}: {roomWord(u)} {round1(room[u.room][0])}–{round1(room[u.room][1])} · {roomWord(v)} {round1(room[v.room][0])}–{round1(room[v.room][1])}
            </div>
            {/* 5: what it is for, the room element it frees, and what lies behind it (spec 07) */}
            <CutoutPurposeFields board={board} cutout={c} n={idx + 1} onChange={(next) => put(c.id, next)} />
          </div>
        )
      })}
      <button onClick={add} className="text-meta text-blue-400 hover:text-blue-300" title={t('board.addCutout')}>+ {t('cutout.add')}</button>
    </div>
  )
}
