import { boardFace, type BoardAxis } from './boardFace'
import type { Board } from '../types/furniture'

/**
 * Whether a part is sawn from the cut list: not an appliance placeholder and not a bought part (part
 * roles `appliance`, `bought`). The one rule: what is not sawn leaves the cut list, the sheet layout,
 * the sheet cost, the DXF and the shop drawings, and is listed there as an item instead. A steel
 * placeholder for an oven is no steel sheet.
 */
export const isSawn = (b: Pick<Board, 'role'>): boolean => b.role !== 'appliance' && b.role !== 'bought'

/** Grain relative to the cut length: along it ("längs") or across it ("quer"); 'thickness': set along the
 *  part's thickness, which means nothing for a cut part and is shown as a question, not hidden. */
export type GrainRelation = 'along' | 'across' | 'thickness'

/** The text key of a grain relation, the same in every list and drawing: "längs", "quer", or the question
 *  for a grain set along the thickness. */
export const grainTextKey = (g: GrainRelation): string =>
  g === 'along' ? 'dlg.grainAlong' : g === 'across' ? 'dlg.grainAcross' : 'dlg.grainThickness'

export interface CuttingDims {
  /** Longer face side */
  length: number
  /** Shorter face side */
  width: number
  /** Smallest dimension (boardFace) */
  thickness: number
  lengthAxis: BoardAxis
  widthAxis: BoardAxis
  /** null: no grain set; 'thickness': set along the thickness (to be checked) */
  grain: GrainRelation | null
}

/**
 * A part as the saw sees it: length × width × thickness. The thickness is the
 * smallest dimension and the face the other two (utils/boardFace), so a side
 * panel 18 × 720 × 300 is 720 × 300 × 18 whichever way it stands in the model.
 */
export function cuttingDims(b: Pick<Board, 'width' | 'height' | 'depth' | 'grainDirection'>): CuttingDims {
  const f = boardFace(b)
  const uIsLength = f.u >= f.v
  const lengthAxis = uIsLength ? f.uAxis : f.vAxis
  const widthAxis = uIsLength ? f.vAxis : f.uAxis
  const grain: GrainRelation | null = !b.grainDirection ? null
    : b.grainDirection === lengthAxis ? 'along' : b.grainDirection === widthAxis ? 'across' : 'thickness'
  return {
    length: Math.max(f.u, f.v),
    width: Math.min(f.u, f.v),
    thickness: f.thickness,
    lengthAxis,
    widthAxis,
    grain
  }
}
