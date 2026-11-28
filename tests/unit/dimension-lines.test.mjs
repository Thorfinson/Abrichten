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
