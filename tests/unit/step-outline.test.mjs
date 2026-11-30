// Guards the outline of the finished piece in the step view (utils/stepOutline, decision 0327): the parts a step does
// not show yet — later steps and parts in no step — as edges only; every part's edges made once and all of them in one
// buffer in the order in which the parts go in, so a step only says from where on to draw. An empty step leaves the
// parts in no step to the view (decision 0186). The outline is the view's alone: nothing that prints or selects reads
// it. Invented parts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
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
const { boardEdges, buildStepOutline, outlineRange } = await import('../../src/renderer/src/utils/stepOutline.ts')

const board = (id, [w, h, d], [x, y, z], extra = {}) => ({
  id, name: `Musterteil ${id}`, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'fichte', color: '#eeddcc', ...extra
})
/** The smallest box around the ends of some edges */
const bounds = (edges) => {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < edges.length; i++) { min[i % 3] = Math.min(min[i % 3], edges[i]); max[i % 3] = Math.max(max[i % 3], edges[i]) }
  return [...min, ...max].map((v) => Math.round(v * 1000) / 1000)
}
/** A plain board: twelve edges, two ends each */
const BOX = 24

test('a part\'s edges stand where the part stands, turned as it is turned, and are made once', () => {
  const plain = board('a', [600, 18, 300], [100, 720, 50])
  const edges = boardEdges(plain)
  assert.equal(edges.length, BOX * 3)
  assert.deepEqual(bounds(edges), [100, 720, 50, 700, 738, 350])
  // the same part again: the same array, nothing built anew
  assert.equal(boardEdges(plain), edges)
  // turned a quarter about the vertical: its length and depth change places, round its middle
  const turned = board('b', [600, 18, 300], [100, 720, 50], { rotation: { x: 0, y: 90, z: 0 } })
  assert.deepEqual(bounds(boardEdges(turned)), [250, 720, -100, 550, 738, 500])
  // a cut-out has edges of its own
  const cut = board('c', [600, 18, 300], [0, 0, 0], { cutouts: [{ id: 'aus', x: 200, z: 100, width: 100, depth: 100 }] })
  assert.ok(boardEdges(cut).length > BOX * 3)
  assert.deepEqual(bounds(boardEdges(cut)), [0, 0, 0, 600, 18, 300])
})

const boards = [
  board('s1', [100, 50, 100], [0, 0, 0]),
  board('s2a', [100, 50, 100], [200, 0, 0]),
  board('s2b', [100, 50, 100], [400, 0, 0]),
  board('s3', [100, 50, 100], [600, 0, 0]),
  board('frei', [100, 50, 100], [800, 0, 0])
]
const steps = [
  { id: 'st-1', title: 'Musterschritt 1', boardIds: ['s1'] },
  { id: 'st-2', title: 'Musterschritt 2', boardIds: ['s2a', 's2b'] },
  { id: 'st-3', title: 'Musterschritt 3', boardIds: ['s3'] }
]

test('all edges lie in one buffer in the order in which the parts go in; a step draws what comes after it', () => {
  const outline = buildStepOutline(boards, steps)
  assert.equal(outline.positions.length, 5 * BOX * 3)
  assert.deepEqual(outline.starts, [0, BOX, 3 * BOX, 4 * BOX, 5 * BOX])
  // the order of the buffer is the order of the steps, whatever the order of the parts in the model
  const shuffled = buildStepOutline([boards[4], boards[3], boards[0], boards[2], boards[1]], steps)
  assert.deepEqual(shuffled.starts, outline.starts)
  assert.deepEqual(bounds(shuffled.positions.subarray(0, BOX * 3)), [0, 0, 0, 100, 50, 100])
  assert.deepEqual(bounds(shuffled.positions.subarray(4 * BOX * 3)), [800, 0, 0, 900, 50, 100])
  // step 1 shows its own part: the outline is the four others; each step on, fewer; at the last, the part in no step
  assert.deepEqual(outlineRange(outline, steps, 0), { start: BOX, count: 4 * BOX })
  assert.deepEqual(outlineRange(outline, steps, 1), { start: 3 * BOX, count: 2 * BOX })
  assert.deepEqual(outlineRange(outline, steps, 2), { start: 4 * BOX, count: BOX })
  // what a step draws is exactly the parts it does not show
  const drawn = (i) => { const r = outlineRange(outline, steps, i); return bounds(outline.positions.subarray(r.start * 3, (r.start + r.count) * 3)) }
  assert.deepEqual(drawn(1), [600, 0, 0, 900, 50, 100])
  // every part planned: the last step has no outline
  const planned = buildStepOutline(boards.slice(0, 4), steps)
  assert.deepEqual(outlineRange(planned, steps, 2), { start: 4 * BOX, count: 0 })
})

test('no step view, no outline: without steps, outside them, or with an outline of other steps', () => {
  const outline = buildStepOutline(boards, steps)
  for (const current of [-1, 3, 99, 0.5, NaN]) assert.deepEqual(outlineRange(outline, steps, current), { start: 0, count: 0 })
  assert.deepEqual(outlineRange(buildStepOutline(boards, undefined), undefined, 0), { start: 0, count: 0 })
  assert.deepEqual(outlineRange(buildStepOutline(boards, []), [], 0), { start: 0, count: 0 })
  // an outline built for other steps is not drawn by these
  assert.deepEqual(outlineRange(outline, steps.slice(0, 2), 0), { start: 0, count: 0 })
  // without steps every part is "in no step": one group
  assert.deepEqual(buildStepOutline(boards, undefined).starts, [0, 5 * BOX])
})

test('an empty step leaves the parts in no step to the view, which shows them to be picked (decision 0186)', () => {
  const withEmpty = [steps[0], { id: 'st-neu', title: 'Neuer Schritt', boardIds: [] }, steps[1], steps[2]]
  const outline = buildStepOutline(boards, withEmpty)
  assert.deepEqual(outline.starts, [0, BOX, BOX, 3 * BOX, 4 * BOX, 5 * BOX])
  // the empty step: the later steps' parts only — the part in no step is the view's own, faint and pickable
  assert.deepEqual(outlineRange(outline, withEmpty, 1), { start: BOX, count: 3 * BOX })
  // the steps around it draw it as part of the outline
  assert.deepEqual(outlineRange(outline, withEmpty, 0), { start: BOX, count: 4 * BOX })
  assert.deepEqual(outlineRange(outline, withEmpty, 2), { start: 3 * BOX, count: 2 * BOX })
  // a part named by two steps counts in its first: a step that only repeats parts is empty too
  const twice = [steps[0], { id: 'st-x', title: 'Noch einmal', boardIds: ['s1'] }, steps[1]]
  const o2 = buildStepOutline(boards, twice)
  assert.deepEqual(o2.starts, [0, BOX, BOX, 3 * BOX, 5 * BOX])
  assert.deepEqual(outlineRange(o2, twice, 1), { start: BOX, count: 2 * BOX })
})

test('the outline is the step view\'s alone: only the view, the band\'s switch and the store read it', async () => {
  const root = srcPath('../../src/renderer/src/', import.meta.url)
  const files = (await readdir(root, { recursive: true })).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => relative(root, `${root}/${f}`))
  const readers = []
  for (const f of files) {
    const src = await readFile(`${root}/${f}`, 'utf8')
    if (/showFinishedOutline|StepOutline3D|utils\/stepOutline|from '\.\/stepOutline'/.test(src)) readers.push(f)
  }
  // no printed or drawn picture (utils/assemblySnapshots, assemblyLinePictures, the instruction, the binder), nothing
  // that selects (the marquee, select all, store viewHiddenIds) and no camera code is among them
  assert.deepEqual(readers.sort(), [
    'components/UnifiedCanvas.tsx',
    'components/panels/AssemblyWorkspace.tsx',
    'components/views3d/StepOutline3D.tsx',
    'store/useUIStore.ts',
    'utils/stepOutline.ts'
  ])
  const view = await readFile(`${root}/components/views3d/StepOutline3D.tsx`, 'utf8')
  // not pickable: no mesh, no ray; and drawn with one geometry whose range the step sets
  assert.match(view, /<lineSegments/)
  assert.doesNotMatch(view, /<mesh\b/)
  assert.match(view, /raycast=\{NO_RAY\}/)
  assert.match(view, /setDrawRange\(/)
  // the buffer is built in a task of its own after the view has shown, never while the workspace renders: entering
  // the workspace does not wait for the outline
  assert.match(view, /useEffect\(\(\) => \{\s*if \(!on\) \{ setBuilt\(null\); return \}\s*const id = setTimeout\(\(\) => setBuilt\(\{ outline: buildStepOutline\(/)
  assert.equal((view.match(/buildStepOutline\(/g) ?? []).length, 1, 'built in one place')
  assert.doesNotMatch(view, /useMemo\(\s*\(\) => [^\n]*buildStepOutline/)
  // what the view hides keeps its one rule
  const store = (await readFile(`${root}/store/useUIStore.ts`, 'utf8')).replace(/\r\n/g, '\n')
  assert.match(store, /return s\.workspace === 'assembly' \? stepHiddenIds\(project, s\.assemblyStep\) : new Set\(s\.hiddenParts\)/)
})
