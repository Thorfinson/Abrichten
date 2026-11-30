// The parts column is a tree for the keyboard (utils/treeKeys, decision 0297): the WAI-ARIA tree keys — up and down,
// Home and End, right opens or moves in, left closes or moves to the row's parent, Enter and Space choose; moving does
// not choose. The column's rows are tree items with one tab stop.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { srcPath } from './src-paths.mjs'

const { treeStep } = await import('../../src/renderer/src/utils/treeKeys.ts')

// a group open with two parts, a closed group, a leaf at the top
const rows = [{ level: 1, expanded: true }, { level: 2 }, { level: 2 }, { level: 1, expanded: false }, { level: 1 }]

test('up and down, Home and End move; moving does not choose', () => {
  assert.deepEqual(treeStep(rows, 0, 'ArrowDown'), { focus: 1 })
  assert.deepEqual(treeStep(rows, 4, 'ArrowDown'), { focus: 4 })
  assert.deepEqual(treeStep(rows, 0, 'ArrowUp'), { focus: 0 })
  assert.deepEqual(treeStep(rows, 2, 'Home'), { focus: 0 })
  assert.deepEqual(treeStep(rows, 2, 'End'), { focus: 4 })
})

test('right opens a closed row or moves into an open one; left closes an open row or moves to the parent', () => {
  assert.deepEqual(treeStep(rows, 3, 'ArrowRight'), { toggle: true })
  assert.deepEqual(treeStep(rows, 0, 'ArrowRight'), { focus: 1 })
  assert.deepEqual(treeStep(rows, 1, 'ArrowRight'), {})
  assert.deepEqual(treeStep(rows, 0, 'ArrowLeft'), { toggle: true })
  assert.deepEqual(treeStep(rows, 2, 'ArrowLeft'), { focus: 0 })
  assert.deepEqual(treeStep(rows, 4, 'ArrowLeft'), {})
})

test('Enter and Space choose; other keys are not the tree\'s', () => {
  assert.deepEqual(treeStep(rows, 1, 'Enter'), { choose: true })
  assert.deepEqual(treeStep(rows, 1, ' '), { choose: true })
  assert.equal(treeStep(rows, 1, 'g'), null)
  assert.equal(treeStep(rows, 9, 'ArrowDown'), null)
})

test('the parts column is a tree of tree items with one tab stop and the tree keys', async () => {
  const src = await readFile(srcPath('../../src/renderer/src/components/layout/AssemblyDrawer.tsx', import.meta.url), 'utf8')
  assert.match(src, /role="tree"/)
  assert.ok((src.match(/role="treeitem"/g) ?? []).length >= 4, 'the group rows, the part rows and the grouped view\'s rows')
  assert.match(src, /aria-level=\{depth \+ 1\}/)
  assert.match(src, /aria-level=\{depth \+ 2\}/)
  assert.match(src, /treeStep\(/)
  assert.match(src, /r\.tabIndex = r === stop \? 0 : -1/, 'one tab stop')
  assert.match(src, /e\.stopPropagation\(\)/)
})
