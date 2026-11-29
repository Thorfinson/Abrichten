// Surface finish per part or role (decision 0136): oiled, lacquered, film-faced, sealed edges; shown in the cut list and
// the drawings; a glued joint on a face that takes no glue is reported, a part without a finish is not judged.
// Invented shelf unit "Regal".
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
const { finishOf, glueProblems, finishText, glueProblemText, takesGlue } = await import('../../src/renderer/src/utils/surfaceFinish.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { releaseSnapshot } = await import('../../src/renderer/src/utils/release.ts')

const board = (id, x, y, z, width, height, depth, extra = {}) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff', ...extra
})
// a side, a bottom glued and doweled into it from its edge
const side = board('side', 0, 0, 0, 18, 720, 300, { role: 'carcass' })
const bottom = board('bottom', 18, 0, 0, 564, 18, 300, { role: 'carcass' })
const joint = (type) => ({ id: 'j', type, boardA: 'bottom', boardB: 'side', position: { x: 0, y: 0, z: 0 }, fasteners: [] })
const project = (boards, type = 'glued', extra = {}) => ({ assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints: [joint(type)] }], ...extra })
const t = (k, v) => `${k}${v ? ' ' + JSON.stringify(v) : ''}`

test('a part without a finish is not judged; raw faces take glue', () => {
  assert.deepEqual(glueProblems(project([side, bottom])), [])
  assert.deepEqual(glueProblems(project([{ ...side, finish: { kind: 'raw' } }, bottom])), [])
  assert.equal(takesGlue('raw'), true)
  assert.equal(takesGlue('oiled'), false)
})

test('glue on a film-faced face, or on a sealed edge, is reported for that part', () => {
  const filmSide = { ...side, finish: { kind: 'filmFaced' } }
  assert.deepEqual(glueProblems(project([filmSide, bottom])).map((p) => [p.boardId, p.at, p.finish, p.partnerId]), [['side', 'face', 'filmFaced', 'bottom']])
  // the bottom touches with its edge: only sealed edges are a problem there, its oiled faces are not glued
  assert.deepEqual(glueProblems(project([side, { ...bottom, finish: { kind: 'oiled' } }])), [])
  assert.deepEqual(glueProblems(project([side, { ...bottom, finish: { kind: 'oiled', sealedEdges: true } }])).map((p) => [p.boardId, p.at]), [['bottom', 'edge']])
  // dowels are glued in; a screw joint is not glued
  assert.equal(glueProblems(project([filmSide, bottom], 'dowel')).length, 1)
  assert.equal(glueProblems(project([filmSide, bottom], 'screw')).length, 0)
  const text = glueProblemText(glueProblems(project([filmSide, bottom]))[0], t, (id) => `Regal ${id}`)
  assert.match(text, /finish\.glueOnFace/)
  assert.match(text, /Regal bottom/)
})

test('a role states the finish of its parts; a part may state its own', () => {
  const roleFinishes = { carcass: { kind: 'lacquered', sealedEdges: true } }
  assert.deepEqual(finishOf(side, roleFinishes), { kind: 'lacquered', sealedEdges: true })
  assert.deepEqual(finishOf({ ...side, finish: { kind: 'raw' } }, roleFinishes), { kind: 'raw' })
  assert.equal(glueProblems(project([side, bottom], 'glued', { roleFinishes })).length, 2, 'the side by its face, the bottom by its sealed edge')
  assert.equal(finishText({ kind: 'oiled', sealedEdges: true, note: 'Hartwachsöl' }, (k) => k), 'finish.kind.oiled, finish.edgesSealed (Hartwachsöl)')
})

test('loading keeps a usable finish and reports the rest; a release made before still holds', () => {
  const raw = { id: 'p', name: 'Musterregal', createdAt: 'x', updatedAt: 'x', assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: [
    { ...side, finish: { kind: 'oiled', sealedEdges: 'yes' } }, { ...bottom, finish: { kind: 'shiny' } }] }], roleFinishes: { carcass: { kind: 'waxed' }, kitchen: { kind: 'raw' } } }
  const p = validateProject(structuredClone(raw))
  assert.deepEqual(p.assemblies[0].boards.map((b) => b.finish), [{ kind: 'oiled' }, undefined])
  assert.deepEqual(p.roleFinishes, { carcass: { kind: 'waxed' } })
  assert.deepEqual(describeLoadChanges(raw, p).map((c) => [c.where, c.field]), [['side', 'finish.sealedEdges'], ['bottom', 'finish'], ['Projekt', 'roleFinishes.kitchen']])
  // without a finish the fingerprint is the one an older release kept
  const plain = { assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: [side] }] }
  const finished = { assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: [{ ...side, finish: { kind: 'oiled' } }] }] }
  assert.notEqual(releaseSnapshot(plain).fingerprint, releaseSnapshot(finished).fingerprint)
  assert.equal(releaseSnapshot(plain).fingerprint, releaseSnapshot({ ...plain }).fingerprint)
})

test('the cut list and the drawings print the finish', async () => {
  // the cut list's builder, which the panel and the export command call alike (utils/cutListDocument): the finish,
  // the part's own or its role's, before the machining
  const { cutList, DEFAULT_CUT_LIST_VIEW } = await import('../../src/renderer/src/utils/cutListDocument.ts')
  const { DEFAULT_BAR_SETTINGS } = await import('../../src/renderer/src/utils/barCutting.ts')
  const p = validateProject({ id: 'p', name: 'Musterregal', createdAt: 'x', updatedAt: 'x', assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: [
    side, { ...bottom, finish: { kind: 'oiled' } }] }], roleFinishes: { carcass: { kind: 'lacquered' } } })
  const rows = cutList(p, DEFAULT_CUT_LIST_VIEW, DEFAULT_BAR_SETTINGS, t, 'de').rawRows
  assert.match(rows.find((r) => r.name === 'side').machLabel, /^finish\.label: finish\.kind\.lacquered/)
  assert.match(rows.find((r) => r.name === 'bottom').machLabel, /^finish\.label: finish\.kind\.oiled/)
  const drawings = await readFile(srcPath('../../src/renderer/src/utils/binderDrawings.ts', import.meta.url), 'utf8')
  assert.match(drawings, /data-finish/)
  assert.match(drawings, /data-glue-problem/)
})
