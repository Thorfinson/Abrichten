// Guards the frame of the assembly workspace (decision 0291): a step's name keeps its end where a row is narrow, the
// part that tells the steps apart, and the step timeline numbers its pills — all while they fit, else every fifth or
// tenth, always the first, the last and the shown one. Invented step names.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { stepNameParts, timelineLabelEvery, timelineNumbered, TIMELINE_ALL_NUMBERED, TIMELINE_EVERY_FIFTH } = await import('../../src/renderer/src/utils/assemblyFrame.ts')

test('a step name keeps its end: the last segment after a path, a kind or a comma; the head gives way', () => {
  // what tells the steps apart stays: the bay and its count, not the path all bays share
  assert.deepEqual(stepNameParts('Unterkonstruktion: Musterküche › Gestell, Feld 1 (3)'), { head: 'Unterkonstruktion: Musterküche › Gestell,', tail: 'Feld 1 (3)' })
  assert.deepEqual(stepNameParts('Korpus: Musterregal › Spülenfeld'), { head: 'Korpus: Musterregal ›', tail: 'Spülenfeld' })
  assert.deepEqual(stepNameParts('Korpus: Musterregal – verschrauben'), { head: 'Korpus:', tail: 'Musterregal – verschrauben' })
  // a bay of a substructure in one assembly, with how it is joined
  assert.deepEqual(stepNameParts('Unterkonstruktion: Musterküche, Feld 2 – verschrauben'), { head: 'Unterkonstruktion: Musterküche,', tail: 'Feld 2 – verschrauben' })
  // two steps of the same path differ in their tails
  const a = stepNameParts('Unterkonstruktion: Musterküche › Gestell, Feld 1 (3)').tail
  const b = stepNameParts('Unterkonstruktion: Musterküche › Gestell, Feld 2').tail
  assert.notEqual(a, b)
  // a name without a separator is all tail, cut at its end as before
  assert.deepEqual(stepNameParts('Sockel (2)'), { head: '', tail: 'Sockel (2)' })
  assert.deepEqual(stepNameParts(''), { head: '', tail: '' })
  // a separator at the very start or end leaves the name whole
  assert.deepEqual(stepNameParts(': Sockel'), { head: '', tail: ': Sockel' })
  assert.deepEqual(stepNameParts('Sockel, '), { head: '', tail: 'Sockel, ' })
  // head and tail are the name, the space between them aside
  for (const title of ['Unterkonstruktion: Musterküche › Gestell, Feld 1 (3)', 'Korpus: Musterregal – verschrauben', 'Fronten']) {
    const { head, tail } = stepNameParts(title)
    assert.equal(head ? `${head} ${tail}` : tail, title)
  }
})

test('the timeline numbers every pill while they fit, else every fifth or tenth, and always the first, the last and the shown one', () => {
  assert.equal(timelineLabelEvery(1), 1)
  assert.equal(timelineLabelEvery(TIMELINE_ALL_NUMBERED), 1)
  assert.equal(timelineLabelEvery(TIMELINE_ALL_NUMBERED + 1), 5)
  assert.equal(timelineLabelEvery(TIMELINE_EVERY_FIFTH), 5)
  assert.equal(timelineLabelEvery(TIMELINE_EVERY_FIFTH + 1), 10)
  const numbered = (total, shown) => Array.from({ length: total }, (_, i) => i).filter((i) => timelineNumbered(i, total, shown)).map((i) => i + 1)
  assert.deepEqual(numbered(6, 2), [1, 2, 3, 4, 5, 6])
  // 75 steps, the 33rd shown: the first, every tenth, the shown one and the last
  assert.deepEqual(numbered(75, 32), [1, 10, 20, 30, 33, 40, 50, 60, 70, 75])
  // 40 steps: every fifth
  assert.deepEqual(numbered(40, 0), [1, 5, 10, 15, 20, 25, 30, 35, 40])
})
