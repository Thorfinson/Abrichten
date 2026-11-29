// The release gate of the workshop outputs (decision 0080): until the designer releases them for cutting, every
// output says "Entwurf – nicht freigegeben"; a release keeps a fingerprint of the parts that count, and after any
// change to them it is void, and the outputs name what changed. Known answers:
//  - a draft without a release; released right after setReleased(true); void after a change, naming the part and
//    the group of its fields (sizes, position …), a part added or removed, a joint, the project's own materials;
//  - undoing the change makes the release hold again (the same parts give the same fingerprint);
//  - what the outputs do not read changes nothing: loads, prices, the room, the assembly plan, colours, the time;
//  - one undo step, no-op when nothing changes, refused in the assembly workspace (the design lock);
//  - the file: kept on save and load, an unusable release dropped and reported;
//  - the marks: print, CSV, DXF and SVG carry the words; a script can release through the fixed list.
// Invented data: a shelf unit "Musterregal".
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')
const { setDesignLockedNotice } = await import('../../src/renderer/src/store/designLock.ts')
const { undo } = await import('../../src/renderer/src/services/history.ts')
const { releaseState, releaseSnapshot, cleanRelease, canonical } = await import('../../src/renderer/src/utils/release.ts')
const { releaseMarkOf, withReleaseMark, markCsv, markDxf, markSvg, markFileName } = await import('../../src/renderer/src/utils/releaseText.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const { readFile } = await import('node:fs/promises')

const de = translateFrom(JSON.parse(await readFile(new URL('../../src/renderer/src/i18n/de.json', import.meta.url), 'utf8')))
const store = () => useProjectStore.getState()
const told = []
setDesignLockedNotice((kind) => told.push(kind))

const board = (id, name, [x, y, z], [w, h, d], extra = {}) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra
})
const musterregal = () => ({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'regal', name: 'Regal', visible: true, boards: [
      board('links', 'Seite links', [0, 0, 0], [18, 700, 300]),
      board('rechts', 'Seite rechts', [582, 0, 0], [18, 700, 300]),
      board('boden', 'Boden', [18, 0, 0], [564, 18, 300], { cutouts: [{ id: 'c1', x: 100, z: 100, width: 50, depth: 50 }] })
    ], joints: [{ id: 'j1', type: 'screw', boardA: 'boden', boardB: 'links', position: { x: 9, y: 9, z: 150 },
      fasteners: [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }] }] },
    { id: 'variante', name: 'Variante', visible: false, boards: [board('alt', 'Alter Boden', [18, 300, 0], [564, 18, 300])], joints: [] }
  ]
})

beforeEach(() => {
  useUIStore.getState().setWorkspace('design')
  store().loadProject(musterregal())
  told.length = 0
})

test('a draft until released; released while the parts stay; void after a change, which is named', () => {
  assert.equal(releaseState(store().project).state, 'draft')
  assert.equal(releaseMarkOf(store().project, de, 'de').title, 'Entwurf – nicht freigegeben')
  store().setReleased(true)
  const released = releaseState(store().project)
  assert.equal(released.state, 'released')
  assert.match(releaseMarkOf(store().project, de, 'de').title, /^Freigegeben zum Zuschnitt am .+ · Stand [0-9a-f]{8}$/)
  // only the parts that count are kept: the unticked variant is not in the release
  assert.deepEqual(Object.keys(store().project.release.parts).sort(), ['boden', 'links', 'rechts'])

  store().updateBoard('regal', 'boden', { width: 560 })
  const v = releaseState(store().project)
  assert.equal(v.state, 'void')
  assert.deepEqual(v.changes, [{ what: 'part', kind: 'changed', id: 'boden', label: 'Regal 3', name: 'Boden', groups: ['size'] }])
  const mark = releaseMarkOf(store().project, de, 'de')
  assert.match(mark.title, /^Entwurf – nicht freigegeben · Freigabe vom .+ gilt nicht mehr$/)
  assert.deepEqual(mark.changes, ['Regal 3 Boden (Maße)'])
  assert.match(mark.line, /Seit der Freigabe geändert: Regal 3 Boden \(Maße\)$/)

  // undone, the parts are as released: the release holds again
  undo()
  assert.equal(releaseState(store().project).state, 'released')
})

test('every kind of change is named: a part added, removed, moved, a joint, a cutout, the own materials, an assembly unticked', () => {
  store().setReleased(true)
  store().nudgeBoards('regal', ['links'], { x: 0, y: 0, z: 5 })
  store().updateBoard('regal', 'boden', { cutouts: [] })
  store().updateJoint('regal', 'j1', { type: 'glued' })
  store().addBoard('regal', board('x', 'Fachboden', [18, 350, 0], [564, 18, 300]))
  store().removeBoard('regal', 'rechts')
  store().addCustomMaterial({ name: 'Musterplatte', nameEn: 'Sample board', category: 'panel', density: 600, eModul: 3000, bendingStrength: 15, defaultThickness: [18], color: '#cccccc', grain: false })
  const words = releaseMarkOf(store().project, de, 'de').changes
  assert.deepEqual(words, [
    'Regal 1 Seite links (Lage)',
    'Regal 3 Boden (Ausschnitte)',
    'Regal 4 Fachboden neu',
    'Regal 2 Seite rechts entfernt',
    'Verbindung Regal 3 – Regal 1 geändert',
    'eigene Werkstoffe'
  ])
  // the variant ticked: its part is new to the release
  store().setReleased(true)
  store().toggleAssemblyVisibility('variante')
  assert.deepEqual(releaseMarkOf(store().project, de, 'de').changes, ['Variante 1 Alter Boden neu'])
})

test('what the outputs do not read changes nothing: loads, prices, the room, the plan, colours, the time', () => {
  store().setReleased(true)
  store().updateBoard('regal', 'boden', { loadKg: 40, loads: [{ id: 'l', x: 0, z: 0, kg: 5, w: 10, d: 10 }], weightKg: 3, color: '#000000' })
  store().setMaterialPrice('spanplatte', 12)
  store().setLaborDetails(2, 40, 0.1)
  store().setHardwareBridges('shelf-pin-5mm', [0, 2])
  store().setRoom({ elements: [{ id: 'w', kind: 'wall', name: 'Wand', position: { x: { value: 0, status: 'measured' }, y: { value: 0, status: 'measured' }, z: { value: -100, status: 'measured' } },
    width: { value: 3000, status: 'measured' }, height: { value: 2500, status: 'measured' }, depth: { value: 100, status: 'measured' }, facing: '+z' }] })
  store().addAssemblyStep('Seiten')
  store().setProjectName('Musterregal 2')
  assert.equal(releaseState(store().project).state, 'released')
})

// What a release holds besides the parts (decision 0085): the outputs that change with a field void the release.
test('key dimensions, wall fixings, fastener positions and machining void a release, each named; undone it holds again', () => {
  const keyDim = { id: 'k1', name: 'Lichte Höhe', a: { boardId: 'boden', face: '+y' }, b: { boardId: 'links', face: '+y' }, target: 682, minus: 0, plus: 1 }
  store().setReleased(true)
  store().setKeyDimension(keyDim)
  assert.equal(releaseState(store().project).state, 'void')
  assert.deepEqual(releaseMarkOf(store().project, de, 'de').changes, ['Schlüsselmaße'])
  store().setReleased(true)
  store().setKeyDimension({ ...keyDim, plus: 2 })
  assert.deepEqual(releaseMarkOf(store().project, de, 'de').changes, ['Schlüsselmaße'], 'a changed limit too')
  store().removeKeyDimension('k1')
  store().setReleased(true)

  store().updateBoard('regal', 'links', { wallFixings: [{ id: 'w1', kind: 'antiTip', quantity: 1, capacityKg: 50 }] })
  assert.deepEqual(releaseMarkOf(store().project, de, 'de').changes, ['Regal 1 Seite links (Wandbefestigung)'])
  undo()
  assert.equal(releaseState(store().project).state, 'released', 'undone, the release holds again')

  const fastener = store().project.assemblies[0].joints[0].fasteners[0]
  store().updateJoint('regal', 'j1', { fasteners: [{ ...fastener, positions: [40, 220], positionsFrom: 'min' }] })
  assert.deepEqual(releaseMarkOf(store().project, de, 'de').changes, ['Verbindung Regal 3 – Regal 1 geändert'], 'stated fastener places move drillings')
  undo()
  store().updateBoard('regal', 'boden', { machining: [{ id: 'm1', kind: 'groove', face: 'top', edge: 'e1', offset: 20, size: 8, depth: 6 }] })
  assert.deepEqual(releaseMarkOf(store().project, de, 'de').changes, ['Regal 3 Boden (Bearbeitung)'])
})

test('recording a printed plan set keeps the release; a release from before key dimensions and wall fixings still holds', () => {
  store().setReleased(true)
  const before = store().project.release.fingerprint
  assert.ok(store().recordPlanSet() >= 1)
  assert.equal(releaseState(store().project).state, 'released', 'printing the plan set of a released design keeps it released')
  // a project without key dimensions and wall fixings: no hash for them, so the fingerprint is the one it had before they existed
  const snap = releaseSnapshot(store().project)
  assert.equal(snap.fingerprint, before)
  assert.equal('keyDimensions' in snap.data, false)
  assert.ok(Object.values(snap.parts).every((p) => !('wallFixings' in p.groups)))
})

test('the fingerprint does not depend on the order of keys, and survives a save and a load', () => {
  const p = store().project
  const shuffled = { ...p, assemblies: p.assemblies.map((a) => ({ ...a, boards: a.boards.map((b) => Object.fromEntries(Object.entries(b).reverse())) })) }
  assert.equal(releaseSnapshot(shuffled).fingerprint, releaseSnapshot(p).fingerprint)
  assert.equal(canonical({ b: 1, a: [2, { d: 3, c: undefined }] }), '{"a":[2,{"d":3}],"b":1}')
  store().setReleased(true)
  const saved = JSON.parse(JSON.stringify(store().project))
  const loaded = validateProject(structuredClone(saved))
  assert.deepEqual(describeLoadChanges(saved, loaded), [])
  assert.equal(releaseState(loaded).state, 'released')
})

test('one undo step, a no-op when it is so already, withdrawn back to a draft; refused in the assembly workspace', () => {
  const steps = () => useProjectStore.temporal.getState().pastStates.length
  const before = steps()
  store().setReleased(true)
  assert.equal(steps(), before + 1)
  const p = store().project
  store().setReleased(true)
  assert.equal(store().project, p, 'released already: nothing changes')
  store().setReleased(false)
  assert.equal(store().project.release, undefined)
  assert.equal(releaseState(store().project).state, 'draft')
  useUIStore.getState().setWorkspace('assembly')
  const locked = store().project
  store().setReleased(true)
  assert.equal(store().project, locked)
  assert.deepEqual(told, ['change'])
})

test('a release a file cannot use is dropped on loading and reported; an older file has none', () => {
  const raw = { ...musterregal(), release: { at: '', fingerprint: 'zz' } }
  const loaded = validateProject(structuredClone(raw))
  assert.equal(loaded.release, undefined)
  const lines = describeLoadChanges(raw, loaded).map((c) => formatLoadChange(c, 'de'))
  assert.deepEqual(lines, ['Projekt: Freigabe zum Zuschnitt entfernt ({"at":"","fingerprint":"zz"})'])
  assert.equal(validateProject(musterregal()).release, undefined)
  // a part entry that is not usable is left out: the release can then only be void, never valid where it was not
  const kept = cleanRelease({ at: 'x', fingerprint: 'abc', parts: { a: { label: 'R 1', name: 'A', groups: { size: 'zz', name: 'ab' } }, b: 'nein' }, joints: {}, data: {} })
  assert.deepEqual(kept.parts, { a: { label: 'R 1', name: 'A', groups: { name: 'ab' } } })
})

test('the marks: print, CSV, DXF, SVG and the file name carry the words, escaped', () => {
  const draft = releaseMarkOf(store().project, de, 'de')
  const html = withReleaseMark('<!DOCTYPE html><html><head><title>Liste</title></head><body><h1>Liste</h1></body></html>', draft)
  assert.match(html, /<title>\[Entwurf – nicht freigegeben\] Liste<\/title>/)
  assert.match(html, /<body>\n<div class="release-mark" data-release="draft"[^>]*>Entwurf – nicht freigegeben<\/div>/)
  assert.match(html, /class="release-mark-page"/, 'a line at the foot of every printed page')
  const csv = markCsv('"Nr.";"Name"\n"Regal 1";"Seite"', draft)
  assert.equal(csv.split('\n')[0], '"Nr.";"Name"', 'the header stays the first line')
  assert.equal(csv.split('\n').at(-1), '"Entwurf – nicht freigegeben"')
  assert.equal(markFileName('Musterregal.dxf', draft, de), 'Musterregal_Entwurf.dxf')
  const dxf = markDxf(['0', 'SECTION', '2', 'HEADER', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', 'OUTLINE', '0', 'ENDSEC', '0', 'EOF'].join('\n'), draft)
  const lines = dxf.split('\n')
  assert.deepEqual(lines.slice(0, 2), ['999', 'Entwurf – nicht freigegeben'])
  const text = lines.indexOf('TEXT')
  assert.ok(text > lines.indexOf('ENTITIES'), 'the text is an entity')
  assert.deepEqual(lines.slice(text - 1, text + 3), ['0', 'TEXT', '8', 'TEXT'])
  assert.equal(lines[lines.indexOf('1', text) + 1], 'Entwurf – nicht freigegeben')
  const svg = markSvg('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50" viewBox="0 0 100 50">\n<rect/>\n</svg>', draft)
  assert.match(svg, /height="67" viewBox="0 0 100 67"/)
  assert.match(svg, /<text [^>]*data-release="draft">Entwurf – nicht freigegeben<\/text>\n<\/svg>$/)
  // a changed part's name is escaped
  store().setReleased(true)
  store().updateBoard('regal', 'boden', { name: '<img src=x onerror=1>' })
  const v = withReleaseMark('<html><head></head><body></body></html>', releaseMarkOf(store().project, de, 'de'))
  assert.ok(!v.includes('<img'))
  assert.match(v, /Regal 3 &lt;img src=x onerror=1&gt; \(Nummer, Name, Baugruppe\)/)
  // released: no prefix, the file name as it is
  store().setReleased(true)
  const ok = releaseMarkOf(store().project, de, 'de')
  assert.equal(markFileName('Musterregal.csv', ok, de), 'Musterregal.csv')
  assert.match(withReleaseMark('<html><head><title>T</title></head><body></body></html>', ok), /<title>T<\/title>/)
})

test('a script releases through the fixed list of actions', async () => {
  const { editProject, ACTIONS } = await import('../../scripts/edit-project.mjs')
  const { projectFileContent } = await import('../../src/shared/projectFile.ts')
  const { mkdtemp, writeFile, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { createHash } = await import('node:crypto')
  assert.deepEqual(ACTIONS.setReleased, [[true, false]])
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-release-'))
  try {
    const file = join(dir, 'Musterregal.abrichten.json')
    await writeFile(file, projectFileContent(validateProject(musterregal())))
    const hash = createHash('sha256').update(await readFile(file)).digest('hex')
    const r = await editProject(file, { expectedSha256: hash, actions: [{ action: 'setReleased', args: [true] }] })
    assert.equal(r.ok, true, JSON.stringify(r.error))
    const written = JSON.parse(await readFile(file, 'utf8'))
    assert.equal(releaseState(validateProject(written)).state, 'released')
    const locked = await editProject(file, { expectedSha256: r.sha256After, workspace: 'assembly', actions: [{ action: 'setReleased', args: [false] }] })
    assert.equal(locked.ok, false)
    assert.equal(locked.error.code, 'rule')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
