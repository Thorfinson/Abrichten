// Guards how the printed instruction and the workshop binder write a step's lines (utils/assemblyInstructions
// linePrintText, linePrintHtml, checksCoverHtml, stepChecksHtml; decisions 0322, 0323): the same structured lines as
// the step panel; a part named by its number and a short name, at most six in a line, then the numbers of the rest; a
// long list that is information as its count with the numbers; a state on the lead, never on the sentence; what the
// checks cover once for the whole document; counts as the language counts them.
// Invented data: a shelf "Musterregal" with many shelves.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

globalThis.performance ??= { now: () => Date.now() }
const { planAssembly } = await app('renderer/src/utils/assemblySteps.ts')
const {
  assemblyInstructionHtml, checksCoverHtml, checkLines, instructionChecks, linePrintHtml, linePrintText, notCheckedLine, printPartName, printPartsList, stepChecksHtml,
  PRINT_PARTS_MAX, PRINT_NAME_MAX
} = await app('renderer/src/utils/assemblyInstructions.ts')
const { binderHtml } = await app('renderer/src/utils/binder.ts')
const { workshopOutput } = await app('renderer/src/utils/machiningOutput.ts')
const { DEFAULT_BAR_SETTINGS } = await app('renderer/src/utils/barCutting.ts')
const { planSetSpecs } = await app('renderer/src/utils/planSet.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { partLabels } = await app('renderer/src/utils/partLabel.ts')
const de = await translator('de')
const en = await translator('en')

const board = (id, name, partNo, [w, h, d], [x, y, z], extra = {}) => ({
  id, name, partNo, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ccbb99', ...extra
})
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 50, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, type = 'screw', fasteners = SCREWS) => ({ id: `${a}~${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
const SHELVES = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => board(`fach${n}`, `Musterfachboden ${n}, lose (Eiche, geölt, E${n})`, 3 + n, [564, 18, 280], [18, n * 70, 10]))
const project = () => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Musterregal', shortName: 'Regal', visible: true, boards: [
    board('links', 'Musterseite links', 1, [18, 720, 300], [0, 0, 0]), board('rechts', 'Musterseite rechts', 2, [18, 720, 300], [582, 0, 0]),
    board('boden', 'Musterboden unten', 3, [564, 18, 300], [18, 0, 0]), ...SHELVES,
    board('platte', 'Musterplatte aus Stein', 13, [600, 30, 300], [0, 720, 0], { materialId: 'granit', weightKg: 40 })
  ], joints: [joint('boden', 'links'), joint('boden', 'rechts'), joint('platte', 'links', 'bed', []), joint('platte', 'rechts', 'bed', [])] }],
  assemblySteps: [
    { id: 's1', title: 'Korpus', boardIds: ['links', 'rechts', 'boden'] },
    { id: 's2', title: 'Fachböden', boardIds: SHELVES.map((b) => b.id) },
    { id: 's3', title: 'Platte', boardIds: ['platte'] }
  ]
})
const names = (p) => {
  const labels = partLabels(p.assemblies)
  const all = p.assemblies.flatMap((a) => a.boards)
  return { name: (id) => { const b = all.find((x) => x.id === id); return b ? printPartName(labels.get(id), b.name) : id }, label: (id) => labels.get(id) ?? id }
}
const binderOf = (p, t, lang) => binderHtml(p, {
  sections: ['assembly'], date: new Date('2026-11-30T12:00:00Z'), sheet: { widthMm: 2800, heightMm: 2070, kerfMm: 3 }, bars: DEFAULT_BAR_SETTINGS,
  workshop: workshopOutput(p, t, lang), planSheets: planSetSpecs([]), planRevision: 'Rev. 1'
}, { t, lang, release: releaseMarkOf(p, t, lang) })

test('a part in a printed line is its number and a short name; more than six give way to their numbers', () => {
  const p = project()
  const n = names(p)
  assert.equal(n.name('fach1'), 'Regal 4 Musterfachboden 1, lose', 'the number and the name without its remark in brackets')
  assert.ok(printPartName('Regal 9', 'Musterprofil 50 × 50 × 3 mit Fuß, lang und noch länger und noch viel länger').length <= 'Regal 9 '.length + PRINT_NAME_MAX + 1)
  assert.equal(PRINT_PARTS_MAX, 6)
  // nine shelves lie level: six by number and name, the other three by their numbers; names with a comma set apart by ";"
  const plan = planAssembly(p)
  const level = checkLines(instructionChecks(p, plan).lists[1], de, 'de').find((l) => l.kind === 'level')
  assert.equal(linePrintText(level, n, de),
    'Waage: Regal 4 Musterfachboden 1, lose; Regal 5 Musterfachboden 2, lose; Regal 6 Musterfachboden 3, lose; Regal 7 Musterfachboden 4, lose; '
    + 'Regal 8 Musterfachboden 5, lose; Regal 9 Musterfachboden 6, lose; +3 weitere: Regal 10–12 – Wasserwaage längs und quer')
  // up to seven are written out ("+1 more" saves nothing); names without a comma are set apart by commas
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
  const plain = { name: (id) => `Regal ${ids.indexOf(id) + 1} Musterteil`, label: (id) => `Regal ${ids.indexOf(id) + 1}` }
  assert.equal(printPartsList(ids.slice(0, 7), {}, plain, en), ids.slice(0, 7).map(plain.name).join(', '))
  assert.equal(printPartsList(ids, {}, plain, en), `${ids.slice(0, 6).map(plain.name).join(', ')}, +2 more: Regal 7, 8`)
  assert.equal(printPartsList(ids.slice(0, 1), {}, plain, en), 'Regal 1 Musterteil')
  // a list that is information and long: its count, with the numbers
  const unchecked = notCheckedLine(ids, en)
  assert.equal(linePrintText(unchecked, plain, en), 'Not checked at this step: 8 parts (Regal 1–8)')
})

test('in print a state is on the lead, never on the sentence', () => {
  const p = project()
  const n = names(p)
  const plan = planAssembly(p)
  const lines = checkLines(instructionChecks(p, plan).lists[2], en, 'en')
  const crew = lines.find((l) => l.kind === 'crew')
  assert.equal(linePrintHtml(crew, n, en), '<li data-state="warning"><b style="color:#b45309">Two people:</b> Regal 13 Musterplatte aus Stein weighs 40 kg (one person lifts up to 25 kg)</li>')
  const level = lines.find((l) => l.kind === 'level')
  assert.equal(linePrintHtml(level, n, en, true), '<li>☐ Level: Regal 13 Musterplatte aus Stein – a spirit level along and across</li>', 'a line without a state is plain text; a box where it is ticked')
  // a line with a state and no lead gets a dot in the state's colour
  assert.equal(linePrintHtml({ state: 'critical', body: ['Musterzeile <b>'] }, n, en), '<li data-state="critical"><b style="color:#b91c1c">●</b> Musterzeile &lt;b&gt;</li>')
  assert.equal(linePrintHtml({ state: 'notChecked', lead: 'Not checked', body: [] }, n, en), '<li data-state="notChecked"><b style="color:#64748b">Not checked</b></li>')
  // the page of a step: no painted line, the hold point's title the one coloured heading
  const page = stepChecksHtml(p, plan, 2, instructionChecks(p, plan), en, 'en', n.name, n.label)
  assert.doesNotMatch(page, /class="warn"/)
  assert.doesNotMatch(page, /<li[^>]*style=/, 'no line carries a colour itself')
  assert.match(page, /<h4 style="[^"]*;color:#b45309" data-block="hold">Hold point: this step cannot be undone<\/h4>/)
  assert.match(page, /<p>It sets down a part of stone, ceramic or glass \(Regal 13 Musterplatte aus Stein\)\. Before that:<\/p>/)
  assert.match(page, /<ul class="fx" data-hold-point><li>☐ The bearing is level/)
  assert.match(page, /<li>☐ If it does not fit: /, 'what if it does not fit is printed in the same list')
})

test('what the checks cover stands once for the whole document, not under every step', () => {
  const p = project()
  const plan = planAssembly(p)
  const checks = instructionChecks(p, plan)
  const count = (html, text) => html.split(text).length - 1
  for (const [t, lang, sentences] of [
    [de, 'de', ['Nicht geprüft: Drehen und Kippen', 'Nicht geprüft: Dübel, Lamellen, Winkel', 'Nicht geprüft: seitliches Schwanken, die Kraft in den Schrauben']],
    [en, 'en', ['Not checked: turning and tilting', 'Not checked: dowels, biscuits, brackets', 'Not checked: swaying sideways, the force in the screws']]
  ]) {
    const instruction = assemblyInstructionHtml(p, plan, { steps: [] }, t, lang, [], checks)
    const binder = binderOf(p, t, lang)
    for (const s of sentences) {
      assert.equal(count(instruction, s), 1, `the instruction: ${s}`)
      assert.equal(count(binder, s), 1, `the binder: ${s}`)
    }
    assert.equal(count(instruction, 'data-checks-cover'), 1)
    // on the cover, before the first step's page
    assert.ok(instruction.indexOf('data-checks-cover') < instruction.indexOf('<section class="step">'))
    assert.ok(binder.indexOf('data-checks-cover') < binder.indexOf('data-step="1"'))
  }
  // the legend of a step's picture only where there are pictures
  assert.doesNotMatch(checksCoverHtml(en), /arrow/)
  assert.match(checksCoverHtml(en, true), /an arrow shows the way a part comes in/)
  // a plan without steps has nothing to say about its checks
  const none = { ...p, assemblySteps: [] }
  assert.doesNotMatch(assemblyInstructionHtml(none, planAssembly(none), { steps: [] }, en, 'en'), /data-checks-cover/)
})

test('the instruction and the binder print the same lines, grouped as in the window, with counts that count', () => {
  const p = project()
  const plan = planAssembly(p)
  const checks = instructionChecks(p, plan)
  const instruction = assemblyInstructionHtml(p, plan, { steps: [] }, en, 'en', [], checks)
  const binder = binderOf(p, en, 'en')
  const n = names(p)
  for (const i of [0, 1, 2]) {
    const block = stepChecksHtml(p, plan, i, checks, en, 'en', n.name, n.label)
    assert.ok(block.length > 0)
    assert.ok(instruction.includes(block), `the instruction's page of step ${i + 1}`)
    assert.ok(binder.includes(block), `the binder's page of step ${i + 1}`)
  }
  // eight shelves come in from the front: one line, six named, two by number; the top one from above has its own
  assert.match(instruction, /<li>From the front: Regal 4 Musterfachboden 1, lose; .*; \+2 more: Regal 10, 11<\/li>/)
  assert.match(instruction, /<li>From above: Regal 12 Musterfachboden 9, lose<\/li>/)
  assert.match(instruction, /<li>2 joints, 4 fasteners: every fastener in, each joint closed without a gap/)
  assert.doesNotMatch(instruction, /\((s|e|n|en)\)/, 'no plural in brackets')
  assert.doesNotMatch(binder, /joint\(s\)|fastener\(s\)|piece\(s\)/)
  // the cover still lists every part with its number and its whole name
  assert.match(instruction, /<td class="nr">Regal 4<\/td><td class="r"><b>1 ×<\/b><\/td><td>Musterfachboden 1, lose \(Eiche, geölt, E1\)<\/td>/)
})
