// Parts that carry nothing but themselves (Board.carriesNothing, decision 0220, utils/carriesNothing).
// Before: any part whose top lay under another within reach was a support, so a plinth facing under the front edge of
// a bottom carried half of it in the statics, took payload and widened the standing ground against tipping.
// Known answers on an invented shelf unit "Musterregal" (two sides on the floor, a bottom screwed between them 100 mm
// up, an 8 mm plinth facing on the floor under the bottom's front edge):
//  - unmarked, the facing is a support of the bottom (the old reading, kept for old files), and the guess asks;
//  - marked, the bottom hands nothing to the facing, says that it lies on it, and is carried by the sides alone; the
//    facing still stands on the floor with its own weight; all the load reaches the floor;
//  - a bottom that lies only on the facing is unsupported, also when it is screwed to it: a facing is no carrier;
//  - a cover strip hung on a side by a joint is carried by that side: its own weight has a way down;
//  - a lying part marked so gets no payload; the facing is no standing ground against tipping;
//  - the mark is yes or no in the file; anything else is dropped and reported; "no" answers the guess.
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
const sim = await import('../../src/renderer/src/services/static-sim.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const { idleNotes, facingGuesses, idleNoteText, facingGuessText } = await import('../../src/renderer/src/utils/carriesNothing.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { collectFindings } = await import('../../src/renderer/src/utils/findings.ts')
const de = translateFrom(JSON.parse(readFileSync(new URL('../../src/renderer/src/i18n/de.json', import.meta.url), 'utf8')))

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff', ...extra })
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
const sides = () => [board('links', 18, 720, 300, [0, 0, 0], { grainDirection: 'height', role: 'carcass' }), board('rechts', 18, 720, 300, [582, 0, 0], { grainDirection: 'height', role: 'carcass' })]
const boden = (extra = {}) => board('boden', 564, 18, 300, [18, 100, 0], { grainDirection: 'width', role: 'carcass', ...extra })
// the facing: 8 mm, on the floor, its top under the bottom's front edge
const blende = (extra = {}) => board('blende', 564, 100, 8, [18, 0, 292], { role: 'plinth', ...extra })
const held = [joint('boden', 'links'), joint('boden', 'rechts')]
const run = (boards, joints = [], payloadKg = 20) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg, joints }) }
const handsTo = (r, to) => r.reactions.filter((x) => x.to === to).reduce((s, x) => s + x.F, 0)

test('unmarked, the facing is a support as before, and the guess asks whether it carries', () => {
  const boards = [...sides(), boden(), blende()]
  const s = run(boards, held)
  assert.ok(handsTo(s.results.get('boden'), 'blende') > 1, 'the bottom hands load to the facing')
  assert.equal(s.results.get('boden').onIdle, undefined)
  assert.deepEqual(facingGuesses(boards, s), [{ partId: 'blende', carries: ['boden'] }])
  assert.match(facingGuessText(facingGuesses(boards, s)[0], de, (id) => `Regal ${id}`), /^Regal blende sieht nach einer Blende aus, und die Statik lässt Regal boden darauf aufliegen: Trägt es wirklich\?/)
})

test('marked, the facing carries nothing: the bottom says it lies on it and is carried by the sides alone', () => {
  const boards = [...sides(), boden(), blende({ carriesNothing: true })]
  const s = run(boards, held)
  const b = s.results.get('boden')
  assert.equal(handsTo(b, 'blende'), 0)
  assert.deepEqual(b.onIdle.map((x) => x.by), ['blende'])
  assert.notEqual(b.status, 'unsupported')
  assert.ok(handsTo(b, 'links') > 1 && handsTo(b, 'rechts') > 1)
  // the facing stands on the floor with its own weight, and nothing else
  const f = s.results.get('blende')
  assert.ok(Math.abs(f.totalLoadN - f.ownKg * 9.81) < 1e-6)
  assert.ok(f.reactions.every((x) => x.to === null))
  // every newton reaches the floor
  assert.ok(Math.abs(s.balance.inN - s.balance.floorN) < 0.01 * s.balance.inN)
  assert.deepEqual(idleNotes(s), [{ partId: 'boden', on: ['blende'], carried: true }])
  assert.equal(idleNoteText(idleNotes(s)[0], de, (id) => `Regal ${id}`), 'Regal boden liegt auf Regal blende auf – das trägt nichts und zählt nicht als Auflager')
  assert.deepEqual(facingGuesses(boards, s), [], 'marked: nothing to guess')
})

test('a bottom that lies only on the facing is unsupported, also when it is screwed to it', () => {
  for (const joints of [[], [joint('boden', 'blende')]]) {
    const s = run([...sides(), boden(), blende({ carriesNothing: true })], joints)
    assert.equal(s.results.get('boden').status, 'unsupported', joints.length ? 'screwed to the facing' : 'lying on it')
    assert.deepEqual(idleNotes(s), [{ partId: 'boden', on: ['blende'], carried: false }])
    // no advice to hang the bottom on the facing
    assert.ok(!(s.results.get('boden').unproven ?? []).some((u) => u.by === 'blende' && u.kind === 'face'))
  }
  // unmarked and screwed, the facing carried it: the old reading
  assert.notEqual(run([...sides(), boden(), blende()], [joint('boden', 'blende')]).results.get('boden').status, 'unsupported')
})

test('a cover strip hung on a side by a joint is carried by that side: its own weight has its way down', () => {
  const strip = board('leiste', 8, 200, 300, [600, 300, 0], { role: 'visible', carriesNothing: true })
  const s = run([...sides(), strip], [joint('leiste', 'rechts')])
  const r = s.results.get('leiste')
  assert.notEqual(r.status, 'unsupported')
  assert.ok(handsTo(r, 'rechts') > 0)
  // without the joint nothing holds it, and the statics says so as for any part
  assert.equal(run([...sides(), strip]).results.get('leiste').status, 'unsupported')
})

test('no payload on a part that carries nothing; no standing ground against tipping', () => {
  const lying = (extra) => board('deckel', 564, 18, 300, [18, 0, 0], extra)
  assert.equal(run([lying({})]).results.get('deckel').payloadKg, 20)
  assert.equal(run([lying({ carriesNothing: true })]).results.get('deckel').payloadKg, 0)
  assert.equal(sim.takesPayload(lying({ carriesNothing: true }), undefined), false)
  // the facing stands 100 mm in front of the sides: unmarked it widens the footprint, marked it does not
  const front = (extra) => board('blende', 564, 100, 8, [18, 0, 400], { role: 'plinth', ...extra })
  const piece = (extra) => run([...sides(), boden({ depth: 408 }), front(extra)], [...held, joint('blende', 'boden')]).stability.pieces.find((p) => p.ids.includes('links'))
  assert.equal(piece({}).footprint.z1, 408)
  assert.equal(piece({ carriesNothing: true }).footprint.z1, 300)
  assert.ok(piece({ carriesNothing: true }).ids.includes('blende'), 'it still belongs to the piece, with its weight')
})

test('the mark is yes or no in the file; anything else is dropped and reported; "no" answers the guess', () => {
  const raw = (value) => ({
    id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: 'x', updatedAt: 'x',
    assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: held, boards: [...sides(), boden(), blende(value === undefined ? {} : { carriesNothing: value })] }]
  })
  for (const v of [true, false]) {
    const p = validateProject(structuredClone(raw(v)))
    assert.equal(p.assemblies[0].boards[3].carriesNothing, v)
    assert.deepEqual(describeLoadChanges(raw(v), p).filter((c) => c.field === 'carriesNothing'), [])
  }
  const bad = raw('ja')
  const loaded = validateProject(structuredClone(bad))
  assert.equal(loaded.assemblies[0].boards[3].carriesNothing, undefined)
  assert.deepEqual(describeLoadChanges(bad, loaded).filter((c) => c.field === 'carriesNothing').map((c) => [c.kind, c.before]), [['removed', 'ja']], 'the load report names the dropped mark')
  // "it carries" ends the question
  const says = [...sides(), boden(), blende({ carriesNothing: false })]
  assert.deepEqual(facingGuesses(says, run(says, held)), [])
  // a carrying panel of 18 mm is no facing by the guess, whatever its role
  const thick = [...sides(), boden(), board('blende', 564, 100, 18, [18, 0, 282], { role: 'plinth' })]
  assert.deepEqual(facingGuesses(thick, run(thick, held)), [])
})

test('the list of findings says both: what lies on a facing, and the guess', () => {
  const project = (extra) => validateProject({
    id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: 'x', updatedAt: 'x',
    assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: held, boards: [...sides(), boden(), blende(extra)] }]
  })
  const words = { t: de, lang: 'de', unit: 'mm', part: (id) => id }
  const list = (p) => { const b = p.assemblies[0].boards; return collectFindings(p, words, { statics: run(b, held) }).findings }
  const guess = list(project({})).filter((f) => f.key === 'statics:facing:blende')
  assert.deepEqual(guess.map((f) => [f.severity, f.partIds]), [['unknown', ['blende', 'boden']]])
  const marked = list(project({ carriesNothing: true }))
  assert.deepEqual(marked.filter((f) => f.key.startsWith('statics:onIdle')).map((f) => [f.severity, f.text]), [['info', 'boden liegt auf blende auf – das trägt nichts und zählt nicht als Auflager']])
  assert.equal(marked.filter((f) => f.key.startsWith('statics:facing')).length, 0)
})

test('0410: a part that carries nothing braces nothing: not the piece against racking, not a panel against buckling', () => {
  // four posts with a back of 5 mm HDF nailed to the two back posts: it braces the front plane; marked, it does not
  // (before: "braced by back" with the mark too)
  const post = (id, x, z) => board(id, 40, 800, 40, [x, 0, z], { materialId: 'fichte', grainDirection: 'height' })
  const nails = [{ id: 'n', type: 'nail', diameter: 1.6, length: 30, quantity: 8, headType: 'flat', material: 'steel' }]
  const frame = (mark) => {
    const back = board('back', 800, 780, 5, [0, 0, -5], { materialId: 'hdf', role: 'back', ...(mark ? { carriesNothing: true } : {}) })
    const boards = [post('pBL', 0, 0), post('pBR', 760, 0), post('pFL', 0, 460), post('pFR', 760, 460),
      board('rB', 720, 40, 40, [40, 760, 0], { materialId: 'fichte' }), board('rF', 720, 40, 40, [40, 760, 460], { materialId: 'fichte' }),
      board('top', 800, 18, 500, [0, 800, 0], { grainDirection: 'width' }), back]
    const joints = [joint('rB', 'pBL'), joint('rB', 'pBR'), joint('rF', 'pFL'), joint('rF', 'pFR'), joint('top', 'pBL'), joint('top', 'pBR'), joint('top', 'pFL'), joint('top', 'pFR'),
      { ...joint('back', 'pBL'), type: 'butt', fasteners: nails }, { ...joint('back', 'pBR'), type: 'butt', fasteners: nails }]
    return run(boards, joints)
  }
  const front = (s) => s.stability.pieces[0].racking.find((r) => r.plane === 'front')
  assert.deepEqual(front(frame(false)).by, ['back'])
  assert.deepEqual(front(frame(true)).by, [])
  assert.equal(front(frame(true)).status, 'notChecked')
  // a tall thin panel, its top held by the wall, with a batten across its face at mid height: the batten braces it against buckling; marked, not
  const panel = board('panel', 600, 2000, 6, [0, 0, 100], { materialId: 'mdf', loadKg: 15, wallFixings: [{ id: 'w', kind: 'antiTip', quantity: 1 }] })
  const batten = (mark) => board('batten', 600, 40, 20, [0, 980, 106], { materialId: 'fichte', ...(mark ? { carriesNothing: true } : {}) })
  const u = (mark) => run([panel, batten(mark)], [{ ...joint('panel', 'batten'), type: 'glued', fasteners: [] }]).results.get('panel').uMax
  assert.ok(u(true) > u(false), `${u(true)} marked, ${u(false)} not`)
})
