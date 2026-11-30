import type { Board } from '../types/furniture'

/**
 * The room elements the assembly workspace draws at a step (decision 0289): the walls a part put in at that step is
 * fixed to by name (its wall fixings' `wallId`, decision 0091). Nothing else of the room: a step says which parts it
 * puts in, not which other room element it needs, and a fixing that names no wall ("the wall behind") does not say
 * which one — so those stay hidden there, and the room list and the findings still say everything about the room.
 * `stepBoardIds`: the parts the shown step puts in.
 */
export function roomAtStep(boards: readonly Pick<Board, 'id' | 'wallFixings'>[], stepBoardIds: readonly string[]): Set<string> {
  const inStep = new Set(stepBoardIds)
  const out = new Set<string>()
  for (const b of boards) {
    if (!inStep.has(b.id)) continue
    for (const f of b.wallFixings ?? []) if (f.wallId) out.add(f.wallId)
  }
  return out
}
