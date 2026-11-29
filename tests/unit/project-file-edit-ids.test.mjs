// Ids a script can name (scripts/edit-project.mjs, store/idSource.ts): a request may give the id of a new part, joint,
// cutout, room element, key dimension, assembly or step, so one request can create parts and join them. Known answers
// on an invented shelf unit "Musterregal":
//  - one request makes an assembly, two parts with a cutout, a joint between them, a room element and a key dimension,
//    each with the id named, and the file holds them so;
//  - with every new id named and the time given ("at"), the same request on two copies of the same file writes the
//    same bytes; the dry run names the same hash;
//  - an id with other characters, one used already (by anything) or one named twice is refused, the file unchanged;
//  - an id on an action that makes nothing from a name is refused;
//  - updatedAt stays as it is when nothing changes: an action that changes the time only, and actions that together
//    change nothing, are refused (no-op), the file byte-identical;
//  - without named ids the store gives random ones, as in the window; the id source is taken back after every run.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

const { editProject } = await import('../../scripts/edit-project.mjs')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { projectFileContent } = await import('../../src/shared/projectFile.ts')

const sha = (b) => createHash('sha256').update(b).digest('hex')
const AT = '2026-03-01T09:30:00.000Z'
const m = (value) => ({ value, status: 'measured' })
const board = (id, name, size, pos, extra = {}) => ({
  ...(id ? { id } : {}), name, width: size[0], height: size[1], depth: size[2], position: { x: pos[0], y: pos[1], z: pos[2] }, materialId: 'spanplatte', ...extra
})
const musterregal = () => ({
  id: 'mr7k2p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('seite-l', 'Seite links', [18, 720, 300], [0, 0, 0], { partNo: 1 })
  ] }]
})

async function copy(t, project = musterregal()) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-ids-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, projectFileContent(project))
  return { file, hash: sha(await readFile(file)) }
}
const read = async (file) => JSON.parse(await readFile(file, 'utf8'))

/** One request: a new assembly with a bottom and a side (with a cutout), joined; a wall; a key dimension between them */
const build = (hash) => ({
  expectedSha256: hash, at: AT,
  actions: [
    { action: 'addAssembly', id: 'anbau', args: ['Anbau'] },
    { action: 'addBoard', args: ['anbau', board('anbau-boden', 'Boden', [564, 18, 300], [600, 0, 0])] },
    { action: 'addBoard', args: ['anbau', board('anbau-seite', 'Seite', [18, 720, 300], [1164, 0, 0], {
      cutouts: [{ id: 'kabel', x: 100, z: 600, width: 60, depth: 60 }] })] },
    { action: 'addJoint', args: ['anbau', { id: 'boden-seite', type: 'butt', boardA: 'anbau-boden', boardB: 'anbau-seite', position: { x: 0, y: 0, z: 0 }, fasteners: [] }] },
    { action: 'setRoomElement', args: [{ id: 'wand', kind: 'wall', name: 'Wand', position: { x: m(0), y: m(0), z: m(-100) }, width: m(3000), height: m(2500), depth: m(100), facing: '+z' }] },
    { action: 'setKeyDimension', args: [{ id: 'lichte-hoehe', name: 'Lichte Höhe', a: { boardId: 'anbau-boden', face: '+y' }, b: { boardId: 'anbau-seite', face: '+y' }, target: 702, minus: 0, plus: 1 }] },
    { action: 'addAssemblyStep', id: 'schritt-1', args: ['Anbau'] }
  ]
})

test('one request makes parts and joins them, each with the id it names', async (t) => {
  const { file, hash } = await copy(t)
  const r = await editProject(file, build(hash))
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.deepEqual(r.actions.map((a) => a.returned), ['anbau', 'anbau-boden', 'anbau-seite', 'boden-seite', 'wand', 'lichte-hoehe', 'schritt-1'])
  const p = await read(file)
  const anbau = p.assemblies.find((a) => a.id === 'anbau')
  assert.deepEqual(anbau.boards.map((b) => b.id), ['anbau-boden', 'anbau-seite'])
  assert.deepEqual(anbau.boards.map((b) => b.partNo), [1, 2], 'numbered as the window numbers them')
  assert.equal(anbau.boards[1].cutouts[0].id, 'kabel')
  assert.deepEqual(anbau.joints.map((j) => [j.id, j.boardA, j.boardB]), [['boden-seite', 'anbau-boden', 'anbau-seite']])
  assert.equal(p.room.elements[0].id, 'wand')
  assert.equal(p.keyDimensions[0].id, 'lichte-hoehe')
  assert.equal(p.assemblySteps[0].id, 'schritt-1')
  assert.equal(p.updatedAt, AT, 'the time named')
})

test('with every id named and the time given, the same request writes the same bytes', async (t) => {
  const a = await copy(t)
  const b = await copy(t)
  assert.equal(a.hash, b.hash)
  const dry = await editProject(a.file, build(a.hash), { dryRun: true })
  const ra = await editProject(a.file, build(a.hash))
  const rb = await editProject(b.file, build(b.hash))
  assert.equal(ra.ok && rb.ok, true)
  const [ba, bb] = [await readFile(a.file), await readFile(b.file)]
  assert.ok(ba.equals(bb), 'byte-identical files')
  assert.equal(ra.sha256After, rb.sha256After)
  assert.equal(dry.sha256After, ra.sha256After, 'the dry run names the hash the run writes')
  // a release made by the request takes the time named too
  const c = await copy(t)
  const rc = await editProject(c.file, { expectedSha256: c.hash, at: AT, actions: [{ action: 'setReleased', args: [true] }] })
  assert.equal(rc.ok, true)
  assert.equal((await read(c.file)).release.at, AT)
})

test('an id with other characters, one used already or one named twice is refused, the file unchanged', async (t) => {
  const { file, hash } = await copy(t)
  const before = await readFile(file)
  const refused = async (actions, code = 'id') => {
    const r = await editProject(file, { expectedSha256: hash, actions })
    assert.equal(r.ok, false)
    assert.equal(r.error.code, code, r.error.message)
    assert.ok((await readFile(file)).equals(before))
    return r.error.message
  }
  assert.match(await refused([{ action: 'addBoard', args: ['regal', board('Boden 1', 'Boden', [564, 18, 300], [18, 0, 0])] }]), /keine Kennung/)
  assert.match(await refused([{ action: 'addBoard', args: ['regal', board('ä', 'Boden', [564, 18, 300], [18, 0, 0])] }]), /keine Kennung/)
  assert.match(await refused([{ action: 'addBoard', args: ['regal', board('x'.repeat(65), 'Boden', [564, 18, 300], [18, 0, 0])] }]), /keine Kennung/)
  // used already: by a part, by the assembly, by the project itself
  assert.match(await refused([{ action: 'addBoard', args: ['regal', board('seite-l', 'Boden', [564, 18, 300], [18, 0, 0])] }]), /schon vergeben/)
  assert.match(await refused([{ action: 'addJoint', args: ['regal', { id: 'regal', type: 'butt', boardA: 'seite-l', boardB: 'seite-l', position: { x: 0, y: 0, z: 0 }, fasteners: [] }] }]), /schon vergeben/)
  assert.match(await refused([{ action: 'addAssembly', id: 'mr7k2p', args: ['Anbau'] }]), /schon vergeben/)
  // twice in one action, and once more by a later action of the same request
  assert.match(await refused([{ action: 'addBoardsBatch', args: ['regal', [board('neu', 'A', [10, 10, 10], [0, 800, 0]), board('neu', 'B', [10, 10, 10], [0, 900, 0])]] }]), /schon vergeben/)
  assert.match(await refused([
    { action: 'addBoard', args: ['regal', board('neu', 'A', [10, 10, 10], [0, 800, 0])] },
    { action: 'addBoard', args: ['regal', board('neu2', 'B', [10, 10, 10], [0, 900, 0], { cutouts: [{ id: 'neu', x: 1, z: 1, width: 2, depth: 2 }] })] }
  ]), /schon vergeben/)
  // an id on an action that makes nothing from a name, and a time that is none
  await refused([{ action: 'setProjectName', id: 'x', args: ['Regal'] }], 'invalid-request')
  const late = await editProject(file, { expectedSha256: hash, at: 'gestern', actions: [{ action: 'setProjectName', args: ['Regal'] }] })
  assert.equal(late.error.code, 'invalid-request')
  // English words
  const en = await editProject(file, { expectedSha256: hash, actions: [{ action: 'addAssembly', id: 'regal', args: ['Anbau'] }] }, { lang: 'en' })
  assert.match(en.error.message, /the id „regal“ is taken/)
})

test('updatedAt stays as it is when nothing changes', async (t) => {
  const p = musterregal()
  p.laborHours = 2; p.laborRate = 50; p.overheadPct = 10
  const { file, hash } = await copy(t, p)
  const before = await readFile(file)
  // the store stamps this call with the time although every value stays: no change
  const same = await editProject(file, { expectedSha256: hash, actions: [{ action: 'setLaborDetails', args: [2, 50, 10] }] })
  assert.equal(same.ok, false)
  assert.equal(same.error.code, 'no-op')
  // changed and changed back: together nothing (a part made and removed is not: its number is not given again)
  const back = await editProject(file, { expectedSha256: hash, actions: [
    { action: 'setProjectName', args: ['Regal'] },
    { action: 'setProjectName', args: ['Musterregal'] }
  ] })
  assert.equal(back.ok, false)
  assert.equal(back.error.code, 'no-op')
  assert.ok((await readFile(file)).equals(before), 'the file is byte-identical, its updatedAt too')
})

test('without named ids the store gives random ones, and the source is taken back after the run', async (t) => {
  const { file, hash } = await copy(t)
  const r = await editProject(file, { expectedSha256: hash, actions: [{ action: 'addBoard', args: ['regal', board(undefined, 'Fachboden', [564, 18, 280], [18, 360, 0])] }] })
  assert.equal(r.ok, true)
  assert.match(r.actions[0].returned, /^[a-z0-9]{1,8}$/)
  assert.ok(Math.abs(Date.parse((await read(file)).updatedAt) - Date.now()) < 60_000, 'the time of the change is now')
  // after the run the window's store makes random ids and stamps the clock again
  const id = useProjectStore.getState().addAssembly('Danach')
  assert.notEqual(id, 'anbau')
  assert.notEqual(useProjectStore.getState().project.updatedAt, AT)
})
