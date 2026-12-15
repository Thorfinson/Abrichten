import type { AssemblyOrderState, AssemblyStep, Project } from '../types/furniture'

/**
 * The state of the assembly order (decision 0338): one statement for the whole plan about where its order comes from.
 * 'suggested': the app or a script proposed it, and nobody has confirmed it; 'confirmed': a person confirmed it in the
 * window. A plan without the field says nothing about it — steps made by hand, a file of before. The one place for what
 * the field may hold, when a plan shows it, and when a change of the steps takes a confirmation back.
 */
export const ASSEMBLY_ORDER_STATES: readonly AssemblyOrderState[] = ['suggested', 'confirmed']

/** The state as a file or a caller may give it: one of the two, else none */
export function cleanAssemblyOrderState(v: unknown): AssemblyOrderState | undefined {
  return ASSEMBLY_ORDER_STATES.includes(v as AssemblyOrderState) ? (v as AssemblyOrderState) : undefined
}

/** The state a plan shows: only a plan with steps has an order to say something about */
export function assemblyOrderStateOf(project: Pick<Project, 'assemblySteps' | 'assemblyOrderState'>): AssemblyOrderState | undefined {
  return (project.assemblySteps?.length ?? 0) > 0 ? cleanAssemblyOrderState(project.assemblyOrderState) : undefined
}

/**
 * Whether two lists of steps are the same order: the same steps in the same sequence, each with the same parts, built on
 * the bench or not. A step's title, note or picture view is no part of the order.
 */
export function sameAssemblyOrder(a: readonly AssemblyStep[] | undefined, b: readonly AssemblyStep[] | undefined): boolean {
  const x = a ?? [], y = b ?? []
  return x.length === y.length && x.every((s, i) => s.id === y[i].id && s.bench === y[i].bench && s.boardIds.length === y[i].boardIds.length && s.boardIds.every((id, k) => id === y[i].boardIds[k]))
}

/**
 * The words of the state, for the window and the print alike (`t`: montage.order.*): one line. None for a plan that
 * says nothing about its order.
 */
export function assemblyOrderLine(project: Pick<Project, 'assemblySteps' | 'assemblyOrderState'>, t: (key: string) => string): string | undefined {
  const state = assemblyOrderStateOf(project)
  return state ? t(`montage.order.${state}`) : undefined
}

/** A plan in the numbers the result of a suggestion is told by; a number that is not known is left out, never 0 */
export interface PlanCounts { steps: number; withSupport?: number; partsShutOut?: number; partsAfterTheirLoad?: number }

/**
 * What a suggestion did, in one line, for the window to say after applying it (decision 0337):
 * "Vorschlag: 24 Schritte · 2 mit Stütze · vorher 31 Schritte · 5 mit Stütze". `before`: the plan it replaced, where
 * there was one. The steps that need a temporary support and the parts that cannot be put in are said for both sides
 * where they are known; no parts shut out on either side: not said. The same for the parts installed after a part that
 * rests on them (decision 0339). `t`: montage.suggestion.*, with plurals.
 */
export function suggestionLine(t: (key: string, values?: Record<string, unknown>) => string, now: PlanCounts, before?: PlanCounts): string {
  const shut = (now.partsShutOut ?? 0) > 0 || (before?.partsShutOut ?? 0) > 0
  // parts installed after a part that rests on them (decision 0339): said as soon as either side has any
  const late = (now.partsAfterTheirLoad ?? 0) > 0 || (before?.partsAfterTheirLoad ?? 0) > 0
  const words = (p: PlanCounts): string => [
    t('montage.suggestion.steps', { count: p.steps }),
    ...(p.withSupport !== undefined ? [t('montage.suggestion.withSupport', { count: p.withSupport })] : []),
    ...(shut && p.partsShutOut !== undefined ? [t('montage.suggestion.shutOut', { count: p.partsShutOut })] : []),
    ...(late && p.partsAfterTheirLoad !== undefined ? [t('montage.suggestion.afterLoad', { count: p.partsAfterTheirLoad })] : [])
  ].join(t('montage.suggestion.and'))
  return before && before.steps > 0 ? t('montage.suggestion.lineBefore', { now: words(now), before: words(before) }) : t('montage.suggestion.line', { now: words(now) })
}

/** What the checks of the steps say of a plan, as far as the result of a suggestion is told by it; `states`: every step's
 *  build state, missing while it is being worked out */
export interface PlanChecksAtHand {
  states?: readonly { temporarySupport: boolean }[]
  insertion: readonly { step: number; state: string }[]
}

/**
 * The two sides of suggestionLine for a suggestion that kept the first `keep` steps of a plan of `stepsBefore` steps and
 * suggested `suggested` (the chosen order's own numbers, utils/assemblySteps SuggestedVariant). `had`: the checks of the
 * plan it replaces, as the window has them; the kept steps are counted from them, since they stay as they are.
 */
export function suggestionCounts(
  stepsBefore: number, keep: number, suggested: { order: readonly unknown[]; withSupport?: number; shutOut: number }, had: PlanChecksAtHand
): { now: PlanCounts; before?: PlanCounts } {
  const k = Math.max(0, Math.min(keep, stepsBefore))
  const support = (upTo: number): number | undefined => had.states?.slice(0, upTo).filter((s) => s.temporarySupport).length
  const shut = (upTo: number): number => had.insertion.filter((p) => p.state === 'blocked' && p.step < upTo).length
  const keptSupport = k === 0 ? 0 : support(k)
  const withSupport = keptSupport === undefined || suggested.withSupport === undefined ? undefined : keptSupport + suggested.withSupport
  const now: PlanCounts = { steps: k + suggested.order.length, ...(withSupport !== undefined ? { withSupport } : {}), partsShutOut: shut(k) + suggested.shutOut }
  if (stepsBefore === 0) return { now }
  const was = support(stepsBefore)
  return { now, before: { steps: stepsBefore, ...(was !== undefined ? { withSupport: was } : {}), partsShutOut: shut(stepsBefore) } }
}
