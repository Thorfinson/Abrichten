// A finding explained (spec 11 part 6, decision 0361): the assistant's tool explain_finding, run by name as a
// conversation runs it. This test is the window without a view: the project store holds an invented shelf unit.
// Known answers on "Musterregal" — two sides, a bottom that nothing holds, a rail that lies 8 mm deep in the left
// side (a collision), one key dimension between the sides:
//  - a finding by its key: the check's own sentence, what the check looks at, the numbers it used (the depth of the
//    overlap and its box; a part's statics in the check's words; a key dimension's size, target and limits), the parts
//    involved with their sizes and places, and what would clear it — a change the app works out when it is proposed,
//    or an acceptance, which only the person can give;
//  - a part: what the checks say about it, each finding with its key;
//  - a key the list does not hold, and no key at all, are answered in words; a check that is not worked out is
//    named, never read as "nothing found";
//  - it reads and changes nothing, runs no check of its own, and never says that anything is OK or checked;
//  - every kind of finding has its sentences;
//  - a finding that rests on a value that is estimated says so, with the value's source (decision 0364);
//  - a part names the entries in force whose criterion it does not meet: a decided requirement is no finding of the
//    list until it reads "in the model".
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { app } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { useUIStore } = await app('renderer/src/store/useUIStore.ts')
const { setDesignLockSource } = await app('renderer/src/store/designLock.ts')
const { runAssistantTool, pendingProposals } = await app('renderer/src/assistant/run.ts')
const { useProposals } = await app('renderer/src/assistant/proposals.ts')
const { READERS } = await app('renderer/src/assistant/readings.ts')
const { FINDING_KINDS } = await app('renderer/src/utils/findings.ts')
const { projectFileContent } = await app('shared/projectFile.ts')
const { useDesignStore, OFF } = await app('renderer/src/design/useDesignStore.ts')

const board = (id, name, w, h, d, x, y, z, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ffffff', ...extra })
const musterregal = () => ({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [], boards: [
    board('links', 'Seite links', 18, 720, 300, 0, 0, 0), board('rechts', 'Seite rechts', 18, 720, 300, 582, 0, 0),
    board('boden', 'Boden', 564, 18, 300, 18, 340, 0),
    // lies 8 mm deep in the left side: a collision
    board('leiste', 'Leiste', 200, 40, 20, 10, 100, 280)
  ] }],
  // the sides stand 564 mm apart; the dimension asks for 560 ± 1: out of its limits
  keyDimensions: [{ id: 'kd-licht', name: 'Lichte Breite', a: { boardId: 'links', face: '+x' }, b: { boardId: 'rechts', face: '-x' }, target: 560, minus: 1, plus: 1 }]
})
const explain = (input) => runAssistantTool('explain_finding', input)
/** The findings the list holds, by key */
const keys = async () => (await READERS.findings({ include_info: true })).data.all.list.map((f) => f.key)

beforeEach(() => {
  setDesignLockSource(() => useUIStore.getState().workspace)
  useUIStore.getState().setWorkspace('design')
  for (const p of pendingProposals()) useProposals.getState().settle(p.id, 'discarded')
  useDesignStore.setState({ ...OFF })
  useProjectStore.getState().loadProject(musterregal())
})

test('a collision: the check\'s sentence, the depth and the box of the overlap, both parts, and what would clear it', async () => {
  const key = (await keys()).find((k) => k.startsWith('collision:'))
  assert.equal(key, 'collision:leiste:links')
  const before = useProjectStore.getState().project
  const content = projectFileContent(before)
  const told = await explain({ key })
  assert.equal(told.ok, true, told.text)
  const text = told.text
  assert.match(text, /^finding \{collision:leiste:links\} · critical · collision\n/)
  // the check's own sentence, as the list and the window say it
  const listed = (await READERS.findings({ kind: ['collision'] })).data.list[0].text
  assert.ok(text.includes(`what the check says: ${listed}`), text)
  assert.match(listed, /8 mm/)
  assert.match(text, /where the person stands: open\n/)
  assert.match(text, /what this check looks at: Two parts that count take the same space/)
  // the numbers the check used: the depth, and where the two boxes overlap
  assert.match(text, /the numbers the check used:\n- depth of the overlap: 8 mm \(its smallest side\)\n- overlap of .*: x 10–18, y 100–140, z 280–300 mm \(room axes: x right, y up, z to the front\); depth 8 mm/)
  // the parts involved, each as the reading tools give a part: label, id, size, material, place
  assert.match(text, /the parts involved \(2\):\n/)
  assert.match(text, /\n  - .*Leiste \[id leiste\] · assembly r · 200 × 40 × 20 mm · .* · at \(10, 100, 280\)/)
  assert.match(text, /\n  - .*Seite links \[id links\] · assembly r · 18 × 720 × 300 mm/)
  // what would clear it: the rule, a proposal the app works out, or an acceptance that is the person's
  assert.match(text, /what would clear it:\n- The parts no longer overlap \(one is moved or made shorter\), or the overlap is what a joint of theirs says/)
  assert.match(text, /- Or it stays as it is: the person accepts it with a reason in the list of findings, which makes an entry\. Only the person can\./)
  assert.match(text, /- Whether a change clears it is worked out by the app, not by you: propose the change with propose_changes; its answer lists the findings that would go and those that would come\./)
  assert.match(text, /Explain with these numbers and no others\. A value you did not read here or from a tool is not known\.$/)
  // read only: the very object, the same bytes, no proposal, no undo step
  assert.equal(useProjectStore.getState().project, before)
  assert.equal(projectFileContent(useProjectStore.getState().project), content)
  assert.equal(pendingProposals().length, 0)
  assert.equal(useProjectStore.temporal.getState().pastStates.length, 0)
  // the fix it points to is a proposal, and the proposal says that this finding would go
  const fix = await runAssistantTool('propose_changes', { title: 'Leiste aus der Seite nehmen', actions: [{ action: 'updateBoard', args: ['r', 'leiste', { position: { x: 18, y: 100, z: 280 } }] }] })
  assert.equal(fix.ok, true, fix.text)
  assert.match(fix.text, /findings that would go \(\d+\):\n(.*\n)*?.*\{collision:leiste:links\}/)
  assert.equal(useProjectStore.getState().project, before, 'offered, not applied')
})

test('a finding of the statics: the part in the check\'s words, with what it rests on and what the check does not look at', async () => {
  const all = await keys()
  assert.ok(all.includes('statics:boden'), all.join(' '))
  const told = await explain({ key: 'statics:boden' })
  assert.equal(told.ok, true, told.text)
  assert.match(told.text, /^finding \{statics:boden\} · critical · statics/)
  assert.match(told.text, /what this check looks at: The structural check: a load simulation of the parts that count/)
  assert.match(told.text, /- the statics of these parts, in the check's words \(payload 20 kg per shelf\):/)
  // the part's line and its note, as the statics words them (services/chat.ts staticsInWords), narrowed to this part
  assert.match(told.text, /- .*Boden \[id boden\]: 564x18x300mm/)
  assert.match(told.text, /kein ausreichendes Auflager/)
  assert.doesNotMatch(told.text, /\[id rechts\]: 18x720x300mm/, 'the other parts are not listed with it')
  assert.match(told.text, /what would clear it:\n- A rating: less load, a shorter span or one more support.* No support: a part under it that stands, or a joint to a part that holds\./)
  // a planning aid: the check's own limits stand with the numbers
  assert.match(told.text, /A planning aid, not a certificate\./)
})

test('a finding that rests on an estimated value says so, with where the value is from', async () => {
  // the bottom's weight was filled in by the assistant from a data sheet: marked, with its source
  const project = musterregal()
  project.assemblies[0].boards[2] = { ...project.assemblies[0].boards[2], weightKg: 12, weightBasis: { status: 'estimated', source: 'Musterdatenblatt S. 2' } }
  useProjectStore.getState().loadProject(project)
  const told = await explain({ key: 'statics:boden' })
  assert.equal(told.ok, true, told.text)
  assert.match(told.text, /\nestimated values the run of the statics read \(1\): filled in by the assistant, confirmed by no person\. A part that carries one of them is rated with it\. Say so when you explain; only the person confirms a value, in the window\.\n- .*Boden: .*12 kg.*Musterdatenblatt S\. 2/)
  // the statics is one run: a finding of another part of the piece names the value too
  const side = (await keys()).find((k) => k.startsWith('statics:') && !k.includes('boden') && !k.includes('Estimated'))
  if (side) assert.match((await explain({ key: side })).text, /estimated values the run of the statics read \(1\)/)
  // a check that does not read a weight does not name it
  assert.doesNotMatch((await explain({ key: 'collision:leiste:links' })).text, /estimated values/)
  // asked about the part: the value is its own
  const part = await explain({ part_id: 'boden' })
  assert.match(part.text, /\nestimated values of this part \(1\): filled in by the assistant, confirmed by no person\. Say so when you explain/)
  assert.doesNotMatch((await explain({ part_id: 'links' })).text, /estimated values/)
  // confirmed by the person (the mark is off): nothing is said any more
  const known = musterregal()
  known.assemblies[0].boards[2] = { ...known.assemblies[0].boards[2], weightKg: 12, weightBasis: { source: 'Musterdatenblatt S. 2' } }
  useProjectStore.getState().loadProject(known)
  assert.doesNotMatch((await explain({ key: 'statics:boden' })).text, /estimated values/)
})

test('a part names the entries in force whose criterion it does not meet, which the list of findings does not hold', async () => {
  const person = { agent: 'person', at: '2026-03-01', via: 'window' }
  const entry = (id, status, part, min) => ({
    id, kind: 'requirement', statement: `Musterteil mindestens ${min} mm stark`, status, check: { kind: 'dimension', field: 'thickness', min },
    links: [{ kind: 'part', id: part }], checked: person, history: [{ status, ...person }], provenance: person
  })
  // decided and not met (the bottom is 18 mm thick); proposed and not met: not in force; decided and met; entered in
  // the model and not met: the one the list of findings holds, as a contradiction
  const design = { format: 'abrichten-entwurf', version: 1, project: { id: 'mr' }, lastEntryNo: 4, entries: [entry('E1', 'decided', 'boden', 22), entry('E2', 'proposed', 'boden', 30), entry('E3', 'decided', 'boden', 18), entry('E4', 'inModel', 'boden', 25)] }
  useDesignStore.setState({ ...OFF, status: 'loaded', name: 'Musterregal.abrichten.entwurf.json', hash: 'h', projectTarget: 't', design })
  // the list of findings holds no finding for the decided requirement: nothing of E1 reads "not OK yet"
  const listed = await keys()
  assert.ok(!listed.includes('design:E1'), listed.join(' '))
  assert.ok(listed.includes('design:E4'), listed.join(' '))
  const told = await explain({ part_id: 'boden' })
  assert.equal(told.ok, true, told.text)
  assert.match(told.text, /\nentries in force whose criterion this part does not meet \(2\); one that is decided and not yet entered in the model is not in the list of findings, only its entry says it:\n- E1 \(.*\): Musterteil mindestens 22 mm stark — .*22.* → .*Boden.*nicht erfüllt.*18.*\n- E4 \(.*\): Musterteil mindestens 25 mm stark/)
  // the one the list holds is there as a finding with its key too
  assert.match(told.text, /\{design:E4\}/)
  assert.doesNotMatch(told.text, /- E2 |- E3 /)
  // a part no entry asks anything of: no such line
  assert.doesNotMatch((await explain({ part_id: 'links' })).text, /entries in force whose criterion/)
})

test('a key dimension: its size in the model, its target and limits, and whose decision the limits are', async () => {
  const told = await explain({ key: 'keyDimension:kd-licht' })
  assert.equal(told.ok, true, told.text)
  assert.match(told.text, /^finding \{keyDimension:kd-licht\} · critical · keyDimension/)
  assert.match(told.text, /- key dimension K1 \[id kd-licht\]: /)
  assert.match(told.text, /- in numbers: in the model 564 mm · target 560 mm · limits −1 \/ \+1 mm · deviation 4 mm · state out/)
  assert.match(told.text, /or the limits are changed, which is a requirement and the person's to decide\./)
  assert.match(told.text, /the parts involved \(2\):/)
})

test('a part: what the checks say about it, each finding with its key, and its statics in words', async () => {
  const told = await explain({ part_id: 'leiste' })
  assert.equal(told.ok, true, told.text)
  assert.match(told.text, /^what the checks say about .*Leiste \[id leiste\]: \d+ findings? \(for the record ones left out\)\n- .*Leiste \[id leiste\] · assembly r · 200 × 40 × 20 mm/)
  assert.match(told.text, /\n- \[critical · collision · open\] .* \{collision:leiste:links\}\n/)
  assert.match(told.text, /Ask explain_finding with a key for one of them in full\./)
  assert.match(told.text, /the statics of these parts, in the check's words/)
  // a part no check names: said as what it is, never as a proof
  useProjectStore.getState().loadProject({ ...musterregal(), assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [], boards: [board('einzeln', 'Brett', 600, 18, 300, 0, 0, 0)] }], keyDimensions: [] })
  const alone = await explain({ part_id: 'einzeln' })
  if (/: 0 findings/.test(alone.text)) assert.match(alone.text, /No check that was worked out names this part\. That is "nothing found by these checks", never a proof\./)
  assert.match((await explain({ part_id: 'gibt-es-nicht' })).text, /^not in the project: gibt-es-nicht$/)
})

test('a key the list does not hold and no key at all are answered in words; what is not worked out is named', async () => {
  const none = await explain({ key: 'collision:boden:rechts' })
  assert.equal(none.ok, false)
  assert.match(none.text, /^The list holds no finding with the key \{collision:boden:rechts\}: it is gone, or the key is not one of the list\.\nKeys of the same check: \{collision:leiste:links\}/)
  // the checks this window did not work out are named, never read as "nothing found"
  assert.match(none.text, /not worked out yet, so not in the list: .* \(this is not "nothing found"\)/)
  const nothing = await explain({})
  assert.equal(nothing.ok, false)
  assert.match(nothing.text, /Name a finding by its key/)
  // the key as the findings tool writes it, in braces, is taken too
  assert.equal((await explain({ key: '{collision:leiste:links}' })).ok, true)
})

test('nothing an explanation says is a result of its own: never "OK", never "checked"; every kind of finding has its sentences', async () => {
  for (const key of await keys()) {
    const told = await explain({ key })
    assert.equal(told.ok, true, key)
    assert.doesNotMatch(told.text, /\bis OK\b|\bis ok\b|is checked|has been checked|is safe|approved|in Ordnung/i, key)
    assert.match(told.text, /what the check says: /)
    assert.match(told.text, /what would clear it:/)
  }
  const source = (await readFile(srcPath('../../src/renderer/src/assistant/explain.ts', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  for (const kind of FINDING_KINDS) assert.match(source, new RegExp(`\\n  ${kind}: \\{\\n    looks: ['\`].{40,}['\`],\\n    clears: '.{20,}'\\n  \\}`), `no sentences for the kind ${kind}`)
  // it runs no check and writes nothing: no simulation, no store action, no entry
  assert.doesNotMatch(source, /simulateStatics|collectFindings\(|getState\(\)\.(update|add|remove|set)[A-Z]|writeInWindow|applyInWindow|propose\(/)
})
