import { boardFace, type BoardAxis } from './boardFace'
import type { Board, Material } from '../types/furniture'
import { grainUse } from './grainUse'

/**
 * Whether a part is sawn from the cut list: not an appliance placeholder and not a bought part (part
 * roles `appliance`, `bought`), and not bought ready (Board.origin `ready`, decision 0135). The one rule:
 * what is not sawn leaves the cut list, the sheet layout, the sheet cost, the DXF and the shop drawings,
 * and is listed there as an item instead. A steel placeholder for an oven is no steel sheet.
 */
export const isSawn = (b: Pick<Board, 'role' | 'origin'>): boolean => b.role !== 'appliance' && b.role !== 'bought' && b.origin !== 'ready'

/** Grain relative to the cut length: along it ("längs") or across it ("quer"); 'thickness': set along the
 *  part's thickness, which means nothing for a cut part and is shown as a question, not hidden. */
export type GrainRelation = 'along' | 'across' | 'thickness'

/** The text key of a grain relation, the same in every list and drawing: "längs", "quer", or the question
 *  for a grain set along the thickness. */
export const grainTextKey = (g: GrainRelation): string =>
  g === 'along' ? 'dlg.grainAlong' : g === 'across' ? 'dlg.grainAcross' : 'dlg.grainThickness'

/** A part's grain in words, the same in every list: grainTextKey's word, and where the structural check relies on the
 *  direction (CuttingDims.grainRequired) that it is required: "längs – Pflicht (Statik)". Empty without a direction. */
export function grainText(d: Pick<CuttingDims, 'grain' | 'grainRequired'>, t: (key: string, params?: Record<string, string>) => string): string {
  if (!d.grain) return ''
  const word = t(grainTextKey(d.grain))
  return d.grainRequired ? t('dlg.grainRequired', { grain: word }) : word
}

type CutInput = Pick<Board, 'width' | 'height' | 'depth' | 'grainDirection'> & Partial<Pick<Board, 'thicknessAxis' | 'edgeBanding'>>

/**
 * The face as it is sawn: the model holds the finished size, so each banded edge comes off by the band
 * thickness (EdgeBanding.thickness) — E1/E2 run along u at v = 0 and v = V and take it off v, E3/E4 off u.
 * `inset`: how far the sawn face lies inside the finished one on each side. Without a band thickness
 * the sawn face is the model face (`bandMissing` says when banded edges have none).
 */
export interface CutFace {
  uAxis: BoardAxis
  vAxis: BoardAxis
  u: number
  v: number
  thickness: number
  inset: { u0: number; u1: number; v0: number; v1: number }
  /** Banded edges without a band thickness: sawn to the model size, which may be the finished size */
  bandMissing: boolean
}
export function cutFace(b: CutInput): CutFace {
  const f = boardFace(b)
  const eb = b.edgeBanding ?? {}
  const t = eb.thickness && eb.thickness > 0 ? eb.thickness : 0
  const inset = { u0: eb.e3 ? t : 0, u1: eb.e4 ? t : 0, v0: eb.e1 ? t : 0, v1: eb.e2 ? t : 0 }
  const round = (n: number): number => Math.round(n * 1000) / 1000
  return {
    uAxis: f.uAxis, vAxis: f.vAxis, thickness: f.thickness, inset,
    u: round(f.u - inset.u0 - inset.u1), v: round(f.v - inset.v0 - inset.v1),
    bandMissing: !t && !!(eb.e1 || eb.e2 || eb.e3 || eb.e4)
  }
}

export interface CuttingDims {
  /** Longer face side, as sawn (edge band thickness taken off) */
  length: number
  /** Shorter face side, as sawn */
  width: number
  /** The sheet thickness (boardFace) */
  thickness: number
  lengthAxis: BoardAxis
  widthAxis: BoardAxis
  /** null: no grain set; 'thickness': set along the thickness (to be checked) */
  grain: GrainRelation | null
  /** The structural check computes the part with this direction (utils/grainUse 'required', decision 0062): it must be
   *  cut that way, the lists and the DXF say so, and nesting never turns it. False when no material is given. */
  grainRequired: boolean
  /** Banded edges without a band thickness (cutFace): the size is the model size */
  bandMissing: boolean
}

/**
 * A part as the saw sees it: length × width × thickness. The thickness is the sheet thickness and
 * the face the other two (utils/boardFace), so a side panel 18 × 720 × 300 is 720 × 300 × 18 whichever
 * way it stands in the model; each banded edge with a band thickness is sawn that much smaller (cutFace).
 * `material`: the part's material, to say whether its grain direction is required (grainRequired).
 */
export function cuttingDims(b: CutInput, material?: Material): CuttingDims {
  const f = cutFace(b)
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
    grain,
    grainRequired: (grain === 'along' || grain === 'across') && grainUse(b, material) === 'required',
    bandMissing: f.bandMissing
  }
}
