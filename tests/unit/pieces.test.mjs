// A piece of several plates (Board.pieceOf, decision 0223, utils/pieces). Before: an angle or a channel profile had to
// be modelled as two or three plates, and nothing said that they are one part: the statics held the plates only where a
// joint was drawn between them, and the cut list read them as parts to cut one by one.
// Known answers on an invented shelf unit "Musterregal": a bottom on two aluminium angles 30 × 30 × 3, each modelled as
// a standing leg screwed to a side and a lying leg under the bottom:
//  - the two legs are one piece "L 30 × 30 × 3", 300 long; a channel of three plates is "U", a tube of four "□", a
//    stem in the middle of a flange "T";
//  - without the mark the lying leg is held by nothing (its edge only touches the standing leg) and the bottom's load
//    path is broken; with it the statics takes the legs as rigidly joined and the bottom is carried to the floor;
//  - the cut list's rows of both legs say that they are one piece, with its section, and name the other leg;
//  - a leg whose main plate is missing, is a leg itself, or is the leg itself stays a part of its own, and that is said;
//    plates apart, turned or of two materials are said;
//  - the mark is an id in the file; anything else is dropped and reported.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
globalThis.performance ??= { now: () => Date.now() }
const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } })
const { pieces, pieceJoints, sectionLabel, pieceNote, pieceProblemTexts } = await import('../../src/renderer/src/utils/pieces.ts')
const { staticInputs } = await import('../../src/renderer/src/utils/activeParts.ts')
const sim = await import('../../src/renderer/src/services/static-sim.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { cutList, DEFAULT_CUT_LIST_VIEW } = await import('../../src/renderer/src/utils/cutListDocument.ts')
const { DEFAULT_BAR_SETTINGS } = await import('../../src/renderer/src/utils/barCutting.ts')
const { collectFindings } = await import('../../src/renderer/src/utils/findings.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const de = translateFrom(JSON.parse(readFileSync(new URL('../../src/renderer/src/i18n/de.json', import.meta.url), 'utf8')))

// a box from its extents in the room
const box = (id, x0, x1, y0, y1, z0, z1, extra = {}) => ({ id, name: id, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
  position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'aluminium', color: '#cccccc', ...extra })
const wood = { materialId: 'multiplex-birke' }
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 16, quantity: 3, headType: 'pan', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })

/** The shelf unit; `marked`: the lying legs name their standing legs */
const regal = (marked) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: 'x', updatedAt: 'x',
  assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [joint('wl-steht', 'links'), joint('wr-steht', 'rechts')], boards: [
    box('links', 0, 18, 0, 720, 0, 300, { ...wood, grainDirection: 'height' }), box('rechts', 582, 600, 0, 720, 0, 300, { ...wood, grainDirection: 'height' }),
    box('wl-steht', 18, 21, 300, 330, 0, 300), box('wl-liegt', 21, 48, 300, 303, 0, 300, marked ? { pieceOf: 'wl-steht' } : {}),
    box('wr-steht', 579, 582, 300, 330, 0, 300), box('wr-liegt', 552, 579, 300, 303, 0, 300, marked ? { pieceOf: 'wr-steht' } : {}),
    box('boden', 21, 579, 303, 321, 0, 300, { ...wood, grainDirection: 'width' })
  ] }]
})
const boardsOf = (p) => p.assemblies.flatMap((a) => a.boards)

test('two legs are one angle with its section; three plates a channel, four a tube, a stem in the middle a T', () => {
  const found = pieces(boardsOf(regal(true)))
  assert.deepEqual(found.strays, [])
  assert.deepEqual(found.pieces.map((p) => [p.main.id, p.plates.map((b) => b.id), p.shape, p.axis, p.length, p.section, p.wall, p.problems]), [
    ['wl-steht', ['wl-steht', 'wl-liegt'], 'L', 'z', 300, [30, 30], 3, []],
    ['wr-steht', ['wr-steht', 'wr-liegt'], 'L', 'z', 300, [30, 30], 3, []]
  ])
  assert.equal(sectionLabel(found.pieces[0]), 'L 30 × 30 × 3')
  // the lying leg on top of nothing but beside the standing one, or the standing leg on the lying one: an angle either way
  const onTop = pieces([box('a', 0, 40, 0, 3, 0, 500), box('b', 0, 3, 3, 30, 0, 500, { pieceOf: 'a' })]).pieces[0]
  assert.deepEqual([onTop.shape, sectionLabel(onTop)], ['L', 'L 40 × 30 × 3'])
  const shape = (plates) => { const p = pieces(plates).pieces[0]; return [p.shape, sectionLabel(p)] }
  assert.deepEqual(shape([box('steg', 0, 40, 0, 3, 0, 500), box('f1', 0, 3, 3, 30, 0, 500, { pieceOf: 'steg' }), box('f2', 37, 40, 3, 30, 0, 500, { pieceOf: 'steg' })]), ['U', 'U 40 × 30 × 3'])
  assert.deepEqual(shape([box('unten', 0, 40, 0, 2, 0, 500), box('oben', 0, 40, 28, 30, 0, 500, { pieceOf: 'unten' }), box('l', 0, 2, 2, 28, 0, 500, { pieceOf: 'unten' }), box('r', 38, 40, 2, 28, 0, 500, { pieceOf: 'unten' })]), ['tube', '□ 40 × 30 × 2'])
  assert.deepEqual(shape([box('flansch', 0, 40, 0, 3, 0, 500), box('steg', 18.5, 21.5, 3, 30, 0, 500, { pieceOf: 'flansch' })]), ['T', 'T 40 × 30 × 3'])
  // a section the app has no name for gives its sizes only: two flanges and a web between them
  assert.deepEqual(shape([box('u', 0, 40, 0, 3, 0, 500), box('o', 0, 40, 27, 30, 0, 500, { pieceOf: 'u' }), box('steg', 18.5, 21.5, 3, 27, 0, 500, { pieceOf: 'u' })]), ['other', '40 × 30 × 3'])
})

test('the statics takes the legs of one piece as rigidly joined: the bottom is carried, without the mark it is not', () => {
  const run = (p) => { const { boards, options } = staticInputs(p); sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 20, ...options }) }
  const loose = run(regal(false))
  assert.equal(loose.results.get('wl-liegt').status, 'unsupported', 'unmarked, the lying leg only touches the standing one')
  const one = run(regal(true))
  for (const id of ['wl-liegt', 'wr-liegt', 'wl-steht', 'wr-steht', 'boden']) assert.notEqual(one.results.get(id).status, 'unsupported', id)
  assert.equal(one.pathBroken, 0)
  assert.ok(Math.abs(one.balance.inN - one.balance.floorN) < 0.01 * one.balance.inN, 'every newton reaches the floor')
  // the lying leg hands the bottom's load to its standing leg, the standing leg to the side it is screwed to
  const to = (id) => [...new Set(one.results.get(id).reactions.filter((x) => x.F > 0).map((x) => x.to))]
  assert.deepEqual(to('wl-liegt'), ['wl-steht'])
  assert.deepEqual(to('wl-steht'), ['links'])
  // the joints are derived, in no file: ids of their own, between plates that touch
  assert.deepEqual(pieceJoints(pieces(boardsOf(regal(true))).pieces).map((j) => [j.id, j.type]), [['piece:wl-steht:wl-liegt', 'glued'], ['piece:wr-steht:wr-liegt', 'glued']])
  assert.equal(regal(true).assemblies[0].joints.length, 2)
})

test('the cut list says on both legs\' rows that they are one piece, with the section and the other leg', () => {
  const p = validateProject(regal(true))
  const rows = cutList(p, DEFAULT_CUT_LIST_VIEW, DEFAULT_BAR_SETTINGS, de, 'de').rawRows
  const row = (name) => rows.find((r) => r.name === name)
  assert.match(row('wl-liegt').machLabel, /^ein Stück mit Regal \d+ wl-steht: L 30 × 30 × 3, 300 lang – nicht einzeln zuschneiden oder bestellen$/)
  assert.match(row('wl-steht').machLabel, /^ein Stück mit Regal \d+ wl-liegt: L 30 × 30 × 3, 300 lang – nicht einzeln zuschneiden oder bestellen$/)
  assert.equal(row('boden').machLabel, '')
  const found = pieces(boardsOf(p))
  assert.equal(pieceNote(found.pieces, 'wl-liegt', de, (id) => `Regal ${id}`), 'ein Stück mit Regal wl-steht: L 30 × 30 × 3, 300 lang – nicht einzeln zuschneiden oder bestellen')
  assert.equal(pieceNote(found.pieces, 'boden', de, String), '')
})

test('a leg without a usable main plate stays a part of its own, and plates apart or of two materials are said', () => {
  const stray = pieces([box('a', 0, 40, 0, 3, 0, 500, { pieceOf: 'fehlt' }), box('b', 0, 3, 3, 30, 0, 500, { pieceOf: 'b' }), box('c', 50, 53, 0, 30, 0, 500, { pieceOf: 'd' }), box('d', 53, 80, 0, 3, 0, 500, { pieceOf: 'e' }), box('e', 90, 93, 0, 30, 0, 500)])
  assert.deepEqual(stray.strays.map((s) => [s.board.id, s.why]), [['a', 'missing'], ['b', 'self'], ['c', 'chain']])
  assert.deepEqual(stray.pieces.map((p) => [p.main.id, p.problems]), [['e', ['apart']]])
  const mixed = pieces([box('a', 0, 40, 0, 3, 0, 500), box('b', 0, 3, 3, 30, 0, 500, { pieceOf: 'a', materialId: 'stahl' })])
  assert.deepEqual(mixed.pieces[0].problems, ['materials'])
  const turned = pieces([box('a', 0, 40, 0, 3, 0, 500), box('b', 0, 3, 3, 30, 0, 500, { pieceOf: 'a', rotation: { x: 0, y: 20, z: 0 } })])
  assert.deepEqual([turned.pieces[0].problems, sectionLabel(turned.pieces[0])], [['turned'], ''])
  assert.deepEqual(pieceJoints(turned.pieces), [])
  assert.deepEqual(pieceProblemTexts(stray, de, (id) => `Teil ${id}`).map((x) => x.text), [
    'Teil a: Die Hauptplatte des Stücks fehlt oder zählt nicht – das Teil steht für sich',
    'Teil b: nennt sich selbst als Hauptplatte – das Teil steht für sich',
    'Teil c: Die genannte Hauptplatte gehört selbst zu einem Stück – das Teil steht für sich',
    'Teil e: Eine Platte des Stücks berührt keine andere'
  ])
  // in the list of findings: a warning, with the parts
  const p = validateProject({ ...regal(true), assemblies: [{ ...regal(true).assemblies[0], boards: regal(true).assemblies[0].boards.map((b) => (b.id === 'wl-liegt' ? { ...b, pieceOf: 'fehlt' } : b)) }] })
  const list = collectFindings(p, { t: de, lang: 'de', unit: 'mm', part: (id) => id }, { statics: null, steps: null, drillings: null, design: null, crossChecks: null }).findings
  assert.deepEqual(list.filter((f) => f.key.startsWith('piece:')).map((f) => [f.severity, f.partIds, f.text]), [['warning', ['wl-liegt'], 'wl-liegt: Die Hauptplatte des Stücks fehlt oder zählt nicht – das Teil steht für sich']])
})

test('the mark is an id in the file; anything else is dropped and reported', () => {
  const raw = regal(true)
  const p = validateProject(structuredClone(raw))
  assert.equal(p.assemblies[0].boards[3].pieceOf, 'wl-steht')
  assert.deepEqual(describeLoadChanges(raw, p).filter((c) => c.field === 'pieceOf'), [])
  const bad = structuredClone(raw)
  bad.assemblies[0].boards[3].pieceOf = 7
  const loaded = validateProject(structuredClone(bad))
  assert.equal(loaded.assemblies[0].boards[3].pieceOf, undefined)
  assert.deepEqual(describeLoadChanges(bad, loaded).filter((c) => c.field === 'pieceOf').map((c) => [c.kind, c.before]), [['removed', 7]])
})

// Where the piece's derived joints meet the rule that a fastener without a size is none (decision 0197): the joint of
// a piece is glued and has no fastener at all, so that rule must leave it alone; and a screw joint drawn between the
// same two plates whose screw has no length holds nothing, but must not take the piece apart.
test('a piece holds without any fastener, also beside a drawn joint whose screw has no length', () => {
  const run = (p) => { const { boards, options } = staticInputs(p); sim.clearStaticCache(); return { sim: sim.simulateStatics(boards, { payloadKg: 20, ...options }), joints: options.joints } }
  const one = run(regal(true))
  // what the statics is handed: the two drawn screw joints and the two derived ones, glued, without a fastener
  assert.deepEqual(one.joints.filter((j) => j.id.startsWith('piece:')).map((j) => [j.type, j.fasteners]), [['glued', []], ['glued', []]])
  assert.ok(one.joints.every((j) => j.id.startsWith('piece:') || j.fasteners.every(sim.fastenerHolds)))
  for (const id of ['wl-liegt', 'wr-liegt', 'boden']) assert.notEqual(one.sim.results.get(id).status, 'unsupported', id)
  // a screw of no length between the two legs of the left angle: the screw is none, the piece is still one
  const drawn = regal(true)
  drawn.assemblies[0].joints.push({ id: 'ohne-laenge', type: 'screw', boardA: 'wl-liegt', boardB: 'wl-steht', position: { x: 0, y: 0, z: 0 },
    fasteners: [{ id: 's0', type: 'wood_screw', diameter: 4, length: 0, quantity: 2, headType: 'pan', material: 'steel' }] })
  assert.equal(sim.fastenerHolds(drawn.assemblies[0].joints.at(-1).fasteners[0]), false)
  const both = run(drawn)
  for (const id of ['wl-liegt', 'wl-steht', 'wr-liegt', 'boden']) assert.notEqual(both.sim.results.get(id).status, 'unsupported', id)
  assert.equal(both.sim.pathBroken, 0)
  assert.ok(Math.abs(both.sim.balance.inN - both.sim.balance.floorN) < 0.01 * both.sim.balance.inN, 'every newton reaches the floor')
  // without the mark, the same screw of no length carries nothing: the lying leg only touches the standing one
  const loose = regal(false)
  loose.assemblies[0].joints.push(drawn.assemblies[0].joints.at(-1))
  assert.equal(run(loose).sim.results.get('wl-liegt').status, 'unsupported')
})
