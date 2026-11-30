// The realistic look of the 3D view (spec 12; decisions 0369, 0370, 0372, 0373): what holds without a window.
//  - the look is a setting of the window: "working" at the start, offered only in the 3D view shown alone and not in
//    the assembly workspace; choosing it changes no byte of the project; it holds no selection — choosing it lets go
//    of the parts, and whatever selects a part goes back to the working look;
//  - the light is one of a few settings a person understands;
//  - the quality falls in a fixed order, the shadows' detail first, by how slow the frames were, and never rises;
//  - a saved picture says what it is: the project's name, "View only, nothing checked", and the draft mark while the
//    project is not released, in the words of the workshop documents; the line is a part of the chosen size;
//  - the words also go into the PNG file itself, and come out again;
//  - a part's shape is cut into its faces, edges and rims, and the pattern's u lies along the grain: turning the grain
//    direction turns the coordinates;
//  - guards: the look's code is reached only through the one dynamic import, so it is loaded when first chosen; and it
//    loads nothing from elsewhere (no picture file, no address).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import { app, translator, WORDS } from '../../scripts/lib/app.mjs'
import { srcPath, relative } from './src-paths.mjs'

const mem = new Map()
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } })
const V = await app('renderer/src/utils/viewLook.ts')
const Q = await app('renderer/src/components/views3d/realistic/quality.ts')
const C = await app('renderer/src/components/views3d/realistic/pictureCaption.ts')
const P = await app('renderer/src/components/views3d/realistic/pngText.ts')
const G = await app('renderer/src/components/views3d/realistic/partGeometry.ts')
const { LIGHT_RIGS } = await app('renderer/src/components/views3d/realistic/lightRigs.ts')
const L = await app('renderer/src/utils/realisticLooks.ts')
const { materials } = await app('renderer/src/data/materials.ts')
const { useUIStore } = await app('renderer/src/store/useUIStore.ts')
const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { releaseSnapshot } = await app('renderer/src/utils/release.ts')

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const board = (id, extra = {}) => ({ id, name: id, width: 800, height: 18, depth: 400, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'eiche', color: '#b8860b', ...extra })
const kitchen = () => validateProject({
  id: 'mk', name: 'Musterküche', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'zeile', name: 'Zeile', visible: true, joints: [], boards: [board('boden'), board('seite', { width: 18, height: 720 })] }]
})

test('the look is a setting of the window: offered in the 3D view alone, not in assembly, and the project stays as it is', () => {
  const ui = () => useUIStore.getState()
  assert.equal(ui().viewLook, 'working')
  assert.equal(ui().realisticLight, V.DEFAULT_LIGHT)
  const at = (activeView, viewLayout, workspace) => V.realisticOffered({ activeView, viewLayout, workspace })
  assert.equal(at('3d', 'single', 'design'), true)
  assert.equal(at('3d', 'single', 'manufacturing'), true)
  assert.equal(at('3d', 'single', 'assembly'), false, 'the assembly workspace shows a step, not the piece as built')
  assert.equal(at('3d', 'quad', 'design'), false)
  for (const view of ['front', 'side', 'top']) assert.equal(at(view, 'single', 'design'), false, view)
  assert.equal(V.realisticShown({ activeView: '3d', viewLayout: 'single', workspace: 'design', viewLook: 'working' }), false)
  assert.equal(V.realisticShown({ activeView: '3d', viewLayout: 'single', workspace: 'design', viewLook: 'realistic' }), true)
  assert.equal(V.realisticShown({ activeView: 'front', viewLayout: 'single', workspace: 'design', viewLook: 'realistic' }), false)

  useProjectStore.getState().loadProject(kitchen())
  const before = useProjectStore.getState().project
  const bytes = JSON.stringify(before)
  ui().setViewLook('realistic')
  assert.equal(ui().viewLook, 'realistic')
  ui().setRealisticLight('evening')
  assert.equal(ui().realisticLight, 'evening')
  ui().setViewLook('working')
  assert.equal(useProjectStore.getState().project, before, 'the same project object')
  assert.equal(JSON.stringify(useProjectStore.getState().project), bytes, 'not a byte of the project changed')
  // what is no look or no light is not taken
  ui().setViewLook('pretty')
  assert.equal(ui().viewLook, 'working')
  ui().setRealisticLight('disco')
  assert.equal(ui().realisticLight, 'evening')
  ui().setRealisticLight(V.DEFAULT_LIGHT)
})

test('the realistic look holds no selection: choosing it lets go of the parts, selecting goes back to the working look', () => {
  const ui = () => useUIStore.getState()
  useProjectStore.getState().loadProject(kitchen())
  ui().selectBoard('zeile', 'boden')
  assert.deepEqual(ui().selectedBoardIds, ['boden'])
  ui().setViewLook('realistic')
  assert.deepEqual(ui().selectedBoardIds, [], 'no key hits a part that shows no glow')
  assert.equal(ui().viewLook, 'realistic')
  // a click on a part, the parts column, select all: each selects, and so goes back
  ui().selectBoard('zeile', 'seite')
  assert.equal(ui().viewLook, 'working')
  assert.deepEqual(ui().selectedBoardIds, ['seite'])
  ui().deselectAll()
  ui().setViewLook('realistic')
  ui().selectAllBoards('zeile')
  assert.equal(ui().viewLook, 'working')
  assert.equal(ui().selectedBoardIds.length, 2)
  ui().deselectAll()
  // deselecting in the realistic look stays there
  ui().setViewLook('realistic')
  ui().deselectAll()
  assert.equal(ui().viewLook, 'realistic')
  ui().setViewLook('working')
})

test('the light is a few settings a person understands, each a whole set of numbers', () => {
  assert.ok(V.LIGHT_SETTINGS.length >= 3 && V.LIGHT_SETTINGS.length <= 4)
  assert.ok(V.LIGHT_SETTINGS.includes(V.DEFAULT_LIGHT))
  for (const l of V.LIGHT_SETTINGS) {
    const rig = LIGHT_RIGS[l]
    assert.ok(rig, l)
    assert.ok(rig.from[1] > 0, `${l}: the main light stands above`)
    assert.ok(rig.sun.intensity > 0 && rig.sky.intensity > 0, `${l}: a main light and light from all round`)
    assert.ok(rig.shadowSoftnessMm > 0, `${l}: soft shadows`)
  }
  // from the left is the low end of x, from the right the high end; evening light stands low
  assert.ok(LIGHT_RIGS.dayLeft.from[0] < 0 && LIGHT_RIGS.dayRight.from[0] > 0)
  assert.ok(LIGHT_RIGS.evening.from[1] < LIGHT_RIGS.dayLeft.from[1])
})

test('the quality falls in a fixed order, the shadows\' detail first, by how slow the frames were', () => {
  const [full, first] = Q.QUALITY_TIERS
  assert.deepEqual(full, Q.FULL_QUALITY)
  assert.ok(full.shadowMap > first.shadowMap && first.contact === full.contact && first.scale === full.scale, 'the first step lowers the shadows\' detail and nothing else')
  // from tier to tier nothing comes back
  Q.QUALITY_TIERS.reduce((a, b) => {
    assert.ok(b.shadowMap <= a.shadowMap && b.scale <= a.scale && (a.contact || !b.contact))
    return b
  })
  assert.deepEqual(Q.loweredOf(0), [])
  assert.deepEqual(Q.loweredOf(1), ['softShadows'])
  assert.deepEqual(Q.loweredOf(Q.LOWEST_TIER), ['noShadows', 'noContact', 'lowResolution'])
  for (let t = 1; t <= Q.LOWEST_TIER; t++) assert.ok(Q.loweredOf(t).length > 0, `tier ${t} says what it leaves out`)
  // smooth frames keep the tier; slower ones lower it, the slower the further; never up, never past the last
  assert.equal(Q.nextTier(0, 16), 0)
  assert.equal(Q.nextTier(0, Q.SMOOTH_MS), 0)
  assert.equal(Q.nextTier(0, 70), 1)
  assert.equal(Q.nextTier(0, 180), 2)
  assert.equal(Q.nextTier(1, 300), 4)
  assert.equal(Q.nextTier(0, Q.HOPELESS_MS), Q.LOWEST_TIER)
  assert.equal(Q.nextTier(Q.LOWEST_TIER, 5000), Q.LOWEST_TIER)
  assert.equal(Q.nextTier(3, 1), 3, 'it does not rise again')
})

test('a saved picture says what it is: the name, "View only, nothing checked", and the draft mark until released', async () => {
  const de = await translator('de'), en = await translator('en')
  const draft = kitchen()
  const c = C.pictureCaption(draft, en, 'en')
  assert.equal(c.name, 'Musterküche')
  assert.equal(c.line, 'View only, nothing checked')
  assert.equal(c.draft.text, WORDS.en.release.draft)
  assert.equal(C.captionText(c), 'View only, nothing checked · Draft – not released')
  assert.equal(C.pictureCaption(draft, de, 'de').line, 'Nur Ansicht, nichts geprüft')
  assert.equal(C.pictureCaption(draft, de, 'de').draft.text, WORDS.de.release.draft)
  assert.equal(C.pictureFileName(draft, de, 'de'), 'Musterküche_Ansicht_Entwurf.png')
  assert.equal(C.pictureFileName(draft, en, 'en'), 'Musterküche_view_draft.png')
  // released: the line stays, the draft mark goes
  const released = { ...draft, release: { at: '2026-02-01T10:00:00.000Z', ...releaseSnapshot(draft) } }
  const r = C.pictureCaption(released, en, 'en')
  assert.equal(r.draft, null)
  assert.equal(r.line, 'View only, nothing checked')
  assert.equal(C.pictureFileName(released, en, 'en'), 'Musterküche_view.png')
  // a part changed since: a draft again, in the words every workshop document uses
  const changed = { ...released, assemblies: [{ ...released.assemblies[0], boards: [{ ...released.assemblies[0].boards[0], width: 900 }, released.assemblies[0].boards[1]] }] }
  assert.match(C.pictureCaption(changed, en, 'en').draft.text, /^Draft – not released · the release of .* no longer holds$/)
  // the line is a part of the chosen size, never added to it
  for (const s of V.PICTURE_SIZES) {
    const band = C.captionBandPx(s.height)
    assert.ok(band >= 24 && band < s.height / 8, `${s.id}: ${band}`)
  }
  assert.ok(V.PICTURE_SIZES.some((s) => s.id === V.DEFAULT_PICTURE_SIZE.id))
})

test('the words go into the PNG file itself and come out again', () => {
  // a 1 × 1 PNG, built by hand
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
    const out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4)
    return out
  }
  const header = Buffer.alloc(13); header.writeUInt32BE(1, 0); header.writeUInt32BE(1, 4); header.set([8, 6, 0, 0, 0], 8)
  const png = new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.from([0, 10, 20, 30, 255]))), chunk('IEND', Buffer.alloc(0))]))
  const words = { Title: 'Musterküche', Description: 'Nur Ansicht, nichts geprüft · Entwurf – nicht freigegeben' }
  const out = P.withPngText(png, words)
  assert.deepEqual(P.readPng(out), { width: 1, height: 1, words })
  assert.deepEqual(P.readPng(png), { width: 1, height: 1, words: {} })
  // still a PNG a reader takes: every chunk's check sum holds, the picture's data is untouched, the words come second
  const types = []
  for (let at = 8; at < out.length;) {
    const length = Buffer.from(out).readUInt32BE(at)
    const body = Buffer.from(out.subarray(at + 4, at + 8 + length))
    assert.equal(Buffer.from(out).readUInt32BE(at + 8 + length), crc32(body), `check sum of ${body.subarray(0, 4)}`)
    types.push(body.subarray(0, 4).toString('latin1'))
    at += 12 + length
  }
  assert.deepEqual(types, ['IHDR', 'iTXt', 'iTXt', 'IDAT', 'IEND'])
  assert.equal(P.readPng(new Uint8Array([1, 2, 3])), null)
  assert.deepEqual(P.withPngText(new Uint8Array([1, 2, 3]), words), new Uint8Array([1, 2, 3]), 'what is no PNG is left alone')
})

/** Per place of a part's geometry: its corners (x, y, z) with their pattern coordinate (u, v) */
function corners(built) {
  const pos = built.geometry.getAttribute('position'), uv = built.geometry.getAttribute('uv')
  const out = {}
  for (const g of built.geometry.groups) {
    out[built.places[g.materialIndex]] = Array.from({ length: g.count }, (_, k) => ({ p: [pos.getX(g.start + k), pos.getY(g.start + k), pos.getZ(g.start + k)], uv: [uv.getX(g.start + k), uv.getY(g.start + k)] }))
  }
  return out
}
/** The part's axis (0 x, 1 y, 2 z) the pattern's u follows on these corners: the one u changes with by 1 mm per mm */
function uAxis(cs) {
  for (const axis of [0, 1, 2]) {
    if (cs.every((c) => Math.abs((c.uv[0] - cs[0].uv[0]) - (c.p[axis] - cs[0].p[axis])) < 1e-3) && cs.some((c) => c.p[axis] !== cs[0].p[axis])) return axis
  }
  return -1
}

test('a part\'s shape is cut into faces, edges and rims, and the pattern\'s u lies along its grain', () => {
  const oak = materials.find((m) => m.id === 'eiche')
  const build = (b) => { const looks = L.partLooks(b, oak); return corners(G.buildPartGeometry(b, looks)) }
  // a lying part 800 × 18 × 400: its faces are min (bottom) and max (top), E1 at the back (z = 0), E2 at the front,
  // E3 at the left, E4 at the right
  const along = build(board('b', { grainDirection: 'width' }))
  assert.deepEqual(Object.keys(along).sort(), ['e1', 'e2', 'e3', 'e4', 'max', 'min'])
  for (const place of Object.keys(along)) assert.equal(along[place].length, 6, `${place}: two triangles`)
  assert.ok(along.max.every((c) => c.p[1] === 9) && along.min.every((c) => c.p[1] === -9))
  assert.ok(along.e1.every((c) => c.p[2] === -200) && along.e2.every((c) => c.p[2] === 200))
  assert.ok(along.e3.every((c) => c.p[0] === -400) && along.e4.every((c) => c.p[0] === 400))
  // grain along the width: u follows x on both faces and on the long edges
  assert.equal(uAxis(along.max), 0)
  assert.equal(uAxis(along.min), 0)
  assert.equal(uAxis(along.e1), 0)
  // turned: u follows z (the depth) — the pattern turns with the direction
  const turned = build(board('b', { grainDirection: 'depth' }))
  assert.equal(uAxis(turned.max), 2)
  assert.equal(uAxis(turned.min), 2)
  assert.equal(uAxis(turned.e3), 2)
  // the pattern is at its real size: 1 mm of part is 1 of the coordinate, on u and on v
  const span = (cs, k) => Math.max(...cs.map((c) => c.uv[k])) - Math.min(...cs.map((c) => c.uv[k]))
  assert.equal(span(along.max, 0), 800)
  assert.equal(span(along.max, 1), 400)

  // a plywood edge: its plies lie across the thickness, so v follows y and starts at the face
  const ply = materials.find((m) => m.id === 'multiplex-birke')
  const shelf = board('s', { materialId: 'multiplex-birke', edgeBanding: { e2: true } })
  const edges = corners(G.buildPartGeometry(shelf, L.partLooks(shelf, ply), { offset: [123, 45] }))
  assert.ok(edges.e1.every((c) => Math.abs(c.uv[1] - (c.p[1] + 9)) < 1e-3), 'v is the height within the 18 mm')
  assert.equal(uAxis(edges.e1), 0)
  // the banded front edge: the band's pattern along the edge
  assert.equal(uAxis(edges.e2), 0)

  // a cut-out gives a rim; a notch at the edge is rim too, not edge
  const holed = board('h', { cutouts: [{ id: 'c', x: 300, z: 150, width: 100, depth: 80 }] })
  const withHole = corners(G.buildPartGeometry(holed, L.partLooks(holed, oak)))
  assert.ok(withHole.rim.length >= 24, 'the four walls of the hole')
  assert.ok(withHole.rim.every((c) => Math.abs(c.p[0]) < 400 && Math.abs(c.p[2]) < 200))
  // no triangle is lost: the same area as the working view's shape draws
  assert.equal(Object.values(along).flat().length, 36)

  // an appliance's front is the side that faces the room's front, also when the part is turned
  assert.deepEqual(G.localFront({ rotation: { x: 0, y: 0, z: 0 } }), { axis: 2, sign: 1 })
  assert.deepEqual(G.localFront({ rotation: { x: 0, y: 0, z: 0 }, front: '-x' }), { axis: 0, sign: -1 })
  assert.deepEqual(G.localFront({ rotation: { x: 0, y: 90, z: 0 } }), { axis: 0, sign: -1 })
  const oven = board('o', { role: 'appliance', width: 600, height: 600, depth: 560 })
  const box = corners(G.buildPartGeometry(oven, L.partLooks(oven, undefined), { front: G.localFront(oven) }))
  assert.ok(box.front.every((c) => c.p[2] === 280), 'the front is the face toward +z')
  // two parts of one material do not show the same piece of wood
  assert.notDeepEqual(G.patternOffset('door-1'), G.patternOffset('door-2'))
})

async function sources(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await sources(path))
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path)
  }
  return out
}

test('guard: the look\'s code is reached only through the one dynamic import, and loads nothing from elsewhere', async () => {
  const files = await sources(ROOT)
  const FOLDER = 'components/views3d/realistic/'
  const DOOR = 'components/views3d/RealisticLook.tsx'
  const offenders = []
  let dynamic = 0
  for (const file of files) {
    const rel = relative(ROOT, file)
    if (rel.startsWith(FOLDER)) continue
    const text = await readFile(file, 'utf8')
    // an import that reaches into the folder: from '…/realistic/…' or import('…/realistic/…')
    for (const m of text.matchAll(/(from\s*|import\s*\(\s*)['"]([^'"]*\/realistic\/[^'"]*)['"]/g)) {
      const isDynamic = m[1].startsWith('import')
      if (rel === DOOR && isDynamic) dynamic++
      else offenders.push(`${rel}: ${m[0]}`)
    }
  }
  assert.deepEqual(offenders, [], 'the realistic look is imported only by components/views3d/RealisticLook.tsx, with import()')
  assert.ok(dynamic >= 1, 'the door asks for it with import()')
  // the scan does find a static import: the door itself is imported the usual way by the canvas
  assert.match(await readFile(join(ROOT, 'components/UnifiedCanvas.tsx'), 'utf8'), /from '\.\/views3d\/RealisticLook'/)

  // nothing fetched at run time: no picture or sky file, no loader, no address
  const fetching = []
  for (const file of files.filter((f) => relative(ROOT, f).startsWith(FOLDER))) {
    const text = (await readFile(file, 'utf8')).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
    if (/\bfetch\s*\(|XMLHttpRequest|TextureLoader|RGBELoader|EXRLoader|HDRLoader|new\s+Image\b|https?:\/\/|\.(?:hdr|exr|jpg|jpeg|png|webp)['"]/.test(text)) fetching.push(relative(ROOT, file))
  }
  assert.deepEqual(fetching, [], 'the realistic look makes its patterns and its light in code')
})

test('every look, light and note has its words in German and in English', () => {
  for (const [lang, words] of Object.entries(WORDS)) {
    for (const name of L.LOOK_NAMES) assert.equal(typeof words.look.name[name], 'string', `${lang}: look.name.${name}`)
    for (const l of V.LIGHT_SETTINGS) assert.equal(typeof words.look.light[l], 'string', `${lang}: look.light.${l}`)
    for (const look of V.VIEW_LOOKS) assert.equal(typeof words.look[look], 'string', `${lang}: look.${look}`)
    for (const what of ['softShadows', 'noContact', 'lowResolution', 'noShadows']) assert.equal(typeof words.look.quality[what], 'string', `${lang}: look.quality.${what}`)
  }
  assert.equal(WORDS.en.look.picture.viewOnly, 'View only, nothing checked')
  assert.equal(WORDS.de.look.picture.viewOnly, 'Nur Ansicht, nichts geprüft')
})
