// Guards decision 0471 for the short answer: the statics never look at the strength of the joints and never at whether the
// piece stands stiff sideways, so no answer reads a bare "holds". It says that the parts hold and, in the same breath, what
// was not looked at: one statement for the piece from one place (utils/staticLevels NOT_CHECKED_OF_PIECE), for the window, the
// reading interface, the assistant and the papers. Before, a shelf with 60 kg on one thin screw per end read "Holds as far as
// this calculation goes". The binder's first page and the assembly instruction's cover carry one and the same block: for
// which load, what fails or tips now, what is not checked, what is still owed. An invented "Musterregal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { app, translator, WORDS } from '../../scripts/lib/app.mjs'

const { simulateStatics } = await app('renderer/src/services/static-sim.ts')
const { staticInputs } = await app('renderer/src/utils/activeParts.ts')
const { answerText, asSentence, notCheckedOfPiece, NOT_CHECKED_OF_PIECE, shortAnswer, staticAnswer } = await app('renderer/src/utils/staticLevels.ts')
const { evaluate, evaluationHead } = await app('renderer/src/utils/evaluation.ts')
const { staticsInWords } = await app('renderer/src/services/chat.ts')
const { plannedLoadHtml } = await app('renderer/src/utils/plannedLoad.ts')
const { binderHtml, DEFAULT_SECTIONS } = await app('renderer/src/utils/binder.ts')
const { binderOptions } = await app('renderer/src/utils/documentSet.ts')
const { assemblyInstructionDocument } = await app('renderer/src/utils/instructionDocument.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { workshopOf } = await app('renderer/src/utils/workshopSettings.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { DEFAULT_ROWS } = await app('renderer/src/utils/drillings.ts')

const SRC = fileURLToPath(new URL('../../src/renderer/src', import.meta.url))
const [de, en] = [await translator('de'), await translator('en')]
const TONGUES = [['de', de], ['en', en]]

const board = (id, x, y, z, w, h, d, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#d2b48c', ...extra })
/** One thin screw, 3 × 40 */
const screw = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: [{ id: `s-${a}-${b}`, type: 'wood_screw', diameter: 3, length: 40, quantity: 1, headType: 'countersunk', material: 'steel' }] })
/** Two sides, a top on them and a shelf between them that hangs on one thin screw per end, `kg` on it */
const musterregal = (kg, extra = []) => validateProject({
  id: 'm', name: 'Musterregal', displayUnit: 'mm', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{
    id: 'r', name: 'Regal', visible: true,
    boards: [
      board('Seite links', 0, 0, 0, 18, 700, 400, { grainDirection: 'height' }), board('Seite rechts', 782, 0, 0, 18, 700, 400, { grainDirection: 'height' }),
      board('Fach', 18, 400, 0, 764, 28, 400, { grainDirection: 'width', loadKg: kg }), board('Decke', 0, 700, 0, 800, 28, 400, { grainDirection: 'width', loadKg: 0 }), ...extra
    ],
    joints: [screw('Seite links', 'Fach'), screw('Seite rechts', 'Fach'), screw('Decke', 'Seite links'), screw('Decke', 'Seite rechts')]
  }],
  assemblySteps: [{ id: 's1', title: 'Alles', boardIds: ['Seite links', 'Seite rechts', 'Fach', 'Decke'] }]
})
const simOf = (p, payloadKg = 20) => { const { boards, options } = staticInputs(p); return simulateStatics(boards, { payloadKg, ...options }) }

test('60 kg on a shelf that hangs on one thin screw per end: the parts hold, and the answer says that the screws were not checked', () => {
  const p = musterregal(60), sim = simOf(p)
  assert.equal(staticAnswer(sim).verdict, 'partsHold', 'the boards are strong enough, and the calculation knows no more')
  for (const [lang, t] of TONGUES) {
    const statement = notCheckedOfPiece(t)
    const answer = answerText(sim, t, lang)
    assert.ok(answer.includes(`; ${statement}.`), answer)
    // the reading interface, its first line and its head; the assistant's text of the statics
    const ev = evaluate(p, sim, { t, lang })
    assert.equal(ev.statics.answer, answer)
    assert.deepEqual(ev.statics.notChecked, [...NOT_CHECKED_OF_PIECE])
    assert.match(evaluationHead(ev), /^statics: partsHold \(not checked: joints, sideways\)/)
    assert.ok(staticsInWords(p, lang).includes(answer), 'the assistant is told the same sentence')
    assert.ok(plannedLoadHtml(p, t, lang).includes(asSentence(statement)), 'the papers say it too')
  }
  assert.match(answerText(sim, en, 'en'), /^The parts hold by this calculation \(bending, buckling, bearing\); not checked: whether the joints \(screws, glue\)/)
  assert.match(answerText(sim, de, 'de'), /^Die Teile halten nach dieser Rechnung \(Biegung, Knicken, Auflagerdruck\); nicht geprüft: ob die Verbindungen \(Schrauben, Leim\)/)
  // one statement for the piece: no part is marked unsure for it
  assert.ok([...sim.results.values()].every((r) => r.status === 'ok' && !r.unsure))
})

test('no short answer is a bare "holds": it is of the parts, and what is not checked stands beside it', () => {
  for (const [lang, t] of TONGUES) {
    const { answer, notCheckedOfPiece: said } = { answer: WORDS[lang].sim.level.answer, notCheckedOfPiece: WORDS[lang].sim.notCheckedOfPiece }
    assert.deepEqual(Object.keys(said).sort(), ['said', 'short'])
    for (const [key, text] of Object.entries(answer)) {
      if (['none', 'fails', 'also'].includes(key)) continue
      assert.ok(text.includes('{{notChecked}}'), `${lang} ${key}: ${text}`)
    }
    assert.ok(WORDS[lang].layout.hud.staticsNone.includes('{{notChecked}}'))
    for (const verdict of ['unsure', 'warnings', 'partsHold']) assert.equal(shortAnswer(verdict, t).notChecked, said.short, verdict)
    for (const verdict of ['warnings', 'partsHold']) assert.match(shortAnswer(verdict, t).answer, /^(Teile halten|parts hold)/, verdict)
  }
})

test('the statement has one place: nothing else in the app reads its words', async () => {
  const files = (await readdir(SRC, { recursive: true })).filter((f) => /\.tsx?$/.test(f))
  const readers = []
  for (const f of files) if (/sim\.notCheckedOfPiece/.test(await readFile(join(SRC, f), 'utf8'))) readers.push(f.replaceAll('\\', '/'))
  assert.deepEqual(readers, ['utils/staticLevels.ts'])
})

const block = (html) => /<div data-planned-load>.*?<\/div>/s.exec(html)?.[0]
const kinds = (html) => [...html.matchAll(/data-planned="(\w+)"/g)].map((m) => m[1])
const papers = (p, lang, t, load) => {
  const release = releaseMarkOf(p, t, lang), w = workshopOf(p), date = new Date('2026-01-02T12:00:00Z')
  const binder = (sections) => binderHtml(p, binderOptions(p, { sections, date, sheet: w.sheet, bars: w.bars, rows: DEFAULT_ROWS, planSections: [], revision: '', ...(load ? { load } : {}) }, t, lang), { t, lang, release })
  return { binder, instruction: assemblyInstructionDocument(p, { t, lang, release, ...(load ? { load } : {}) }) }
}

test('the binder\'s first page and the instruction\'s cover carry the same block: the load, what fails, what is not checked, what is owed', () => {
  const p = musterregal(60)
  for (const [lang, t] of TONGUES) {
    const { binder, instruction } = papers(p, lang, t)
    const whole = binder(DEFAULT_SECTIONS), said = block(whole)
    assert.equal(said, plannedLoadHtml(p, t, lang), 'from the one builder')
    assert.equal(block(instruction), said, 'the same words in both')
    assert.equal(whole.split('data-planned-load>').length, 2, 'once in the binder')
    assert.ok(whole.indexOf('data-planned-load>') < whole.indexOf('data-section="cutList"'), 'on its first page')
    assert.ok(instruction.indexOf('data-planned-load>') < instruction.indexOf('<table'), 'at the head of the instruction')
    // the load it is computed for, that no part fails, that the light shelf tips when leaned on, the statement, what is owed
    assert.match(said, /20 kg/)
    // the shelf by its own load, and the top that is planned with nothing on it: a shelf's payload is not theirs
    assert.match(said, lang === 'de' ? /Mit eigener Last: [^.:]*Fach: 60 kg\. Ohne Last darauf: [^.]*Decke\./ : /With a load of its own: [^.:]*Fach: 60 kg\. With no load on it: [^.]*Decke\./)
    assert.deepEqual(kinds(said), ['load', 'noFail', 'tips', 'notChecked', 'owed'])
    assert.ok(said.includes(t('sim.planned.owed')))
    assert.ok(said.includes(t('sim.planned.title')))
    // printed without a cover, the assembly pages carry it, as a person builds from them; a cut list alone does not
    assert.equal(block(binder(['assembly'])), said)
    assert.equal(block(binder(['cutList'])), undefined)
  }
})

test('what fails and what tips now is named, for the load the paper is worked out for', () => {
  // the shelf breaks under 1 t; beside it a tall narrow box that tips when someone leans on it, and a board in the air
  const p = musterregal(1000, [board('Turm', 1500, 0, 0, 300, 1600, 100), board('Schwebebrett', 2500, 900, 0, 400, 18, 200)])
  const said = plannedLoadHtml(p, de, 'de')
  const line = (kind) => [...said.matchAll(new RegExp(`data-planned="${kind}">(.*?)</li>`, 'g'))].map((m) => m[1]).join(' ')
  assert.match(line('fails'), /Zu schwach für diese Last: [^.]*Fach/)
  assert.match(line('fails'), /Ohne Auflager[^:]*: [^.]*Schwebebrett/)
  assert.match(line('tips'), /Kippt, wenn sich jemand anlehnt: [^.]*Turm \((vorn|hinten)/)
  assert.ok(!kinds(said).includes('noFail') && !kinds(said).includes('noTip'))
  assert.ok(kinds(said).includes('notChecked') && kinds(said).includes('owed'), 'said with a failure too')
  // the shelf's own load counts there; the payload is of the shelves without one, and a script or the window names it
  assert.match(plannedLoadHtml(p, de, 'de', { payloadKg: 7.5 }), /Gerechnet mit 7,5 kg/)
  const { binder, instruction } = papers(musterregal(60), 'de', de, { payloadKg: 35 })
  assert.match(block(binder(['cover'])), /Gerechnet mit 35 kg/)
  assert.equal(block(instruction), block(binder(['cover'])))
})

const line = (html, kind) => [...html.matchAll(new RegExp(`data-planned="${kind}">(.*?)</li>`, 'g'))].map((m) => m[1].replace(/<[^>]+>/g, '')).join(' ')

test('a part with another load than the shelves\' is named with it, a load placed on it too', () => {
  const load = (id, x, kg) => ({ id, x, z: 100, w: 100, d: 100, kg })
  const rack = (extra) => validateProject({ ...musterregal(60), assemblies: [{ ...musterregal(60).assemblies[0], boards: musterregal(60).assemblies[0].boards.map((b) => (b.id === 'Fach' ? { ...b, loadKg: undefined, ...extra } : b)) }] })
  // the shelves' payload, and 80 kg placed on this one: both are in the calculation, so both are on the paper
  const placed = rack({ loads: [load('l', 300, 80)] })
  assert.equal(simOf(placed).results.get('Fach').placedKg, 80)
  assert.match(line(plannedLoadHtml(placed, de, 'de'), 'load'), /Fach: 20 kg \+ 80 kg an einer Stelle\./)
  assert.match(line(plannedLoadHtml(rack({ loads: [load('l', 100, 40.5), load('m', 500, 10)] }), en, 'en'), 'load'), /Fach: 20 kg \+ 50\.5 kg at 2 places\./)
  assert.match(line(plannedLoadHtml(rack({ loadKg: 0, loads: [load('l', 300, 80)] }), de, 'de'), 'load'), /Fach: 80 kg an einer Stelle\./)
  // a part with no load of its own is not named; a side with 0 kg entered would have none anyway
  assert.doesNotMatch(line(plannedLoadHtml(rack({}), de, 'de'), 'load'), /Mit eigener Last/)
  assert.doesNotMatch(line(plannedLoadHtml(musterregal(60, [board('Seite', 2000, 0, 0, 18, 700, 400, { loadKg: 0 })]), de, 'de'), 'load'), /Seite/)
})

test('a part that is not checked is named with its reason, and is not among the parts that are not too weak', () => {
  // a post 60 × 60 with 400 kg on a top nothing holds: it buckles as it stands, and the paper is all the builder has
  const post = board('Pfosten', 2000, 0, 0, 60, 2400, 60, { grainDirection: 'height', loadKg: 400 })
  // a steel bar of which nothing says whether it is solid, on two blocks
  const steel = [board('Klotz A', 3000, 0, 0, 100, 200, 100, { grainDirection: 'height' }), board('Klotz B', 3900, 0, 0, 100, 200, 100, { grainDirection: 'height' }), board('Stange', 3000, 200, 30, 1000, 40, 40, { materialId: 'stahl', loadKg: 0 })]
  const p = musterregal(60, [post, ...steel])
  assert.deepEqual([...simOf(p).results.values()].filter((r) => r.status === 'notChecked').map((r) => [r.boardId, r.notChecked.reason]).sort(), [['Pfosten', 'freeTop'], ['Stange', 'thickMetal']])
  const said = plannedLoadHtml(p, de, 'de')
  assert.match(line(said, 'noFail'), /^Von den geprüften Teilen ist nach dieser Rechnung keines zu schwach/)
  assert.match(line(said, 'freeTop'), /Nichts hält diese Teile oben, .*zu schwach.*: [^.]*Pfosten\. Mach sie oben fest, bevor Last darauf kommt/)
  assert.match(line(said, 'open'), /^Nicht geprüft: [^.;]*Stange \(voll, hohl oder ein Gerät\?\)\./)
  assert.match(plannedLoadHtml(p, en, 'en'), /data-planned="freeTop"><b>Nothing holds these parts at the top/)
  // named once: what is left of the doubts names them no more
  assert.doesNotMatch(line(said, 'doubt'), /nicht geprüft/)
  // nothing but parts that are not checked: no word of parts that hold
  const alone = validateProject({ ...p, assemblies: [{ ...p.assemblies[0], joints: [], boards: [post] }], assemblySteps: [] })
  assert.ok(!kinds(plannedLoadHtml(alone, de, 'de')).includes('noFail'))
})

test('that nothing tips is said for the four directions that were computed, and a corner is named as not checked', () => {
  // a corner table on three legs with 30 kg over the corner without one: it falls over that corner, which the app does not compute
  const leg = (id, x, z) => board(id, x, 0, z, 80, 700, 80, { materialId: 'eiche', grainDirection: 'height' })
  const top = board('Platte', 0, 700, 0, 1000, 80, 1000, { materialId: 'eiche', grainDirection: 'width', loadKg: 0, loads: [{ id: 'l', x: 900, z: 900, w: 100, d: 100, kg: 30 }] })
  const table = validateProject({ ...musterregal(60), assemblySteps: [], assemblies: [{ id: 'r', name: 'Tisch', visible: true, boards: [top, leg('A', 0, 0), leg('B', 920, 0), leg('C', 0, 920)], joints: ['A', 'B', 'C'].map((l) => ({ ...screw(l, 'Platte'), type: 'glued', fasteners: [] })) }] })
  assert.ok(simOf(table).stability.pieces.every((x) => x.alone === 'stands' && x.directions.every((d) => d.status === 'ok')), 'the four directions are ok')
  assert.match(line(plannedLoadHtml(table, de, 'de'), 'noTip'), /^Nach vorn, hinten, links und rechts kippt .* nichts.*Über eine Ecke ist es nicht geprüft\.$/)
  assert.match(line(plannedLoadHtml(table, en, 'en'), 'noTip'), /to the front, back, left or right .*Over a corner it is not checked\.$/)
})

test('a long list of failing parts is cut short and counted; a name is escaped', () => {
  const p = musterregal(60, Array.from({ length: 6 }, (_, i) => board(`<b>Brett ${i}</b>`, 2000 + 600 * i, 900, 0, 400, 18, 200)))
  const said = plannedLoadHtml(p, en, 'en')
  assert.match(said, /and 2 more/)
  assert.ok(said.includes('&lt;b&gt;Brett 0&lt;/b&gt;') && !said.includes('<b>Brett'))
})
