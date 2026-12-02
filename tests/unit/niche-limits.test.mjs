// An appliance's niche and the key dimensions share one design (decision 0222, utils/limits, utils/installation,
// utils/keyDims). Before: the niche's width was always measured along the room's x and its depth along z from the part
// at −z, so an appliance whose front faces +x or −x could not state either; a back panel with a cut-out over the socket
// was reported as blocking the socket's zone; and a niche size was judged by a rule of its own and shown only in the
// appliance's card, never on a drawing or at an assembly step.
// Known answers on an invented tall unit "Hochschrank" with an oven niche 560 wide, 600 high, 572 deep:
//  - turned to face +x, −x and −z, the niche reads 560 / 600 / 572 as it does facing +z;
//  - a cut-out in the back panel over the socket's zone frees it; one too small, or a round hole over a square zone, does not;
//  - each niche size is a key dimension after the stated ones (K2 … K4), with the appliance's limits ("560–568",
//    "≥ 590"), its source, the faces it is measured between and the step that installs the appliance;
//  - a niche with no part on one side is "not checked", never ok; a niche out of its limits is one finding, a key
//    dimension's; a changed limit voids a release;
//  - a stated key dimension is judged by the same rule: on its limit ok, beyond it out, without limits not judged.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
globalThis.performance ??= { now: () => Date.now() }
const { installationCheck, nicheAxes, nicheKeyDimensions } = await import('../../src/renderer/src/utils/installation.ts')
const { keyDimensionChecks, keyDimensionCheck, keyDimensionLine, keyDimensionsAtStep, keyDimName, toleranceText } = await import('../../src/renderer/src/utils/keyDims.ts')
const { limitState, limitExcess, limitsText, toleranceLimits } = await import('../../src/renderer/src/utils/limits.ts')
const { collectFindings } = await import('../../src/renderer/src/utils/findings.ts')
const { releaseSnapshot, releaseState } = await import('../../src/renderer/src/utils/release.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const de = translateFrom(JSON.parse(readFileSync(new URL('../../src/renderer/src/i18n/de.json', import.meta.url), 'utf8')))

const board = (id, x, y, z, width, height, depth, extra = {}) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#ffffff', ...extra
})
const req = {
  source: 'Einbauanleitung S. 3',
  niche: { width: { min: 560, max: 568 }, height: { min: 590 }, depth: { min: 550 } }
}
/** The tall unit with its front toward `front`: every part given by its extent across the front (a), up (y) and along it (d) */
function unit(front, installation = req) {
  const along = front[1], sign = front[0] === '+' ? 1 : -1
  // a box from its extents across (a0–a1), up (y0–y1) and from the back toward the front (d0–d1, 0 at the back, 580 deep)
  const at = (id, a0, a1, y0, y1, d0, d1, extra = {}) => {
    const [lo, hi] = sign > 0 ? [d0, d1] : [580 - d1, 580 - d0]
    return along === 'z' ? board(id, a0, y0, lo, a1 - a0, y1 - y0, hi - lo, extra) : board(id, lo, y0, a0, hi - lo, y1 - y0, a1 - a0, extra)
  }
  return {
    oven: at('backofen', 19, 577, 418, 1013, 10, 560, { role: 'appliance', front, installation }),
    others: [at('links', 0, 18, 0, 2000, 0, 580), at('rechts', 578, 596, 0, 2000, 0, 580), at('unten', 18, 578, 400, 418, 8, 580), at('oben', 18, 578, 1018, 1036, 8, 580), at('rueck', 18, 578, 0, 2000, 0, 8)]
  }
}
const niche = (c) => c.niche.map((n) => [n.dim, n.axis, n.value, n.state])

test('the niche follows the appliance\'s front: 560 wide, 600 high, 572 deep whichever way it faces', () => {
  assert.deepEqual(nicheAxes(undefined), { width: 'x', depth: 'z', back: '-z', frontSign: 1 })
  assert.deepEqual(nicheAxes('-x'), { width: 'z', depth: 'x', back: '+x', frontSign: -1 })
  for (const [front, w, d] of [['+z', 'x', 'z'], ['-z', 'x', 'z'], ['+x', 'z', 'x'], ['-x', 'z', 'x']]) {
    const u = unit(front)
    assert.deepEqual(niche(installationCheck(u.oven, u.others)), [['width', w, 560, 'ok'], ['height', 'y', 600, 'ok'], ['depth', d, 572, 'ok']], `front ${front}`)
  }
  // a part that states no front is read as before (+z)
  const u = unit('+z')
  const { front: _f, ...plain } = u.oven
  assert.deepEqual(niche(installationCheck(plain, u.others)), niche(installationCheck(u.oven, u.others)))
  // facing +x, the faces it is measured between: the sides' inner faces across the front, the back panel's face toward
  // the room and the frontmost side's front face
  const x = unit('+x'), c = installationCheck(x.oven, x.others)
  assert.deepEqual(c.niche.map((n) => [n.ends.a, n.ends.b]), [
    [{ boardId: 'links', face: '+z' }, { boardId: 'rechts', face: '-z' }],
    [{ boardId: 'unten', face: '+y' }, { boardId: 'oben', face: '-y' }],
    [{ boardId: 'rueck', face: '+x' }, { boardId: 'links', face: '+x' }]
  ])
})

test('a cut-out in the back panel over the socket\'s zone frees it; one too small, or a round hole, does not', () => {
  const socket = { ...req, connections: [{ name: 'Steckdose', x: 100, y: 0, z: -10, width: 100, height: 100, depth: 10 }] }
  const u = unit('+z', socket)
  const withCut = (cut) => u.others.map((b) => (b.id === 'rueck' ? { ...b, cutouts: cut ? [cut] : [] } : b))
  const zone = (cut) => installationCheck(u.oven, withCut(cut)).connections.map((z) => [z.parts, z.freedBy ?? [], z.state])
  // the zone crosses the back panel at x 119–219, y 418–518; the panel's face starts at x 18, y 0
  assert.deepEqual(zone(null), [[['rueck'], [], 'out']], 'no cut-out: the panel blocks the zone')
  assert.deepEqual(zone({ id: 'c', x: 95, z: 410, width: 110, depth: 120 }), [[[], ['rueck'], 'ok']], 'a cut-out over all of it')
  assert.deepEqual(zone({ id: 'c', x: 95, z: 410, width: 60, depth: 120 }), [[['rueck'], [], 'out']], 'a cut-out over half of it')
  assert.deepEqual(zone({ id: 'c', shape: 'circle', x: 101, z: 418, width: 100, depth: 100 }), [[['rueck'], [], 'out']], 'a round hole leaves the corners')
  assert.deepEqual(zone({ id: 'c', shape: 'circle', x: 80, z: 397, width: 142, depth: 142 }), [[[], ['rueck'], 'ok']], 'a round hole around all of it')
})

const project = (front = '+z', extra = {}, others = (o) => o, oven = (b) => b) => {
  const u = unit(front)
  u.oven = oven(u.oven)
  return validateProject({
    id: 'p', name: 'Hochschrank', displayUnit: 'mm', language: 'de', createdAt: 'x', updatedAt: 'x',
    assemblies: [{ id: 'h', name: 'Hochschrank', visible: true, joints: [], boards: [...others(u.others), u.oven] }],
    keyDimensions: [{ id: 'k1', name: 'Lichte Breite', a: { boardId: 'links', face: '+x' }, b: { boardId: 'rechts', face: '-x' }, target: 560, minus: 0, plus: 1 }],
    assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['links', 'rechts', 'unten', 'oben', 'rueck'] }, { id: 's2', title: 'Gerät', boardIds: ['backofen'] }],
    ...extra
  })
}

test('each niche size is a key dimension after the stated ones, with the appliance\'s limits, source, faces and step', () => {
  const p = project()
  const checks = keyDimensionChecks(p)
  assert.deepEqual(checks.map((c) => [`K${c.n}`, keyDimName(c, 'de'), c.state, c.actual, c.from?.dim ?? null]), [
    ['K1', 'Lichte Breite', 'ok', 560, null],
    ['K2', 'Nische Breite', 'ok', 560, 'width'], ['K3', 'Nische Höhe', 'ok', 600, 'height'], ['K4', 'Nische Tiefe', 'ok', 572, 'depth']
  ])
  const [, width, height] = checks
  assert.equal(toleranceText(width.dim, de, 'de'), '560–568')
  assert.equal(toleranceText(height.dim, de, 'de'), '≥ 590')
  assert.equal(width.dim.source, 'Einbauanleitung S. 3')
  assert.equal(width.dim.id, 'niche:backofen:width')
  assert.deepEqual([width.dim.a, width.dim.b, width.at], [{ boardId: 'links', face: '+x' }, { boardId: 'rechts', face: '-x' }, [18, 578]])
  assert.equal(keyDimensionLine(width, de, 'de', (id) => `Schrank ${id}`),
    'K2 Nische Breite: 560–568 · Schrank links rechte Seite – Schrank rechts linke Seite · ✓ 560 im Modell · Einbauvorgabe von Schrank backofen · Quelle: Einbauanleitung S. 3')
  // checked at the step that installs the appliance, not at the carcass's
  assert.deepEqual(keyDimensionsAtStep(checks, 's2').map((c) => c.n), [2, 3, 4])
  assert.deepEqual(keyDimensionsAtStep(checks, 's1').map((c) => c.n), [])
  // nothing is stored: the project's own list is as it was
  assert.equal(p.keyDimensions.length, 1)
  // named in the language asked for (the window's, a print's), never in the project's (decision 0421; before, a project
  // whose `language` was "en" named them in English in a German window)
  assert.deepEqual(nicheKeyDimensions({ ...p, language: 'en' }).map((c) => keyDimName(c, 'de')), ['Nische Breite', 'Nische Höhe', 'Nische Tiefe'])
  assert.deepEqual(nicheKeyDimensions(p).map((c) => keyDimName(c, 'en')), ['Niche width', 'Niche height', 'Niche depth'])
})

test('a niche open on one side is not checked; one out of its limits is one finding, a key dimension\'s', () => {
  const open = keyDimensionChecks(project('+z', {}, (o) => o.filter((b) => b.id !== 'rechts')))
  assert.deepEqual(open.filter((c) => c.from).map((c) => [c.from.dim, c.state, c.reason ?? null, c.actual]), [['width', 'unknown', 'nicheOpen', null], ['height', 'ok', null, 600], ['depth', 'ok', null, 572]])
  // 8 mm too narrow: the right side moved in (and a narrower oven in it)
  const narrow = project('+z', { keyDimensions: [] }, (o) => o.map((b) => (b.id === 'rechts' ? { ...b, position: { ...b.position, x: 570 } } : b)), (b) => ({ ...b, width: 550 }))
  const width = keyDimensionChecks(narrow)[0]
  assert.deepEqual([width.state, width.actual, width.deviation], ['out', 552, -8])
  const words = { t: de, lang: 'de', unit: 'mm', part: (id) => id }
  const found = collectFindings(narrow, words, { statics: null, steps: null, drillings: null, design: null, crossChecks: null }).findings
  const about = found.filter((f) => f.kind === 'keyDimension' || f.kind === 'installation')
  assert.deepEqual(about.map((f) => [f.kind, f.severity, f.key]), [['keyDimension', 'critical', 'keyDimension:niche:backofen:width']])
  assert.match(about[0].text, /^K1 Nische Breite: 560–568 · links rechte Seite – rechts linke Seite · ✗ 552 im Modell \(−8\) · Einbauvorgabe von backofen/)
})

test('a changed niche limit voids a release, as a changed key dimension does', () => {
  const p = project()
  const released = { ...p, release: { at: '2026-01-01T00:00:00.000Z', ...releaseSnapshot(p) } }
  assert.equal(releaseState(released).state, 'released')
  const wider = structuredClone(released)
  wider.assemblies[0].boards.find((b) => b.id === 'backofen').installation.niche.width.max = 570
  const state = releaseState(wider)
  assert.equal(state.state, 'void')
  assert.deepEqual(state.changes.map((c) => c.what), ['keyDimensions'])
  // a project without a niche keeps the release it had: its fingerprint does not know the new data
  const plain = project('+z', { keyDimensions: [] })
  plain.assemblies[0].boards.find((b) => b.id === 'backofen').installation = undefined
  assert.equal('keyDimensions' in releaseSnapshot(plain).data, false)
})

test('one limits rule: on the limit ok, beyond it out, no limit or no value not known', () => {
  assert.equal(limitState(560, { min: 560, max: 568 }), 'ok')
  assert.equal(limitState(568, { min: 560, max: 568 }), 'ok')
  assert.equal(limitState(568.01, { min: 560, max: 568 }), 'out')
  assert.equal(limitState(1000, { min: 590 }), 'ok')
  assert.equal(limitState(589, { min: 590 }), 'out')
  assert.equal(limitState(null, { min: 590 }), 'unknown')
  assert.equal(limitState(600, {}), 'unknown')
  assert.deepEqual([limitExcess(552, { min: 560 }), limitExcess(570, { max: 568 }), limitExcess(565, { min: 560, max: 568 })], [-8, 2, 0])
  assert.deepEqual([limitsText({ min: 560, max: 568 }), limitsText({ min: 590 }), limitsText({ max: 600 })], ['560–568', '≥ 590', '≤ 600'])
  assert.deepEqual(toleranceLimits({ target: 712, minus: 0, plus: 0.5 }), { min: 712, max: 712.5 })
  assert.equal(toleranceLimits({ target: 712, plus: 1 }), null)
  // a stated key dimension through the same rule
  const u = unit('+z')
  const boards = new Map([...u.others, u.oven].map((b) => [b.id, b])), counts = new Set(boards.keys())
  const dim = (extra) => ({ id: 'k', name: 'Lichte Breite', a: { boardId: 'links', face: '+x' }, b: { boardId: 'rechts', face: '-x' }, target: 559, ...extra })
  assert.equal(keyDimensionCheck(dim({ minus: 0, plus: 1 }), 1, boards, counts).state, 'ok')
  assert.equal(keyDimensionCheck(dim({ minus: 0, plus: 0.5 }), 1, boards, counts).state, 'out')
  assert.deepEqual([keyDimensionCheck(dim({ plus: 5 }), 1, boards, counts).state, keyDimensionCheck(dim({ plus: 5 }), 1, boards, counts).reason], ['unknown', 'noLimits'])
})
