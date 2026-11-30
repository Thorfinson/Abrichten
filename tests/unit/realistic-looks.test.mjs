// The looks of the realistic view (spec 12, decision 0371; utils/realisticLooks.ts). Before, a part was one flat colour
// and the view drew neither its grain direction, its finish nor its edge banding. Known answers, on an invented
// kitchen run "Musterküche":
//  - every built-in material has a look, and the guard names any that has none (acceptance 3); the table names no
//    material that is not there, and every look's pattern can be made;
//  - a material of the project takes the look of its category, or the one it names; a name this build does not know
//    is no look: neutral grey, and the material is named (acceptance 3);
//  - the pattern runs along the part's grain direction, and turning the direction turns it (acceptance 4) — in the rule
//    and in the picture, whose wood changes less along its u than across it;
//  - the same part raw, oiled and painted gives three different surfaces (acceptance 5); paint takes the part's colour;
//  - a banded edge shows the band (the face's look along the edge), an edge without one the board's core; solid wood
//    shows end grain where the grain meets the edge (acceptance 5);
//  - an appliance is its box in steel with a dark glass front;
//  - a material may name a look in the file: kept, a name this build does not know too; anything but a line is dropped
//    and the load report says so.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../../scripts/lib/app.mjs'

const { materials } = await app('renderer/src/data/materials.ts')
const L = await app('renderer/src/utils/realisticLooks.ts')
const { patternPicture } = await app('renderer/src/components/views3d/realistic/patterns.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await app('renderer/src/utils/loadChanges.ts')
const { SURFACE_FINISHES } = await app('renderer/src/types/furniture.ts')

const byId = (id) => materials.find((m) => m.id === id)
/** A lying part 800 × 18 × 400 */
const part = (extra = {}) => ({ id: 'p', name: 'Boden', width: 800, height: 18, depth: 400, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'eiche', color: '#336699', ...extra })

test('every built-in material has a look; the guard names any that has none', () => {
  const without = materials.filter((m) => L.lookNameOf(m) === null).map((m) => `${m.id} (${m.nameEn})`)
  assert.deepEqual(without, [], `built-in materials without a look in utils/realisticLooks MATERIAL_LOOKS: ${without.join(', ')}`)
  // by its own row in the table, not by the fallback of its category
  const byCategoryOnly = materials.filter((m) => !L.MATERIAL_LOOKS[m.id]).map((m) => m.id)
  assert.deepEqual(byCategoryOnly, [])
  // the table names no material that is not there, and only looks there are
  const ids = new Set(materials.map((m) => m.id))
  assert.deepEqual(Object.keys(L.MATERIAL_LOOKS).filter((id) => !ids.has(id)), [])
  for (const [id, name] of Object.entries(L.MATERIAL_LOOKS)) assert.ok(L.isLookName(name), `${id}: ${name}`)
  // the guard does find one: a material the table does not know has no row
  assert.equal(L.MATERIAL_LOOKS['nussbaum'], undefined)
})

test('every look says how it takes light and names a pattern that can be made', () => {
  for (const name of L.LOOK_NAMES) {
    const look = L.LOOKS[name]
    assert.ok(L.PATTERNS.includes(look.pattern), `${name}: pattern ${look.pattern}`)
    assert.ok(look.roughness > 0 && look.roughness <= 1, `${name}: roughness`)
    assert.ok(look.metalness === 0 || look.metalness === 1, `${name}: metal or not`)
    if (look.core) assert.ok(L.PATTERNS.includes(look.core.pattern), `${name}: core`)
  }
  // metal is metal, glass is see-through, wood is matt as it comes
  assert.equal(L.LOOKS.steel.metalness, 1)
  assert.ok(L.LOOKS.glass.opacity < 1)
  assert.ok(L.LOOKS.oak.roughness > 0.7)
  assert.ok(L.LOOKS.marble.roughness < 0.4, 'polished stone is glossy')
  for (const pattern of L.PATTERNS) {
    const pic = patternPicture({ ...L.NO_LOOK_SURFACE, pattern, color: '#b08050', figure: 0.5, ringMm: 4, pores: 0.5, knots: 4, staveMm: 60 })
    assert.equal(pic.data.length, pic.width * pic.height * 4, pattern)
    assert.ok(pic.mmU > 0 && pic.mmV > 0, pattern)
    assert.ok(pic.data.some((v, i) => i % 4 !== 3 && v > 0), `${pattern}: not black`)
  }
})

test('a material of the project takes the look of its category, or the one it names; an unknown name is no look', () => {
  const own = (extra) => ({ id: 'own-1', name: 'Eigenes', nameEn: 'Own', category: 'panel', color: '#6b4a32', grain: false, ...extra })
  assert.equal(L.lookNameOf(own({})), 'mdf')
  assert.equal(L.lookNameOf(own({ grain: true })), 'veneer')
  assert.equal(L.lookNameOf(own({ category: 'solid_wood', grain: true })), 'beech')
  assert.equal(L.lookNameOf(own({ category: 'stone' })), 'stone')
  assert.equal(L.lookNameOf(own({ category: 'glass' })), 'glass')
  assert.equal(L.lookNameOf(own({ category: 'metal' })), 'steel')
  // it names one: that one, whatever its category
  assert.equal(L.lookNameOf(own({ look: 'marble' })), 'marble')
  assert.equal(L.faceSurface(own({ look: 'marble' }), undefined, '#000000').pattern, 'veins')
  assert.equal(L.faceSurface(own({ look: 'marble' }), undefined, '#000000').color, '#6b4a32', 'in its own colour')
  // a name this build does not know, a category it does not know, no material at all: no look, never a guess
  assert.equal(L.lookNameOf(own({ look: 'terrazzo' })), null)
  assert.equal(L.lookNameOf(own({ category: 'textile' })), null)
  assert.equal(L.lookNameOf(undefined), null)
  const grey = L.faceSurface(own({ look: 'terrazzo' }), 'oiled', '#ff0000')
  assert.equal(grey.look, null)
  assert.equal(grey.color, L.NO_LOOK_COLOR)
  assert.equal(grey.pattern, 'plain')
  assert.deepEqual(grey.tint, [1, 1, 1], 'a finish does not dress what has no look')
  // the view names them: each material once, a missing one by its id; an appliance is drawn as an appliance
  const parts = [{ materialId: 'own-1' }, { materialId: 'eiche' }, { materialId: 'own-1' }, { materialId: 'weg' }, { materialId: 'weg', role: 'appliance' }]
  const found = (id) => (id === 'own-1' ? own({ look: 'terrazzo' }) : byId(id))
  assert.deepEqual(L.withoutLook(parts, found).map((x) => [x.id, x.material?.name]), [['own-1', 'Eigenes'], ['weg', undefined]])
  assert.deepEqual(L.withoutLook([{ materialId: 'eiche' }, { materialId: 'granit' }], byId), [])
})

test('the pattern runs along the part\'s grain direction; turning the direction turns it', () => {
  const oak = byId('eiche')
  // along the width, then turned: along the depth
  assert.equal(L.patternAxis(part({ grainDirection: 'width' }), oak), 'width')
  assert.equal(L.patternAxis(part({ grainDirection: 'depth' }), oak), 'depth')
  assert.equal(L.partLooks(part({ grainDirection: 'width' }), oak).max.along, 'width')
  assert.equal(L.partLooks(part({ grainDirection: 'depth' }), oak).max.along, 'depth')
  assert.equal(L.partLooks(part({ grainDirection: 'depth' }), oak).min.along, 'depth')
  // a side panel: its face is height × depth
  const side = { width: 18, height: 720, depth: 400 }
  assert.equal(L.patternAxis({ ...side, grainDirection: 'height' }, oak), 'height')
  assert.equal(L.patternAxis({ ...side, grainDirection: 'depth' }, oak), 'depth')
  // no direction given: the longer side of the face; a direction through the thickness means nothing there
  assert.equal(L.patternAxis(part(), oak), 'width')
  assert.equal(L.patternAxis(side, oak), 'height')
  assert.equal(L.patternAxis(part({ grainDirection: 'height' }), oak), 'width')
  // a material without a grain has no direction to follow
  assert.equal(L.patternAxis(part({ grainDirection: 'depth' }), byId('mdf')), 'width')

  // the picture: wood changes little along u (the grain) and much across it
  const pic = patternPicture(L.faceSurface(oak, undefined, '#000000'))
  let along = 0, across = 0, n = 0
  for (let j = 0; j < pic.height - 1; j += 3) {
    for (let i = 0; i < pic.width - 1; i += 3) {
      const k = (j * pic.width + i) * 4
      along += Math.abs(pic.data[k + 1] - pic.data[k + 4 + 1])
      across += Math.abs(pic.data[k + 1] - pic.data[k + pic.width * 4 + 1])
      n++
    }
  }
  assert.ok(across / n > 2 * (along / n), `the grain runs along u: change along ${(along / n).toFixed(2)}, across ${(across / n).toFixed(2)}`)
  // per millimetre the difference is larger still: a repeat is longer along the grain than across
  assert.ok(pic.mmU > pic.mmV)
  // the same surface gives the same picture
  assert.deepEqual(patternPicture(L.faceSurface(oak, undefined, '#000000')).data.slice(0, 4000), pic.data.slice(0, 4000))
})

test('the same part raw, oiled and painted gives three different surfaces', () => {
  const oak = byId('eiche')
  const raw = L.faceSurface(oak, 'raw', '#336699')
  const oiled = L.faceSurface(oak, 'oiled', '#336699')
  const painted = L.faceSurface(oak, 'painted', '#336699')
  assert.equal(new Set([raw, oiled, painted].map(L.surfaceKey)).size, 3)
  // raw is matt and the wood as it comes; not given is drawn the same
  assert.equal(raw.roughness, L.LOOKS.oak.roughness)
  assert.deepEqual(raw.tint, [1, 1, 1])
  assert.equal(L.surfaceKey(L.faceSurface(oak, undefined, '#336699')), L.surfaceKey(raw))
  // oil deepens the colour and adds a low sheen; the grain stays
  assert.ok(oiled.tint.every((c) => c < 1) && oiled.roughness < raw.roughness)
  assert.equal(oiled.pattern, 'wood')
  assert.equal(L.patternKey(oiled), L.patternKey(raw), 'the same picture under the oil')
  // wax likewise; lacquer is glossier and lies over it as a coat
  const waxed = L.faceSurface(oak, 'waxed', '#336699'), lacquered = L.faceSurface(oak, 'lacquered', '#336699')
  assert.ok(waxed.roughness < raw.roughness)
  assert.ok(lacquered.roughness < oiled.roughness && lacquered.coat > 0)
  // paint takes the paint's colour, the part's, and hides the grain; film and melamine are smooth and even
  assert.equal(painted.color, '#336699')
  assert.equal(painted.pattern, 'plain')
  for (const kind of ['filmFaced', 'melamine']) {
    const s = L.faceSurface(byId('spanplatte'), kind, '#F2F2F2')
    assert.equal(s.pattern, 'plain', kind)
    assert.equal(s.color, '#f2f2f2', kind)
    assert.ok(s.roughness <= 0.5, kind)
  }
  // a finish never makes a material rougher than it is
  assert.equal(L.faceSurface(byId('granit'), 'sealed', '#000000').roughness, L.LOOKS.granite.roughness)
  // every finish the model knows gives a surface
  for (const kind of SURFACE_FINISHES) assert.ok(L.surfaceKey(L.faceSurface(oak, kind, '#336699')), kind)
  // a face with a finish of its own differs from the other
  const twoFaced = L.partLooks(part(), oak, { kind: 'oiled', faces: { min: 'raw' } })
  assert.notEqual(L.surfaceKey(twoFaced.min.surface), L.surfaceKey(twoFaced.max.surface))
  assert.equal(L.surfaceKey(twoFaced.min.surface), L.surfaceKey(raw))
})

test('a banded edge shows its band, an edge without one the core; solid wood shows end grain', () => {
  const ply = byId('multiplex-birke')
  const shelf = part({ materialId: 'multiplex-birke', grainDirection: 'width', edgeBanding: { e2: true } })
  const looks = L.partLooks(shelf, ply, { kind: 'lacquered' })
  // the banded front edge (E2 runs along the face's first axis, the width): the face's look, along the edge
  assert.equal(L.surfaceKey(looks.e2.surface), L.surfaceKey(looks.max.surface))
  assert.equal(looks.e2.along, 'width')
  // the other edges and the rim of a cut-out: the plies, lying across the thickness
  for (const e of ['e1', 'e3', 'e4', 'rim']) {
    assert.equal(looks[e].surface.pattern, 'plies', e)
    assert.equal(looks[e].across, 'height', e)
    assert.equal(looks[e].surface.coat, 0, `${e}: the core is sawn, not lacquered`)
  }
  assert.notEqual(L.surfaceKey(looks.e2.surface), L.surfaceKey(looks.e1.surface), 'a banded edge differs from an unbanded one')
  // each board its own core
  assert.equal(L.coreSurface(byId('mdf')).pattern, 'fibre')
  assert.equal(L.coreSurface(byId('spanplatte')).pattern, 'chips')
  assert.equal(L.coreSurface(byId('hpl-kompakt')).color, '#3a2f2a')
  assert.equal(L.coreSurface(byId('eiche')), null, 'solid wood is the same right through')
  assert.equal(L.coreSurface(byId('granit')), null)
  // sealed edges: the core still, with a sheen; painted and stated as sealed: the paint goes round
  assert.ok(L.coreSurface(ply, true).roughness < L.coreSurface(ply).roughness)
  const door = L.partLooks(part({ materialId: 'mdf' }), byId('mdf'), { kind: 'painted', sealedEdges: true })
  assert.equal(door.e1.surface.color, '#336699')
  assert.equal(L.partLooks(part({ materialId: 'mdf' }), byId('mdf'), { kind: 'painted' }).e1.surface.pattern, 'fibre', 'painted faces, sawn edges')

  // solid oak, grain along the width: the long edges show the grain, the ends (E3, E4 face along the width) end grain
  const oak = L.partLooks(part({ grainDirection: 'width' }), byId('eiche'), { kind: 'oiled' })
  assert.equal(oak.e1.surface.pattern, 'wood')
  assert.equal(oak.e1.along, 'width')
  assert.equal(oak.e3.surface.pattern, 'endGrain')
  assert.equal(oak.e4.surface.pattern, 'endGrain')
  assert.ok(oak.e3.surface.tint[0] < 1, 'the oil goes round')
  // turned: now the other two
  const turned = L.partLooks(part({ grainDirection: 'depth' }), byId('eiche'))
  assert.equal(turned.e1.surface.pattern, 'endGrain')
  assert.equal(turned.e3.surface.pattern, 'wood')
  // stone and steel: the material itself on every side
  const stone = L.partLooks(part({ materialId: 'granit' }), byId('granit'))
  assert.equal(L.surfaceKey(stone.e1.surface), L.surfaceKey(stone.max.surface))
})

test('an appliance is its box in steel with a dark glass front, a steel one when its material is a metal', () => {
  const oven = L.partLooks(part({ role: 'appliance', materialId: 'spanplatte' }), byId('spanplatte'), { kind: 'painted' })
  assert.equal(oven.front.surface, L.APPLIANCE_GLASS)
  for (const place of ['min', 'max', 'e1', 'e2', 'e3', 'e4', 'rim']) assert.equal(oven[place].surface, L.APPLIANCE_BODY, place)
  assert.equal(L.APPLIANCE_BODY.metalness, 1)
  assert.ok(L.APPLIANCE_GLASS.roughness < 0.2)
  assert.equal(L.partLooks(part({ role: 'appliance', materialId: 'stahl' }), byId('stahl')).front.surface, L.APPLIANCE_STEEL)
  // also one whose material is not there: it is drawn as an appliance, not grey
  assert.equal(L.partLooks(part({ role: 'appliance', materialId: 'weg' }), undefined).front.surface, L.APPLIANCE_GLASS)
})

test('an appliance of stone or ceramic is drawn in its material, not as a steel box with a glass front', () => {
  // a ceramic sink is the thing itself (decision 0374): every place takes the material's look, as on any part
  const sink = L.partLooks(part({ role: 'appliance', materialId: 'keramik' }), byId('keramik'))
  const plain = L.partLooks(part({ materialId: 'keramik' }), byId('keramik'))
  for (const place of ['min', 'max', 'e1', 'e2', 'e3', 'e4', 'rim', 'front']) {
    assert.equal(L.surfaceKey(sink[place].surface), L.surfaceKey(plain[place].surface), place)
    assert.notEqual(sink[place].surface, L.APPLIANCE_GLASS, place)
    assert.notEqual(sink[place].surface, L.APPLIANCE_BODY, place)
  }
})

test('a material may name a look in the file: kept as written, and anything but a line is dropped and said', () => {
  const file = (look) => ({
    id: 'mk', name: 'Musterküche', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    customMaterials: [{ id: 'nuss', name: 'Nussbaum furniert', nameEn: 'Walnut veneer', category: 'panel', density: 650, eModul: 9000, bendingStrength: 30, defaultThickness: [19], color: '#6b4a32', grain: true, ...(look === undefined ? {} : { look }) }],
    assemblies: []
  })
  const load = (look) => { const raw = file(look); return { raw, project: validateProject(structuredClone(raw)) } }
  // a look this build knows, and one it does not (a newer build's): both stay, and loading has nothing to say
  for (const name of ['oakVeneer', 'terrazzo']) {
    const { raw, project } = load(name)
    assert.equal(project.customMaterials[0].look, name)
    assert.deepEqual(describeLoadChanges(raw, project), [])
  }
  assert.equal(L.lookNameOf(load('oakVeneer').project.customMaterials[0]), 'oakVeneer')
  assert.equal(L.lookNameOf(load('terrazzo').project.customMaterials[0]), null)
  // without the field nothing is added: an old file is as it was
  const old = load(undefined)
  assert.equal('look' in old.project.customMaterials[0], false)
  assert.deepEqual(describeLoadChanges(old.raw, old.project), [])
  // no line: dropped, and the load report names the field
  for (const bad of [7, '', '   ', 'a\nb', 'x'.repeat(41), { name: 'oak' }]) {
    const { raw, project } = load(bad)
    assert.equal('look' in project.customMaterials[0], false, JSON.stringify(bad))
    const said = describeLoadChanges(raw, project)
    assert.equal(said.length, 1, JSON.stringify(bad))
    assert.equal(said[0].field, 'look')
  }
  assert.equal(L.cleanLookName('  oak '), 'oak')
})
