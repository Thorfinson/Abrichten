// The layers of a build-up (decisions 0306, 0307): a stone top on a bed, on cork, on a fibre cement board screwed to
// battens. A part that lies on the parts below over its whole face is pressed, not bent; a layer of a layer bends with the
// board that spans; and a board under layers is held along its supports, not only where a coarse grid puts a line.
// Invented data: a worktop "Musterküche" of 1300 × 600 mm on a frame of battens, with a cooktop cut-out.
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
const { bearingText, notCheckedText, translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const { coveredArea } = await import('../../src/renderer/src/services/static-layers.ts')
const { readFileSync } = await import('node:fs')
const en = translateFrom(JSON.parse(readFileSync(new URL('../../src/renderer/src/i18n/en.json', import.meta.url), 'utf8')))

const board = (id, x0, x1, y0, y1, z0, z1, extra = {}) => ({ id, name: id, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
  position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', ...extra })
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 100, quantity: 6, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, type = 'screw') => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: type === 'screw' ? SCREWS : [] })
/** Invented materials (the catalogue has neither): a fibre cement board and a pressed cork */
const FIBRE = { id: 'faserzement', name: 'Faserzement', nameEn: 'Fibre cement', category: 'panel', density: 1000, eModul: 4000, bendingStrength: 6, color: '#999', grain: false, defaultThickness: [12] }
const CORK = { id: 'kork', name: 'Kork', nameEn: 'Cork', category: 'panel', density: 200, eModul: 20, bendingStrength: 1, compressiveStrength: 0.5, defaultThickness: [3], color: '#b98' }
const SUB = { role: 'substructure' }
const run = (boards, joints, payloadKg = 25) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg, joints, customMaterials: [FIBRE, CORK] }) }

/** The worktop: battens on edge on posts, a 12 mm fibre cement board with a cut-out screwed to them, cork and slate on beds */
function worktop() {
  const Y = 800, B = Y + 56, F = B + 12, C = F + 3, T = C + 30
  const boards = [
    ...[[0, 0], [0, 564], [1264, 0], [1264, 564], [622, 0], [622, 564]].map(([x, z], k) => board(`post${k}`, x, x + 36, 0, Y, z, z + 36, { grainDirection: 'height', ...SUB })),
    board('wall', 0, 1300, Y, B, 0, 36, { grainDirection: 'width', ...SUB }),
    board('front', 0, 1300, Y, B, 564, 600, { grainDirection: 'width', ...SUB }),
    board('crossA', 622, 658, Y, B, 36, 564, { grainDirection: 'depth', ...SUB }),
    board('crossB', 1264, 1300, Y, B, 36, 564, { grainDirection: 'depth', ...SUB }),
    board('board', 0, 1300, B, F, 0, 600, { materialId: 'faserzement', role: 'worktop', cutouts: [{ id: 'hob', x: 660, z: 48, width: 560, depth: 480 }] }),
    board('corkA', 30, 630, F, F + 3, 30, 570, { materialId: 'kork', role: 'worktop' }),
    board('corkB', 1230, 1290, F, F + 3, 30, 570, { materialId: 'kork', role: 'worktop' }),
    board('stoneA', 0, 660, C, T, 0, 600, { materialId: 'schiefer', role: 'worktop' }),
    board('stoneBack', 660, 1220, C, T, 0, 46, { materialId: 'schiefer', role: 'worktop' }),
    board('stoneFront', 660, 1220, C, T, 530, 600, { materialId: 'schiefer', role: 'worktop' }),
    board('stoneC', 1220, 1300, C, T, 0, 600, { materialId: 'schiefer', role: 'worktop' })
  ]
  const joints = [
    ...['post0', 'post2', 'post4'].map((p) => joint('wall', p)), ...['post1', 'post3', 'post5'].map((p) => joint('front', p)),
    joint('crossA', 'wall'), joint('crossA', 'front'), joint('crossB', 'wall'), joint('crossB', 'front'),
    ...['wall', 'front', 'crossA', 'crossB'].map((b) => joint('board', b)),
    joint('corkA', 'board', 'bed'), joint('corkB', 'board', 'bed'),
    ...['stoneA', 'stoneBack', 'stoneFront', 'stoneC'].flatMap((s) => [joint(s, 'board', 'bed'), joint(s, 'corkA', 'bed'), joint(s, 'corkB', 'bed')])
  ]
  return { boards, joints }
}

test('a fibre cement board with a cut-out under slate, screwed to battens, is held along its battens: no peak at the corner', () => {
  // before (decision 0307): 330 % at the corner of the cut-out, with no sag: the coarse grid held the strips beside the
  // cut-out at their ends only, and the stone pieces bridged the battens under them
  const { boards, joints } = worktop()
  const s = run(boards, joints)
  const b = s.results.get('board')
  assert.equal(b.status, 'ok', `${Math.round(b.uMax * 100)} % at ${JSON.stringify(b.maxAt)}`)
  // its highest value is where the two slate pieces meet over the cut-out's corner, 2 mm beside the cross batten: the board
  // carries the stone's moment across that joint (decision 0120). Since the board bears on the batten's middle (decision
  // 0398), the joint lies 14 mm from where it bears, not 2 mm: 38 %, it was under 30 %
  assert.ok(b.uMax < 0.4, `${b.uMax}`)
  // the battens under the cut-out's strips carry them
  for (const id of ['wall', 'front', 'crossA', 'crossB']) assert.ok(s.results.get(id).totalLoadN > 50, id)
})

test('cork in a bed on the board, under the stone, is pressed: its pressure against its compressive strength', () => {
  const { boards, joints } = worktop()
  const cork = run(boards, joints).results.get('corkA')
  assert.equal(cork.status, 'ok')
  assert.deepEqual(cork.bearing.on, ['board'])
  assert.ok(cork.bearing.pressure > 0.0005 && cork.bearing.pressure < 0.02, `${cork.bearing.pressure} N/mm²`)
  // its compressive strength under a permanent load: 0.5 N/mm² × k_mod
  assert.ok(cork.bearing.strength > 0 && cork.bearing.strength < 0.5)
  // it is also a layer of the board and bends with it: its rating is the worse of the two
  assert.ok(cork.uMax >= cork.bearing.pressure / cork.bearing.strength - 1e-9)
  assert.match(bearingText(cork, en, (id) => id), /lies on board over its whole face: pressed, not bent/)
})

test('a part on the parts below over only part of its face is a plate as before', () => {
  // a shelf on two battens: it spans between them, no bearing
  const boards = [board('battenL', 0, 40, 0, 60, 0, 400, { grainDirection: 'depth' }), board('battenR', 760, 800, 0, 60, 0, 400, { grainDirection: 'depth' }),
    board('shelf', 0, 800, 60, 79, 0, 400, { materialId: 'spanplatte' })]
  const shelf = run(boards, []).results.get('shelf')
  assert.equal(shelf.bearing, undefined)
  assert.ok(shelf.deflectionMm > 0.1 && shelf.spanMm > 700)
})

test('the pressure of a block on a board that lies on a sheet over its whole face is its weight over the area it rests on', () => {
  // a 100 kg block on 100 × 100 mm of a 19 mm chipboard lying on a 40 mm sheet on the floor; chipboard has no compressive
  // strength in the catalogue: not checked, the pressure said
  const boards = [board('base', 0, 600, 0, 40, 0, 400, { materialId: 'spanplatte' }), board('top', 0, 600, 40, 59, 0, 400, { materialId: 'spanplatte' }),
    board('block', 250, 350, 59, 159, 150, 250, { materialId: 'granit', weightKg: 100 })]
  const top = run(boards, [], 0).results.get('top')
  assert.equal(top.status, 'notChecked')
  assert.equal(top.notChecked.reason, 'bearing')
  const own = (600 * 400 * 19 * 1e-9 * 680 * 9.81) / (600 * 400)
  assert.ok(Math.abs(top.notChecked.pressure - (981 / 10000 + own)) < 0.005, `${top.notChecked.pressure} N/mm²`)
  assert.match(notCheckedText(top, en), /pressed, not bent; its material gives no compressive strength/)
})

test('the area covered, less the holes, is exact over the grid of the edges', () => {
  const within = { x0: 0, x1: 100, z0: 0, z1: 100 }
  assert.equal(coveredArea(within, [{ x0: 0, x1: 60, z0: 0, z1: 100 }, { x0: 40, x1: 100, z0: 0, z1: 50 }]), 6000 + 2000)
  assert.equal(coveredArea(within, [within], [{ x0: 10, x1: 20, z0: 10, z1: 20 }]), 9900)
  assert.equal(coveredArea(within, [{ x0: 200, x1: 300, z0: 0, z1: 100 }]), 0)
})

test('the stone limit goes down the build-up through what spans, to the posts, and stops there', () => {
  // the worktop above on a frame whose posts stand on two sills on blocks: the sills keep their own limit
  const { boards, joints } = worktop()
  const raised = boards.map((b) => (b.id.startsWith('post') ? { ...b, position: { ...b.position, y: 100 }, height: b.height - 100 } : b))
  const sills = [board('sillBack', 0, 1300, 60, 100, 0, 36, { grainDirection: 'width', ...SUB }), board('sillFront', 0, 1300, 60, 100, 564, 600, { grainDirection: 'width', ...SUB }),
    ...[0, 1250].flatMap((x, k) => [board(`blockB${k}`, x, x + 50, 0, 60, 0, 36, SUB), board(`blockF${k}`, x, x + 50, 0, 60, 564, 600, SUB)])]
  const s = run([...raised, ...sills], [...joints, ...[0, 2, 4].map((k) => joint(`post${k}`, 'sillBack')), ...[1, 3, 5].map((k) => joint(`post${k}`, 'sillFront'))])
  const limit = (id) => s.results.get(id).deflectionCase
  // the board under the stone, the battens it is screwed to, and the cross battens that rest on the long ones
  for (const id of ['board', 'wall', 'front', 'crossA', 'crossB']) assert.equal(limit(id), 'stone', id)
  assert.equal(s.results.get('wall').deflectionFrom, 'stone')
  // the posts stand: they carry the stone's limit, the sills under them keep the furniture limit
  assert.equal(limit('post0'), 'stone')
  for (const id of ['sillBack', 'sillFront']) assert.equal(limit(id), 'general', id)
})

test('a post on a batten on edge presses it across the grain over its foot and 30 mm on each side (EN 1995-1-1 6.1.5)', () => {
  // a plinth batten 56 high on three pads, a post 36 × 36 standing on it over the middle pad, 200 kg on the post: before,
  // the bearing was 1962 N over the post's 36 × 36 mm, at the compressive strength across the grain: critical, 100 %
  const pads = [0, 575, 1150].map((x, k) => board(`pad${k}`, x, x + 50, 0, 20, 0, 36, SUB))
  const batten = board('batten', 0, 1200, 20, 76, 0, 36, { grainDirection: 'width', ...SUB })
  const post = board('post', 582, 618, 76, 676, 0, 36, { grainDirection: 'height', ...SUB })
  const load = board('load', 582, 618, 676, 726, 0, 36, { materialId: 'granit', weightKg: 200 })
  const r = run([...pads, batten, post, load], [joint('post', 'batten')], 0).results.get('batten')
  assert.notEqual(r.status, 'critical', `${Math.round(r.uMax * 100)} % at ${JSON.stringify(r.maxAt)}`)
  // the bearing under the post: its load over (36 + 2 · 30) × 36 mm, against f_c,90 = 0.12 · 21 · k_mod
  const f = r.field, na = f.a.length, top = f.b.length - 1
  const under = f.a.map((x, i) => [x, f.u[top * na + i]]).filter(([x]) => x >= 582 && x <= 618).map(([, u]) => u)
  const own = 0.036 * 0.036 * 0.6 * 420 * 9.81 + 200 * 9.81
  assert.ok(Math.min(...under) >= own / (96 * 36) / (0.12 * 21 * 0.6) - 0.01, `${under} against ${own / (96 * 36) / (0.12 * 21 * 0.6)}`)
})
