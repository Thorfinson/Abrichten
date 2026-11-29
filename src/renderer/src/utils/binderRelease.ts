import type { Project } from '../types/furniture'

/**
 * Whether the plan's outputs are released for the workshop, read from this one function by every workshop document
 * (the binder, the plan set, the shop drawings; decision 0104). Until it is released, each page says
 * "Entwurf – nicht freigegeben" / "Draft – not released".
 *
 * The release gate itself (who releases, what a release freezes, a part changed after it) belongs to the release
 * state of the project, which is built apart from the workshop documents. Until it is connected here, nothing is
 * released: the conservative answer, so no document ever looks released by mistake.
 */
export interface ReleaseState {
  released: boolean
}

export function releaseState(project: Pick<Project, 'assemblies'>): ReleaseState {
  void project   // read once the release state of the project is connected
  return { released: false }
}

type T = (key: string, options?: Record<string, unknown>) => string

/** The mark every page carries until the plan is released ("Entwurf – nicht freigegeben"); '' once released. */
export function releaseText(state: ReleaseState, t: T): string {
  return state.released ? '' : t('binder.draft')
}
