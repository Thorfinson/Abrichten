// Hardware items with their real data (spec 04): article number, nominal length, load capacity, accessories, and a
// runner's rules for the drawer box. Before, a project item had name, category, price, maker, bore and the gap it
// bridges, and the rest ended up in its name. Now the fields are typed, cleaned on loading and in the store by one
// rule (utils/validateProject cleanHardwareData), and what is dropped is reported. Old items and files load as before.
// Invented runner "Musterschiene", invented numbers.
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
const { validateProject, cleanHardwareData } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange, isLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { hardwareItems, runnerItems, runnerOn, isKnownCategory } = await import('../../src/renderer/src/data/hardware.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')

const runner = () => ({
  id: 'ms', name: 'Musterschiene', nameEn: 'Sample runner', category: 'slides', unitPrice: 20,
  articleNo: 'MS-450.1', nominalLengthMm: 450, loadCapacityKg: 30,
  accessories: [{ name: 'Kupplung', articleNo: 'K-2', quantity: 2, unitPrice: 0.8 }, { name: 'Gleichlaufstange', quantity: 0.5 }],
  drawerBox: { sideDeductionMm: 5, lengthDeductionMm: 10, bottomRaiseMm: 13, sideThicknessMm: 16, pushGapMm: 3 }
})
const file = (items) => ({ id: 'p', name: 'Musterregal', assemblies: [], customHardware: items })

test('a project runner keeps article number, nominal length, capacity, accessories and box rules; nothing is reported', () => {
  const raw = file([runner()])
  const p = validateProject(structuredClone(raw))
  assert.deepEqual(p.customHardware[0], { ...runner(), drillingDiameter: undefined, manufacturer: undefined })
  assert.deepEqual(describeLoadChanges(raw, p), [])
})

test('an old item without the new fields loads exactly as before', () => {
  const old = { id: 'h', name: 'Schiene', nameEn: 'Runner', category: 'slides', unitPrice: 4, bridgesMm: [12.5, 13] }
  const raw = file([old])
  const p = validateProject(structuredClone(raw))
  assert.deepEqual(p.customHardware[0], { ...old, drillingDiameter: undefined, manufacturer: undefined })
  assert.deepEqual(describeLoadChanges(raw, p), [])
})

test('unusable values are dropped and reported in words; unknown fields inside are kept and named', () => {
  const bad = {
    ...runner(), articleNo: '  ', nominalLengthMm: -450, loadCapacityKg: 'viel',
    accessories: [{ name: 'Kupplung', quantity: 0 }, { quantity: 1 }, { name: 'Stange', quantity: 1, unitPrice: -2, colour: 'grau' }],
    drawerBox: { sideDeductionMm: 500, sideThicknessMm: 0, bottomRaiseMm: 13, maxWeight: 30 }
  }
  const raw = file([bad])
  const p = validateProject(structuredClone(raw))
  const item = p.customHardware[0]
  assert.equal(item.articleNo, undefined)
  assert.equal(item.nominalLengthMm, undefined)
  assert.equal(item.loadCapacityKg, undefined)
  assert.deepEqual(item.accessories, [{ name: 'Stange', quantity: 1, colour: 'grau' }])
  assert.deepEqual(item.drawerBox, { bottomRaiseMm: 13, maxWeight: 30 })
  const changes = describeLoadChanges(raw, p)
  const lines = changes.map((c) => formatLoadChange(c, 'de'))
  assert.ok(lines.some((l) => /Nennlänge entfernt \(-450\)/.test(l)), lines.join('\n'))
  assert.ok(lines.some((l) => /Tragkraft entfernt/.test(l)), lines.join('\n'))
  assert.ok(lines.some((l) => /Kastenregeln, Abzug je Seite entfernt \(500\)/.test(l)), lines.join('\n'))
  assert.ok(lines.some((l) => /Kastenregeln, Seitendicke entfernt \(0\)/.test(l)), lines.join('\n'))
  assert.ok(lines.some((l) => /Kastenregeln, maxWeight – unbekanntes Feld/.test(l)), lines.join('\n'))
  assert.ok(lines.some((l) => /Stange: colour – unbekanntes Feld/.test(l)), lines.join('\n'))
  assert.ok(changes.some(isLoadChange), 'what was dropped makes the project unsaved')
  const en = changes.map((c) => formatLoadChange(c, 'en'))
  assert.ok(en.some((l) => /box rules, deduction per side removed \(500\)/.test(l)), en.join('\n'))
})

test('the store keeps only what the file check keeps, and an unusable update keeps the stored value', () => {
  const store = () => useProjectStore.getState()
  store().loadProject(file([]))
  const id = store().addCustomHardware({ name: 'Musterschiene', nameEn: 'Sample runner', category: 'slides', unitPrice: 20,
    articleNo: ' MS-1\n', nominalLengthMm: 0, accessories: [{ name: 'Kupplung', quantity: 2 }, { name: '', quantity: 1 }], drawerBox: { sideDeductionMm: 5, pushGapMm: 99 } })
  const item = () => store().project.customHardware.find((h) => h.id === id)
  assert.equal(item().articleNo, 'MS-1')
  assert.equal('nominalLengthMm' in item(), false)
  assert.deepEqual(item().accessories, [{ name: 'Kupplung', quantity: 2 }])
  assert.deepEqual(item().drawerBox, { sideDeductionMm: 5 })
  store().updateCustomHardware(id, { nominalLengthMm: 500, loadCapacityKg: -1 })
  assert.equal(item().nominalLengthMm, 500)
  assert.equal('loadCapacityKg' in item(), false)
  store().updateCustomHardware(id, { nominalLengthMm: 'lang' })
  assert.equal(item().nominalLengthMm, 500, 'an unusable value keeps what was stored')
  store().updateCustomHardware(id, { articleNo: undefined, drawerBox: { sideDeductionMm: 6, bottomRaiseMm: 13 } })
  assert.equal('articleNo' in item(), false, 'undefined removes it')
  assert.deepEqual(item().drawerBox, { sideDeductionMm: 6, bottomRaiseMm: 13 })
  assert.equal(item().name, 'Musterschiene')
  // what the store holds loads again without a report
  const saved = JSON.parse(JSON.stringify(store().project))
  assert.deepEqual(describeLoadChanges(saved, validateProject(structuredClone(saved))), [])
})

test('cleanHardwareData is the one rule: same result for the file and the store', () => {
  assert.deepEqual(cleanHardwareData({ articleNo: 'A B', nominalLengthMm: 1e9, drawerBox: [] }), { articleNo: 'A B' })
})

test('runners: the project\'s own first, the catalogue after; the built-in runners give their nominal length but no rules or article numbers', () => {
  const own = { ...runner(), id: hardwareItems.find((h) => h.category === 'slides').id }
  const list = runnerItems([own, { id: 'x', name: 'Griff', nameEn: 'Handle', category: 'handles', unitPrice: 1 }])
  assert.equal(list[0], own)
  assert.ok(list.every((h) => h.category === 'slides'))
  assert.equal(list.filter((h) => h.id === own.id).length, 1)
  for (const h of hardwareItems.filter((i) => i.category === 'slides')) {
    assert.ok(h.nominalLengthMm > 0, h.id)
    assert.equal(h.drawerBox, undefined, `${h.id}: no box rules without a maker's table for the exact variant`)
    assert.equal(h.articleNo, undefined, h.id)
  }
  assert.deepEqual(runnerOn([{ id: 'a', hardware: [{ hardwareId: 'griff-bar-128', quantity: 1 }] }, { id: 'b', hardware: [{ hardwareId: 'ms', quantity: 1 }] }], [runner()]),
    { item: runner(), boardId: 'b' })
  assert.equal(isKnownCategory('slides'), true)
  assert.equal(isKnownCategory('brackets'), false)
})
