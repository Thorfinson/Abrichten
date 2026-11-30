// Framing leaves room for what lies over the canvas (decision 0288): each overlay over a view takes the side where it
// costs the least of the view, at least a margin on every side, and each axis keeps half the view. Invented rectangles.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// the app imports siblings without extension (Vite style); let Node try "<spec>.ts"
registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})

const L = await import('../../src/renderer/src/components/layout/layoutRules.ts')

test('framing leaves each overlay free on the side where it costs the least of the view (0288)', () => {
  const view = { left: 0, top: 0, right: 1000, bottom: 600 }
  const strip = { left: 12, top: 12, right: 52, bottom: 154 }      // the tool strip, top left
  const hud = { left: 12, top: 556, right: 640, bottom: 588 }      // the HUD row, bottom left
  const card = { left: 744, top: 16, right: 984, bottom: 584 }     // the floating card, full height at the right
  const i = L.fitInsets(view, [strip, hud, card])
  assert.deepEqual(i, { left: 60, right: 264, top: 16, bottom: 52 })
  // nothing over the view: the margin on every side
  assert.deepEqual(L.fitInsets(view, []), { left: 16, right: 16, top: 16, bottom: 16 })
  // an overlay outside the view (another quadrant) takes nothing
  assert.deepEqual(L.fitInsets(view, [{ left: 1100, top: 0, right: 1300, bottom: 600 }]), { left: 16, right: 16, top: 16, bottom: 16 })
  // the folded legend over the bottom middle takes the bottom
  assert.equal(L.fitInsets(view, [{ left: 300, top: 500, right: 720, bottom: 590 }]).bottom, 108)
  // a tall, wide one too, but every axis keeps half the view: the two insets shrink in proportion
  const j = L.fitInsets(view, [{ left: 100, top: 200, right: 900, bottom: 590 }])
  assert.ok(Math.abs(j.top + j.bottom - 300) < 1e-9, JSON.stringify(j))
  assert.ok(Math.abs(j.bottom / j.top - 408 / 16) < 1e-9)
})
