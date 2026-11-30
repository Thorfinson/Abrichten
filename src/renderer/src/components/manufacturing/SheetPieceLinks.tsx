import type { NestingSheet } from '../../utils/nesting'
import { SHEET_SCALE } from '../../utils/nestingDocument'
import { partTitle } from '../../utils/partLabel'
import { useOutputIsDocked } from './OutputFrame'

/**
 * The pieces of the sheet shown, as rows of the row-to-part link (partRowLink, decision 0328): one clear shape over
 * each placed part of the sheet's picture, named by `data-part-id`, so a click on a piece chooses its part and the
 * part chosen in the model is outlined on the sheet. Laid over the picture with the picture's own view box, so the two
 * scale together. Only in the docked sheet layout; in a dialog there is none.
 *
 * `picture` is the sheet's SVG as the panel shows it (utils/nestingDocument nestingSheetSvg): its view box is read from it.
 */
export function SheetPieceLinks({ sheet, picture, labels }: { sheet: NestingSheet; picture: string; labels: Map<string, string> }) {
  const docked = useOutputIsDocked()
  const viewBox = /viewBox="([^"]+)"/.exec(picture)?.[1]
  if (!docked || !viewBox) return null
  return (
    <svg viewBox={viewBox} className="absolute inset-0 h-full w-full" data-testid="nesting-pieces">
      {sheet.placed.map((p) => (
        <rect key={p.boardId} data-part-id={p.boardId} x={p.x * SHEET_SCALE} y={p.y * SHEET_SCALE} width={p.w * SHEET_SCALE} height={p.h * SHEET_SCALE}
          className="fill-transparent stroke-transparent stroke-[3px] [vector-effect:non-scaling-stroke] hover:fill-action/10 focus-visible:stroke-action data-part-selected:fill-action/20 data-part-selected:stroke-action">
          {/* its name on hover, as every place names a part: the label in front */}
          <title>{partTitle(labels.get(p.boardId), p.name)}</title>
        </rect>
      ))}
    </svg>
  )
}
