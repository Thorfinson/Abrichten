// The cover of the assembly instruction counts the fasteners as the order list does (decision 0392). It summed them
// with the steps' own rule — kind, size and head, without the material — so steel and stainless screws of one size
// were one line on the cover and two in the order list. Here, on an invented cabinet with two materials of one screw,
// a count that is no whole number, a glued joint, a joint no step makes and a variant that does not count, on the
// app's sample and on the published example where it is there:
//  - the cover has the order list's fastener lines, each in the order list's words and at the order list's pieces;
//  - a count that is no whole number is the next whole piece, with the exact need said, as the order list says it;
//  - the box the pieces are bought in is the order list's alone;
//  - the joints without a fastener and the lists of the steps are what they were;
//  - one rule sums, one counts the pieces, one words the row: the order list and the cover read all three.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { assemblyInstructionDocument } = await app('renderer/src/utils/instructionDocument.ts')
const { assemblyInstructionHtml } = await app('renderer/src/utils/assemblyInstructions.ts')
const { planAssembly } = await app('renderer/src/utils/assemblySteps.ts')
const { orderList, orderSettingsOf, orderLineCells } = await app('renderer/src/utils/orderList.ts')
const { orderText } = await app('renderer/src/utils/orderListDocument.ts')
const { fastenerPieces, fastenerRowText, fastenerSummary, roundedText } = await app('renderer/src/utils/usage.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const de = await translator('de')
const en = await translator('en')

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)

const board = (id, name, w, h, d, pos, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
const f = (id, type, diameter, length, quantity, headType = 'countersunk', material = 'steel') => ({ id, type, diameter, length, quantity, headType, material })
/** An invented cabinet "Musterschrank": screws 4 × 40 in steel (two joints) and in stainless steel, the same screw with
 *  a pan head, dowels, biscuits whose count is no whole number, a glued batten, a back panel no step installs */
const musterschrank = () => validateProject({
  id: 'ms', name: 'Musterschrank', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'k', name: 'Korpus', shortName: 'Korpus', visible: true, boards: [
      board('sl', 'Seite links', 19, 720, 400, [0, 0, 0]), board('sr', 'Seite rechts', 19, 720, 400, [581, 0, 0]),
      board('bo', 'Boden', 562, 19, 400, [19, 0, 0]), board('de', 'Deckel', 562, 19, 400, [19, 701, 0]),
      board('le', 'Leiste', 562, 40, 60, [19, 600, 0], { materialId: 'fichte' }), board('rw', 'Rückwand', 600, 720, 8, [0, 0, -8])
    ], joints: [
      { id: 'j1', type: 'screw', boardA: 'bo', boardB: 'sl', position: { x: 9, y: 9, z: 200 }, note: 'vorbohren', fasteners: [f('a', 'wood_screw', 4, 40, 3), f('b', 'dowel_pin', 8, 40, 2)] },
      { id: 'j2', type: 'screw', boardA: 'bo', boardB: 'sr', position: { x: 590, y: 9, z: 200 }, fasteners: [f('c', 'wood_screw', 4, 40, 3), f('d', 'wood_screw', 4, 40, 2, 'countersunk', 'stainless'), f('e', 'wood_screw', 4, 40, 2, 'pan')] },
      { id: 'j3', type: 'screw', boardA: 'de', boardB: 'sl', position: { x: 9, y: 710, z: 200 }, fasteners: [f('g', 'biscuit', 4, 56, 1.5)] },
      { id: 'j4', type: 'glued', boardA: 'le', boardB: 'sl', position: { x: 19, y: 620, z: 30 }, fasteners: [] },
      { id: 'j5', type: 'screw', boardA: 'rw', boardB: 'bo', position: { x: 300, y: 9, z: 0 }, fasteners: [f('k', 'nail', 1.4, 25, 12), f('l', 'nail', 1.4, 25, 6, 'countersunk', 'brass')] }
    ] },
    { id: 'v', name: 'Variante', shortName: 'Var', visible: false, boards: [board('va', 'Seite', 19, 720, 400, [900, 0, 0]), board('vb', 'Boden', 562, 19, 400, [919, 0, 0])],
      joints: [{ id: 'jv', type: 'screw', boardA: 'vb', boardB: 'va', position: { x: 909, y: 9, z: 200 }, fasteners: [f('z', 'wood_screw', 5, 60, 9)] }] }
  ],
  // the back panel is in no step: its joint is one no step makes, and its nails still count
  assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['sl', 'sr', 'bo'] }, { id: 's2', title: 'Deckel und Leiste', boardIds: ['de', 'le'] }]
})
const sample = async () => validateProject(JSON.parse(await readFile(new URL('../../src/renderer/src/assets/sample-project.json', import.meta.url), 'utf8')))
/** The published example, where the folder is there (a checkout may leave it out) */
const example = async () => {
  try { return validateProject(JSON.parse(await readFile(new URL('../../projects/example-kitchen/example-kitchen.abrichten.json', import.meta.url), 'utf8'))) } catch { return null }
}

/** The instruction as its builder writes it, without pictures and without the checks of the steps (the cover reads neither) */
const instruction = (p, t, lang) => assemblyInstructionHtml(p, planAssembly(p), { steps: [] }, t, lang)
const unescape = (s) => s.replaceAll('&quot;', '"').replaceAll('&#39;', '\'').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
/** The cover's list "all fixings": its fastener lines as [pieces, words], and the lines of the joints without one */
function coverList(html) {
  const cover = html.slice(html.indexOf('<section class="cover">'), html.indexOf('</section>'))
  const list = cover.match(/<ul class="fx" data-fasteners-all>(.*?)<\/ul>/)?.[1] ?? ''
  const items = [...list.matchAll(/<li( data-fastener)?><b>([^<]*) ×<\/b> ([^<]*)<\/li>/g)].map((m) => ({ fastener: !!m[1], qty: m[2], text: unescape(m[3]) }))
  assert.equal(items.length, (list.match(/<li/g) ?? []).length, 'every line of the list is read')
  return { cover, fasteners: items.filter((i) => i.fastener).map((i) => [Number(i.qty), i.text]), joints: items.filter((i) => !i.fastener).map((i) => [Number(i.qty), i.text]) }
}
/** The order list's fastener lines as the cover would say them: the pieces ordered, and the line's words without the
 *  box it is bought in */
function orderLines(p, t, lang) {
  const x = orderText(t, lang)
  return orderList(p, orderSettingsOf(p), lang).lines.filter((l) => l.group === 'fastener').map((l) => {
    const words = x.fastener(l.fastener) + (l.exactQty !== undefined ? ` (${x.rounded(l.exactQty)})` : '')
    const cells = orderLineCells(l, x)
    // the order list's own cell says the same words first, then the box
    assert.ok(cells.name === words || cells.name.startsWith(l.exactQty !== undefined ? words.slice(0, -1) : `${words} (`), `${cells.name} / ${words}`)
    return [cells.qty, words]
  })
}
const sorted = (lines) => [...lines].sort((a, b) => `${a[1]}|${a[0]}`.localeCompare(`${b[1]}|${b[0]}`))

test('the cover\'s fastener lines are the order list\'s: the same words at the same pieces, line for line', async () => {
  for (const [t, lang] of [[de, 'de'], [en, 'en']]) {
    for (const p of [musterschrank(), await sample(), await example()]) {
      if (!p) continue
      const cover = coverList(instruction(p, t, lang))
      const order = orderLines(p, t, lang)
      assert.ok(order.length > 0, p.name)
      assert.deepEqual(sorted(cover.fasteners), sorted(order), `${p.name} (${lang})`)
    }
  }
  assert.equal(coverList(instruction(musterschrank(), de, 'de')).fasteners.length, 7)
  // the document the window prints and the export command writes holds that cover
  const p = musterschrank()
  const printed = assemblyInstructionDocument(p, { t: de, lang: 'de', release: releaseMarkOf(p, de, 'de') })
  assert.deepEqual(coverList(printed).fasteners, coverList(instruction(p, de, 'de')).fasteners)
  assert.deepEqual(coverList(instruction(await sample(), de, 'de')).fasteners, [[12, 'Confirmat Senkkopf 7 × 50 Stahl'], [12, 'Klammer/Nagel 1,2 × 25 Stahl']])
})

test('two materials of one screw are two lines, a count that is no whole number is the next whole piece with its need said', () => {
  const p = musterschrank()
  const cover = coverList(instruction(p, de, 'de'))
  // in the order of the one rule: kind, diameter, length, head, material
  assert.deepEqual(cover.fasteners, [
    [2, 'Lamello 4 × 56 (aufgerundet von 1,5)'],
    [2, 'Holzdübel 8 × 40'],
    [6, 'Klammer/Nagel 1,4 × 25 Messing'],
    [12, 'Klammer/Nagel 1,4 × 25 Stahl'],
    // steel 3 + 3 from two joints, stainless 2: one line of 8 before, which named no material
    [2, 'Holzschraube Senkkopf 4 × 40 Edelstahl'],
    [6, 'Holzschraube Senkkopf 4 × 40 Stahl'],
    [2, 'Holzschraube Linsenkopf 4 × 40 Stahl']
  ])
  assert.deepEqual(coverList(instruction(p, en, 'en')).fasteners.filter(([, text]) => /Wood screw countersunk|Biscuit/.test(text)), [
    [2, 'Biscuit 4 × 56 (rounded up from 1.5)'], [2, 'Wood screw countersunk 4 × 40 stainless steel'], [6, 'Wood screw countersunk 4 × 40 steel']
  ])
  // the variant that does not count is not in it; the nails of the joint no step makes are
  assert.doesNotMatch(cover.cover, /5 × 60/)
  // the box belongs to buying: the order list says it, the cover does not
  assert.doesNotMatch(cover.cover, /Paket|Richtwert/)
  assert.match(orderLineCells(orderList(p, orderSettingsOf(p), 'de').lines.find((l) => l.fastener?.material === 'stainless'), orderText(de, 'de')).name, /^Holzschraube Senkkopf 4 × 40 Edelstahl \(1 Paket à 200 Stück \(Richtwert\)\)$/)
  // the pieces: whole, the exact need kept only where it was no whole number
  assert.deepEqual([fastenerPieces({ qty: 1.5 }), fastenerPieces({ qty: 3 }), fastenerPieces({ qty: 0 }), fastenerPieces({ qty: 2 + 1e-12 })], [{ qty: 2, exactQty: 1.5 }, { qty: 3 }, { qty: 0 }, { qty: 2 }])
  assert.equal(roundedText(1.5, de, 'de'), 'aufgerundet von 1,5')
  assert.equal(fastenerRowText(fastenerSummary([{ fasteners: [f('x', 'wood_screw', 4.5, 40, 1, 'pan', 'stainless')] }])[0], de, 'de'), 'Holzschraube Linsenkopf 4,5 × 40 Edelstahl')
  // a fastener a joint states with no pieces: a line of 0 pieces in the order list, and so on the cover, which left it
  // out before; its joint still counts among the joints without a fastener
  const none = musterschrank()
  none.assemblies[0].joints = [{ ...none.assemblies[0].joints[0], fasteners: [f('n', 'wood_screw', 4, 40, 0)] }]
  assert.deepEqual(orderLines(none, de, 'de'), [[0, 'Holzschraube Senkkopf 4 × 40 Stahl']])
  assert.deepEqual([coverList(instruction(none, de, 'de')).fasteners, coverList(instruction(none, de, 'de')).joints], [[[0, 'Holzschraube Senkkopf 4 × 40 Stahl']], [[1, 'Schraubenverbindung']]])
})

test('the joints without a fastener and the lists of the steps are what they were', () => {
  const p = musterschrank()
  const html = instruction(p, de, 'de')
  assert.deepEqual(coverList(html).joints, [[1, 'Verleimt']], 'counted by their kind, below the fasteners')
  // a step's list sums by kind, size and head with the joint's note, as the step panel does: no material there
  const steps = html.split('<section class="step">').slice(1)
  assert.equal(steps.length, 3, 'two steps and the page of what no step installs')
  assert.match(steps[0], /<ul class="fx"><li><b>2 ×<\/b> Holzdübel 8 × 40<span class="note">, vorbohren<\/span><\/li><li><b>5 ×<\/b> Holzschraube Senkkopf 4 × 40<\/li><li><b>3 ×<\/b> Holzschraube Senkkopf 4 × 40<span class="note">, vorbohren<\/span><\/li><li><b>2 ×<\/b> Holzschraube Linsenkopf 4 × 40<\/li><\/ul>/)
  assert.match(steps[1], /<li><b>1\.5 ×<\/b> Lamello 4 × 56<\/li><li><b>1 ×<\/b> Verleimt<\/li>/)
  for (const step of steps) assert.doesNotMatch(step, /Edelstahl|Messing|aufgerundet|data-fastener/)
  // a plan without a joint says so on the cover, as before
  const bare = musterschrank()
  for (const a of bare.assemblies) a.joints = []
  assert.ok(coverList(instruction(bare, de, 'de')).cover.includes(`<h3>${de('montage.fastenersAll')}</h3>\n<p class="muted">${de('montage.noFasteners')}</p>\n<h3>`))
})

test('one rule sums, one counts the pieces, one words the row; the order list and the cover read all three', async () => {
  const read = async (file) => (await readFile(join(ROOT, file), 'utf8')).replace(/\r\n/g, '\n')
  const cover = await read('utils/assemblyInstructions.ts')
  assert.match(cover, /const bought = fastenerSummary\(allJoints\)\.map\(\(f\) => \{\n      const pieces = fastenerPieces\(f\)/)
  assert.match(cover, /fastenerRowText\(f, t, lang\)/)
  assert.match(cover, /roundedText\(pieces\.exactQty, t, lang\)/)
  // the cover no longer sums with the steps' rule; the steps and the page of what no step installs still do
  assert.doesNotMatch(cover, /fastenerLines\(\[\.\.\.plan\.steps/)
  assert.equal((cover.match(/fastenerList\(fastenerLines\(/g) ?? []).length, 2)
  const order = await read('utils/orderList.ts')
  assert.match(order, /const pieces = fastenerPieces\(f\)\n    const box = boxesOf\(f\.type, pieces\.qty, project\)/)
  assert.doesNotMatch(order, /exactQty: f\.qty/)
  const words = await read('utils/orderListDocument.ts')
  assert.match(words, /fastener: \(f\) => fastenerRowText\(f, t, lang\)/)
  assert.match(words, /rounded: \(exact\) => roundedText\(exact, t, lang\)/)
  assert.doesNotMatch(words, /cutting\.fmat_|montage\.head_/)
})
