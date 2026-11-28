// Dimension lines carry the length they span (E13): on a part turned 90° the line across it is its
// thickness, not its unrotated width. Before, a 500 mm wide part turned 90° got an 18 mm line labelled 500.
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
const { board3DAABB } = await import('../../src/renderer/src/utils/collision.ts')
const { viewLengths } = await import('../../src/renderer/src/utils/dimensionLines.ts')

const shelf = (rotation) => ({ id: 'b', name: 'Boden', width: 500, height: 18, depth: 300, position: { x: 0, y: 0, z: 0 }, rotation, materialId: 'x', color: '#fff' })
const round = ({ h, v }) => ({ h: Math.round(h * 1000) / 1000, v: Math.round(v * 1000) / 1000 })

test('an unturned part: width and height in front, depth and height from the side, width and depth from above', () => {
  const box = board3DAABB(shelf({ x: 0, y: 0, z: 0 }))
  assert.deepEqual(viewLengths(box, 'front'), { h: 500, v: 18 })
  assert.deepEqual(viewLengths(box, 'side'), { h: 300, v: 18 })
  assert.deepEqual(viewLengths(box, 'top'), { h: 500, v: 300 })
  assert.deepEqual(viewLengths(box, '3d'), { h: 500, v: 18 })
})

test('a part turned 90° about z stands: 18 mm across, 500 mm high in the front view', () => {
  assert.deepEqual(round(viewLengths(board3DAABB(shelf({ x: 0, y: 0, z: 90 })), 'front')), { h: 18, v: 500 })
  assert.deepEqual(round(viewLengths(board3DAABB(shelf({ x: 0, y: 90, z: 0 })), 'top')), { h: 300, v: 500 })
})

test('the overlay labels each line with the length it spans, not with a board field', async () => {
  const src = await readFile(srcPath('../../src/renderer/src/components/overlays/DimensionOverlay.tsx', import.meta.url), 'utf8')
  assert.match(src, /viewLengths\(/)
  assert.doesNotMatch(src, /formatValue\(board\[/)
})

// The marquee finds a turned part where it lies (E27): it used to test the unrotated corner box, so a
// side panel turned 90° was found where it would lie unturned, and Del could remove a part not framed.
const { boardSpan } = await import('../../src/renderer/src/utils/collision.ts')
test('a part turned 90° spans its rotated box; the marquee reads that span', async () => {
  const turned = shelf({ x: 0, y: 0, z: 90 })   // 500 wide, turned to stand: 18 across, 500 high
  const [x0, x1] = boardSpan(turned, 'x')
  const [y0, y1] = boardSpan(turned, 'y')
  assert.ok(Math.abs(x1 - x0 - 18) < 1e-9 && Math.abs(y1 - y0 - 500) < 1e-9)
  assert.ok(Math.abs((x0 + x1) / 2 - 250) < 1e-9, 'turned about its centre')
  const src = await readFile(srcPath('../../src/renderer/src/components/tools/MarqueeSelect.tsx', import.meta.url), 'utf8')
  assert.match(src, /boardSpan\(board, wAxis\)/)
  assert.doesNotMatch(src, /board\.position\[wAxis\]/)
})

// The resize keys change the size that lies along the arrow's axis on screen, rotation included (E27,
// "arrow-key resize"): before, a part turned 90° grew its width when the up arrow was pressed in the
// front view, while its width was upright.
const { dimAlong, viewAxes } = await import('../../src/renderer/src/utils/dimensionLines.ts')
test('the resize keys find the size along the screen axis, also on a turned part', async () => {
  assert.deepEqual(dimAlong(shelf({ x: 0, y: 0, z: 0 }), 'x'), { dim: 'width', sign: 1 })
  assert.deepEqual(dimAlong(shelf({ x: 0, y: 0, z: 90 }), 'y'), { dim: 'width', sign: 1 })
  assert.deepEqual(dimAlong(shelf({ x: 0, y: 0, z: 90 }), 'x'), { dim: 'height', sign: -1 })
  assert.deepEqual(dimAlong(shelf({ x: 0, y: 0, z: 180 }), 'x'), { dim: 'width', sign: -1 })
  assert.deepEqual(viewAxes('side'), { h: 'z', v: 'y' })
  const src = await readFile(srcPath('../../src/renderer/src/hooks/useKeyboard.ts', import.meta.url), 'utf8')
  assert.match(src, /dimAlong\(b, axis\)/)
})
