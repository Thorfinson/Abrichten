// What lies over and around the model (decisions 0284–0287): the HUD folded until the person unfolds it, the statics
// legend folded too; the docking rules of the right column and the properties card with a canvas of at least 560 px;
// which pane of the right column is in front; the named layers. Invented values only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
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
// nothing remembered yet: the defaults are what a first start shows
const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})

const L = await import('../../src/renderer/src/components/layout/layoutRules.ts')
const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')
const { HTML_Z_RANGE } = await import('../../src/renderer/src/components/canvasTheme.ts')
const css = await readFile(new URL('../../src/renderer/src/index.css', import.meta.url), 'utf8')

test('the HUD and the statics legend start folded; a choice the person made is kept (0284, 0285)', () => {
  const ui = () => useUIStore.getState()
  assert.equal(ui().hudCollapsed, true, 'the HUD starts folded to its row of lights')
  assert.equal(ui().staticLegendCollapsed, true, 'the legend starts folded to its head')
  ui().setHudCollapsed(false)
  assert.equal(mem.get('abrichten-hud-collapsed'), '0', 'unfolding is remembered')
  ui().setHudCollapsed(true)
  ui().setStaticLegendCollapsed(false)
  assert.equal(mem.get('abrichten-static-legend-collapsed'), '0')
})

test('the shortcut lines: folded unless unfolded or the project is empty; on a narrow canvas only while peeking', () => {
  const at = (o) => L.hudExpanded({ autoCompact: false, peek: false, collapsed: true, empty: false, emptyFolded: false, ...o })
  assert.equal(at({}), false, 'folded by default')
  assert.equal(at({ collapsed: false }), true, 'unfolded by the person')
  assert.equal(at({ empty: true }), true, 'an empty project shows how to start')
  assert.equal(at({ empty: true, emptyFolded: true }), false, 'until the person folds them there')
  assert.equal(at({ autoCompact: true, collapsed: false, empty: true }), false, 'quad or narrow: folded')
  assert.equal(at({ autoCompact: true, peek: true }), true, 'unless peeking')
})

test('the right column docks while the canvas keeps 560 px, else it lies over the canvas (0287)', () => {
  assert.equal(L.MIN_CANVAS_PX, 560)
  assert.equal(L.RIGHT_COLUMN_PX, 320, 'the findings column is 320 px, not 384')
  // the canvas' width without the column: 1280 window less the parts column (288) is 992; 992 − 320 = 672
  assert.equal(L.rightColumnMode(992), 'docked')
  assert.equal(L.rightColumnMode(L.MIN_CANVAS_PX + L.RIGHT_COLUMN_PX), 'docked')
  assert.equal(L.rightColumnMode(L.MIN_CANVAS_PX + L.RIGHT_COLUMN_PX - 1), 'overlay')
  // 1024 window less the parts column: 736 − 320 = 416 < 560
  assert.equal(L.rightColumnMode(736), 'overlay')
  // the assembly workspace at 1280: steps 256 and the step panel 320 leave 704; with the column 384
  assert.equal(L.rightColumnMode(704), 'overlay')
})

test('the properties card joins the open right column in a window under 1400 px, else it floats (0287)', () => {
  assert.equal(L.CARD_DOCK_BELOW_PX, 1400)
  assert.equal(L.cardDocks(1280, 'docked'), true)
  assert.equal(L.cardDocks(1399, 'docked'), true)
  assert.equal(L.cardDocks(1400, 'docked'), false, 'a wide window keeps it floating beside the column')
  assert.equal(L.cardDocks(1600, 'overlay'), true, 'a column over the canvas would cover the floating card')
  // with no column open it floats in every window: a selection never narrows the canvas under the pointer
  assert.equal(L.cardDocks(1024, 'closed'), false)
  assert.equal(L.cardDocks(1600, 'closed'), false)
})

test('the pane in front: what the person opens comes forward; a click on a finding keeps the findings in front', () => {
  const next = L.nextRightPane
  assert.equal(next([], ['findings'], null), 'findings')
  assert.equal(next(['findings'], ['card', 'findings'], 'findings', false), 'findings', 'a part chosen in the list: the list stays')
  assert.equal(next(['findings'], ['card', 'findings'], 'findings', true), 'card', 'a part chosen on the model: its card')
  assert.equal(next(['card', 'findings'], ['card', 'findings', 'chat'], 'card'), 'chat', 'the assistant opened comes forward')
  assert.equal(next(['card', 'findings', 'chat'], ['card', 'findings'], 'chat'), 'card', 'the next open pane takes the place of a closed one')
  assert.equal(next(['card', 'findings'], ['findings'], 'card'), 'findings', 'deselecting leaves the findings')
  assert.equal(next(['findings'], [], 'findings'), null)
})

test('the layers are named, in order, and the scene labels lie below the HUD (0286)', () => {
  const names = ['scene', 'hud', 'toast', 'drawer', 'modal', 'modal-top', 'palette', 'crash']
  const values = names.map((n) => {
    const m = css.match(new RegExp(`--z-index-${n}:\\s*(\\d+);`))
    assert.ok(m, `index.css names the layer ${n}`)
    return Number(m[1])
  })
  assert.deepEqual([...values].sort((a, b) => a - b), values, 'each layer above the one before')
  assert.equal(new Set(values).size, values.length)
  assert.ok(HTML_Z_RANGE[0] <= values[0], 'the scene labels stay in the scene layer')
})
