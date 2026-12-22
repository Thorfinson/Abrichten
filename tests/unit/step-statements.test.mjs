// Guards what a step says about itself: once, and nothing its own plan or text contradicts (decision 0472). Before, on
// the same kinds of parts: "one person" beside a text that says two; a frame of 30 kg judged by its heaviest batten; an
// angle bought as one put in as two parts, glued to itself; a bought piece without a way in reported once per plate;
// "each joint closed" for a shelf laid in loose; a spirit level on a cork mat; a floor not to be loaded until the end
// because one of the rails under it takes no share; glue counted where the glued piece goes in. And what the first
// version of the decision lost again: the glue of an angle of two plywood strips, which are cut one by one; the step each
// shut-in part would still have gone in before; the hold point of a stone sink.
// Invented data: parts of a unit "Musterregal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

globalThis.performance ??= { now: () => Date.now() }
const { planAssembly } = await app('renderer/src/utils/assemblySteps.ts')
const { buildState, buildStates, crewParts, saysTwoPeople, stepChecks, SPIRIT_LEVEL_MIN_MM, STIFF_SHEET_MM } = await app('renderer/src/utils/buildStates.ts')
const { checkLines, holdPoint, insertionLines, insertionProblemLines, insertionWayLines, lineParts, lineText } = await app('renderer/src/utils/assemblyInstructions.ts')
const { cannotBeUndone, stepTraits } = await app('renderer/src/utils/assemblyLevels.ts')
const { insertionPaths, wayIn } = await app('renderer/src/utils/insertionPaths.ts')
const { insertionArrows } = await app('renderer/src/utils/insertionArrows.ts')
const { stepPieces, piecesOf } = await app('renderer/src/utils/stepPieces.ts')
const { consumables } = await app('renderer/src/utils/consumables.ts')
const { findingsOfProject, DEFAULT_FINDINGS_SETTINGS } = await app('renderer/src/utils/findingsDocument.ts')
const { textHash } = await app('renderer/src/utils/texts.ts')
const { clearStaticCache } = await app('renderer/src/services/static-sim.ts')
const de = await translator('de')
const en = await translator('en')

const board = (id, [x, y, z], [width, height, depth], extra = {}) => ({
  id, name: `Musterteil ${id}`, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ccbb99', ...extra
})
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 50, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, type = 'screw', fasteners = type === 'screw' ? SCREWS : []) => ({ id: `${a}~${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
/** `steps`: the parts of each, or a step with a title, a note or the bench */
const project = (boards, joints, steps) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', textLanguage: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints }],
  assemblySteps: steps.map((s, i) => ({ id: `s${i}`, title: `Musterschritt ${i + 1}`, ...(Array.isArray(s) ? { boardIds: s } : s) }))
})
const checks = (p, i) => stepChecks(p, planAssembly(p), i)
const item = (list, kind) => list.items.find((x) => x.kind === kind)
const id = (x) => x
/** How the parts of a step come in: what is one piece, then each way */
const goingIn = (p, i, t) => { const paths = insertionPaths(p); return [...insertionLines(paths, i, t), ...insertionWayLines(paths, i, t)] }
const said = (list, t = de) => checkLines(list, t, t === de ? 'de' : 'en').map((l) => lineText(l, id))

test('who carries it: what goes in as one is lifted as one', () => {
  const parts = [board('schiene', [0, 0, 0], [900, 40, 300]), board('links', [0, 40, 0], [40, 900, 300], { weightKg: 15 }), board('rechts', [860, 40, 0], [40, 900, 300], { weightKg: 15 })]
  const joints = [joint('schiene', 'links'), joint('schiene', 'rechts')]
  // one after the other: the heaviest is one post; built on the bench: the whole frame
  const apart = checks(project(parts, joints, [['schiene', 'links', 'rechts']]), 0)
  assert.equal(apart.twoPeople, undefined)
  assert.equal(apart.heaviestKg, 15)
  const frame = checks(project(parts, joints, [{ boardIds: ['schiene', 'links', 'rechts'], bench: true }]), 0)
  assert.equal(frame.twoPeople.reason, 'weight')
  assert.deepEqual(frame.twoPeople.ids, ['schiene', 'links', 'rechts'])
  assert.ok(frame.twoPeople.kg > 30 && frame.twoPeople.kg === frame.heaviestKg)
  assert.deepEqual(crewParts(frame), ['schiene', 'links', 'rechts'])
  assert.match(said(frame).find((l) => /Zwei Personen/.test(l)), /links, rechts, schiene wiegen zusammen /)
  // two battens glued with an offset are as long as the piece they make
  const long = [board('a', [0, 0, 0], [1950, 40, 40]), board('b', [100, 40, 0], [1950, 40, 40])]
  const piece = checks(project(long, [joint('a', 'b', 'glued')], [['a', 'b']]), 0)
  assert.deepEqual(piece.twoPeople, { reason: 'size', id: 'a', ids: ['a', 'b'], mm: 2050 })
})

test('who carries it: a step whose own text says two people never says one', () => {
  const parts = [board('latte', [0, 0, 0], [900, 40, 40])]
  const of = (step) => checks(project(parts, [], [{ boardIds: ['latte'], ...step }]), 0)
  for (const note of ['Zu zweit einsetzen.', 'Das hält man besser zu zweit.', 'Dafür sind zwei Personen nötig.', 'Lift it in with two people.', 'Nicht allein, zu zweit einsetzen.']) {
    const list = of({ note })
    assert.deepEqual(list.twoPeople, { reason: 'note' }, note)
    assert.deepEqual(said(list).filter((l) => /Person/.test(l)), ['Zwei Personen: so steht es im Text dieses Schritts'], note)
    assert.deepEqual(crewParts(list), [], 'no part is named: the text says what for')
    // and no tip about a heavy part where nothing is heavy
    assert.ok(!stepTraits(list, []).some((x) => /^twoPeople/.test(x)))
  }
  assert.deepEqual(of({ title: 'Latte zu zweit einsetzen' }).twoPeople, { reason: 'note' })
  // the text in the other language counts too, whichever the window shows
  assert.deepEqual(of({ note: 'Einsetzen.', translations: { en: { note: { text: 'Two people.', of: textHash('Einsetzen.') } } } }).twoPeople, { reason: 'note' })
  // a text that says they are not needed is not read as the opposite, nor one that leaves it open
  for (const text of ['Zwei Personen sind nicht nötig.', 'Geht ohne zwei Personen.', 'Two people are not needed here.', 'Zwei Schrauben je Ende.', 'Nicht zu zweit nötig.', 'Keine zwei Personen nötig.', 'Zwei Personen braucht es nicht.', 'Zwei Personen sind hier nicht erforderlich.', 'No need for help: not two people.', 'Allein oder zu zweit.', 'Zu zweit oder allein.', 'One or two people.', 'Eine bis zwei Personen.']) assert.equal(saysTwoPeople(text), false, text)
  // a "not" that belongs to something else takes nothing back: before, each of these was read as "one person"
  for (const text of ['Nicht kippen. Zu zweit tragen.', 'Nicht allein, zu zweit einsetzen.', 'Zu zweit einsetzen, eine Stütze ist nicht nötig.', 'Zwei Personen heben die Platte auf, Zwingen sind nicht erforderlich.', 'Zwei Personen heben an; Leim ist nicht nötig.', 'Not alone, two people lift it in.', 'Two people lift, clamps are not needed.', 'Nicht ohne zwei Personen anheben.', 'Never without two people.']) assert.equal(saysTwoPeople(text), true, text)
  // a weight that is not known: not "one person", whatever the others weigh
  const unknown = checks(project([...parts, board('x', [0, 40, 0], [600, 18, 300], { materialId: 'fehlt' })], [], [['latte', 'x']]), 0)
  assert.ok(!said(unknown).some((l) => /Eine Person/.test(l)))
  assert.ok(said(unknown).some((l) => /x/.test(l)))
})

test('one bought piece drawn from several plates goes in as one part, named once, and is glued to nothing', () => {
  // an angle of two plates, lying on a board; the plates are drawn with a glued joint between them
  const foot = board('fuss', [0, 20, 0], [900, 3, 60], { materialId: 'stahl' })
  const leg = board('steg', [0, 23, 0], [900, 40, 3], { materialId: 'stahl', pieceOf: 'fuss' })
  const joints = [joint('brett', 'fuss'), joint('fuss', 'steg', 'glued')]
  const p = project([board('brett', [0, 0, 0], [900, 20, 300]), foot, leg], joints, [['brett'], ['fuss', 'steg']])
  const plan = planAssembly(p)
  assert.deepEqual(plan.steps[1].joints.map((j) => j.id), ['brett~fuss'], 'nothing is made between the plates')
  assert.deepEqual(piecesOf(stepPieces(p, plan)), [{ ids: ['fuss', 'steg'], bench: false, one: true }])
  const list = checks(p, 1)
  assert.equal(item(list, 'glue'), undefined)
  assert.equal(holdPoint(list, de), null)
  assert.deepEqual(item(list, 'joints'), { kind: 'joints', joints: 1, fasteners: 2 })
  assert.equal(consumables(p).filter((c) => c.kind === 'glue').length, 0, 'and no glue is ordered for it')
  // how it goes in: one line for its numbers, one part in the line of its way, one arrow
  const lines = goingIn(p, 1, de)
  assert.deepEqual(lines.map((l) => [l.kind, l.lead, lineParts(l)]), [['bench', 'Ein Teil mit mehreren Nummern', ['fuss', 'steg']], ['way', 'Von oben', ['fuss']]])
  assert.deepEqual(insertionArrows(p, plan, 1).map((a) => a.ids), [['fuss', 'steg']])
  // on the bench too: a piece of one part is not put together
  const bench = project([foot, leg], [joint('fuss', 'steg', 'glued')], [{ boardIds: ['fuss', 'steg'], bench: true }])
  assert.deepEqual(goingIn(bench, 0, en).map((l) => l.lead), ['One part with several numbers', 'From above'])
  // said by the person, not guessed: without it they are two parts, and joining them is work of the step
  const apart = project([board('brett', [0, 0, 0], [900, 20, 300]), foot, { ...leg, pieceOf: undefined }], joints, [['brett'], ['fuss', 'steg']])
  assert.deepEqual(planAssembly(apart).steps[1].joints.map((j) => j.id), ['brett~fuss', 'fuss~steg'])
  assert.deepEqual(goingIn(apart, 1, de).find((l) => l.kind === 'way').body.filter((s) => typeof s !== 'string'), [{ parts: ['fuss', 'steg'] }])
})

test('one piece that is cut as its plates is put together: its glue, its joint and its hold point stay', () => {
  // the same angle from plywood: the sheet is bought and two strips are cut, so someone glues them; and one of a sawn
  // strip and one bought ready
  const angle = (main, foot) => [board('steg', [0, 0, 0], [900, 200, 18], main), board('fuss', [0, 0, 18], [900, 18, 182], { pieceOf: 'steg', ...foot })]
  for (const [what, plates] of [['plywood', angle({}, {})], ['sawn and ready', angle({ materialId: 'fichte' }, { materialId: 'fichte', origin: 'ready' })]]) {
    const p = project([...plates, board('pfosten', [0, 200, 0], [18, 400, 18])], [joint('steg', 'fuss', 'glued'), joint('steg', 'pfosten')], [['steg', 'fuss'], ['pfosten']])
    const plan = planAssembly(p)
    assert.deepEqual([...plan.oneParts], [], what)
    assert.deepEqual(plan.steps[0].joints.map((j) => j.id), ['steg~fuss'], what)
    assert.equal(consumables(p).filter((c) => c.kind === 'glue').length, 1, what)
    const list = checks(p, 0)
    assert.deepEqual(item(list, 'glue'), { kind: 'glue', joints: 1 }, what)
    assert.deepEqual(item(list, 'joints'), { kind: 'joints', joints: 1, fasteners: 0 }, what)
    assert.deepEqual(holdPoint(list, de).reasons, ['glue'], what)
    // it still goes in as the one piece the person says it is, and is lifted as one; first it is put together
    assert.deepEqual(piecesOf(stepPieces(p, plan)), [{ ids: ['steg', 'fuss'], bench: true }], what)
    assert.deepEqual(goingIn(p, 0, de).map((l) => [l.kind, l.lead, lineParts(l)]), [['bench', 'Vorher auf der Werkbank zusammenbauen', ['steg', 'fuss']], ['way', 'Von oben', ['steg', 'fuss']]], what)
  }
})

test('a glued piece is glued at the step that glues it, not where it goes in', () => {
  const parts = [board('unten', [0, 0, 0], [900, 40, 40]), board('oben', [0, 40, 0], [900, 40, 40]), board('pfosten', [0, 80, 0], [40, 600, 40])]
  const joints = [joint('unten', 'oben', 'glued'), joint('oben', 'pfosten')]
  const p = project(parts, joints, [{ boardIds: [], bench: true }, ['unten', 'oben'], ['pfosten']])
  const plan = planAssembly(p)
  assert.deepEqual(plan.steps.map((s) => s.joints.map((j) => j.id)), [['unten~oben'], [], ['oben~pfosten']])
  // the glue, the hold point and the count of joints stand where the glue goes on
  assert.deepEqual(checks(p, 0).items, [{ kind: 'joints', joints: 1, fasteners: 0 }, { kind: 'glue', joints: 1 }])
  assert.deepEqual(holdPoint(checks(p, 0), de).reasons, ['glue'])
  assert.equal(holdPoint(checks(p, 1), de), null)
  assert.equal(item(checks(p, 1), 'joints'), undefined)
  assert.equal(insertionLines(insertionPaths(p), 1, de)[0].lead, 'Schon verleimt in Schritt 1')
  // nothing stands after a step that only glues, so nothing is said to stand
  assert.deepEqual(buildState(p, 0).installed, [])
  // without a gluing step the piece comes glued, and no step is named for it
  const without = project(parts, joints, [['unten', 'oben'], ['pfosten']])
  assert.doesNotMatch(insertionLines(insertionPaths(without), 0, de)[0].lead, /Schritt/)
})

test('no straight way in: one line for the step, one finding for what goes in as one, and tilting is not checked', () => {
  // a board and an angle above it, shut in by a back, a front, sides and a top
  const shell = [board('unten', [0, 0, 0], [600, 20, 400]), board('links', [-20, 0, 0], [20, 900, 400]), board('rechts', [600, 0, 0], [20, 900, 400]), board('hinten', [-20, 0, -20], [640, 900, 20]), board('vorn', [-20, 0, 400], [640, 900, 20]), board('deckel', [-20, 900, -20], [640, 20, 440])]
  const shelf = board('fach1', [0, 300, 0], [600, 20, 400]), upper = board('fach2', [0, 600, 0], [600, 3, 400], { materialId: 'stahl' }), lip = board('kante', [0, 580, 397], [600, 20, 3], { materialId: 'stahl', pieceOf: 'fach2' })
  const p = project([...shell, shelf, upper, lip], [], [['unten', 'links', 'rechts', 'hinten'], ['vorn'], ['deckel'], ['fach1', 'fach2', 'kante']])
  const paths = insertionPaths(p)
  const lines = insertionProblemLines(paths, 3, de)
  assert.equal(lines.length, 1)
  assert.deepEqual([...lineParts(lines[0])].sort(), ['deckel', 'fach1', 'fach2'], 'each part once, the bought piece by its main plate, and what closed the last way')
  assert.match(lineText(lines[0], id), /^Kein gerader Weg mehr hinein: fach1, fach2 – von allen Seiten verstellt\. Vor Schritt 3 war noch ein gerader Weg frei \(dort verstellt ihn: deckel\)\. Kippen ist nicht geprüft$/)
  const found = findingsOfProject(p, de, 'de', DEFAULT_FINDINGS_SETTINGS, null).findings.filter((f) => f.kind === 'insertion')
  assert.deepEqual(found.map((f) => [f.key, f.partIds, f.certainty]), [['insertion:fach1', ['fach1'], 'unsure'], ['insertion:fach2', ['fach2', 'kante'], 'unsure']])
})

test('parts shut in at different steps: each with the step before which its way was free, and what closed it', () => {
  // a carcass whose front is closed in two steps, the lower half first; a board behind each half
  const shell = [board('unten', [0, 0, 0], [600, 20, 400]), board('links', [-20, 0, 0], [20, 900, 400]), board('rechts', [600, 0, 0], [20, 900, 400]), board('hinten', [-20, 0, -20], [640, 900, 20]), board('deckel', [-20, 900, -20], [640, 20, 440])]
  const p = project([...shell, board('blende1', [-20, 0, 400], [640, 450, 20]), board('blende2', [-20, 450, 400], [640, 450, 20]), board('fach1', [0, 200, 0], [600, 20, 400]), board('fach2', [0, 600, 0], [600, 20, 400])], [],
    [shell.map((b) => b.id), ['blende1'], ['blende2'], ['fach1', 'fach2']])
  const paths = insertionPaths(p)
  const [line, ...more] = insertionProblemLines(paths, 3, de)
  assert.equal(more.length, 0, 'one line for the step')
  assert.equal(lineText(line, id), 'Kein gerader Weg mehr hinein: fach1, fach2 – von allen Seiten verstellt. Ein gerader Weg war noch frei für fach1 vor Schritt 2 (dort verstellt ihn: blende1); fach2 vor Schritt 3 (dort verstellt ihn: blende2). Kippen ist nicht geprüft')
  // what it says of a part is what the part's own line and its finding say
  for (const [part, step, by] of [['fach1', 2, 'blende1'], ['fach2', 3, 'blende2']]) {
    assert.match(lineText(insertionProblemLines(paths.filter((x) => x.id === part), 3, de)[0], id), new RegExp(`Vor Schritt ${step} war noch ein gerader Weg frei \\(dort verstellt ihn: ${by}\\)`))
    const found = findingsOfProject(p, de, 'de', DEFAULT_FINDINGS_SETTINGS, null).findings.find((f) => f.key === `insertion:${part}`)
    assert.match(found.text, new RegExp(`Schritt ${step}\\b`))
  }
})

test('a standing sheet that is fastened to one side only comes from its free side', () => {
  const post = (n, x) => board(n, [x, 0, 0], [40, 800, 400])
  // a wall in front of the right face of a post: it is held against it from the right
  const right = project([post('pfosten', 0), board('wand', [40, 0, 0], [10, 800, 400])], [joint('pfosten', 'wand')], [['pfosten'], ['wand']])
  const wall = insertionPaths(right).find((x) => x.id === 'wand')
  assert.equal(wall.against, 'right')
  assert.equal(wayIn(wall), 'right')
  // between two parts it is fastened to there is no free side: the usual way
  const between = project([post('pfosten', 0), post('zweiter', 50), board('wand', [40, 0, 0], [10, 800, 400])], [joint('pfosten', 'wand'), joint('zweiter', 'wand')], [['pfosten', 'zweiter'], ['wand']])
  assert.equal(insertionPaths(between).find((x) => x.id === 'wand').against, undefined)
  // a side that is not free is not named, whatever it is fastened to
  const shut = project([post('pfosten', 0), post('daneben', 60), board('wand', [40, 0, 0], [10, 800, 400])], [joint('pfosten', 'wand')], [['pfosten', 'daneben'], ['wand']])
  const inside = insertionPaths(shut).find((x) => x.id === 'wand')
  assert.notEqual(wayIn(inside), 'right')
})

test('the joints: closed only what the plan closes, and a joint called screwed without a screw is said', () => {
  const parts = [board('auflage', [0, 0, 0], [600, 40, 300]), board('fach', [0, 40, 0], [600, 20, 300]), board('front', [0, 0, 302], [600, 200, 20]), board('geraet', [0, 60, 0], [600, 300, 300])]
  const line = (joints, t = de) => said(checks(project(parts, joints, [parts.map((b) => b.id)]), 0), t).find((l) => /^\d+ (Verbindung|joint)/.test(l))
  assert.equal(line([joint('auflage', 'fach', 'loose')]), '1 Verbindung, keine Verbindungsmittel: lose eingelegt, im Bett oder mit geplanter Luft: hier wird keine Fuge zugedrückt')
  // a front drawn with 2 mm of air is not pulled shut
  assert.equal(line([joint('auflage', 'fach'), joint('auflage', 'front')]), '2 Verbindungen, 4 Verbindungsmittel: alle gesetzt; 1 Fuge ohne Spalt geschlossen – mit Auge und Fühlerlehre prüfen; 1 Fuge bleibt offen (lose, im Bett oder mit geplanter Luft)')
  assert.equal(line([joint('fach', 'geraet', 'screw', [])], en), '1 joint, no fasteners: each joint closed without a gap – check by eye and with a feeler; the plan names no screws for 1 screw joint')
})

test('the spirit level, the play and the slab: only where they say something', () => {
  assert.deepEqual([SPIRIT_LEVEL_MIN_MM, STIFF_SHEET_MM], [200, 10])
  const parts = [
    board('boden', [0, 0, 0], [600, 18, 300]), board('klotz', [0, 18, 0], [60, 40, 40]), board('matte', [0, 100, 0], [600, 3, 300]), board('glas', [0, 200, 0], [600, 6, 300], { materialId: 'esg' }),
    board('wand', [700, 0, 0], [6, 800, 300]), board('stuetze', [720, 0, 0], [40, 800, 40]), board('stummel', [780, 0, 0], [40, 90, 40]), board('strebe', [900, 0, 0], [40, 800, 40], { rotation: { x: 0, y: 0, z: 30 } })
  ]
  const list = checks(project(parts, [], [parts.map((b) => b.id)]), 0)
  assert.deepEqual(item(list, 'level').ids, ['boden', 'glas'], 'not the short block, not the thin mat; a pane stays flat')
  assert.deepEqual(item(list, 'plumb').ids, ['stuetze'], 'not the thin sheet, the stub and the slanted brace')
  // a slab of stone on its bed is set in one move: it is not also something that can still be shifted
  const slab = [board('links', [0, 0, 0], [40, 700, 600]), board('platte', [0, 700, 0], [900, 30, 600], { materialId: 'granit' }), board('kochfeld', [100, 730, 100], [500, 6, 400], { materialId: 'esg', role: 'appliance', weightKg: 30 })]
  const set = checks(project(slab, [joint('links', 'platte', 'bed'), joint('platte', 'kochfeld', 'bed')], [['links'], ['platte'], ['kochfeld']]), 1)
  assert.deepEqual([item(set, 'brittle')?.ids, item(set, 'play')], [['platte'], undefined])
  const hob = checks(project(slab, [joint('platte', 'kochfeld', 'bed')], [['links'], ['platte'], ['kochfeld']]), 2)
  assert.deepEqual(item(hob, 'level').ids, ['kochfeld'], 'an appliance is set level, however thin it is drawn')
})

test('an appliance of stone, ceramic or glass is set down like a slab: with its hold point, by its whole weight', () => {
  // a sink of granite in two boxes, 24 kg and 12 kg, between two sides
  const sides = [board('links', [0, 0, 0], [40, 700, 600]), board('rechts', [860, 0, 0], [40, 700, 600])]
  const sink = (extra = {}, main = 24, wall = 12) => [board('becken', [0, 700, 0], [900, 220, 600], { role: 'appliance', materialId: 'granit', weightKg: main, ...extra }), board('rand', [0, 920, 0], [900, 20, 20], { role: 'appliance', materialId: 'granit', weightKg: wall, pieceOf: 'becken', ...extra })]
  const set = (parts, type) => checks(project([...sides, ...parts], sides.map((s) => joint('becken', s.id, type)), [['links', 'rechts'], parts.map((b) => b.id)]), 1)
  for (const type of ['bed', 'loose']) {
    const list = set(sink(), type)
    assert.deepEqual(item(list, 'brittle'), { kind: 'brittle', ids: ['becken'] }, `${type}: 36 kg, once, by its main plate`)
    assert.equal(item(list, 'play'), undefined, 'and is not also something that can still be shifted')
    assert.deepEqual(holdPoint(list, de).reasons, ['brittle'])
    assert.deepEqual(list.twoPeople, { reason: 'weight', id: 'becken', kg: 36 })
    assert.ok(cannotBeUndone(stepTraits(list, [])))
    assert.match(said(list).find((l) => l.startsWith('Stein')), /^Stein, Keramik oder Glas wird gesetzt: becken – /)
  }
  // light but in a bed: the same; light and only laid in, it can be lifted out again
  assert.ok(item(set(sink({}, 9, 3), 'bed'), 'brittle'))
  assert.equal(item(set(sink({}, 9, 3), 'loose'), 'brittle'), undefined)
  // one of sheet metal, and an oven that is only drawn with a pane, break nothing
  assert.equal(item(set(sink({ materialId: 'stahl' }), 'bed'), 'brittle'), undefined)
  const oven = [board('ofen', [40, 0, 0], [820, 600, 550], { role: 'appliance', materialId: 'stahl', weightKg: 35 }), board('scheibe', [40, 0, 550], [820, 600, 6], { role: 'appliance', materialId: 'esg', pieceOf: 'ofen' })]
  assert.equal(item(checks(project([...sides, ...oven], [joint('ofen', 'links', 'bed')], [['links', 'rechts'], ['ofen', 'scheibe']]), 1), 'brittle'), undefined)
})

test('only placed here: what a later step fastens and nothing of its own holds', () => {
  const parts = [board('schiene', [0, 0, 0], [600, 40, 40]), board('seite', [0, 40, 0], [18, 700, 300]), board('boden', [18, 40, 0], [582, 18, 300])]
  const joints = [joint('seite', 'boden'), joint('schiene', 'seite')]
  // a side and a bottom screwed to each other on the bench are one piece; its first joint to something else comes later
  const p = (extra = {}) => project(parts.map((b) => (b.id === 'seite' ? { ...b, ...extra } : b)), joints, [{ boardIds: ['seite', 'boden'], bench: true }, ['schiene']])
  assert.deepEqual(item(checks(p(), 0), 'placed'), { kind: 'placed', ids: ['seite', 'boden'], at: 1 })
  // held by a fixing of its own in the wall: not only placed
  assert.equal(item(checks(p({ wallFixings: [{ id: 'w', kind: 'anchor', quantity: 2, side: 'back', capacityKg: 60 }] }), 0), 'placed'), undefined)
})

test('not to be loaded yet: only while a part that carries it in the finished piece is missing', () => {
  clearStaticCache()
  const post = (n, x) => board(n, [x, 0, 0], [60, 860, 600], { grainDirection: 'height', materialId: 'fichte' })
  const top = board('platte', [0, 860, 0], [1200, 38, 600], { grainDirection: 'width', role: 'worktop' })
  const posts = [post('links', 0), post('mitte', 570), post('rechts', 1140)]
  // the middle post comes later: wait for it
  const early = buildStates(project([...posts, top], [], [['links', 'rechts', 'platte'], ['mitte']]))
  assert.deepEqual(early.map((s) => s.noLoadYet), [[{ id: 'platte', until: 1 }], []])
  // all there: nothing to wait for, also when a later part changes who takes how much
  const weight = board('last', [500, 898, 0], [200, 400, 600], { weightKg: 80 })
  const late = buildStates(project([...posts, top, weight], [], [['links', 'mitte', 'rechts', 'platte'], ['last']]))
  assert.deepEqual(late.map((s) => s.noLoadYet), [[], []])
})
