// Guards the workshop help (utils/workshopTips.ts, decision 0185): a framework with a handful of tips, each with a
// statement, a reason, a source that is named (title, publisher) and the kind of source, in German and English, in three
// tiers (short line, hint, the whole tip); no text without a tip behind it, no tip without a source. And which tips a
// step or a part gets.
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { WORKSHOP_TIPS, TIP_SOURCE_KINDS, STEP_TRAITS, tipsFor, sourceLine } = await import('../../src/renderer/src/utils/workshopTips.ts')
const de = (await import('../../src/renderer/src/i18n/de.json', { with: { type: 'json' } })).default
const en = (await import('../../src/renderer/src/i18n/en.json', { with: { type: 'json' } })).default

test('every tip has its four texts in both languages, a named source and its kind', () => {
  const ids = WORKSHOP_TIPS.map((t) => t.id)
  assert.equal(new Set(ids).size, ids.length, 'ids are unique')
  assert.ok(ids.length >= 3 && ids.length <= 8, 'a handful, not a body of knowledge')
  for (const tip of WORKSHOP_TIPS) {
    for (const [lang, words] of [['de', de], ['en', en]]) {
      for (const part of ['short', 'hint', 'statement', 'reason']) {
        const text = words.tips.items[tip.id]?.[part]
        assert.ok(typeof text === 'string' && text.trim().length > 10, `${lang}: tips.items.${tip.id}.${part}`)
      }
      assert.equal(typeof words.tips.kind[tip.source.kind], 'string', `${lang}: tips.kind.${tip.source.kind}`)
    }
    assert.ok(tip.source.title.trim().length > 5, `${tip.id} names its source`)
    assert.ok(tip.source.publisher.trim().length > 3, `${tip.id} names who publishes it`)
    assert.ok(TIP_SOURCE_KINDS.includes(tip.source.kind), `${tip.id}: kind of source`)
    const when = [...(tip.when.step ?? []), ...(tip.when.role ?? []), ...(tip.when.fastener ?? [])]
    assert.ok(when.length > 0, `${tip.id} says where it shows`)
    for (const s of tip.when.step ?? []) assert.ok(STEP_TRAITS.includes(s), `${tip.id}: ${s}`)
    assert.match(sourceLine(tip.source), new RegExp(tip.source.title.slice(0, 10).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  }
})

test('no tip text without a tip and its source behind it', () => {
  const ids = WORKSHOP_TIPS.map((t) => t.id).sort()
  assert.deepEqual(Object.keys(de.tips.items).sort(), ids)
  assert.deepEqual(Object.keys(en.tips.items).sort(), ids)
})

test('a step or a part gets the tips that belong to it, each once, and none without', () => {
  assert.deepEqual(tipsFor({}).map((t) => t.id), [])
  assert.deepEqual(tipsFor({ traits: ['glue'] }).map((t) => t.id), ['glueAssemblyTime', 'glueWaterClass'])
  assert.deepEqual(tipsFor({ traits: ['screws'], fasteners: ['wood_screw'] }).map((t) => t.id), ['screwLeadHole'], 'each once')
  assert.deepEqual(tipsFor({ fasteners: ['confirmat'] }).map((t) => t.id), [])
  assert.deepEqual(tipsFor({ traits: ['square', 'twoPeopleWeight'] }).map((t) => t.id), ['frameSquare', 'liftTwo'])
  // two people because of the length is the app's own rule, not the guideline weights: no tip claims it
  assert.deepEqual(tipsFor({ traits: ['twoPeopleSize'] }).map((t) => t.id), [])
})
