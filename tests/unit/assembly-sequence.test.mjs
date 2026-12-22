// Guards the finer assembly sequence (utils/assemblySteps suggestSteps, substructureBays): a large substructure is
// suggested bay by bay, the way a frame goes up, a substructure spread over assemblies per assembly; and the printed
// instruction carries each step's build state, check list and wall fixings (utils/assemblyInstructions). Invented data.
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
globalThis.performance ??= { now: () => Date.now() }
const { suggestSteps, substructureBays, planAssembly, SPLIT_SUBSTRUCTURE_PARTS } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { assemblyInstructionHtml } = await import('../../src/renderer/src/utils/assemblyInstructions.ts')
const { buildStates, stepChecks } = await import('../../src/renderer/src/utils/buildStates.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const de = (await import('../../src/renderer/src/i18n/de.json', { with: { type: 'json' } })).default

const board = (id, w, h, d, pos, extra = {}) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'fichte', color: '#fff', role: 'substructure', ...extra
})
// a frame "Gestell": four frame lines 600 apart, each a front and a back post; rails between neighbouring lines at the
// front, and one long rail along the back over all of it
const frame = () => {
  const out = []
  for (const [k, x] of [0, 600, 1200, 1800].entries()) {
    out.push(board(`p${k}v`, 40, 800, 40, [x, 0, 500]), board(`p${k}h`, 40, 800, 40, [x, 0, 0]))
  }
  for (let k = 0; k < 3; k++) out.push(board(`r${k}`, 560, 40, 40, [k * 600 + 40, 760, 500]))
  out.push(board('lang', 1840, 40, 40, [0, 800, 0]))
  return out
}

test('a large substructure is suggested bay by bay: the first two frame lines, then one more each, a rail where its far end lies', () => {
  const bays = substructureBays(frame())
  assert.deepEqual(bays.map((b) => [...b].sort()), [
    ['p0h', 'p0v', 'p1h', 'p1v', 'r0'],
    ['p2h', 'p2v', 'r1'],
    ['lang', 'p3h', 'p3v', 'r2']
  ])
  // small, or fewer than three frame lines: one step
  assert.equal(substructureBays(frame().slice(0, SPLIT_SUBSTRUCTURE_PARTS)).length, 1)
})

test('the suggested steps name the bays; a substructure in two assemblies gets a step each', () => {
  const p = { id: 'p', name: 'Musterregal', assemblies: [{ id: 'g', name: 'Gestell', visible: true, boards: frame(), joints: [] }] }
  const titles = suggestSteps(p, (kind, path, bay) => [kind, path, bay].filter((x) => x !== undefined).join(' '), () => 'id').map((s) => s.title)
  assert.deepEqual(titles, ['substructureBay Gestell 1', 'substructureBay Gestell 2', 'substructureBay Gestell 3'])
  const two = { id: 'p', name: 'Musterregal', assemblies: [
    { id: 'a', name: 'Links', visible: true, boards: [board('a1', 40, 800, 40, [0, 0, 0])], joints: [] },
    { id: 'b', name: 'Rechts', visible: true, boards: [board('b1', 40, 800, 40, [900, 0, 0])], joints: [] }
  ] }
  assert.deepEqual(suggestSteps(two, (kind, path) => `${kind} ${path ?? ''}`.trim(), () => 'id').map((s) => [s.title, s.boardIds]),
    [['substructureOf Links', ['a1']], ['substructureOf Rechts', ['b1']]])
})

test('the printed instruction says per step whether it stands, what to check, who carries it and the wall fixings', () => {
  const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }]
  const j = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
  const M = { materialId: 'multiplex-birke', role: 'carcass' }
  const p = {
    id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
    assemblies: [{ id: 'a', name: 'Regal', shortName: 'Regal', visible: true, boards: [
      board('links', 18, 1800, 300, [0, 0, 0], { ...M, partNo: 1, grainDirection: 'height', wallFixings: [{ id: 'k', kind: 'antiTip', quantity: 1, capacityKg: 60 }] }),
      board('boden', 564, 18, 300, [18, 100, 0], { ...M, partNo: 2, grainDirection: 'width' }),
      board('rechts', 18, 1800, 300, [582, 0, 0], { ...M, partNo: 3, grainDirection: 'height' })
    ], joints: [j('boden', 'links'), j('boden', 'rechts')] }],
    assemblySteps: [{ id: 's1', title: 'Seite und Boden', boardIds: ['links', 'boden'] }, { id: 's2', title: 'Zweite Seite', boardIds: ['rechts'] }]
  }
  const plan = planAssembly(p)
  const states = buildStates(p)
  const lists = plan.steps.map((_, i) => stepChecks(p, plan, i, states[i]))
  const t = translateFrom(de)
  const html = assemblyInstructionHtml(p, plan, { steps: [] }, (k, o) => t(k, o), 'de', [], { states, lists })
  // the page has the fixed form of a step (decision 0215): before, do, check, after, in that order
  assert.match(html, /data-phase="before">Vorher<.*data-phase="do">Tun<.*data-phase="check">Prüfen<.*data-phase="after">Danach</s)
  // a line that asks for attention prints its lead in the warning's print colour, its sentence in black (decision 0323)
  assert.match(html, /<li data-state="warning"><b style="color:#b45309">Kippt für sich, abstützen:<\/b> Regal 1 links, Regal 2 boden \(nach rechts\)<\/li>/)
  assert.match(html, /Gegen Kippen abstützen/)
  assert.match(html, /Spätere Schritte bauen auf Teilen dieses Schritts auf: Schritt 2/)
  assert.match(html, /Wandbefestigungen/)
  assert.match(html, /Regal 1 links: 1 × Kippsicherung \(Winkel oder Band\), hinten, hält je 60 kg/)
  // (the anti-tip fixing at the back holds nothing against tipping to the right, so step 1 still needs a prop)
  // the second step stands
  assert.match(html, /Was nach diesem Schritt steht, ist getragen und kippt nicht/)
})
