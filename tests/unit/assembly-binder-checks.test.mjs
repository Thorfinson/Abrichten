// The assembly step's checks, the same in the step panel's print and in the workshop binder (decisions 0093, 0102,
// 0104): one computation (utils/assemblyInstructions instructionChecks: the build states, the check lists, the key
// dimensions) and one block per step (stepChecksHtml) with the build state, the check list, the key dimensions to check
// there and the wall fixings made there. Known answers on an invented "Musterregal": one side and the bottom first (they
// tip), then the other side with a shelf, whose clear height is a key dimension checked at that step; the second side
// has an anti-tip fixing.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { planAssembly } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { assemblyInstructionHtml, instructionChecks, lineText, stepChecksHtml, keyDimensionStepLines } = await import('../../src/renderer/src/utils/assemblyInstructions.ts')
const { binderHtml } = await import('../../src/renderer/src/utils/binder.ts')
const { workshopOutput } = await import('../../src/renderer/src/utils/machiningOutput.ts')
const { planSetSpecs } = await import('../../src/renderer/src/utils/planSet.ts')
const { releaseMarkOf } = await import('../../src/renderer/src/utils/releaseText.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const { DEFAULT_BAR_SETTINGS } = await import('../../src/renderer/src/utils/barCutting.ts')

const de = translateFrom(JSON.parse(await readFile(new URL('../../src/renderer/src/i18n/de.json', import.meta.url), 'utf8')))
const board = (id, name, x, y, z, width, height, depth, extra = {}) => ({
  id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', ...extra
})
const screws = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screws })
const project = () => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'r', name: 'Regal', shortName: 'Regal', visible: true, boards: [
    board('links', 'Seite links', 0, 0, 0, 18, 1800, 300, { partNo: 1 }),
    board('boden', 'Boden', 18, 100, 0, 564, 18, 300, { partNo: 2 }),
    board('rechts', 'Seite rechts', 582, 0, 0, 18, 1800, 300, { partNo: 3, wallFixings: [{ id: 'w', kind: 'antiTip', quantity: 1, capacityKg: 60, heightMm: 1700 }] }),
    board('fach', 'Fachboden', 18, 500, 0, 564, 18, 300, { partNo: 4 })
  ], joints: [joint('boden', 'links'), joint('boden', 'rechts'), joint('fach', 'links'), joint('fach', 'rechts')] }],
  assemblySteps: [
    { id: 's1', title: 'Seite und Boden', boardIds: ['links', 'boden'] },
    { id: 's2', title: 'Zweite Seite und Fachboden', boardIds: ['rechts', 'fach'] }
  ],
  keyDimensions: [{ id: 'k1', name: 'Lichte Höhe', a: { boardId: 'boden', face: '+y' }, b: { boardId: 'fach', face: '-y' }, target: 382, minus: 0, plus: 1, checkStepId: 's2' }]
})
const nameOf = (p) => (id) => { const b = p.assemblies[0].boards.find((x) => x.id === id); return b ? `Regal ${b.partNo} ${b.name}` : id }

test('one computation of the checks: build states, check lists and key dimensions for every step', () => {
  const p = project()
  const plan = planAssembly(p)
  const c = instructionChecks(p, plan)
  assert.equal(c.states.length, 2)
  assert.equal(c.lists.length, 2)
  assert.equal(c.states[0].tips.length, 1, 'one side and the bottom tip on their own')
  const k1 = keyDimensionStepLines(c.keyDims, 's2', de, 'de')
  assert.deepEqual(k1.map((l) => [l.kind, l.state, l.lead]), [['keyDim', undefined, 'K1 Lichte Höhe']], 'K1 is checked at step 2, and holds: a line without a state')
  // its two ends are parts of the line, by id; the sentence names them
  assert.deepEqual(k1[0].body.filter((s) => typeof s !== 'string'), [{ parts: ['boden'] }, { parts: ['fach'] }])
  assert.match(lineText(k1[0], nameOf(p)), /^K1 Lichte Höhe: 382 \+1 \/ −0 · Regal 2 Boden Oberseite – Regal 4 Fachboden Unterseite · /)
  assert.deepEqual(keyDimensionStepLines(c.keyDims, 's1', de, 'de'), [])
})

test('the printed instruction and the binder put the same block on each step\'s page', () => {
  const p = project()
  const plan = planAssembly(p)
  const checks = instructionChecks(p, plan)
  const instruction = assemblyInstructionHtml(p, plan, { steps: [] }, de, 'de', [], checks)
  const binder = binderHtml(p, {
    sections: ['assembly'], date: new Date('2026-11-29T12:00:00Z'), sheet: { widthMm: 2800, heightMm: 2070, kerfMm: 3 }, bars: DEFAULT_BAR_SETTINGS,
    workshop: workshopOutput(p, de, 'de'), planSheets: planSetSpecs([]), planRevision: 'Rev. 1'
  }, { t: de, lang: 'de', release: releaseMarkOf(p, de, 'de') })
  for (const i of [0, 1]) {
    const block = stepChecksHtml(p, plan, i, checks, de, 'de', nameOf(p))
    assert.ok(block.length > 0)
    assert.ok(instruction.includes(block), `the instruction's page of step ${i + 1}`)
    assert.ok(binder.includes(block), `the binder's page of step ${i + 1}, computed there the same way`)
  }
  const step1 = stepChecksHtml(p, plan, 0, checks, de, 'de', nameOf(p))
  assert.match(step1, /Bauzustand|Kippt/)
  assert.match(step1, /Prüfliste|Lot/)
  const step2 = stepChecksHtml(p, plan, 1, checks, de, 'de', nameOf(p))
  assert.match(step2, /<ul class="fx" data-step-checks><li>☐ K1 Lichte Höhe: 382 \+1 \/ −0/, 'the key dimension to check, a box to tick')
  assert.match(step2, /Regal 3 Seite rechts: 1 × Kippsicherung/, 'the wall fixing made at this step')
  // the binder's step 1 says nothing of a key dimension checked later
  const binderStep1 = binder.slice(binder.indexOf('data-step="1"'), binder.indexOf('data-step="2"'))
  assert.doesNotMatch(binderStep1, /data-step-checks/)
})
