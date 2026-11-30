import type { UiState } from '../../utils/stateColors'

/**
 * The look of the manufacturing workspace's release card (decision 0329), as a state of the one palette
 * (utils/stateColors) or none:
 *  - a draft that was never released: none. Nothing went wrong, releasing has not happened; the words say it.
 *  - a release that no longer holds: the warning state, with what changed since — what the person has to look at.
 *  - released, and the release holds: the released state.
 * The critical red of a draft (decision 0181: "do not cut from it as it is") stays on the outputs themselves: an
 * output's band in its dialog, its printed mark, its title block.
 */
export function releaseCardState(state: 'draft' | 'void' | 'released'): Extract<UiState, 'warning' | 'released'> | null {
  return state === 'released' ? 'released' : state === 'void' ? 'warning' : null
}
