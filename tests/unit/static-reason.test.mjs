// The reason line of a part rated warning or critical by its own numbers (utils/staticReason ratedText, decision 0317):
// its rating, how much it is used and where, its sag against its limit, or the fitting that carries more than it holds,
// in the words of the window's labels and table. Before, a script's evaluation gave such a part an empty `why`.
// Invented: a shelf unit "Musterregal" (two sides, a shelf between them), and a drawer on a runner pair.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'
import { evaluateProject } from '../../scripts/evaluate-project.mjs'

const sim = await app('renderer/src/services/static-sim.ts')
const { ratedText, runnerOver } = await app('renderer/src/utils/staticReason.ts')
const { deflectionLimitText } = await app('renderer/src/services/contactText.ts')
const en = await translator('en'), de = await translator('de')

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff', ...extra })
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
const run = (boards, joints = [], extra = {}) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 0, joints, ...extra }) }

/** Two sides on the floor and a plywood shelf 800 × 19 × 300 screwed between them, with `kg` on it */
const sides = () => [board('links', 19, 720, 300, [0, 0, 0], { grainDirection: 'height' }), board('rechts', 19, 720, 300, [819, 0, 0], { grainDirection: 'height' })]
const shelf = (kg, extra = {}) => board('boden', 800, 19, 300, [19, 340, 0], { grainDirection: 'width', loadKg: kg, ...extra })
const unit = (kg, extra) => run([...sides(), shelf(kg, extra)], [joint('boden', 'links'), joint('boden', 'rechts')]).results.get('boden')
const WHERE = String.raw`used most at x \d+ · z \d+ \(mm from its left, back or bottom end\)`

test('a part that sags too far says its utilisation, where, and its sag against its limit', () => {
  const r = unit(40)
  assert.equal(r.status, 'warning', `${r.uMax}, sag ${r.deflectionMm} of ${r.allowableDeflectionMm}`)
  const line = ratedText(r, en, 'en')
  assert.match(line, new RegExp(String.raw`^warning: max\. \d+ %, ${WHERE}; Sag [\d.]+ mm \(allowed [\d.]+\), limit span/300 \(general\)$`))
  // the numbers are the part's own: its utilisation, the place the table names, its sag and what is allowed
  assert.ok(line.includes(`max. ${Math.round(r.uMax * 100)} %`))
  assert.ok(line.includes(`x ${Math.round(r.maxLocal.a)} · z ${Math.round(r.maxLocal.b)}`))
  assert.ok(line.includes(`Sag ${r.deflectionMm.toLocaleString('en', { maximumFractionDigits: 1 })} mm (allowed ${r.allowableDeflectionMm.toLocaleString('en', { maximumFractionDigits: 1 })})`))
  assert.ok(line.endsWith(`limit ${deflectionLimitText(r, en)}`))
  assert.match(ratedText(r, de, 'de'), /^Warnung: max\. \d+ %, am höchsten ausgelastet bei x \d+ · z \d+ \(mm ab seinem linken, hinteren oder unteren Ende\); Durchbiegung [\d,]+ mm \(zul\. [\d,]+\), Grenze Stützweite\/300 \(allgemein\)$/)
})

test('a part that breaks says so with its utilisation; one critical by its sag alone says "max." and the sag', () => {
  const broken = unit(800)
  assert.equal(broken.status, 'critical')
  assert.ok(broken.uMax >= 1)
  assert.match(ratedText(broken, en, 'en'), new RegExp(String.raw`^critical: Breaks · \d+ %, ${WHERE}; Sag [\d.]+ mm \(allowed [\d.]+\), limit span/300 \(general\)$`))
  const sagging = unit(100)
  assert.equal(sagging.status, 'critical')
  assert.ok(sagging.uMax < 1, `${sagging.uMax}`)
  assert.match(ratedText(sagging, en, 'en'), new RegExp(String.raw`^critical: max\. \d+ %, ${WHERE}; Sag [\d.]+ mm \(allowed [\d.]+\), limit span/300 \(general\)$`))
})

test('a part rated ok, without support or not checked has no such line: its own notes say why', () => {
  assert.equal(ratedText(unit(5), en, 'en'), null)
  const loose = run([...sides(), shelf(5)]).results.get('boden')
  assert.equal(loose.status, 'unsupported')
  assert.equal(ratedText(loose, en, 'en'), null)
  const unknown = unit(5, { materialId: 'gibt-es-nicht' })
  assert.equal(unknown.status, 'notChecked')
  assert.equal(ratedText(unknown, en, 'en'), null)
})

test('a fitting that carries more than it holds is said first: shelf pins, a runner pair', () => {
  // the shelf on four catalogue pins of 20 kg each, 120 kg on it
  const onPins = run([...sides(), shelf(120, { hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 4 }] })]).results.get('boden')
  assert.equal(onPins.status, 'critical')
  assert.match(ratedText(onPins, en, 'en'), /^critical: shelf pins overloaded · [\d.]+ kg \(max\. 20\); /)
  // a drawer of 40 kg on a runner pair that carries 30 kg: its bottom is critical for the runner, not for its bending
  const runner = { id: 'auszug', name: 'Auszug 450', nameEn: 'Runner 450', category: 'slides', unitPrice: 20, bridgesMm: [12.5, 13], nominalLengthMm: 450, loadCapacityKg: 30 }
  const bd = (id, x0, x1, y0, y1, z0, z1, extra = {}) => board(id, x1 - x0, y1 - y0, z1 - z0, [x0, y0, z0], extra)
  const D = { role: 'drawer' }
  const carcass = [bd('seiteL', 0, 19, 0, 720, 0, 500), bd('seiteR', 581, 600, 0, 720, 0, 500), bd('sockel', 19, 581, 0, 19, 0, 500), bd('deckel', 19, 581, 701, 720, 0, 500)]
  const box = [bd('kastenL', 31.7, 47.7, 200, 350, 20, 470, D), bd('kastenR', 552.3, 568.3, 200, 350, 20, 470, D),
    bd('kastenVorn', 47.7, 552.3, 200, 350, 454, 470, D), bd('kastenHinten', 47.7, 552.3, 200, 350, 20, 36, D),
    bd('kastenBoden', 47.7, 552.3, 200, 216, 36, 454, { ...D, hardware: [{ hardwareId: 'auszug', quantity: 1 }] })]
  const joints = [joint('sockel', 'seiteL'), joint('sockel', 'seiteR'), joint('deckel', 'seiteL'), joint('deckel', 'seiteR'),
    ...['kastenBoden', 'kastenVorn', 'kastenHinten'].flatMap((id) => [joint(id, 'kastenL'), joint(id, 'kastenR')])]
  sim.clearStaticCache()
  const s = sim.simulateStatics([...carcass, ...box], { payloadKg: 40, joints, customHardware: [runner],
    assemblyOf: Object.fromEntries([...carcass.map((b) => [b.id, 'korpus']), ...box.map((b) => [b.id, 'schubkasten'])]) })
  const bottom = s.results.get('kastenBoden')
  assert.equal(bottom.status, 'critical')
  assert.equal(runnerOver(bottom), true)
  assert.match(ratedText(bottom, en, 'en', (id) => `Teil ${id}`), /^critical: runner pair: carries the drawer \(5 part\(s\)\) on Teil seiteL \/ Teil seiteR, across 12\.7 \/ 12\.7 mm; [\d.]+ kg of the 30 kg it carries/)
})

test('a script\'s evaluation gives every part rated warning or critical that line as its why', async () => {
  const project = {
    id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'en', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [joint('boden', 'links'), joint('boden', 'rechts'), joint('oben', 'links'), joint('oben', 'rechts')],
      boards: [...sides(), shelf(100), board('oben', 800, 19, 300, [19, 600, 0], { grainDirection: 'width', loadKg: 40 })] }]
  }
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-reason-'))
  try {
    const file = join(dir, 'Musterregal.abrichten.json')
    await writeFile(file, JSON.stringify(project, null, 2))
    const r = await evaluateProject(file, { lang: 'en', payloadKg: 0 })
    const rated = r.statics.parts.filter((p) => p.status === 'warning' || p.status === 'critical')
    assert.deepEqual(rated.map((p) => [p.id, p.status, p.verdict]), [['boden', 'critical', 'look'], ['oben', 'warning', 'look']])
    // before: why was [] for both
    for (const p of rated) assert.match(p.why[0], new RegExp(String.raw`^${p.status}: max\. \d+ %, used most at x \d+ · z \d+ .*; Sag [\d.]+ mm \(allowed [\d.]+\), limit span/300 \(general\)$`), p.id)
    for (const p of r.statics.parts.filter((p) => p.status === 'ok')) assert.deepEqual(p.why, [], p.id)
  } finally { await rm(dir, { recursive: true, force: true }) }
})
