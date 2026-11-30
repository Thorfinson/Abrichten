// Guard: one meaning per colour (decision 0298). Amber is only the warning: the accent (the craft's own, a desaturated
// wood tone) and the assembly workspace (pink) have hues of their own, and neither they nor the manufacturing cyan, the
// action blue or the measuring tools take a state's colour. The canvas mirrors the tokens it needs for three.js.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { srcPath } from './src-paths.mjs'

const { STATE_COLORS } = await import('../../src/renderer/src/utils/stateColors.ts')
const { CANVAS } = await import('../../src/renderer/src/components/canvasTheme.ts')
const css = await readFile(srcPath('../../src/renderer/src/index.css', import.meta.url), 'utf8')
const token = (name) => css.match(new RegExp(`--color-${name}:[ ]*(#[0-9a-f]{6})`, 'i'))[1].toLowerCase()
const STATE_HEXES = new Map(Object.entries(STATE_COLORS).flatMap(([s, c]) => ['screen', 'soft', 'print'].map((k) => [c[k].toLowerCase(), `${s} ${k}`])))

const hue = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  if (d === 0) return null
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return (h * 60 + 360) % 360
}
const apart = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d) }

test('amber is only the warning: the accent and the assembly workspace have hues of their own', () => {
  const warning = STATE_COLORS.warning.screen.toLowerCase()
  for (const name of ['accent', 'accent-dim', 'accent-text', 'ws-assembly', 'ws-assembly-dim', 'ws-assembly-text', 'ws-manufacturing', 'action']) {
    assert.ok(!STATE_HEXES.has(token(name)), `--color-${name} ${token(name)} is the colour of ${STATE_HEXES.get(token(name))}`)
  }
  assert.notEqual(token('accent'), warning)
  assert.notEqual(token('ws-assembly'), warning)
  // the assembly's hue stands apart from every state's and from the other workspaces'
  for (const [s, c] of Object.entries(STATE_COLORS)) {
    const h = hue(c.screen)
    if (h !== null && !['ok', 'notChecked'].includes(s)) assert.ok(apart(hue(token('ws-assembly')), h) >= 25, `ws-assembly is near ${s}`)
  }
  assert.ok(apart(hue(token('ws-assembly')), hue(token('ws-manufacturing'))) >= 60)
  assert.ok(apart(hue(token('ws-assembly')), hue(token('action'))) >= 60)
  // the accent is a muted tone, so it never reads as the bright warning
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(token('accent').slice(i, i + 2), 16))
  assert.ok((Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(r, g, b) < 0.45, 'the accent is desaturated')
})

test('the canvas mirrors the accent and the assembly hue, and the measuring tools take no state\'s colour', () => {
  assert.equal(CANVAS.accent.toLowerCase(), token('accent'))
  assert.equal(CANVAS.wsAssembly.toLowerCase(), token('ws-assembly'))
  for (const k of ['measureDistance', 'measureAngle', 'measureArea']) {
    assert.ok(!STATE_HEXES.has(CANVAS[k].toLowerCase()), `${k} ${CANVAS[k]} is the colour of ${STATE_HEXES.get(CANVAS[k].toLowerCase())}`)
  }
})

test('the current step is marked in the assembly\'s hue, a switch that is on in the action blue', async () => {
  const read = (rel) => readFile(srcPath(`../../src/renderer/src/${rel}`, import.meta.url), 'utf8')
  assert.match(await read('components/views3d/Board3D.tsx'), /highlight \? CANVAS\.wsAssembly/)
  assert.match(await read('components/layout/Switch.tsx'), /tone = 'action'/)
  for (const rel of ['components/views3d/Board3D.tsx', 'components/overlays/SnapIndicator3D.tsx', 'components/views3d/Machining3D.tsx']) {
    assert.doesNotMatch(await read(rel), /#f59e0b/i, `${rel} draws in the warning amber`)
  }
})
