// The reading interface is the app's (spec 11 part 2, decision 0340): its contract and the wording of a result are in
// src/renderer/src/utils/evaluation.ts and work on a project held in memory — the one the window holds — as well as on
// a file. scripts/evaluate-project.mjs keeps its command and its contract: it reads the file, runs the statics, reads
// the entries file beside it, and hands all three to the same wording.
// Known answers on an invented shelf unit "Musterregal" (two sides, a bottom that nothing holds, a brace turned by 20°,
// an unticked assembly):
//  - the script's INTERFACE and QUERY_INTERFACE are the app's objects;
//  - the project in memory, worded by the app, gives the scope, the statics, the findings, the lines and the answer
//    "ok" that the script gives for the file, field for field;
//  - a spatial question about the project in memory gives the parts the script gives for the file; a question that
//    asks for nothing has no answer;
//  - entries that are there and cannot be read make their check pending, never absent;
//  - the script words nothing itself.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'
import { evaluateProject, queryProject, runStatics, INTERFACE, QUERY_INTERFACE, DEFAULT_PAYLOAD_KG } from '../../scripts/evaluate-project.mjs'

const core = await app('renderer/src/utils/evaluation.ts')

const board = (id, name, w, h, d, x, y, z, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ffffff', ...extra })
const musterregal = {
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'r', name: 'Regal', visible: true, joints: [], boards: [
      board('links', 'Seite links', 18, 720, 300, 0, 0, 0, { grainDirection: 'height' }), board('rechts', 'Seite rechts', 18, 720, 300, 582, 0, 0, { grainDirection: 'height' }),
      board('boden', 'Boden', 564, 18, 300, 18, 340, 0, { grainDirection: 'width' }),
      board('strebe', 'Strebe', 300, 18, 60, 700, 0, 0, { grainDirection: 'width', rotation: { x: 0, y: 0, z: 20 } })
    ] },
    { id: 'z', name: 'Zusatz', visible: false, joints: [], boards: [board('extra', 'Brett', 400, 18, 300, 1200, 500, 0)] }
  ]
}

let dir, file
test.before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'abrichten-evaluation-'))
  file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, JSON.stringify(musterregal, null, 2))
})
test.after(async () => { await rm(dir, { recursive: true, force: true }) })

test('the script\'s contracts are the app\'s objects', () => {
  assert.equal(INTERFACE, core.INTERFACE)
  assert.equal(QUERY_INTERFACE, core.QUERY_INTERFACE)
  assert.equal(DEFAULT_PAYLOAD_KG, core.DEFAULT_PAYLOAD_KG)
  assert.ok(Object.isFrozen(core.INTERFACE) && Object.isFrozen(core.QUERY_INTERFACE))
})

for (const [lang, all] of [['de', false], ['en', false], ['de', true]]) {
  test(`the project in memory, worded by the app, is what the script gives for the file (${lang}${all ? ', every assembly' : ''})`, async () => {
    const t = await translator(lang)
    const outside = await evaluateProject(file, { lang, all })
    // the window's side: a project it holds and a run of the statics on it
    const { project, sim } = runStatics(musterregal, { all })
    const ev = core.evaluate(project, sim, { t, lang, all })
    const read = core.withEntries(ev, { findings: null, unread: false })
    assert.deepEqual(ev.scope, outside.scope)
    assert.equal(ev.payloadKg, outside.payloadKg)
    assert.deepEqual(ev.statics, outside.statics)
    assert.deepEqual(read.findings, outside.findings)
    assert.equal(read.ok, outside.ok)
    assert.equal(outside.lines[0].startsWith(`${core.evaluationHead(ev)} · code: `), true)
    assert.deepEqual(read.lines, outside.lines.slice(1))
    // known answers, so the comparison is not of two empty results
    assert.equal(ev.statics.parts.find((p) => p.id === 'strebe').verdict, 'unknown')
    assert.equal(ev.statics.parts.find((p) => p.id === 'boden').verdict, 'look')
    assert.equal(ev.scope.parts, all ? 5 : 4)
    assert.ok(read.findings.list.length > 0 && read.findings.pending.length > 0)
  })
}

test('a spatial question about the project in memory gives the parts the script gives for the file', async () => {
  // the project as the window holds it: loaded, so its parts have their numbers
  const { loaded } = runStatics(musterregal)
  for (const query of [{ at: { y: 340 } }, { region: { min: { x: 0 }, max: { x: 100 } }, inside: true }, { at: { y: 0 }, notAt: { x: 0 } }]) {
    const outside = await queryProject(file, query)
    const answer = core.queryAnswer(core.inScope(loaded, false), query)
    assert.deepEqual(answer.parts, outside.parts)
    assert.deepEqual(answer.scope, outside.scope)
    assert.deepEqual(answer.query, outside.query)
    assert.deepEqual(answer.lines, outside.lines.slice(1))
    assert.equal(outside.lines[0].startsWith(`${core.queryHead(answer)} · code: `), true)
  }
  // at the bottom's height and not on the floor: the bottom alone (the sides reach across that height, and stand on the floor)
  assert.deepEqual(core.queryAnswer(core.inScope(loaded, false), { at: { y: 340 }, notAt: { y: 0 } }).parts.map((p) => p.id), ['boden'])
  // a question that asks for nothing would list every part as found: no answer
  assert.equal(core.queryAnswer(core.inScope(loaded, false), {}), null)
  assert.equal((await queryProject(file, {})).error.code, 'empty-query')
})

test('entries that are there and cannot be read make their check pending, never absent', async () => {
  const t = await translator('de')
  const { project, sim } = runStatics(musterregal)
  const ev = core.evaluate(project, sim, { t, lang: 'de' })
  const none = core.withEntries(ev, { findings: null, unread: false }).findings
  assert.ok(none.absent.includes('design') && !none.pending.includes('design'))
  const unread = core.withEntries(ev, { findings: null, unread: true }).findings
  assert.ok(unread.pending.includes('design') && !unread.absent.includes('design'))
  const some = core.withEntries(ev, { findings: [{ entryId: 'E1', kinds: ['unchecked'], partIds: ['boden'], text: 'E1: Boden 18 mm' }], unread: false }).findings
  assert.ok(some.list.some((f) => f.kind === 'design' && f.text === 'E1: Boden 18 mm'))
  assert.ok(!some.absent.includes('design') && !some.pending.includes('design'))
})

test('the script words nothing itself: the verdict, the problems and the findings come from the app', async () => {
  const script = await readFile(new URL('../../scripts/evaluate-project.mjs', import.meta.url), 'utf8')
  for (const own of ['\'look\'', 'problemPlaces(', 'collectFindings(', 'queryParts(', 'Object.freeze(', 'partTitle(']) {
    assert.ok(!script.includes(own), `the script still has ${own}`)
  }
  assert.match(script, /const ev = evaluation\.evaluate\(project, sim, \{ t, lang, all, payloadKg \}\)/)
  assert.match(script, /const answer = evaluation\.queryAnswer\(project, query, all\)/)
})
