// A panel hung on fittings is held where its joints say so (decision 0303, after decision 0124): a fitting entered only
// as hardware on the panel says neither which part it hangs on nor where, and holds nothing — the statics names it, and
// the evaluation script says so as the window does. Entered as the fastener of the butt joint it makes (a flat
// connector per fitting, with its size), the joint carries the panel, its strength not checked. Invented end panel
// "Musterwange" on invented push-on fittings, beside a frame of two posts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app } from '../../scripts/lib/app.mjs'
import { evaluateProject } from '../../scripts/evaluate-project.mjs'

globalThis.performance ??= { now: () => Date.now() }
const { staticInputs } = await app('renderer/src/utils/activeParts.ts')
const { simulateStatics, clearStaticCache } = await app('renderer/src/services/static-sim.ts')

const bd = (id, x0, x1, y0, y1, z0, z1, extra = {}) => ({ id, name: id, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
  position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ffffff', ...extra })
const SCREW = [{ id: 's', type: 'wood_screw', diameter: 4, length: 50, quantity: 2, headType: 'countersunk', material: 'steel' }]
/** An invented push-on fitting of the project: a panel part and a frame part, a kind the statics reads no joint from */
const FITTING = { id: 'einhaengebeschlag', name: 'Einhängebeschlag', nameEn: 'Push-on fitting', category: 'other', unitPrice: 0 }
/** The fittings at one joint as its fastener: a plate fixed into each part, with its size (width 20, length 60) */
const FLAT = (quantity) => [{ id: 'fb', type: 'flat_connector', diameter: 20, length: 60, quantity, headType: 'countersunk', material: 'steel' }]

/**
 * Two posts on the floor and a rail screwed between them at the top; beside them, 5 mm above the floor, an end panel
 * that carries nothing, with four fittings attached to it as hardware, butt-joined to both posts. `fasteners`: what the
 * two butt joints have.
 */
function musterwange(fasteners = []) {
  const butt = (to) => ({ id: `wange-${to}`, type: 'butt', boardA: to, boardB: 'wange', position: { x: 0, y: 0, z: 0 }, fasteners,
    note: 'Einhängebeschlag, zwei je Pfosten' })
  return {
    id: 'mw', name: 'Musterwange', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    customHardware: [FITTING],
    assemblies: [{ id: 'g', name: 'Gestell', visible: true, boards: [
      bd('pfosten-h', 18, 58, 0, 900, 0, 40, { role: 'substructure' }), bd('pfosten-v', 18, 58, 0, 900, 520, 560, { role: 'substructure' }),
      bd('riegel', 18, 58, 860, 900, 40, 520, { role: 'substructure' }),
      bd('wange', 0, 18, 5, 885, 0, 560, { role: 'visible', carriesNothing: true, hardware: [{ hardwareId: FITTING.id, quantity: 4 }] })
    ], joints: [
      { id: 'riegel-h', type: 'screw', boardA: 'riegel', boardB: 'pfosten-h', position: { x: 0, y: 0, z: 0 }, fasteners: SCREW },
      { id: 'riegel-v', type: 'screw', boardA: 'riegel', boardB: 'pfosten-v', position: { x: 0, y: 0, z: 0 }, fasteners: SCREW },
      butt('pfosten-h'), butt('pfosten-v')
    ] }]
  }
}
const run = (project) => {
  const { boards, options } = staticInputs(project)
  clearStaticCache()
  return simulateStatics(boards, { payloadKg: 0, ...options })
}

test('fittings attached to the panel alone hold nothing, and the panel names them', async () => {
  const r = run(musterwange()).results.get('wange')
  assert.deepEqual([r.status, r.unsupported, r.fittingsNotRead], ['unsupported', 'nothing', ['einhaengebeschlag']])
  // the evaluation script says what the window says: which fittings are not read, and what to enter
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-wange-'))
  try {
    const file = join(dir, 'musterwange.abrichten.json')
    await writeFile(file, JSON.stringify(musterwange()))
    const why = (await evaluateProject(file, { lang: 'en' })).statics.parts.find((p) => p.id === 'wange').why
    assert.ok(why.some((w) => /fittings on it: Push-on fitting – the statics reads no connection from them/.test(w)), why.join(' | '))
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('the fittings entered as the fasteners of the panel\'s butt joints carry it, the joints\' strength not checked', () => {
  const s = run(musterwange(FLAT(2)))
  const r = s.results.get('wange')
  assert.equal(r.status, 'ok')
  assert.equal(r.loadPath, undefined)
  assert.equal(s.pathBroken, 0)
  // what carries it: the two posts, by their joints, assumed (the fitting's strength is not checked)
  assert.deepEqual(r.carriedBy.map((c) => [c.to, c.by, c.proof, c.basis]).sort(), [['pfosten-h', 'joint', 'assumed', 'joint'], ['pfosten-v', 'joint', 'assumed', 'joint']])
  // a fastener of no size is none (decision 0197): the panel hangs on nothing again
  assert.equal(run(musterwange([{ ...FLAT(2)[0], length: 0 }])).results.get('wange').status, 'unsupported')
})
