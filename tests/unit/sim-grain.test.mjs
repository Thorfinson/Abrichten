// Guards the grain direction in the structural check (spec 03, decisions 0060 and 0061): a material may give its
// stiffness and strength across the grain, and the check uses them for every category, plywood and OSB as well as
// solid wood; a material with one value is computed as before; a part whose rating depends on a grain direction it
// does not have is "not checked", never "ok"; a wrong rotation of a part whose direction the check relies on turns red.
import { test } from 'node:test'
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
const { simulateStatics } = await import('../../src/renderer/src/services/static-sim.ts')
const { plateRigidity, plateRigidityEitherWay } = await import('../../src/renderer/src/services/static-fe.ts')
const { getMaterialById, permanentMaterial, cleanMaterialValues, grainDependent } = await import('../../src/renderer/src/data/materials.ts')
const { grainUse } = await import('../../src/renderer/src/utils/grainUse.ts')
const { contactText, notCheckedText, translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { readFileSync } = await import('node:fs')
const en = translateFrom(JSON.parse(readFileSync(new URL('../../src/renderer/src/i18n/en.json', import.meta.url), 'utf8')))

const board = (id, w, h, d, pos, extra = {}) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'buche', color: '#fff', ...extra
})
const screw = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: [{ id: 's', type: 'wood_screw', diameter: 4, length: 100, quantity: 4, headType: 'countersunk', material: 'steel' }] })
const near = (a, b, rel = 1e-9, msg = '') => assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-12), `${msg} ${a} ≠ ${b}`)

/** A shelf of `shelf` screwed between two beech sides standing upright with their grain, 20 kg on it, and `more` */
const cabinet = (shelf = {}, options = {}, more = []) => simulateStatics([
  board('left', 18, 720, 300, [0, 0, 0], { grainDirection: 'height' }),
  board('right', 18, 720, 300, [582, 0, 0], { grainDirection: 'height' }),
  board('shelf', 564, 19, 300, [18, 400, 0], shelf),
  ...more
], { payloadKg: 20, joints: [screw('shelf', 'left'), screw('shelf', 'right')], ...options })

test('regression: solid wood with one value gives the numbers it gave before the values across the grain', () => {
  // recorded with the code before spec 03 (the fixed EN 338 ratios across the grain); unchanged to the last digit. The
  // utilisation of the two posts and the rail on edge was recorded again with decision 0314: a slender standing part is
  // rated by the forces in its sections, not by the stresses of its grid (before: 0.030407963320612907,
  // 0.029120376333594322 and 0.015996262431144714). The oak top on two posts was recorded again with decision 0398: it
  // bears on the middles of the posts' tops, not over them, so it spans 760 mm, not 720, and its load reaches the posts
  // at their middles (before: the post 0.016003629192709923; the top warning, 0.9421864151954651, sag 0.5881578939115237).
  // All were recorded again with decision 0399: beech and oak have the modulus of their classes D35 and D30 (12000 and 11000,
  // were 14000 and 12000), so the beech shelf sags 17 % more (0.34788353519753085); across the grain and in shear the
  // values of the class, shear with k_cr: the beech shelf across its grain 2.384 (2.4524269104003906), the spruce rail on
  // edge in shear 3.5 % (0.027159685268998146), the oak top across its grain 0.910, a warning (critical, 1.0906364917755127;
  // f_t,90,k 0.6 of D30 against 30 / 60), its sides 0.2 % (0.0017398268853012805 and 0.001994454301893711). Then again with
  // decision 0400, buckling by the column rule of EN 1995-1-1: the sides 0.32 % (0.2 %), the posts 3.18 % and 1.18 % (3.04 %, 1.0 %)
  const before = {
    'shelf-width:left': { status: 'ok', uMax: 0.0031762761554163057, deflectionMm: 0, totalLoadN: 136.91510928009023 },
    'shelf-width:shelf': { status: 'ok', uMax: 0.0487823523581028, deflectionMm: 0.4058641243978454, totalLoadN: 218.90677536 },
    'shelf-depth:left': { status: 'ok', uMax: 0.0031762761556145846, deflectionMm: 0, totalLoadN: 136.9151092870704 },
    'shelf-depth:shelf': { status: 'critical', uMax: 2.3843040466308594, deflectionMm: 11.958733784955589, totalLoadN: 218.90677536 },
    'rail:pL': { status: 'ok', uMax: 0.031835634261369705, deflectionMm: 0, totalLoadN: 156.8407103999936 },
    'rail:rail': { status: 'ok', uMax: 0.03546974062919617, deflectionMm: 0.053512992759384, totalLoadN: 304.18848 },
    'oaktop:p1': { status: 'ok', uMax: 0.011849858798086643, deflectionMm: 0, totalLoadN: 145.7609040001528 },
    'oaktop:top': { status: 'warning', uMax: 0.9095804691314697, deflectionMm: 0.7056046836212692, totalLoadN: 276.79896 }
  }
  const now = {}
  const keep = (name, sim, ids) => { for (const id of ids) now[`${name}:${id}`] = sim.results.get(id) }
  for (const g of ['width', 'depth']) keep(`shelf-${g}`, cabinet({ grainDirection: g }), ['left', 'shelf'])
  const timber = { materialId: 'fichte' }
  keep('rail', simulateStatics([
    board('pL', 40, 720, 40, [0, 0, 0], { ...timber, grainDirection: 'height' }),
    board('pR', 40, 720, 40, [640, 0, 0], { ...timber, grainDirection: 'height' }),
    board('rail', 600, 100, 40, [40, 600, 0], { ...timber, grainDirection: 'width', loadKg: 30 })
  ], { payloadKg: 20, joints: [screw('rail', 'pL'), screw('rail', 'pR')] }), ['pL', 'rail'])
  const oak = { materialId: 'eiche' }
  keep('oaktop', simulateStatics([
    board('p1', 40, 700, 40, [0, 0, 130], { ...oak, grainDirection: 'height' }),
    board('p2', 40, 700, 40, [760, 0, 130], { ...oak, grainDirection: 'height' }),
    board('top', 800, 20, 300, [0, 700, 0], { ...oak, grainDirection: 'width', loadKg: 25 })
  ], { payloadKg: 20 }), ['p1', 'top'])
  for (const [key, b] of Object.entries(before)) {
    const r = now[key]
    assert.equal(r.status, b.status, key)
    near(r.uMax, b.uMax, 1e-12, `${key} uMax`)
    near(r.deflectionMm, b.deflectionMm, 1e-12, `${key} deflection`)
    near(r.totalLoadN, b.totalLoadN, 1e-12, `${key} load`)
  }
  // the plate rigidity of beech under permanent load, grain along x and z, with the modulus of D35 (decision 0399; with
  // 14000 every term was 14 / 12 of these)
  const beech = permanentMaterial(getMaterialById('buche'))
  assert.deepEqual(plateRigidity(beech, 'x', 19), { Da: 4309860.924932976, Db: 143662.0308310992, D1: 57464.81233243968, Dab: 267929.6875 })
  assert.deepEqual(plateRigidity(beech, 'z', 19), { Da: 143662.0308310992, Db: 4309860.924932976, D1: 57464.81233243968, Dab: 267929.6875 })
})

test('a material with one value is the same in every direction, exactly as before; the same value across changes nothing', () => {
  const chipboard = getMaterialById('spanplatte')
  assert.equal(grainDependent(chipboard), false)
  assert.equal(grainDependent({ ...chipboard, eModulAcross: chipboard.eModul, bendingStrengthAcross: chipboard.bendingStrength }), false)
  assert.equal(grainDependent({ ...chipboard, eModulAcross: 900 }), true)
  assert.equal(grainDependent(getMaterialById('fichte')), true, 'solid wood always: the EN 338 ratios')
  // the grain direction of a chipboard part changes nothing in the check
  const plain = cabinet({ materialId: 'spanplatte' }).results.get('shelf')
  for (const g of ['width', 'depth']) {
    const r = cabinet({ materialId: 'spanplatte', grainDirection: g }).results.get('shelf')
    assert.equal(r.uMax, plain.uMax, g)
    assert.equal(r.deflectionMm, plain.deflectionMm, g)
  }
  // a project panel that gives the same values across is that panel
  const one = { id: 'one', name: 'Eine', nameEn: 'One', category: 'panel', density: 650, eModul: 3000, bendingStrength: 14, defaultThickness: [19], color: '#cccccc', grain: true }
  const same = { ...one, id: 'same', eModulAcross: 3000, bendingStrengthAcross: 14 }
  const a = cabinet({ materialId: 'one', grainDirection: 'depth' }, { customMaterials: [one, same] }).results.get('shelf')
  const b = cabinet({ materialId: 'same', grainDirection: 'depth' }, { customMaterials: [one, same] }).results.get('shelf')
  assert.deepEqual([b.status, b.uMax, b.deflectionMm], [a.status, a.uMax, a.deflectionMm])
})

test('a plate of a panel material with other values across gives another deflection for each direction', () => {
  // birch plywood (data/materials: UPM007CPR, 18 mm across the face grain): the span along the face grain is stiffer
  const along = cabinet({ materialId: 'multiplex-birke', grainDirection: 'width' }).results.get('shelf')
  const across = cabinet({ materialId: 'multiplex-birke', grainDirection: 'depth' }).results.get('shelf')
  assert.ok(across.deflectionMm > 1.2 * along.deflectionMm, `${across.deflectionMm} vs ${along.deflectionMm}`)
  assert.ok(across.deflectionMm < 1.45 * along.deflectionMm, 'about E/E_across = 10000/7452, not 30')
  assert.ok(across.uMax > along.uMax)
  // a project panel with values across behaves the same way, whatever its category
  const ply = { id: 'ply', name: 'Platte', nameEn: 'Panel', category: 'panel', density: 600, eModul: 8000, bendingStrength: 30, eModulAcross: 4000, bendingStrengthAcross: 20, defaultThickness: [19], color: '#cccccc', grain: true }
  const pa = cabinet({ materialId: 'ply', grainDirection: 'width' }, { customMaterials: [ply] }).results.get('shelf')
  const pc = cabinet({ materialId: 'ply', grainDirection: 'depth' }, { customMaterials: [ply] }).results.get('shelf')
  assert.ok(pc.deflectionMm > 1.5 * pa.deflectionMm, `${pc.deflectionMm} vs ${pa.deflectionMm}`)
  // a standing panel: a side with its grain upright buckles less than one with it across
  const sideOf = (g) => simulateStatics([board('side', 18, 1800, 300, [0, 0, 0], { materialId: 'ply', grainDirection: g, loadKg: 300 })], { payloadKg: 0, customMaterials: [ply] }).results.get('side')
  assert.ok(sideOf('depth').uMax > 1.5 * sideOf('height').uMax, `${sideOf('depth').uMax} vs ${sideOf('height').uMax}`)
})

test('a wrong rotation of a part whose direction the check relies on turns the result red', () => {
  // OSB (EN 12369-1, West Fraser UKOSB3DoPv1): ok with its major axis along the span, critical with it across
  assert.equal(cabinet({ materialId: 'osb', grainDirection: 'width' }).results.get('shelf').status, 'ok')
  assert.equal(cabinet({ materialId: 'osb', grainDirection: 'depth' }).results.get('shelf').status, 'critical')
  // beech, the EN 338 ratios
  assert.equal(cabinet({ grainDirection: 'width' }).results.get('shelf').status, 'ok')
  assert.equal(cabinet({ grainDirection: 'depth' }).results.get('shelf').status, 'critical')
})

test('a part whose rating depends on a grain direction it does not have is not checked, never ok; the reason says why', () => {
  for (const [materialId, grain] of [['buche', undefined], ['osb', undefined], ['buche', 'height'], ['osb', 'height']]) {
    const sim = cabinet({ materialId, ...(grain ? { grainDirection: grain } : {}) })
    const r = sim.results.get('shelf')
    assert.equal(r.status, 'notChecked', `${materialId} ${grain}`)
    assert.equal(r.notChecked.reason, 'grain')
    assert.equal(r.notChecked.grain, grain ? 'thickness' : 'missing')
    assert.deepEqual(r.notChecked.ways, [{ along: 'width', mm: 564, status: 'ok' }, { along: 'depth', mm: 300, status: 'critical' }])
    // its numbers are those of the worse way, and its load still goes on to the sides
    const worse = cabinet({ materialId, grainDirection: 'depth' }).results.get('shelf')
    assert.equal(r.uMax, worse.uMax)
    assert.deepEqual([...new Set(r.reactions.map((x) => x.to))].sort(), ['left', 'right'])
    assert.equal(sim.results.get('left').status, 'ok')
  }
  const missing = cabinet({}).results.get('shelf')
  assert.equal(notCheckedText(missing, en), 'not checked: no grain direction is set, and the rating depends on it (grain along 564 mm: ok; grain along 300 mm: critical). Set the direction in the properties card.')
  assert.match(notCheckedText(cabinet({ grainDirection: 'height' }).results.get('shelf'), en), /^not checked: the grain direction is set along the thickness, where it means nothing/)
  // its contact reports cannot say whether it needs them: class unknown, and why
  const sides = [board('left', 18, 720, 300, [0, 0, 0], { grainDirection: 'height' }), board('right', 18, 720, 300, [582, 0, 0], { grainDirection: 'height' })]
  const oneScrew = simulateStatics([...sides, board('shelf', 564, 19, 300, [18, 400, 0], { materialId: 'multiplex-birke' })],
    { payloadKg: 20, joints: [{ ...screw('shelf', 'left'), fasteners: [] }, screw('shelf', 'right')] })
  assert.equal(oneScrew.results.get('shelf').notChecked?.reason, 'grain')
  const c = oneScrew.contacts.find((x) => x.a === 'shelf')
  assert.deepEqual([c.class, c.why.code], ['unknown', 'grainUnknown'])
  assert.equal(contactText(c, en, (id) => id).line.includes('shelf is not checked (no usable grain direction, the rating depends on it)'), true)
})

test('a part without a direction whose rating is the same either way keeps it, with the numbers of the worse way', () => {
  const none = cabinet({ materialId: 'multiplex-birke' }).results.get('shelf')
  const across = cabinet({ materialId: 'multiplex-birke', grainDirection: 'depth' }).results.get('shelf')
  assert.equal(none.status, 'ok')
  assert.equal(none.notChecked, undefined)
  assert.deepEqual([none.uMax, none.deflectionMm], [across.uMax, across.deflectionMm])
  // a layer without a direction stiffens the board under it only as much as its weaker way
  const beech = permanentMaterial(getMaterialById('buche'))
  const either = plateRigidityEitherWay(beech, 19), x = plateRigidity(beech, 'x', 19), z = plateRigidity(beech, 'z', 19)
  assert.deepEqual(either, { Da: Math.min(x.Da, z.Da), Db: Math.min(x.Db, z.Db), D1: Math.min(x.D1, z.D1), Dab: Math.min(x.Dab, z.Dab) })
  const chip = permanentMaterial(getMaterialById('spanplatte'))
  assert.deepEqual(plateRigidityEitherWay(chip, 19), plateRigidity(chip, undefined, 19), 'one value: no change')
  // a beech liner without a direction on a plywood shelf: the shelf sags as with the liner's weaker way, more than with
  // the liner's grain along the span; the liner itself is rated where both ways agree
  const lined = (liner) => cabinet({ materialId: 'multiplex-birke', grainDirection: 'width' }, {}, [board('liner', 564, 10, 300, [18, 419, 0], liner)])
  const unknown = lined({}), along = lined({ grainDirection: 'width' })
  assert.ok(unknown.results.get('shelf').deflectionMm > along.results.get('shelf').deflectionMm)
  assert.equal(unknown.results.get('liner').status, 'ok')
})

test('a layer whose material lacks a value stays not checked; it is not rated by the board it lies on', () => {
  const bad = { id: 'bad', name: 'Ohne', nameEn: 'Without', category: 'panel', density: 600, eModul: 3000, bendingStrength: 0, defaultThickness: [10], color: '#cccccc', grain: false }
  const r = cabinet({ materialId: 'multiplex-birke', grainDirection: 'width' }, { customMaterials: [bad] }, [board('liner', 564, 10, 300, [18, 419, 0], { materialId: 'bad' })]).results.get('liner')
  // before, the liner was "critical" at an infinite utilisation: rated from the shelf's bending with a strength of 0
  assert.equal(r.status, 'notChecked')
  assert.deepEqual(r.notChecked, { reason: 'materialValues', missing: ['bendingStrength'] })
  assert.ok(Number.isFinite(r.uMax))
})

test('the rule how the check uses a direction: none, required, missing, along the thickness', () => {
  const shelf = { width: 564, height: 19, depth: 300 }
  assert.equal(grainUse({ ...shelf, grainDirection: 'width' }, getMaterialById('spanplatte')), 'none')
  assert.equal(grainUse({ ...shelf, grainDirection: 'width' }, getMaterialById('multiplex-birke')), 'required')
  assert.equal(grainUse({ ...shelf, grainDirection: 'depth' }, getMaterialById('fichte')), 'required')
  assert.equal(grainUse(shelf, getMaterialById('fichte')), 'missing')
  assert.equal(grainUse({ ...shelf, grainDirection: 'height' }, getMaterialById('osb')), 'thickness')
  assert.equal(grainUse({ ...shelf, grainDirection: 'width' }, undefined), 'none', 'an unknown material is not checked at all')
  assert.equal(grainUse({ ...shelf, grainDirection: 'width' }, { ...getMaterialById('fichte'), bendingStrength: 0 }), 'none', 'nor one without its values')
  // veneered plywood without a source across: one value, the direction does not change the check
  assert.equal(grainUse({ ...shelf, grainDirection: 'width' }, getMaterialById('eiche-furniert')), 'none')
})

test('values across the grain: under permanent load like the ones along; from a file kept when usable, else dropped and reported', () => {
  const ply = getMaterialById('multiplex-birke')
  const long = permanentMaterial(ply)
  near(long.eModulAcross, ply.eModulAcross / 1.8, 1e-12, 'k_def 0.8')
  near(long.bendingStrengthAcross, ply.bendingStrengthAcross * 0.6, 1e-12, 'k_mod 0.6')
  assert.equal(permanentMaterial(getMaterialById('spanplatte')).eModulAcross, undefined)
  assert.deepEqual([cleanMaterialValues({ eModulAcross: 4000 }).eModulAcross, cleanMaterialValues({ bendingStrengthAcross: 20 }).bendingStrengthAcross], [4000, 20])
  for (const bad of ['4000', -1, 0, NaN, null]) assert.equal(cleanMaterialValues({ eModulAcross: bad }).eModulAcross, undefined, String(bad))
  const own = (extra) => ({ id: 'own', name: 'Eigen', nameEn: 'Own', category: 'panel', density: 650, eModul: 3000, bendingStrength: 14, defaultThickness: [19], color: '#cccccc', grain: true, ...extra })
  const file = (m) => ({ id: 'p', name: 'p', assemblies: [], customMaterials: [m] })
  // usable: kept, no report
  const good = own({ eModulAcross: 1500, bendingStrengthAcross: 7 })
  assert.deepEqual(JSON.parse(JSON.stringify(validateProject(file(good)).customMaterials[0])), good)
  assert.deepEqual(describeLoadChanges(file(good), validateProject(file(good))), [])
  // not usable: dropped, and the report says so in words
  const bad = own({ eModulAcross: '1500', bendingStrengthAcross: -7 })
  const changes = describeLoadChanges(file(bad), validateProject(file(bad)))
  assert.deepEqual(changes.map((c) => [c.kind, c.field]), [['removed', 'eModulAcross'], ['removed', 'bendingStrengthAcross']])
  assert.deepEqual(changes.map((c) => formatLoadChange(c, 'de')), ['Eigen: E-Modul quer zur Faser entfernt („1500“)', 'Eigen: Biegefestigkeit quer zur Faser entfernt (-7)'])
})

test('built-in values across the grain only where a source gives them', () => {
  const across = (id) => [getMaterialById(id).eModulAcross, getMaterialById(id).bendingStrengthAcross]
  assert.deepEqual(across('multiplex-birke'), [7452, 34.1], 'UPM007CPR, 18 mm')
  assert.deepEqual(across('osb'), [1980, 8.2], 'EN 12369-1 OSB/3 >10–<18 mm')
  assert.deepEqual([getMaterialById('osb').eModul, getMaterialById('osb').bendingStrength, getMaterialById('osb').grain], [4930, 16.4, true])
  // no source across: one value
  for (const id of ['eiche-furniert', 'buche-furniert', 'mdf', 'spanplatte', 'hdf', 'hpl-kompakt', 'buche', 'fichte']) assert.deepEqual(across(id), [undefined, undefined], id)
})
