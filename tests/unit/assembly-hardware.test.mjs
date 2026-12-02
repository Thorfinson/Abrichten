// The assembly step that fits a drawer lists its hardware (spec 04). Before, the steps listed parts and the
// fixings of their joints only; a drawer's runner and the couplings bought with it appeared nowhere in the
// assembly. Now a step lists the hardware on the parts it installs, with article number and accessories
// (utils/assemblySteps hardwareLines), in the step panel and the printed instruction. Invented "Musterregal".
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
const { planAssembly, hardwareLines } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { assemblyInstructionHtml } = await import('../../src/renderer/src/utils/assemblyInstructions.ts')

const board = (id, extra = {}) => ({ id, name: id, width: 500, height: 18, depth: 400, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#eeddcc', partNo: 1, ...extra })
const runner = { id: 'ms', name: 'Musterschiene', nameEn: 'Sample runner', category: 'slides', unitPrice: 20, articleNo: 'MS-450',
  accessories: [{ name: 'Kupplung', articleNo: 'K-2', quantity: 2 }, { name: 'Gleichlaufstange', quantity: 0.5 }] }
const project = () => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', customHardware: [runner],
  assemblies: [
    { id: 'c', name: 'Musterregal', visible: true, joints: [], boards: [board('Seite', { hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 4 }] })] },
    { id: 'd', name: 'Schubkasten', visible: true, joints: [], boards: [board('Kastenboden', { role: 'drawer', hardware: [{ hardwareId: 'ms', quantity: 1 }] }),
      board('Kasten 2', { role: 'drawer', hardware: [{ hardwareId: 'ms', quantity: 1 }, { hardwareId: 'weg', quantity: 2 }] })] }
  ],
  assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['Seite'] }, { id: 's2', title: 'Schubkästen einsetzen', boardIds: ['Kastenboden', 'Kasten 2'] }]
})
const t = (key, o) => (key === 'montage.articleNo' ? `Art.-Nr. ${o.no}` : key === 'montage.hardwareMissing' ? 'fehlt' : key === 'montage.stepOf' ? `${o.n}/${o.total}` : key)

test('the step that fits the drawers lists their runners with article number and accessories', () => {
  const plan = planAssembly(project())
  const drawerStep = plan.steps[1]
  const lines = hardwareLines(drawerStep.boards.map((p) => p.board), project().customHardware)
  // an item of the project's own is handed on with its line (`own`): its accessories' names are texts of the project, said
  // in a language from it (spec 13, utils/assemblySteps accessoryName)
  assert.equal(lines[0].own?.id, 'ms')
  assert.deepEqual(lines.map(({ own: _own, ...l }) => l), [
    { hardwareId: 'ms', name: 'Musterschiene', nameEn: 'Sample runner', articleNo: 'MS-450', qty: 2, missing: false,
      accessories: [{ name: 'Kupplung', articleNo: 'K-2', qty: 4 }, { name: 'Gleichlaufstange', qty: 1 }] },
    { hardwareId: 'weg', name: 'weg', nameEn: 'weg', qty: 2, missing: true, accessories: [] }
  ])
  // the carcass step lists its own hardware, not the drawers'
  assert.deepEqual(hardwareLines(plan.steps[0].boards.map((p) => p.board), project().customHardware).map((l) => [l.hardwareId, l.qty]), [['shelf-pin-5mm', 4]])
})

test('the printed instruction lists the hardware per step and for the whole plan', () => {
  const p = project()
  const html = assemblyInstructionHtml(p, planAssembly(p), { steps: [] }, t, 'de')
  const steps = html.split('<section class="step">')
  assert.match(steps[2], /montage\.hardware/)
  assert.match(steps[2], /<b>2 ×<\/b> Musterschiene \(Art\.-Nr\. MS-450\)/)
  assert.match(steps[2], /\+ 4 × Kupplung \(Art\.-Nr\. K-2\)/)
  assert.match(steps[2], /weg \(fehlt\)/)
  assert.doesNotMatch(steps[1], /Musterschiene/, 'the carcass step does not fit the drawers')
  assert.match(steps[0], /montage\.hardwareAll[\s\S]*Musterschiene/)
})
