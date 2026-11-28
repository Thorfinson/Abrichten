// Joint markers (E29): every joint type has its own colour, and the table names only types the app has.
// Before, eight of the eleven types drew the same grey, and the table had "domino", "pocket" and "mortise".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { srcPath } from './src-paths.mjs'

const { JOINT_COLORS } = await import('../../src/renderer/src/components/overlays/jointColors.ts')

test('one colour per joint type, each its own, none of them collision red', async () => {
  // the joint types as the type declares them
  const types = await readFile(srcPath('../../src/renderer/src/types/furniture.ts', import.meta.url), 'utf8')
  const declared = [...types.match(/export type JointType = ([^\n]+)/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1])
  assert.equal(declared.length, 13)   // with the statics' bed and loose lay-in
  assert.deepEqual(Object.keys(JOINT_COLORS).sort(), [...declared].sort())
  const colours = Object.values(JOINT_COLORS).map((c) => c.toLowerCase())
  assert.equal(new Set(colours).size, colours.length)
  assert.ok(!colours.includes('#ef4444'))
})

test('the markers and the legend read the one table', async () => {
  for (const f of ['components/overlays/JointMarkers3D.tsx', 'components/overlays/ContextHUD.tsx']) {
    const src = await readFile(srcPath(`../../src/renderer/src/${f}`, import.meta.url), 'utf8')
    assert.match(src, /from '\.\/jointColors'/, f)
  }
})
