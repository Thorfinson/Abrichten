// Guards for the workshop output panels (cutting list, nesting, boring list, shop drawings, cost):
// rules that are read from the sources rather than run.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)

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
