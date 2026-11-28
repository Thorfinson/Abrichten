// Guards for the workshop output (cutting list, nesting, boring list, shop drawings, cost): rules read
// from the sources, and the pure functions behind the panels.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { registerHooks } from 'node:module'
import { srcPath, relative } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const { fastenerSummary } = await import('../../src/renderer/src/utils/usage.ts')

async function sources(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await sources(path))
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path)
  }
  return out
}

test('every switch in the panels menu switches something that is shown', async () => {
  // "Show borings" toggled a flag no component read; a switch must change what some view draws
  const hub = await readFile(join(ROOT, 'components/layout/PanelHub.tsx'), 'utf8')
  const selectors = Object.fromEntries([...hub.matchAll(/const (\w+)\s*=\s*useUIStore\(\(s\) => s\.(\w+)\)/g)].map((m) => [m[1], m[2]]))
  const switched = [...hub.matchAll(/switchOn:\s*(\w+)/g)].map((m) => selectors[m[1]])
  assert.ok(switched.length >= 2, `switches found: ${switched}`)
  const others = []
  for (const f of await sources(join(ROOT, 'components'))) {
    const rel = relative(ROOT, f)
    if (rel === 'components/layout/PanelHub.tsx' || rel === 'components/layout/CommandPalette.tsx') continue
    others.push(await readFile(f, 'utf8'))
  }
  for (const flag of switched) {
    assert.ok(others.some((text) => new RegExp(`\\b${flag}\\b`).test(text)), `the switch for "${flag}" changes nothing that is drawn`)
  }
})

test('the fastener summary keeps materials and heads apart, as they are bought', () => {
  const f = (type, diameter, length, quantity, headType, material) => ({ id: `${type}${diameter}${headType}${material}`, type, diameter, length, quantity, headType, material })
  const joints = [
    { fasteners: [f('wood_screw', 4, 40, 6, 'countersunk', 'steel'), f('wood_screw', 4, 40, 4, 'countersunk', 'stainless')] },
    { fasteners: [f('wood_screw', 4, 40, 2, 'pan', 'steel'), f('wood_screw', 4, 40, 3, 'countersunk', 'steel')] },
    // a wooden dowel has no head and no fastener material: its stored defaults do not split it
    { fasteners: [f('dowel_pin', 8, 35, 4, 'countersunk', 'steel'), f('dowel_pin', 8, 35, 2, 'pan', 'brass')] }
  ]
  // before, all four screw lines were one row "wood_screw 4 × 40: 15"
  assert.deepEqual(fastenerSummary(joints).map((r) => [r.type, r.headType, r.material, r.qty]), [
    ['dowel_pin', undefined, undefined, 6],
    ['wood_screw', 'countersunk', 'stainless', 4],
    ['wood_screw', 'countersunk', 'steel', 9],
    ['wood_screw', 'pan', 'steel', 2]
  ])
})
