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

// A finish per face, and the cut edges that must be closed (decision 0228). Before: a part had one finish for both
// faces, so a film-faced board whose inner face is raw — where it is glued — was a glue problem that is none; and that a
// coated board's cut edges must be banded or sealed was said nowhere but in a note.
// Known answers on the same side and bottom (the bottom is glued onto the side's right face, its 'max' face):
//  - the side film-faced with its right face raw: no glue problem; with its left face raw instead: still one; raw with
//    its right face film-faced: one, naming the film;
//  - in words the face is named in the room ("right raw"); a file's `faces` is kept on a part, without a face that
//    repeats the part's finish, and dropped on a role, which the load report says;
//  - a film-faced bottom with a cut-out and no edge band: all four edges and the cut-out are open, a warning; a band
//    on one edge closes that edge; "edges sealed" closes all; melamine is listed for the record; a finish applied in
//    the workshop, a part without a finish and a part that is not sawn are not judged.
test('a face with a finish of its own: glue is judged by the face it lies on', async () => {
  const { faceFinish, cleanFinish } = await import('../../src/renderer/src/utils/surfaceFinish.ts')
  const film = (faces) => ({ ...side, finish: { kind: 'filmFaced', faces } })
  assert.deepEqual(glueProblems(project([film({ max: 'raw' }), bottom])), [])
  assert.deepEqual(glueProblems(project([film({ min: 'raw' }), bottom])).map((p) => [p.boardId, p.finish]), [['side', 'filmFaced']])
  assert.deepEqual(glueProblems(project([{ ...side, finish: { kind: 'raw', faces: { max: 'filmFaced' } } }, bottom])).map((p) => [p.boardId, p.at, p.finish]), [['side', 'face', 'filmFaced']])
  assert.equal(faceFinish({ kind: 'oiled', faces: { min: 'raw' } }, 'min'), 'raw')
  assert.equal(faceFinish({ kind: 'oiled', faces: { min: 'raw' } }, 'max'), 'oiled')

  // named in the room when the part is given: the side's far face looks right
  assert.equal(finishText({ kind: 'filmFaced', faces: { max: 'raw' } }, (k) => k, side), 'finish.kind.filmFaced, cutout.edge.right finish.kind.raw')
  assert.equal(finishText({ kind: 'filmFaced', faces: { max: 'raw' } }, (k) => k), 'finish.kind.filmFaced, finish.face.max finish.kind.raw')

  assert.deepEqual(cleanFinish({ kind: 'filmFaced', faces: { min: 'raw', max: 'filmFaced', oben: 'raw' } }, true), { kind: 'filmFaced', faces: { min: 'raw' } })
  assert.deepEqual(cleanFinish({ kind: 'filmFaced', faces: { min: 'glänzend' } }, true), { kind: 'filmFaced' })
  assert.deepEqual(cleanFinish({ kind: 'filmFaced', faces: { min: 'raw' } }), { kind: 'filmFaced' })
  const raw = { id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: 'x', updatedAt: 'x', roleFinishes: { carcass: { kind: 'oiled', faces: { min: 'raw' } } },
    assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: [film({ max: 'raw' })] }] }
  const p = validateProject(structuredClone(raw))
  assert.deepEqual(p.assemblies[0].boards[0].finish, { kind: 'filmFaced', faces: { max: 'raw' } })
  assert.deepEqual(p.roleFinishes, { carcass: { kind: 'oiled' } })
  assert.deepEqual(describeLoadChanges(raw, p).filter((c) => c.kind === 'removed').map((c) => c.field), ['roleFinishes.carcass.faces'])
  // a release holds the faces' finishes: they are printed with the part
  const hash = (b) => releaseSnapshot({ ...raw, assemblies: [{ ...raw.assemblies[0], boards: [b] }] }).parts.side.groups.material
  assert.notEqual(hash(film({ max: 'raw' })), hash(film(undefined)))
})

test('the cut edges of a board that came coated are open until banded or sealed', async () => {
  const { openCutEdges, isOpenEdgeWarning, openCutEdgesText } = await import('../../src/renderer/src/utils/surfaceFinish.ts')
  const cut = { cutouts: [{ id: 'c1', x: 100, z: 100, width: 60, depth: 60 }] }
  const open = (b, extra = {}) => openCutEdges({ assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: [b] }], ...extra })
  const film = { ...bottom, ...cut, finish: { kind: 'filmFaced' } }
  assert.deepEqual(open(film), [{ boardId: 'bottom', finish: 'filmFaced', edges: ['e1', 'e2', 'e3', 'e4'], rims: 1 }])
  assert.equal(isOpenEdgeWarning(open(film)[0]), true)
  assert.match(openCutEdgesText(open(film)[0], t), /finish\.openEdges .*"what":"E1, E2, E3, E4, finish\.openCutouts \{\\"count\\":1\}"/)
  // a band closes its edge; the cut-out's rim can only be sealed
  assert.deepEqual(open({ ...film, edgeBanding: { e2: true } })[0].edges, ['e1', 'e3', 'e4'])
  assert.deepEqual(open({ ...film, edgeBanding: { e1: true, e2: true, e3: true, e4: true } }), [{ boardId: 'bottom', finish: 'filmFaced', edges: [], rims: 1 }])
  assert.deepEqual(open({ ...film, cutouts: undefined, edgeBanding: { e1: true, e2: true, e3: true, e4: true } }), [])
  assert.deepEqual(open({ ...film, finish: { kind: 'filmFaced', sealedEdges: true } }), [])
  // melamine: listed, for the record; one coated face is enough; the role's finish counts
  assert.deepEqual(open({ ...bottom, finish: { kind: 'melamine' } }).map((o) => [o.finish, isOpenEdgeWarning(o)]), [['melamine', false]])
  assert.equal(open({ ...bottom, finish: { kind: 'raw', faces: { max: 'filmFaced' } } })[0].finish, 'filmFaced')
  assert.equal(open(bottom, { roleFinishes: { carcass: { kind: 'filmFaced' } } }).length, 1)
  // not judged: a finish applied in the workshop, no finish, a part that is not sawn
  assert.deepEqual(open({ ...bottom, finish: { kind: 'oiled' } }), [])
  assert.deepEqual(open(bottom), [])
  assert.deepEqual(open({ ...film, role: 'appliance' }), [])
})
