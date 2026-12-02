// Spec 10 (bracing, joints and loads) and its rows in docs/known-defects.md, S40 to S50: each case as an invented model.
// A test marked todo states what is wanted and fails today; its comment says what the check does today. The tests
// without the mark are controls that hold today and must keep holding. Remove a mark when its row is fixed.
// Invented data: posts, rails, a "Regal", a stone top on boards.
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
globalThis.performance ??= { now: () => Date.now() }
const sim = await import('../../src/renderer/src/services/static-sim.ts')
const { unsupportedText, translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const { readFileSync } = await import('node:fs')
const en = translateFrom(JSON.parse(readFileSync(new URL('../../src/renderer/src/i18n/en.json', import.meta.url), 'utf8')))

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', ...extra })
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 100, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, type = 'screw') => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: type === 'screw' ? SCREWS : [] })
const run = (boards, joints = [], payloadKg = 0, extra = {}) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg, joints, ...extra }) }
const kgTo = (r, to) => r.reactions.filter((x) => x.to === to).reduce((s, x) => s + x.F, 0) / 9.81
const SUB = { role: 'substructure' }

// ── S40: racking is judged per piece ─────────────────────────────────────────────────────────────────────────────
// An L-shaped frame: a leg along x (two rows of four posts under two top rails, cross rails between the rows) and a leg
// along z joined to it at the corner.
function frameL() {
  const P = (id, x, z) => board(id, 40, 800, 40, [x, 0, z], { grainDirection: 'height', ...SUB })
  const posts = [P('a1', 0, 0), P('a2', 760, 0), P('a3', 1560, 0), P('a4', 2360, 0), P('b1', 0, 560), P('b2', 760, 560), P('b3', 1560, 560), P('b4', 2360, 560),
    P('c1', 2360, 1360), P('c2', 2360, 2160), P('d0', 1800, 560), P('d1', 1800, 1360), P('d2', 1800, 2160)]
  const railX = (id, x0, x1, z) => board(id, x1 - x0, 40, 40, [x0, 800, z], { grainDirection: 'width', ...SUB })
  const railZ = (id, z0, z1, x) => board(id, 40, 40, z1 - z0, [x, 800, z0], { grainDirection: 'depth', ...SUB })
  const rails = [railX('ra', 0, 2400, 0), railX('rb', 0, 2400, 560), railZ('rc', 600, 2200, 2360), railZ('rd', 600, 2200, 1800),
    railZ('x1', 40, 560, 0), railZ('x4', 40, 560, 2360), railX('xc', 1840, 2360, 2160)]
  const joints = [...['a1', 'a2', 'a3', 'a4'].map((p) => joint('ra', p)), ...['b1', 'b2', 'b3', 'b4', 'd0'].map((p) => joint('rb', p)),
    joint('rc', 'c1'), joint('rc', 'c2'), joint('rd', 'd1'), joint('rd', 'd2'), joint('rc', 'rb'), joint('rd', 'rb'),
    joint('x1', 'ra'), joint('x1', 'rb'), joint('x4', 'ra'), joint('x4', 'rb'), joint('xc', 'rc'), joint('xc', 'rd')]
  return { boards: [...posts, ...rails], joints }
}

test('S40 control: the L-shaped frame is one piece, and without any panel or diagonal no plane reads braced', () => {
  const { boards, joints } = frameL()
  const s = run(boards, joints)
  assert.equal(s.stability.pieces.length, 1)
  assert.deepEqual(s.stability.pieces[0].racking.map((r) => r.status), ['notChecked', 'notChecked'])
})

// Today: one diagonal in the end frame of the first leg (between a1 and b1) reads "side plane: braced by diag" for the
// whole L, 2.4 m along each leg: a diagonal needs no span (utils/stability racking), and the piece is everything joined.
test('S40: one diagonal in one end frame does not brace the whole L-shaped piece', { todo: 'open, S40 (spec 10): the indicator is per piece and vertical plane' }, () => {
  const { boards, joints } = frameL()
  // a bar between the posts a1 and b1, turned 45° about x: its box reaches from z 40 to z 560
  const L = 520 * Math.SQRT2 - 30
  const diag = board('diag', 40, 30, L, [0, 400 - 15, 300 - L / 2], { grainDirection: 'depth', ...SUB, rotation: { x: 45, y: 0, z: 0 } })
  const s = run([...boards, diag], [...joints, joint('diag', 'a1'), joint('diag', 'b1')])
  const side = s.stability.pieces[0].racking.find((r) => r.plane === 'side')
  assert.notEqual(side.status, 'braced', `the far leg has no brace at all, and the result says: braced by ${side.by}`)
})

// Today: sheets screwed between the posts all round the first leg (three in its back, four across) count for nothing:
// a panel must span half the piece's width and height in its plane (BRACE_SPAN), and none spans half of 2.4 m.
test('S40: sheets screwed between posts count as walls of their bay', { todo: 'open, S40 (spec 10): a panel must span half the whole piece' }, () => {
  const { boards, joints } = frameL()
  const W = (id, x) => board(id, 720, 700, 18, [x, 50, 11], { materialId: 'multiplex-birke', grainDirection: 'height' })
  const S = (id, x) => board(id, 18, 700, 520, [x, 50, 40], { materialId: 'multiplex-birke', grainDirection: 'height' })
  const walls = [W('w1', 40), W('w2', 800), W('w3', 1600), S('s1', 11), S('s2', 771), S('s3', 1571), S('s4', 2371)]
  const wj = [['w1', 'a1', 'a2'], ['w2', 'a2', 'a3'], ['w3', 'a3', 'a4'], ['s1', 'a1', 'b1'], ['s2', 'a2', 'b2'], ['s3', 'a3', 'b3'], ['s4', 'a4', 'b4']]
    .flatMap(([w, p, q]) => [joint(w, p), joint(w, q)])
  const s = run([...boards, ...walls], [...joints, ...wj])
  const named = s.stability.pieces[0].racking.flatMap((r) => r.by)
  assert.ok(named.includes('w1') && named.includes('s1'), `the screwed sheets are named as what braces their bays; named: ${named.join(', ') || 'none'}`)
})

// ── S41: a seat block screwed to the side of a post ─────────────────────────────────────────────────────────────
function seatBlock(railScrewedToBlock) {
  const boards = [
    board('post1', 60, 800, 60, [0, 0, 0], { grainDirection: 'height' }), board('post2', 60, 440, 60, [1000, 0, 0], { grainDirection: 'height' }),
    board('block', 60, 40, 60, [60, 400, 0], { grainDirection: 'width' }),
    board('rail', 1000, 40, 60, [60, 440, 0], { grainDirection: 'width', ...SUB, loadKg: 30 })
  ]
  return run(boards, [joint('block', 'post1'), joint('rail', 'post2'), ...(railScrewedToBlock ? [joint('rail', 'block')] : [])])
}

test('S41 control: a rail that only rests on a block screwed to a post is carried by the block, and the block by the post', () => {
  const s = seatBlock(false)
  const rail = s.results.get('rail')
  assert.equal(rail.cantilever, false)
  // between the middles of the block and of the far post, where a hand calculation takes the span (decision 0398; it was the
  // 880 mm between their inner faces)
  assert.ok(Math.abs(rail.spanMm - 940) < 1, `between the block and the far post: ${rail.spanMm}`)
  assert.ok(kgTo(rail, 'block') > 14 && kgTo(s.results.get('block'), 'post1') > 14)
})

// Before: with a screw from the rail into the block, the block was read as hung on the rail (its weight went up into the
// rail), the rail kept the far post as its only support and was a cantilever of 940 mm, critical. Now a part that rests on
// another and needs it is carried by it where that other has a way of its own to what stands (decision 0312); the block
// as a part carried in shear by its joint: tests/unit/sim-bracket.test.mjs (decision 0313).
test('S41: the block still carries the rail when the rail is screwed to it', () => {
  const s = seatBlock(true)
  const rail = s.results.get('rail')
  assert.equal(rail.cantilever, false, 'the rail has a support at each end')
  assert.ok(kgTo(rail, 'block') > 14, `the rail hands half its load to the block: ${kgTo(rail, 'block')} kg`)
  assert.ok(kgTo(s.results.get('block'), 'post1') > 14, 'and the block hands it to the post')
})

// ── S42: compression in the plane of a sheet ────────────────────────────────────────────────────────────────────
// Today: a standing MDF strip under a bottom is pressed in its plane and rated against its bending strength, the
// catalogue giving MDF no compressive strength (services/static-fe inPlane): "ok" with a number that has no source.
test('S42: a sheet pressed in its plane without a compressive strength is not checked, not rated by its bending strength', { todo: 'open, S42 (spec 10): the bending strength stands in' }, () => {
  const s = run([
    board('strip', 800, 100, 10, [0, 0, 500], { materialId: 'mdf', role: 'visible' }),
    board('legL', 40, 100, 40, [0, 0, 0], { grainDirection: 'height' }), board('legR', 40, 100, 40, [760, 0, 0], { grainDirection: 'height' }),
    board('bottom', 800, 18, 510, [0, 100, 0], { materialId: 'multiplex-birke', grainDirection: 'width', loadKg: 60 })
  ])
  assert.ok(kgTo(s.results.get('bottom'), 'strip') > 20, 'the strip carries')
  assert.equal(s.results.get('strip').status, 'notChecked')
})

// ── S43: layers on a bed ────────────────────────────────────────────────────────────────────────────────────────
const bedOn = (a, b) => joint(a, b, 'bed')
function stoneOnUnderlay(stones) {
  const boards = [
    board('railL', 40, 60, 600, [0, 0, 0], { grainDirection: 'depth', ...SUB }), board('railR', 40, 60, 600, [1160, 0, 0], { grainDirection: 'depth', ...SUB }),
    board('carrier', 1200, 24, 600, [0, 60, 0], { materialId: 'multiplex-birke', grainDirection: 'width', ...SUB }),
    board('underlay', 1200, 8, 600, [0, 84, 0], { materialId: 'hdf', ...SUB }),
    ...stones.map(([id, x0, x1]) => board(id, x1 - x0, 30, 600, [x0, 94, 0], { materialId: 'schiefer', role: 'worktop' }))
  ]
  return run(boards, [joint('underlay', 'carrier', 'glued'), ...stones.map(([id]) => bedOn(id, 'underlay'))], 20)
}

// Fixed (decision 0306): a slate top on a bed on a thin board glued to the board that spans read 0 % and no sag, the thin
// board was critical by the carrier's sag, and the carrier bent alone (4.3 mm). Now every layer's stiffness goes into the
// board that spans, which sags about 0.5 mm, and the slate and the thin board take their share of its curvature.
test('S43: a stone top, the thin board under it and the board that spans bend together, each with its share', () => {
  const s = stoneOnUnderlay([['stone', 0, 1200]])
  const stone = s.results.get('stone'), carrier = s.results.get('carrier')
  assert.ok(carrier.spanMm > 1000 && carrier.deflectionMm > 0.1, 'the carrier spans and sags')
  assert.ok(Math.abs(stone.deflectionMm - carrier.deflectionMm) < 0.01, 'the stone sags with the carrier')
  assert.ok(stone.deflectionMm > 0 && stone.uMax > 0, `the stone on it sags with it and takes its share: ${stone.deflectionMm} mm, ${stone.uMax}`)
})

// Today: 20 kg per shelf go on each piece: the same top in two pieces carries 40 kg.
test('S43: the payload goes by area: a top in two pieces carries what the same top in one piece carries', { todo: 'open, S43 (spec 10): the payload is per part' }, () => {
  const total = (s) => [...s.results.values()].reduce((a, r) => a + r.payloadKg, 0)
  assert.equal(total(stoneOnUnderlay([['stoneA', 0, 600], ['stoneB', 600, 1200]])), total(stoneOnUnderlay([['stone', 0, 1200]])))
})

// ── S44: a thin layer in a bed, fully supported ─────────────────────────────────────────────────────────────────
const CORK = { id: 'kork', name: 'Kork', nameEn: 'Cork', category: 'panel', density: 200, eModul: 20, bendingStrength: 1, defaultThickness: [3], color: '#b98' }
function corkUnderStone(reachMm, compressiveStrength) {
  const boards = [
    board('boardA', 500, 12, 500, [0, 0, 0], { materialId: 'mdf', ...SUB }), board('boardB', 500, 12, 500, [500, 0, 0], { materialId: 'mdf', ...SUB }),
    board('cork', 1000, 3, 500, [0, 12, 0], { materialId: 'kork', role: 'worktop' }),
    board('stoneA', 974, 30, 500, [0, 15, 0], { materialId: 'schiefer', role: 'worktop' }),
    board('block', 200, 15, 500, [1000, 0, 0], { materialId: 'mdf', ...SUB }),
    board('stoneB', 200 + reachMm, 30, 500, [1000 - reachMm, 15, 0], { materialId: 'schiefer', role: 'worktop' })
  ]
  const joints = [bedOn('cork', 'boardA'), bedOn('cork', 'boardB'), bedOn('stoneA', 'cork'), ...(reachMm ? [bedOn('stoneB', 'cork')] : [])]
  return run(boards, joints, 20, { customMaterials: [{ ...CORK, ...(compressiveStrength ? { compressiveStrength } : {}) }] }).results.get('cork')
}

// The cork lies on the two boards over its whole face: it is pressed, not bent (decision 0306). Without a compressive
// strength the pressure on it is not checked: not checked, never rated by its bending strength in its place.
test('S44 control: 3 mm of cork under a stone top, without a compressive strength, is not checked: its pressure is said', () => {
  for (const reach of [0, 26]) {
    const cork = corkUnderStone(reach)
    assert.equal(cork.status, 'notChecked')
    assert.equal(cork.notChecked.reason, 'bearing')
    assert.ok(cork.notChecked.pressure > 0 && cork.notChecked.pressure < 0.01, `${cork.notChecked.pressure} N/mm²`)
  }
})

// Fixed (decision 0306): a second stone resting 26 mm on the cork's end turned the cork critical, about 135 % at that
// corner, with a span and a sag of 0: the pressure of a few newtons read as bending stress of a 3 mm plate against its
// "bending strength". With a compressive strength the pressure is checked against it.
test('S44: a thin layer in a bed with a board under its whole face is pressed, not bent: no bending rating', () => {
  const cork = corkUnderStone(26, 0.5)
  assert.equal(cork.status, 'ok', `${Math.round(cork.uMax * 100)} % at a span of ${cork.spanMm} mm`)
  assert.ok(cork.uMax < 0.05 && cork.bearing.pressure > 0, `${cork.bearing.pressure} N/mm² of ${cork.bearing.strength}`)
})

// ── S45, S46: where the stone limit goes ────────────────────────────────────────────────────────────────────────
function battensUnder(top) {
  const posts = [0, 1160].flatMap((x, i) => [board(`p${i}a`, 40, 700, 40, [x, 0, 0], { grainDirection: 'height' }), board(`p${i}b`, 40, 700, 40, [x, 0, 460], { grainDirection: 'height' })])
  const battens = [board('battenF', 1200, 60, 40, [0, 700, 460], { grainDirection: 'width', ...SUB }), board('battenB', 1200, 60, 40, [0, 700, 0], { grainDirection: 'width', ...SUB })]
  const joints = [joint('battenF', 'p0b'), joint('battenF', 'p1b'), joint('battenB', 'p0a'), joint('battenB', 'p1a')]
  return run([...posts, ...battens, ...top.boards], [...joints, ...top.joints], top.payloadKg ?? 0)
}
const stoneOnSheet = () => ({
  boards: [board('sheet', 1200, 12, 500, [0, 760, 0], { materialId: 'multiplex-birke', grainDirection: 'depth', ...SUB }), board('stone', 1200, 30, 500, [0, 772, 0], { materialId: 'schiefer', role: 'worktop' })],
  joints: [joint('sheet', 'battenF'), joint('sheet', 'battenB'), joint('stone', 'sheet', 'glued')], payloadKg: 20
})

test('S45 control: the stone and the sheet it is glued to are held against span/720', () => {
  const s = battensUnder(stoneOnSheet())
  assert.deepEqual(['stone', 'sheet'].map((id) => s.results.get(id).deflectionCase), ['stone', 'stone'])
})

// Fixed (decision 0308): the two battens the sheet is screwed to span 1.12 m and are what bends; they kept span/300.
test('S45: the stone limit follows the load path down to the members that bend', () => {
  const s = battensUnder(stoneOnSheet())
  assert.deepEqual(['battenF', 'battenB'].map((id) => s.results.get(id).deflectionCase), ['stone', 'stone'])
})

// Fixed (decision 0308): a ceramic sink (an appliance of the material class stone) resting on two battens made them
// "carry stone".
test('S46: an appliance of ceramic does not pass the stone limit on to what it rests on', () => {
  const sink = { boards: [board('sink', 600, 200, 460, [300, 760, 20], { materialId: 'keramik', role: 'appliance', weightKg: 30 })], joints: [] }
  const s = battensUnder(sink)
  assert.deepEqual(['battenF', 'battenB'].map((id) => s.results.get(id).deflectionFrom), ['default', 'default'])
})

// ── S47: doubled members ────────────────────────────────────────────────────────────────────────────────────────
function battenPair(doubled) {
  const posts = [board('pL', 60, 400, 100, [0, 0, 0], { grainDirection: 'height' }), board('pR', 60, 400, 100, [1060, 0, 0], { grainDirection: 'height' })]
  const a = board('battenA', 1120, 56, 36, [0, 400, 0], { grainDirection: 'width', ...SUB })
  const b = board('battenB', 1120, 56, 36, [0, 400, 36], { grainDirection: 'width', ...SUB })
  const load = board('box', 200, 100, 36, [460, 456, 0], { materialId: 'granit', weightKg: 60 })
  const joints = [joint('battenA', 'pL'), joint('battenA', 'pR')]
  return doubled ? run([...posts, a, b, load], [...joints, joint('battenB', 'pL'), joint('battenB', 'pR'), joint('battenA', 'battenB', 'glued')]) : run([...posts, a, load], joints)
}

// Fixed (decision 0305): a second batten glued along the first is one section with it; before, it carried its own weight
// only and the first sagged as if it were alone. More cases in tests/unit/sim-sections.test.mjs.
test('S47: two battens glued along their length share the load that rests on one of them', () => {
  const alone = battenPair(false).results.get('battenA'), pair = battenPair(true)
  assert.ok(pair.results.get('battenA').deflectionMm < 0.75 * alone.deflectionMm, `${pair.results.get('battenA').deflectionMm} mm in the pair, ${alone.deflectionMm} mm alone`)
  assert.ok(pair.results.get('battenB').totalLoadN / 9.81 > 10, 'the second batten takes a share of the 60 kg')
})

// ── S48: a part turned at an angle ──────────────────────────────────────────────────────────────────────────────
// Today: a knee brace at 45° between a post and a rail is not checked (decision 0309: not rated from its bounding box,
// its load goes to the parts its real box touches); before, it was computed as its bounding box (240 × 240 mm), unsure
// "turned at an angle", hung on the post as a cantilever. The drilling list gives it no drillings ("turned"). Wanted:
// a tie or a strut between its two joints, rated.
test('S48: a bar at 45° between two joints is a tie or a strut, not the plate of its bounding box', { todo: 'open, S48 (spec 10): a turned part is its bounding box' }, () => {
  const L = 300, t = 40, half = (L + t) * Math.SQRT1_2 / 2
  const brace = board('brace', L, t, 40, [60 + half - L / 2, 740 - half - t / 2, 10], { grainDirection: 'width', ...SUB, rotation: { x: 0, y: 0, z: 45 } })
  const s = run([board('post', 60, 800, 60, [0, 0, 0], { grainDirection: 'height', ...SUB }), board('rail', 600, 60, 60, [60, 740, 0], { grainDirection: 'width', ...SUB }), brace],
    [joint('rail', 'post'), joint('brace', 'post'), joint('brace', 'rail')])
  assert.notEqual(s.results.get('brace').status, 'notChecked')
  assert.deepEqual((s.results.get('brace').unsure ?? []).map((u) => u.reason), [])
})

// ── S49: a post with nothing under it ───────────────────────────────────────────────────────────────────────────
function postOverSill(gapMm) {
  const boards = [
    board('sill', 1200, 40, 60, [0, 0, 0], { grainDirection: 'width', ...SUB }),
    board('postA', 60, 700 - gapMm, 60, [0, 40 + gapMm, 0], { grainDirection: 'height', ...SUB }), board('postB', 60, 700, 60, [1140, 40, 0], { grainDirection: 'height', ...SUB }),
    board('rail', 1080, 60, 40, [60, 600, 10], { grainDirection: 'width', ...SUB }),
    board('top', 1200, 30, 60, [0, 740, 0], { grainDirection: 'width', loadKg: 40 })
  ]
  return run(boards, [joint('postA', 'sill'), joint('postB', 'sill'), joint('rail', 'postA'), joint('rail', 'postB'), joint('top', 'postA'), joint('top', 'postB')])
}

test('S49 control: both posts stand on the sill and carry the top between them', () => {
  const s = postOverSill(0)
  assert.equal(s.results.get('postA').status, 'ok')
  assert.equal(s.results.get('top').cantilever, false)
  assert.ok(kgTo(s.results.get('top'), 'postA') > 15)
})

// Before: with 20 mm of air under one post its screw joint to the sill was "across air", and the post stayed "ok": it was
// read as hung on the rail and the top. Only the consequence showed, on the top, a cantilever from the other post.
test('S49: a post with air under it, whose foot joint connects nothing, is without support and says why (decision 0198)', () => {
  for (const gap of [3, 20]) {
    const s = postOverSill(gap)
    const post = s.results.get('postA')
    assert.deepEqual(post.air.map((a) => [a.kind, a.by, a.mm]), [['joint', 'sill', gap]])
    assert.deepEqual([post.status, post.unsupported], ['unsupported', 'footInAir'], `${gap} mm`)
    assert.equal(unsupportedText(post, en, (id) => id), 'no adequate support: postA stands on nothing: the joint at its foot goes across air, and only its other joints hold it')
    assert.equal(s.unsupported, 1)
    // the piece it belongs to is not "ok" against tipping either
    assert.ok(s.stability.pieces.some((p) => p.uncertain.some((u) => u.reason === 'unsupported' && u.ids.includes('postA'))))
    assert.equal(s.results.get('postB').status === 'unsupported', false, 'the post that stands is not touched')
  }
})

test('S49: a standing part that hangs on purpose, or whose foot is held, is left as it is', () => {
  // a panel screwed to two posts that ends 20 mm above the floor, with no joint to anything below: it hangs, by design
  const posts = [board('p1', 60, 800, 60, [0, 0, 0], { grainDirection: 'height' }), board('p2', 60, 800, 60, [540, 0, 0], { grainDirection: 'height' })]
  const panel = board('panel', 600, 700, 18, [0, 20, 60], { materialId: 'multiplex-birke', grainDirection: 'height' })
  assert.notEqual(run([...posts, panel], [joint('panel', 'p1'), joint('panel', 'p2')]).results.get('panel').status, 'unsupported')
  // the same panel with a joint across air to a strip under it is still held along its height by the posts, down to its foot
  const strip = board('strip', 600, 17, 18, [0, 0, 60], { grainDirection: 'width' })
  const held = run([...posts, panel, strip], [joint('panel', 'p1'), joint('panel', 'p2'), joint('panel', 'strip')]).results.get('panel')
  assert.deepEqual(held.air.map((a) => [a.kind, a.by]), [['joint', 'strip']])
  assert.notEqual(held.status, 'unsupported', 'its joints to the posts reach its lower end')
})

// ── S50: a runner on a carcass whose front does not face +z (spec 04) ───────────────────────────────────────────
// A carcass and a drawer as in sim-runners.test.mjs, drawn with their front toward +x (`front` on every part, as an
// assembly's front gives it): the drawer runs along x, between sides that stand across z.
function carcassTowardX() {
  const RUNNER = { id: 'auszug', name: 'Auszug 450', nameEn: 'Runner 450', category: 'slides', unitPrice: 20, bridgesMm: [12.5, 13], nominalLengthMm: 450, loadCapacityKg: 30 }
  const t = 19, W = 600, H = 720, D = 500, s = 16, y0 = 200, h = 150, a0 = 20, a1 = 470, gap = 12.7, c0 = t + gap, c1 = W - t - gap
  // along: the drawer's travel (x here), across: between the sides (z here)
  const b = (id, along0, along1, yy0, yy1, across0, across1, extra = {}) => ({ id, name: id, width: along1 - along0, height: yy1 - yy0, depth: across1 - across0,
    position: { x: along0, y: yy0, z: across0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff', front: '+x', ...extra })
  const DR = { role: 'drawer' }
  const carcass = [b('sideL', 0, D, 0, H, 0, t), b('sideR', 0, D, 0, H, W - t, W), b('base', 0, D, 0, t, t, W - t), b('top', 0, D, H - t, H, t, W - t)]
  const box = [b('boxL', a0, a1, y0, y0 + h, c0, c0 + s, DR), b('boxR', a0, a1, y0, y0 + h, c1 - s, c1, DR), b('boxFront', a1 - s, a1, y0, y0 + h, c0 + s, c1 - s, DR), b('boxBack', a0, a0 + s, y0, y0 + h, c0 + s, c1 - s, DR),
    b('boxBottom', a0 + s, a1 - s, y0, y0 + 16, c0 + s, c1 - s, { ...DR, hardware: [{ hardwareId: 'auszug', quantity: 1 }] })]
  const joints = [joint('base', 'sideL'), joint('base', 'sideR'), joint('top', 'sideL'), joint('top', 'sideR'), ...['boxBottom', 'boxFront', 'boxBack'].flatMap((id) => [joint(id, 'boxL'), joint(id, 'boxR')])]
  const assemblyOf = Object.fromEntries([...carcass.map((x) => [x.id, 'carcass']), ...box.map((x) => [x.id, 'drawer'])])
  return run([...carcass, ...box], joints, 20, { customHardware: [RUNNER], assemblyOf })
}

// Fixed (decision 0302): the travel was the depth of the part with the runner (z), so the check looked for sides across
// x, found none ("no part stands beside the drawer"), and the box was without support. Now it follows the front.
test('S50: a runner travels the way its part\'s front faces: a drawer on a carcass toward +x is carried by its sides', () => {
  const s = carcassTowardX()
  const r = s.results.get('boxBottom').runner
  assert.deepEqual([r.state, r.axis], ['carried', 'x'])
  assert.equal(s.unsupported, 0)
})
