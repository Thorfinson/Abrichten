// The room's one colour and what of it the assembly workspace draws at a step (decision 0289). Invented parts.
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

const { CANVAS } = await import('../../src/renderer/src/components/canvasTheme.ts')
const { STATE_COLORS, UI_STATES } = await import('../../src/renderer/src/utils/stateColors.ts')
const { roomAtStep } = await import('../../src/renderer/src/utils/roomAtStep.ts')
const css = await readFile(new URL('../../src/renderer/src/index.css', import.meta.url), 'utf8')

test('the room has one colour: the token and the 3D colour agree, and it is no state and not a workspace hue (0289)', () => {
  const m = css.match(/--color-room:\s*(#[0-9a-f]{6})/i)
  assert.ok(m, 'index.css has --color-room')
  assert.equal(m[1].toLowerCase(), CANVAS.room)
  for (const s of UI_STATES) for (const k of ['screen', 'soft', 'print']) assert.notEqual(STATE_COLORS[s][k], CANVAS.room, `${s} ${k}`)
  const ws = [...css.matchAll(/--color-ws-[a-z-]+:\s*(#[0-9a-f]{6})/gi)].map((x) => x[1].toLowerCase())
  assert.ok(ws.length >= 2)
  assert.ok(!ws.includes(CANVAS.room))
  // desaturated: the channels lie close together
  const [r, g, b] = [1, 3, 5].map((k) => parseInt(CANVAS.room.slice(k, k + 2), 16))
  assert.ok(Math.max(r, g, b) - Math.min(r, g, b) < 60, 'a muted tone')
})

test('the assembly workspace draws of the room only the walls the shown step fixes to by name (0289)', () => {
  const boards = [
    { id: 'seite', wallFixings: [{ id: 'f1', kind: 'anchor', quantity: 2, wallId: 'wand-hinten' }] },
    { id: 'boden', wallFixings: [{ id: 'f2', kind: 'antiTip', quantity: 1 }] },   // the wall behind, not named
    { id: 'deckel' }
  ]
  assert.deepEqual([...roomAtStep(boards, ['seite', 'deckel'])], ['wand-hinten'])
  assert.deepEqual([...roomAtStep(boards, ['boden'])], [], 'a fixing that names no wall cannot say which: hidden')
  assert.deepEqual([...roomAtStep(boards, [])], [])
})
