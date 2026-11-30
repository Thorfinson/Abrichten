/*
 * Where the assistant's proposal card sits over the canvas (decision 0343, placed anew for spec 11's gap list): in the
 * top right corner, the one corner no other card of the canvas is anchored in — the tool strip stands at the top left,
 * messages come at the top middle, the HUD and the statics legend lie along the bottom, and the properties card floats
 * at the bottom right. So the card never lies on the model's top left, where the view starts and where the four views
 * and the realistic look have their own labels.
 *
 * One rule, without the DOM (tests/unit/proposal-card-place.test.mjs): the card keeps clear of the tool strip's column
 * on the left, of the bar along the bottom, of the right column where that lies over the canvas, and of the floating
 * properties card: above it while there is room, beside it otherwise. In a model area 360 px wide — the least the
 * model keeps beside a docked output — it is narrower, never wider than the area.
 */

/** The card's own width, px (w-80) */
export const PROPOSAL_CARD_PX = 320
/** Kept free between the card and the canvas' edges and the cards beside it, px */
const GAP = 12
/** The column of the tool strip at the canvas' left edge, px: the card never reaches into it */
const STRIP = 56
/** The bar along the canvas' bottom (the HUD, the statics legend), px */
const BOTTOM_BAR = 56
/** The least height the card is worth showing at above the properties card, px: below it, it goes beside that card */
const MIN_ABOVE = 200
/** The least width the card is read at, px */
const MIN_WIDTH = 220

export interface CardPlace {
  /** From the canvas' right edge, px */
  right: number
  /** From the canvas' top edge, px */
  top: number
  width: number
  maxHeight: number
}

/**
 * The card's place in a canvas area of this size. `overlayRight`: what the right column takes of the canvas' right
 * edge where it lies over it (0: docked or closed). `floating`: the floating properties card at the bottom right, its
 * size as drawn; null: none.
 */
export function proposalCardPlace(area: { width: number; height: number }, overlayRight = 0, floating: { width: number; height: number } | null = null): CardPlace {
  // where the column over the canvas leaves no room for the card at all, the card does not move for it
  let right = (area.width - overlayRight - STRIP - GAP * 2 >= MIN_WIDTH ? overlayRight : 0) + GAP
  let maxHeight = Math.max(120, area.height - GAP - BOTTOM_BAR)
  if (floating) {
    // the properties card stands 16 px off the bottom right corner (FloatingPropertiesCard)
    const above = area.height - floating.height - 16 - GAP * 2
    const beside = area.width - right - floating.width - 16 - STRIP - GAP
    if (above >= MIN_ABOVE) maxHeight = Math.min(maxHeight, above)
    else if (beside >= MIN_WIDTH) right += floating.width + 16
    else maxHeight = Math.max(120, Math.min(maxHeight, above))
  }
  const width = Math.max(Math.min(MIN_WIDTH, area.width - GAP * 2), Math.min(PROPOSAL_CARD_PX, area.width - right - STRIP - GAP))
  return { right, top: GAP, width, maxHeight }
}
