/*
 * Why a part is rated warning or critical by its own numbers, as one line in the window's words (decision 0317): for the
 * statics view, the list of findings and a script's evaluation (scripts/evaluate-project.mjs `why`). A part rated so said
 * its rating and nothing else to a script: its `why` was empty, where the window shows its utilisation, where it is used
 * most and its sag.
 */
import type { BoardStatic } from '../services/static-sim'
import { deflectionLimitText, runnerText, type Translate } from '../services/contactText'
import { pinsOver, wallOver } from './staticMarks'
import { sagDigits, shownPercent } from '../services/static-calc'

/** Its runner pair carries more than it holds (services/static-sim BoardStatic.runner, decision 0121): the part is critical for it */
export const runnerOver = (r: Pick<BoardStatic, 'runner'>): boolean =>
  r.runner?.state === 'carried' && r.runner.capacityKg !== undefined && (r.runner.kg ?? 0) > r.runner.capacityKg

/**
 * The reason line of a part rated warning or critical, or null for any other part: its rating, then what makes it so, in
 * the words of the window's labels and table:
 *  - a fitting that carries more than it holds: its shelf pins, its wall fixings, its runner pair;
 *  - how much it is used, and where on its face that is (mm from its min corner along the two axes of its face, as the
 *    table's "where" has it): "max. 86 %", from 100 % "Breaks · 112 %" or "Buckling · 104 %";
 *  - where it spans, its sag against what its limit allows, and the limit: "Sag 3.3 mm (allowed 1.4), limit span/720 (stone)".
 * A warning is: the material's safety margin is used up (utilisation from 1/γ_M), or the sag is over the limit; critical:
 * it breaks, or the sag is over the critical limit (services/static-calc rateMember), or a fitting is overloaded.
 */
/** A part's sag and what it is allowed, in the window's numbers: never a sag over its limit read as no more than it (decision 0401) */
export function sagWords(r: Pick<BoardStatic, 'deflectionMm' | 'allowableDeflectionMm'>, lang: string): { d: string; allow: string } {
  const digits = sagDigits(r.deflectionMm, r.allowableDeflectionMm)
  const n = (v: number): string => v.toLocaleString(lang, { maximumFractionDigits: digits })
  return { d: n(r.deflectionMm), allow: n(r.allowableDeflectionMm) }
}

export function ratedText(r: BoardStatic, t: Translate, lang: string, titleOf: (id: string) => string = String): string | null {
  if (r.status !== 'warning' && r.status !== 'critical') return null
  const num = (v: number): string => v.toLocaleString(lang, { maximumFractionDigits: 1 })
  const said: string[] = []
  if (r.pinLoad && pinsOver(r)) said.push(t('sim.pinLoadShort', { kg: num(r.pinLoad.kg), cap: num(r.pinLoad.capacityKg) }))
  if (r.wallLoad && wallOver(r)) said.push(t('sim.wallLoadShort', { kg: num(r.wallLoad.kg), cap: num(r.wallLoad.capacityKg!) }))
  if (runnerOver(r)) said.push(runnerText(r, t, titleOf, num)!)
  const u = shownPercent(r.uMax, r.gammaM)
  const use = r.uMax >= 1 ? t(r.governing === 'buckling' ? 'sim.labelBuckling' : 'sim.labelBreak', { u })
    : `${t('sim.labelMax', { u })}${r.governing === 'buckling' ? ` (${t('sim.level.buckling')})` : ''}`
  const [a, b] = r.field.axes
  said.push(t('sim.ratedUse', { use, where: t('sim.location', { a: `${a} ${Math.round(r.maxLocal.a)}`, b: `${b} ${Math.round(r.maxLocal.b)}` }) }))
  if (r.allowableDeflectionMm > 0) {
    said.push(t('sim.ratedSag', { sag: t('sim.labelSag', sagWords(r, lang)), limit: deflectionLimitText(r, t) }))
  }
  return t('sim.ratedWhy', { rating: t(`sim.contact.status.${r.status}`), what: said.join('; ') })
}
