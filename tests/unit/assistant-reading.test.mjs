// The assistant's reading tools (spec 11 part 2, acceptance criterion 4, decision 0344): they read the project the
// window holds through the app's own readers and answer in the app's words and marks, within a stated budget that
// names what it left out. This test is the window without a view: the project store holds an invented project, and the
// tools are run by name, as a conversation runs them.
// Known answers on an invented "Musterküche" — a shelf unit with a bottom that nothing holds and a brace turned by 20°,
// a tall unit with an oven niche, an unticked assembly, a room with a value that is open, one key dimension:
//  - the statics tool returns the verdicts scripts/evaluate-project.mjs gives for the same project as a file, part for
//    part, and the findings tool its findings, with what was not worked out named as pending; a spatial question the
//    parts the script's query gives;
//  - a part is read by its verdict: the turned brace is "unknown", never "ok"; an open room value is "open", never a
//    number; an appliance's check says what is met, what is not and what is not known;
//  - the outline says what each light of the status row counts, as the lights count it;
//  - an answer that does not fit its budget says how many items it left out and how to ask for them;
//  - the list holds the reading tools and two that propose, and none that decides, confirms, accepts, releases or saves.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'
import { evaluateProject, queryProject } from '../../scripts/evaluate-project.mjs'

const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { projectFileContent } = await app('shared/projectFile.ts')
const { assistantTools } = await app('renderer/src/assistant/tools.ts')
const { runAssistantTool } = await app('renderer/src/assistant/run.ts')
const { READERS } = await app('renderer/src/assistant/readings.ts')
const { withinBudget, TOOL_BUDGET } = await app('renderer/src/assistant/budget.ts')
const { hudStaticCounts } = await app('renderer/src/utils/staticLevels.ts')
const { staticSimulation } = await app('renderer/src/store/useStaticStore.ts')
const { gradedMaterials } = await app('renderer/src/utils/materialGrades.ts')
const { default: i18n } = await app('renderer/src/i18n/index.ts')

const de = await translator('de')
const m = (value) => ({ value, status: 'measured' })
const board = (id, name, w, h, d, x, y, z, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ffffff', ...extra })
const oven = {
  source: 'Einbauanleitung S. 3',
  niche: { width: { min: 560, max: 568 }, height: { min: 590 }, depth: { min: 550 } },
  gaps: [{ side: '+y', mm: 5 }],
  connections: [{ name: 'Steckdose', x: 0, y: 0, z: -10, width: 100, height: 100, depth: 10 }],
  fixings: [{ side: '-x' }]
}
const musterkueche = {
  id: 'mk', name: 'Musterküche', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'r', name: 'Regal', visible: true, joints: [], boards: [
      board('links', 'Seite links', 18, 720, 300, 0, 0, 0, { grainDirection: 'height' }), board('rechts', 'Seite rechts', 18, 720, 300, 582, 0, 0, { grainDirection: 'height' }),
      board('boden', 'Boden', 564, 18, 300, 18, 340, 0, { grainDirection: 'width' }),
      board('strebe', 'Strebe', 300, 18, 60, 700, 0, 0, { grainDirection: 'width', rotation: { x: 0, y: 0, z: 20 } })
    ] },
    { id: 'h', name: 'Hochschrank', visible: true, joints: [], boards: [
      board('h-links', 'Seite links', 18, 2000, 580, 2000, 0, 0), board('h-rechts', 'Seite rechts', 18, 2000, 580, 2578, 0, 0),
      board('h-unten', 'Boden unten', 560, 18, 572, 2018, 400, 8), board('h-oben', 'Boden oben', 560, 18, 572, 2018, 1018, 8),
      board('h-rueck', 'Rückwand', 560, 2000, 8, 2018, 0, 0),
      board('backofen', 'Backofen', 558, 595, 550, 2019, 418, 10, { role: 'appliance', installation: oven })
    ] },
    { id: 'z', name: 'Zusatz', visible: false, joints: [], boards: [board('extra', 'Brett', 400, 18, 300, 1200, 500, 0)] }
  ],
  room: { elements: [
    { id: 'wand', kind: 'wall', name: 'Rückwand des Raums', position: { x: m(-100), y: m(0), z: m(-120) }, width: m(4000), height: { status: 'open' }, depth: m(100), facing: '+z' }
  ] },
  keyDimensions: [{ id: 'kd-licht', name: 'Lichte Breite Regal', a: { boardId: 'links', face: '+x' }, b: { boardId: 'rechts', face: '-x' }, target: 564, minus: 1, plus: 1 }]
}

let dir, file, project
test.before(async () => {
  useProjectStore.getState().loadProject(structuredClone(musterkueche))
  project = useProjectStore.getState().project
  dir = await mkdtemp(join(tmpdir(), 'abrichten-reading-'))
  file = join(dir, 'Musterkueche.abrichten.json')
  // the file the window would save: the same project, as bytes
  await writeFile(file, projectFileContent(project))
})
test.after(async () => { await rm(dir, { recursive: true, force: true }) })

const run = async (name, input = {}) => {
  const [told, read] = [await runAssistantTool(name, input), await READERS[name](input)]
  assert.equal(told.text, read.text, `${name}: the tool hands on the reader's text`)
  assert.deepEqual(Object.keys(told).sort(), ['ok', 'text'], `${name}: a tool's answer is text for the model`)
  return read
}

test('the statics tool returns the script\'s verdicts for the same project, part for part', async () => {
  const outside = await evaluateProject(file)
  const r = await run('statics', { verdict: 'unknown' })
  assert.equal(r.ok, true)
  assert.deepEqual(r.data.statics, outside.statics)
  assert.deepEqual(r.data.scope, outside.scope)
  assert.equal(r.data.payloadKg, outside.payloadKg)
  // by its verdict: the brace turned at an angle is not known — unknown, never ok, whatever its own rating says
  const brace = r.data.statics.parts.find((p) => p.id === 'strebe')
  assert.equal(brace.verdict, 'unknown')
  assert.match(r.text, /- \[unknown\] Regal 4 Strebe \[id strebe\]/)
  assert.doesNotMatch(r.text, /\[ok\]/, 'asked for "unknown": no part that is ok is listed as one')
  assert.match(r.text, /a part rated ok whose numbers are unsure is "unknown"/)
  assert.ok(r.text.includes(de('sim.limits')), 'the check says what it does not look at, with every answer')
  // without a question: every part that is not ok, to look at and not known
  const open = await run('statics')
  const notOk = outside.statics.parts.filter((p) => p.verdict !== 'ok')
  assert.ok(notOk.length >= 2)
  for (const p of notOk) assert.ok(open.text.includes(`[${p.verdict}] `) && open.text.includes(`[id ${p.id}]`), p.id)
  assert.match(open.text, /^statics: fails \(not checked: joints, sideways\) · scope: counting · parts: 10 · payload 20 kg per shelf/)
  // the window's one sentence for the piece, with what it does not cover (decision 0471)
  assert.ok(open.text.includes(outside.statics.answer), open.text)
  // the problems are the statics view's own filter, in its order and its words
  for (const p of outside.statics.problems) assert.ok(open.text.includes(`- ${p.text} [id ${p.id}]`), p.text)
  // every assembly, also the unticked one: the scope is named
  const all = await run('statics', { all: true })
  const outsideAll = await evaluateProject(file, { all: true })
  assert.deepEqual(all.data.statics, outsideAll.statics)
  assert.equal(all.data.scope.kind, 'all')
})

test('the findings tool returns the script\'s findings, and names what was not worked out', async () => {
  const outside = await evaluateProject(file)
  const r = await run('findings', { include_info: true })
  assert.equal(r.data.source, 'evaluation', 'no window hands a list over here: read through the reading interface')
  assert.deepEqual(r.data.all, outside.findings)
  assert.ok(outside.findings.list.length > 3 && outside.findings.pending.length > 0)
  for (const f of outside.findings.list) assert.ok(r.text.includes(`{${f.key}}`), `the finding ${f.key} is in the answer, by its key`)
  assert.ok(r.text.includes(de('findings.pending', { kinds: outside.findings.pending.map((k) => de(`findings.kind.${k}`)).join(', ') })), 'what was not worked out is said')
  // where the person stands: nothing is accepted or seen here, every finding is open
  assert.ok(r.data.list.every((f) => f.state === 'open'))
  // by part, and by severity
  const bottom = await run('findings', { part_id: 'boden' })
  assert.ok(bottom.data.list.length > 0 && bottom.data.list.every((f) => f.partIds.includes('boden')))
  const critical = await run('findings', { severity: ['critical'] })
  assert.deepEqual(critical.data.list.map((f) => f.key).sort(), outside.findings.list.filter((f) => f.severity === 'critical').map((f) => f.key).sort())
  assert.ok(critical.data.list.length > 0)
})

test('a spatial question returns the parts the script\'s query gives', async () => {
  for (const [input, query] of [
    [{ at: { y: 340 }, not_at: { y: 0 } }, { at: { y: 340 }, notAt: { y: 0 } }],
    [{ region: { min: { x: 1900 }, max: { x: 2700 } }, inside: true }, { region: { min: { x: 1900 }, max: { x: 2700 } }, inside: true }]
  ]) {
    const outside = await queryProject(file, query)
    const r = await run('find_parts', input)
    assert.deepEqual(r.data.parts, outside.parts)
    assert.deepEqual(r.data.scope, outside.scope)
    assert.deepEqual(r.data.query, outside.query)
    assert.ok(outside.parts.length > 0)
    for (const p of outside.parts) assert.ok(r.text.includes(`[id ${p.id}]`))
  }
  // by id and by name; a part of an unticked assembly is not among the parts that count, and that is said
  const named = await run('find_parts', { name: 'boden' })
  assert.deepEqual(named.data.parts.map((p) => p.id), ['boden', 'h-unten', 'h-oben'])
  const byId = await run('find_parts', { ids: ['strebe', 'extra', 'gibtsnicht'] })
  assert.deepEqual(byId.data.parts.map((p) => p.id), ['strebe'])
  assert.match(byId.text, /not among them: extra, gibtsnicht \(extra: in an unticked assembly; ask with all: true\)/)
  assert.match(byId.text, /Regal 4 Strebe \[id strebe\].*\(turned: the box around it\)/)
  assert.deepEqual((await run('find_parts', { ids: ['extra'], all: true })).data.parts.map((p) => p.id), ['extra'])
  const full = await run('part_details', { ids: ['backofen', 'gibtsnicht'] })
  assert.match(full.text, /Hochschrank 6 Backofen \[id backofen\]/)
  assert.match(full.text, /"installation":\{"source":"Einbauanleitung S\. 3"/)
  assert.match(full.text, /not in the project: gibtsnicht/)
})

test('the outline says what each light of the status row counts, as the lights count it', async () => {
  const r = await run('project_outline')
  const d = r.data
  assert.deepEqual(d.assemblies.map((a) => [a.id, a.counts, a.parts]), [['r', true, 4], ['h', true, 6], ['z', false, 1]])
  assert.deepEqual(d.parts, { counting: 10, all: 11 })
  // the statics light: the very counts of the HUD's light, from the run the window shows
  const sim = staticSimulation(project.assemblies, 20, gradedMaterials(project), project.customHardware, project.hardwareBridges)
  const light = hudStaticCounts(sim)
  assert.deepEqual(d.lights.statics, { fail: light.problems.length, notKnown: light.unknown.length, payloadKg: 20 })
  assert.ok(light.problems.length > 0 && light.unknown.length > 0)
  assert.deepEqual(d.lights.keyDimensions, { out: 0, notChecked: 0, toMark: 0 })
  assert.equal(d.lights.room.unknown > 0 || d.lights.room.problems >= 0, true)
  assert.equal(d.lights.entries, null)
  assert.match(r.text, /- Zusatz \[id z\]: 1 part, unticked/)
  assert.match(r.text, /- statics \(20 kg per shelf\): \d+ parts fail .*, \d+ not known/)
  assert.match(r.text, /- entries: none/)
  assert.match(r.text, /"open" and "not known" are never OK/)
})

test('key dimensions, the room with how each value is known, and an appliance\'s check, in the app\'s words', async () => {
  const kd = await run('key_dimensions')
  // the one entered, and the niche sizes the appliance states (decision 0222): each with what it measures and whether it holds
  assert.deepEqual(kd.data.map((k) => [k.id, k.state, k.actual]), [['kd-licht', 'ok', 564], ['niche:backofen:width', 'ok', 560], ['niche:backofen:height', 'ok', 600], ['niche:backofen:depth', 'ok', 572]])
  assert.match(kd.text, /- K1 Lichte Breite Regal: 564 \+1 \/ −1 · Regal 1 Seite links rechte Seite – Regal 2 Seite rechts linke Seite · ✓ 564 im Modell \[id kd-licht\]/)
  const room = await run('room')
  assert.match(room.text, /Rückwand des Raums \[id wand\] · Wand/)
  // a measured value says so, an open one is open: never a number
  assert.match(room.text, /Breite: 4\.000 mm \(gemessen\)/)
  assert.match(room.text, /Höhe: offen/)
  assert.match(room.text, /open is no value/)
  const oven = await run('appliance_installation', { part_id: 'backofen' })
  assert.equal(oven.data.length, 1)
  assert.match(oven.text, /Hochschrank 6 Backofen \[id backofen\]/)
  assert.match(oven.text, /\[ok\] Nische Breite 560 mm – erfüllt 560–568 mm/)
  assert.match(oven.text, /\[out\] Steckdose: nicht frei – Hochschrank 5 Rückwand/)
  // a part to fix it to is there, and no joint: said as it is, in the card's own sentence
  assert.match(oven.text, /\[ok\] Befestigung links: Hochschrank 1 Seite links ist zum Befestigen da, aber noch keine Verbindung/)
  assert.match((await run('appliance_installation', { part_id: 'boden' })).text, /states no installation requirements/)
  assert.equal((await run('appliance_installation', { part_id: 'gibtsnicht' })).ok, false)
  assert.equal((await run('entries')).text, 'entries: none (no entries file beside the project file)')
})

test('the tools answer in the language the window shows', async (t) => {
  await i18n.changeLanguage('en')
  t.after(() => i18n.changeLanguage('de'))
  const outside = await evaluateProject(file, { lang: 'en' })
  const r = await run('statics')
  assert.deepEqual(r.data.statics, outside.statics)
  assert.match((await run('room')).text, /height: open/)
})

test('an answer that does not fit its budget names what it left out and how to ask for it', async () => {
  const items = Array.from({ length: 50 }, (_, i) => `- part ${i} ${'x'.repeat(40)}`)
  const cut = withinBudget(['head'], items, { what: 'parts', narrow: 'Ask by assembly.', budget: 500, tail: ['tail'] })
  assert.equal(cut.shown + cut.leftOut, 50)
  assert.ok(cut.leftOut > 30)
  const lines = cut.text.split('\n')
  assert.equal(lines[0], 'head')
  assert.equal(lines.at(-1), 'tail')
  assert.equal(lines.at(-2), `… ${cut.leftOut} of 50 parts left out: this answer holds 500 characters of them. Ask by assembly.`)
  assert.ok(lines.slice(1, -2).join('\n').length <= 500)
  // nothing left out: nothing said
  assert.doesNotMatch(withinBudget(['head'], items.slice(0, 3), { what: 'parts', narrow: '' }).text, /left out/)
  assert.equal(TOOL_BUDGET, 6000)
  // a tool keeps to it: many parts, and the answer says how many are not in it
  const many = structuredClone(musterkueche)
  many.assemblies[0].boards = Array.from({ length: 120 }, (_, i) => board(`b${i}`, `Brett ${i}`, 300, 18, 200, i * 400, 0, 0))
  useProjectStore.getState().loadProject(many)
  try {
    const r = await READERS.find_parts({ assembly_id: 'r' })
    assert.equal(r.data.parts.length, 120, 'what the answer was made from is whole')
    const left = /… (\d+) of 120 parts left out: this answer holds 6000 characters of them\. Narrow the question/.exec(r.text)
    assert.ok(left && Number(left[1]) > 50, r.text.slice(-200))
    assert.ok(r.text.length < 7000)
  } finally {
    useProjectStore.getState().loadProject(structuredClone(musterkueche))
  }
})

test('the list of tools: readers and those that propose; none decides, confirms, accepts, releases or saves', async () => {
  const tools = assistantTools()
  assert.deepEqual(tools.map((t) => [t.name, t.kind]), [
    ['project_outline', 'read'], ['find_parts', 'read'], ['part_details', 'read'], ['statics', 'read'], ['findings', 'read'], ['key_dimensions', 'read'],
    ['room', 'read'], ['appliance_installation', 'read'], ['entries', 'read'], ['proposal_impact', 'read'],
    // a finding explained, and a picture of the model (spec 11 parts 4 and 6): they read, each through a runner of its own
    ['explain_finding', 'read'], ['view_picture', 'read'], ['actions_reference', 'read'],
    ['propose_changes', 'propose'], ['propose_entries', 'propose'],
    // research (spec 11 part 5) and build (part 7): what was read and what the person measured become proposals too
    ['propose_source', 'propose'], ['propose_values', 'propose'], ['propose_measurement', 'propose'], ['propose_variant', 'propose'], ['compare_options', 'read']
  ])
  for (const t of tools) {
    assert.match(t.name, /^[a-z]+(_[a-z]+)*$/)
    assert.equal(t.inputSchema.type, 'object')
    assert.equal(t.inputSchema.additionalProperties, false)
    assert.ok(t.description.length > 40)
    assert.doesNotMatch(t.name, /accept|confirm|decide|release|save|apply|write/, 'no tool for what only a person does')
  }
  assert.equal(new Set(tools.map((t) => t.name)).size, tools.length)
  // a reader for every reading tool but the reference, which reads the lists themselves, and the two with a runner of
  // their own (assistant/explain.ts, assistant/see.ts)
  assert.deepEqual(Object.keys(READERS).sort(), tools.filter((t) => t.kind === 'read' && !['actions_reference', 'explain_finding', 'view_picture'].includes(t.name)).map((t) => t.name).sort())
  const reference = await runAssistantTool('actions_reference', {})
  const { PROJECT_ACTIONS } = await app('renderer/src/store/projectActions.ts')
  for (const name of Object.keys(PROJECT_ACTIONS)) assert.ok(reference.text.includes(`- ${name}(`), `the reference names ${name}`)
  assert.match(reference.text, /Only a person: releasing/)
  // a tool that is not there is an answer, never a throw
  const none = await runAssistantTool('save_project', {})
  assert.equal(none.ok, false)
  assert.match(none.text, /There is no tool "save_project"/)
})
