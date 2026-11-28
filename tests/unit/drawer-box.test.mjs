// The drawer box from the runner's rules (spec 04). Before, the box was fixed (16 mm walls, the bottom flush,
// as deep as a chosen slide length) and the calculator took the width from a table of its own (12.5 mm per side
// for every "Blum TANDEM / Legrabox" box, a value that no maker's table for that runner gives). Now the runner's
// rules decide (utils/drawerBox planDrawerBox): deduction per side, nominal length less its deduction, raised
// bottom, side thickness, push-to-open gap; what the runner does not give is named, never filled in, and a box
// that does not fit is reported. Invented runner "Musterschiene", invented numbers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import { srcPath } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const box = await import('../../src/renderer/src/utils/drawerBox.ts')
const geometry = await import('../../src/renderer/src/utils/geometry.ts')
const { detectCollisions3D } = await import('../../src/renderer/src/utils/collision.ts')
const { hardwareItems } = await import('../../src/renderer/src/data/hardware.ts')

const runner = { nominalLengthMm: 500, drawerBox: { sideDeductionMm: 5, lengthDeductionMm: 10, heightDeductionMm: 40, bottomRaiseMm: 13, sideThicknessMm: 15 } }
const opening = { width: 500, height: 150, depth: 520 }
const asBoards = (parts) => parts.map((p) => ({ id: p.key, name: p.key, width: p.width, height: p.height, depth: p.depth,
  position: p.position, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff' }))

test('one drawer box without and with a runner: different sizes', () => {
  const plain = box.planDrawerBox(opening, 120)
  assert.deepEqual({ w: plain.width, h: plain.height, l: plain.length, wall: plain.wallMm, raise: plain.bottomRaiseMm }, { w: 500, h: 120, l: 520, wall: 16, raise: 0 })
  assert.equal(plain.fits, true)
  assert.deepEqual(plain.notGiven, [], 'without a runner nothing is asked of it')

  const ruled = box.planDrawerBox(opening, null, runner)
  assert.deepEqual({ w: ruled.width, h: ruled.height, l: ruled.length, wall: ruled.wallMm, raise: ruled.bottomRaiseMm }, { w: 490, h: 110, l: 490, wall: 15, raise: 13 })
  assert.equal(ruled.fits, true)
  assert.deepEqual(ruled.issues, [])

  const a = box.plannedBoxParts(plain, { x: 0, y: 0, z: 0 }), b = box.plannedBoxParts(ruled, { x: 0, y: 0, z: 0 })
  assert.notDeepEqual(a, b)
  const side = b.find((p) => p.key === 'sideLeft'), bottom = b.find((p) => p.key === 'bottom')
  assert.equal(side.width, 15, 'sides as thick as the runner asks')
  assert.equal(bottom.position.y, 13, 'the bottom raised as the runner asks')
  assert.equal(bottom.width, 490 - 30)
  assert.deepEqual(detectCollisions3D(asBoards(b)), [], 'the parts touch but do not overlap')
})

test('a box that does not fit is reported, with the limit', () => {
  const shallow = box.planDrawerBox({ ...opening, depth: 480 }, null, runner)
  assert.equal(shallow.fits, false)
  assert.deepEqual(shallow.issues, [{ kind: 'tooLong', length: 490, max: 480 }])
  const tall = box.planDrawerBox(opening, 130, runner)
  assert.deepEqual(tall.issues, [{ kind: 'tooHigh', height: 130, max: 110 }])
  const push = box.planDrawerBox({ ...opening, depth: 492 }, null, { ...runner, drawerBox: { ...runner.drawerBox, pushGapMm: 3 } })
  assert.deepEqual(push.issues, [{ kind: 'tooLong', length: 490, max: 489 }], 'the push-to-open gap behind the front counts')
  const narrow = box.planDrawerBox({ ...opening, width: 40 }, null, runner)
  assert.deepEqual(narrow.issues, [{ kind: 'tooNarrow', width: 30, min: 31 }])
  const low = box.planDrawerBox(opening, 25, runner)
  assert.deepEqual(low.issues, [{ kind: 'tooLow', height: 25, min: 30 }])
  assert.equal(box.plannedBoxParts(low, { x: 0, y: 0, z: 0 }), null, 'a box that does not fit is not built')
})

test('a runner without rules gives no box, and every rule it leaves out is named', () => {
  const catalogue = hardwareItems.find((h) => h.category === 'slides')
  const p = box.planDrawerBox(opening, 120, catalogue)
  assert.equal(p.width, undefined, 'no width without a deduction per side, never a stand-in')
  assert.deepEqual(p.issues, [{ kind: 'noWidthRule' }])
  assert.equal(p.length, catalogue.nominalLengthMm, 'its nominal length is known')
  assert.deepEqual(p.notGiven.sort(), ['bottomRaise', 'heightDeduction', 'lengthDeduction', 'sideThickness'])
  assert.equal(p.fits, false)
  const noHeight = box.planDrawerBox(opening, null, { nominalLengthMm: 500, drawerBox: { sideDeductionMm: 5 } })
  assert.deepEqual(noHeight.issues, [{ kind: 'noHeight' }])
  const noDepth = box.planDrawerBox({ width: 500, height: 150 }, 100, runner)
  assert.ok(noDepth.notGiven.includes('depth'), 'the length is not checked without a depth, and that is said')
  assert.equal(noDepth.fits, true)
  assert.deepEqual(box.planDrawerBox({ width: 500, height: 150 }, 100).issues, [{ kind: 'noLength' }])
})

test('one builder: geometry re-exports the drawer box of utils/drawerBox, and the old call builds the old box', () => {
  assert.equal(geometry.drawerBoxParts, box.drawerBoxParts)
  const old = geometry.drawerBoxParts(475, 128, 500, { x: 0, y: 0, z: 0 })
  assert.deepEqual(old.map((p) => [p.key, p.width, p.height, p.depth, p.position.y]), [
    ['sideLeft', 16, 128, 500, 0], ['sideRight', 16, 128, 500, 0], ['front', 443, 128, 16, 0], ['back', 443, 128, 16, 0], ['bottom', 443, 16, 468, 0]
  ])
})

test('guard: the calculator takes the box from planDrawerBox and keeps no table of its own', async () => {
  const text = await readFile(srcPath('../../src/renderer/src/components/panels/DrawerCalcPanel.tsx', import.meta.url), 'utf8')
  assert.match(text, /planDrawerBox\(/)
  assert.match(text, /plannedBoxParts\(/)
  assert.doesNotMatch(text, /sideClearancePerSide|SLIDE_SYSTEMS|heightOptions/)
})
