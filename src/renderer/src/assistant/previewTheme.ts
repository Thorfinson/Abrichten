/**
 * How a proposal is drawn in the 3D view before it counts (decision 0343). What a proposal would add, move and remove
 * is no state of a check, so it takes no colour of the state palette (utils/stateColors, decisions 0181, 0298): the
 * three are told apart by their form — a solid outline with a see-through body for what would be there, a dashed
 * outline for where a part was, a dashed outline with a cross for what would go — and all are drawn in the assistant's
 * own hue, the one its panel has. three.js needs a literal colour: this mirrors `--color-ai` in index.css
 * (tests/unit/assistant-proposal-preview.test.mjs keeps the two the same and apart from every state).
 */
export const PROPOSAL_COLOR = '#a855f7'

/** How see-through the body of a part is that is not in the model yet: a ghost, lighter than a part the X-ray ghosts
 *  (views3d/Board3D, 0.45), because it lies over the model in one flat hue */
export const PROPOSAL_GHOST_OPACITY = 0.3

/** The dashes of an outline, mm: where a part was, and what would go */
export const PROPOSAL_DASH = { dashSize: 24, gapSize: 16 } as const
