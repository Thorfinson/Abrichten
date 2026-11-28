// The DXF with everything the workshop gets from one part (specs 03, 05, 07, 08 together): a grain direction the
// statics relies on (GRAIN_REQUIRED), a cutout that says what it is for (TEXT), drillings from a joint (DRILL_*)
// and a groove (MACHINING_*). One file holds all of them, and it is well formed: the layer table counts the layers
// it lists, every entity sits on a listed layer, the sections close and the file ends with EOF.
// Invented shelf unit "Musterregal".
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
const { exportDxf } = await import('../../src/renderer/src/utils/dxf.ts')
const { collectDrillings, DEFAULT_ROWS } = await import('../../src/renderer/src/utils/drillings.ts')
const { jointMachining } = await import('../../src/renderer/src/utils/machining.ts')

const board = (id, name, x, y, z, width, height, depth, extra = {}) => ({
  id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', ...extra
})
// birch plywood differs along and across its grain: the statics relies on the side's direction (spec 03)
const side = board('side', 'Seite', 0, 0, 0, 18, 720, 300, {
  materialId: 'multiplex-birke', grainDirection: 'height',
  cutouts: [{ id: 'c1', shape: 'circle', x: 100, z: 100, width: 60, depth: 60, purpose: 'Kabeldurchlass' }],
  machining: [{ id: 'g1', kind: 'groove', edge: 'e1', face: 'max', offset: 10, width: 8, depth: 6 }]
})
const bottom = board('bottom', 'Boden', 18, 0, 0, 564, 18, 300)
const joint = { id: 'j', type: 'screw', boardA: 'bottom', boardB: 'side', position: { x: 0, y: 0, z: 0 },
  fasteners: [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] }
const project = { assemblies: [{ id: 'a', name: 'Musterregal', visible: true, boards: [side, bottom], joints: [joint] }] }

/** The DXF as group code / value pairs */
const pairs = (dxf) => {
  const l = dxf.split('\n')
  const out = []
  for (let i = 0; i + 1 < l.length; i += 2) out.push([l[i], l[i + 1]])
  return { lines: l, out }
}

test('one DXF holds the required grain, the cutout purpose, the drillings and the groove, and is well formed', () => {
  const plan = collectDrillings(project, { ...DEFAULT_ROWS, mode: 'off' })
  const dxf = exportDxf([side, bottom], undefined, undefined, { workshop: { drillings: plan.byBoard, fromJoints: jointMachining(project) } })
  const { lines, out } = pairs(dxf)

  // well formed: code/value pairs, numeric codes, sections closed, EOF last
  assert.equal(lines.length % 2, 0, 'an even number of lines')
  assert.ok(out.every(([code]) => /^-?\d+$/.test(code.trim())), 'every code is a number')
  const sections = out.filter(([c, v]) => c === '0' && v === 'SECTION').length
  assert.equal(out.filter(([c, v]) => c === '0' && v === 'ENDSEC').length, sections)
  assert.deepEqual(out[out.length - 1], ['0', 'EOF'])

  // the layer table: its count equals the layers it lists, and every entity uses one of them
  const tableAt = out.findIndex(([c, v], i) => c === '2' && v === 'LAYER' && out[i - 1]?.[1] === 'TABLE')
  assert.equal(out[tableAt + 1][0], '70')
  const declared = Number(out[tableAt + 1][1])
  const listed = []
  for (let i = tableAt; i < out.length && !(out[i][0] === '0' && out[i][1] === 'ENDTAB'); i++) {
    if (out[i][0] === '0' && out[i][1] === 'LAYER' && out[i + 1][0] === '2') listed.push(out[i + 1][1])
  }
  assert.equal(listed.length, declared, `the table says ${declared} layers and lists ${listed.join(', ')}`)
  assert.equal(new Set(listed).size, listed.length, 'no layer twice')
  for (const name of ['GRAIN_REQUIRED', 'TEXT', 'DRILL_FACE', 'DRILL_REVERSE', 'DRILL_EDGE', 'DRILL', 'MACHINING_FACE', 'MACHINING_REVERSE', 'MITER']) {
    assert.ok(listed.includes(name), `layer ${name} is defined`)
  }
  const entitiesAt = out.findIndex(([c, v]) => c === '2' && v === 'ENTITIES')
  const used = new Map()
  for (let i = entitiesAt; i < out.length; i++) {
    if (out[i][0] !== '0' || ['SEQEND', 'ENDSEC', 'EOF'].includes(out[i][1])) continue
    const layer = out.slice(i + 1).find(([c]) => c === '8')?.[1]
    used.set(layer, (used.get(layer) ?? 0) + 1)
    assert.ok(listed.includes(layer), `${out[i][1]} on ${layer}, which the table lists`)
  }

  // what it holds
  assert.ok((used.get('GRAIN_REQUIRED') ?? 0) >= 1, 'the grain arrow on the layer of a required direction')
  assert.ok(lines.some((l) => /grain direction required \(statics\)/.test(l)), 'and the part text says so')
  assert.ok(lines.includes('Kabeldurchlass'), 'the cutout says what it is for (TEXT)')
  const drilled = (used.get('DRILL_FACE') ?? 0) + (used.get('DRILL_REVERSE') ?? 0) + (used.get('DRILL_EDGE') ?? 0) + (used.get('DRILL') ?? 0)
  assert.ok(drilled >= 6, `the screws drill both parts (${drilled})`)
  const listedDrillings = [...plan.byBoard.values()].reduce((n, l) => n + l.length, 0)
  assert.ok(listedDrillings >= 6)
  assert.ok((used.get('MACHINING_FACE') ?? 0) + (used.get('MACHINING_REVERSE') ?? 0) >= 1, 'the groove')
})

test('the project\'s own materials still tell a required grain through the options', () => {
  const own = { id: 'ply', name: 'Sperrholz', nameEn: 'Plywood', category: 'panel', density: 650, eModul: 9000, bendingStrength: 40,
    eModulAcross: 3000, bendingStrengthAcross: 20, grain: true, defaultThickness: [18], color: '#ddc' }
  const part = board('p', 'Seite', 0, 0, 0, 18, 720, 300, { materialId: 'ply', grainDirection: 'height' })
  assert.match(exportDxf([part], undefined, undefined, { customMaterials: [own] }), /grain direction required \(statics\)/)
  assert.doesNotMatch(exportDxf([part]), /grain direction required/, 'an unknown material: not known to be required')
})
