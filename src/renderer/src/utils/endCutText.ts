import type { Board } from '../types/furniture'
import { boardFace } from './boardFace'
import { endCutStates, partFrame, type EndCutAcross, type EndCutState, type EndSide } from './endCuts'
import type { EdgeKey } from './faceDrawing'

/*
 * A part's end cuts in the workshop's words (decision 0379): which end, the angle from square, across the width or the
 * thickness, where the long point is, how far the short side lies back, and for two cuts where their ridge sits. One
 * place for the cut list, the shop drawing, the DXF, the findings and the card (utils/machining describeMachining
 * hands the lines on).
 *
 * The angle, the ridge and the length over the long point are stated values and stand as typed. The set-back is not
 * stated: it follows from the angle and the section, and nobody saws or marks a tenth of a millimetre, so it is said
 * in whole millimetres (decision 0396, setBackText).
 */

type T = (key: string, options?: Record<string, unknown>) => string
const n1 = (v: number): string => String(Math.round(v * 10) / 10)
const n2 = (v: number): string => String(Math.round(v * 100) / 100)

/** How far the short side of a cut lies back, in whole millimetres (decision 0396). A set-back that rounds to 0 is
 *  still a cut — a flat angle on a thin section — and "0 back" would read as a square end: it says "under 1". */
export const setBackText = (mm: number, t: T): string => (Math.round(mm) >= 1 ? String(Math.round(mm)) : t('endCut.backUnderOne'))

/** The face edge an end of the part's length is (E1–E4, as edge banding names them) */
export function endEdge(board: Board, end: EndSide): EdgeKey {
  const alongU = partFrame(board).lengthAxis === boardFace(board).uAxis
  return alongU ? (end === 'min' ? 'e3' : 'e4') : (end === 'min' ? 'e1' : 'e2')
}

/** The face edge at a side of the part's width: where the long point of a cut across the width lies */
export function widthEdge(board: Board, side: EndSide): EdgeKey {
  const alongU = partFrame(board).lengthAxis === boardFace(board).uAxis
  return alongU ? (side === 'min' ? 'e1' : 'e2') : (side === 'min' ? 'e3' : 'e4')
}

/** How the words name the part: its four face edges ("E2 vorn") and its two faces ("Fläche oben") */
export interface EndCutNames {
  edge: Record<EdgeKey, string>
  face: (face: EndSide) => string
}

/** A side of the section a cut runs across, as the workshop finds it: an edge of the face, or a face */
export const sideName = (board: Board, across: EndCutAcross, side: EndSide, names: EndCutNames): string =>
  (across === 'width' ? names.edge[widthEdge(board, side)] : names.face(side))

/** What a line of a part's end cuts is about: the statement of one end, by something that stays ("endCut:max") */
export const endCutRef = (end: EndSide): string => `endCut:${end}`

/** One end's cuts as a line; `warn` when it does not fit the part and is not cut */
export function describeEndCut(board: Board, s: EndCutState, names: EndCutNames, t: T): { text: string; warn: boolean } {
  const st = s.statement
  const end = names.edge[endEdge(board, st.end)]
  if (s.problem) return { text: t('endCut.line.notBuilt', { end, why: t(`endCut.problem.${s.problem}`) }), warn: true }
  const across = t(`endCut.across.${st.across}`)
  const length = n1(partFrame(board).length)
  const other = (side: EndSide): EndSide => (side === 'min' ? 'max' : 'min')
  if (s.planes.length === 1) {
    const [p] = s.planes
    return { text: t('endCut.line.one', { angle: n2(p.cut.angle), end, across, long: sideName(board, st.across, p.cut.long, names), back: setBackText(p.setBack, t), length }), warn: false }
  }
  // the cut whose long point lies toward 'max' falls away toward 'min', and the other way round
  const a = s.planes.find((p) => p.cut.long === 'max')!, b = s.planes.find((p) => p.cut.long === 'min')!
  return {
    text: t('endCut.line.two', {
      end, across, ridge: n1(st.ridge ?? 0), from: sideName(board, st.across, 'min', names), length,
      angleA: n2(a.cut.angle), sideA: sideName(board, st.across, other(a.cut.long), names), backA: setBackText(a.setBack, t),
      angleB: n2(b.cut.angle), sideB: sideName(board, st.across, other(b.cut.long), names), backB: setBackText(b.setBack, t)
    }),
    warn: false
  }
}

/** Every end cut of a part in words, 'min' end first, each with what it is about (endCutRef) */
export function describeEndCuts(board: Board, names: EndCutNames, t: T): { ref: string; text: string; warn: boolean }[] {
  return [...endCutStates(board)]
    .sort((a, b) => (a.statement.end === b.statement.end ? 0 : a.statement.end === 'min' ? -1 : 1))
    .map((s) => ({ ref: endCutRef(s.statement.end), ...describeEndCut(board, s, names, t) }))
}
