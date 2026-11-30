// Where a bracket sits, and the check of its body (decisions 0376, 0377; utils/fastenerSeat.ts, utils/fastenerBodyCheck.ts).
// A joint could not say in which inner corner its angle sits: the app took one from the two parts alone, also where a
// third part stood in it, and drew an angle between two battens as a plate. And nothing asked whether the angle fits
// the faces it sits on. Known answers, on an invented frame "Mustergestell" (a post, rails, a block) and an invented
// shelf unit "Musterregal":
//  - an angle between two battens is an L in an inner corner read from their boxes, its own screws in a face or an edge
//    that is known; two rails at one post from two sides have their angles on two faces of the post;
//  - two joints whose angles would take the same place are said, naming both; stating one elsewhere clears it;
//  - an angle wider than its face, or with a leg longer than the face reaches, is said with the sizes and by how much;
//  - a part in the corner: the app takes the corner that is free; stated into the taken corner, the finding names the
//    part and the corner that would be free;
//  - the stated side moves the body, the drillings of the angle's screws and where the tool comes from;
//  - nothing stated and nothing in the way: the body and the drillings as before, with and without the other parts;
//  - what the rule cannot read is "not known": a part turned at an angle, parts apart, no inner corner, a stated side
//    that names none;
//  - a flat connector on the side its joint states; the field in the file, the load report and the script's door.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { app, translator } from '../../scripts/lib/app.mjs'

const { jointDrillings, collectDrillings, DEFAULT_ROWS } = await app('renderer/src/utils/drillings.ts')
const { fastenerBodies, placedBodies } = await app('renderer/src/utils/drillingBodies.ts')
const { fastenerBodyCheck, bodyProblemKey, BODY_REASONS, BODY_SEVERITY } = await app('renderer/src/utils/fastenerBodyCheck.ts')
const { collectFindings, findingKindOfKey, findingValueText } = await app('renderer/src/utils/findings.ts')
const { reachProblems } = await app('renderer/src/utils/drillingReach.ts')
const { validateProject, KNOWN_FIELDS } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange } = await app('renderer/src/utils/loadChanges.ts')
const { projectFileContent } = await app('shared/projectFile.ts')
const { editProject } = await import('../../scripts/edit-project.mjs')
const de = await translator('de')
const en = await translator('en')

const board = (id, x, y, z, width, height, depth, extra = {}) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#d2b48c', ...extra
})
const fastener = (id, type, diameter, length, quantity, extra = {}) => ({ id, type, diameter, length, quantity, headType: 'countersunk', material: 'steel', ...extra })
const angle = (extra = {}, id = 'w') => fastener(id, 'angle_bracket', 40, 40, 1, extra)
const screws = (extra = {}) => fastener('s', 'wood_screw', 4, 16, 4, { fastenFrom: 'each', ...extra })
const joint = (id, boardA, boardB, fasteners) => ({ id, type: 'butt', boardA, boardB, position: { x: 0, y: 0, z: 0 }, fasteners })
const project = (boards, joints, extra = {}) => ({
  id: 'p', name: 'Mustergestell', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'a', name: 'Gestell', visible: true, boards, joints }], ...extra
})

// a post 60 × 60, a rail 40 high and 60 deep butting on its right face at 400 mm, one from the left, one below
const post = board('pfosten', 0, 0, 0, 60, 800, 60)
const rail = board('riegel', 60, 400, 0, 500, 40, 60)
const railLeft = board('riegel-links', -500, 400, 0, 500, 40, 60)
const railBelow = board('riegel-unten', 60, 320, 0, 500, 40, 60)
// a block under the rail, against the post: it stands in the corner under the rail
const block = board('klotz', 60, 300, 0, 60, 100, 60)

const round = (b) => ({ centre: b.centre.map((n) => +n.toFixed(2)), size: b.size.map((n) => +n.toFixed(2)) })
const span = (b, k) => { const i = 'xyz'.indexOf(k); return [+(b.centre[i] - b.size[i] / 2).toFixed(2), +(b.centre[i] + b.size[i] / 2).toFixed(2)] }
const check = (boards, joints) => fastenerBodyCheck(project(boards, joints))
const reasons = (c) => c.problems.map((p) => p.reason)
const sideOf = (boards, j) => placedBodies(j, boards.find((b) => b.id === j.boardA), boards.find((b) => b.id === j.boardB), boards)[0].seat?.taken?.seat.side
const words = (t, lang = 'de') => ({ t, lang, unit: 'mm', part: (id) => id })
const SOURCES = { statics: null, drillings: null, crossChecks: null, suggested: null, design: null }
const bodyFindings = (p, t = de, lang = 'de') => collectFindings(p, words(t, lang), SOURCES).findings.filter((f) => f.kind === 'fastenerBody')

test('between two battens the angle is an L in an inner corner, and its screws go into a face or an edge that is known', () => {
  const j = joint('j', 'riegel', 'pfosten', [angle(), screws({ quantity: 2 })])
  // neither batten meets the other with a board's face: the corner is read from their boxes. The post reaches past
  // the rail above and below; below it reaches further (400 against 360), so the angle sits under the rail
  const bodies = fastenerBodies(j, rail, post, [post, rail]).map(round)
  assert.equal(bodies.length, 2, 'two legs, not one plate')
  // one leg flat on the post's right face, 40 mm down from the rail; the other on the rail's underside, 40 mm along it
  assert.deepEqual(bodies[0], { centre: [61, 380, 30], size: [2, 40, 40] })
  assert.deepEqual(bodies[1], { centre: [80, 399, 30], size: [40, 2, 40] })
  assert.equal(sideOf([post, rail], j), '-y')
  // the angle's screws: one into the rail's underside (a face of its own), one into the post — where the post meets
  // the rail with a narrow side, so into an edge of it; none "face not known", none "where the bracket sits is not known"
  const r = jointDrillings(j, rail, post, [post, rail])
  assert.deepEqual(r.notes.map((n) => n.reason), ['noDrilling'])
  const intoRail = r.drillings.filter((d) => d.boardId === 'riegel'), intoPost = r.drillings.filter((d) => d.boardId === 'pfosten')
  assert.deepEqual(intoRail.map((d) => [d.kind, d.depth, d.into.face]), [['pilot', 16, 'min']])
  assert.equal(intoPost.length, 1)
  for (const d of intoPost) assert.ok('edge' in d.into, 'into an edge of the post')
  // each is reached from inside the corner: into the rail from below, into the post from the rail's side
  assert.deepEqual(r.places.filter((p) => p.fastenerId === 's').map((p) => [p.firstId, p.tool.axis, p.tool.dir]),
    [['riegel', 'y', -1], ['pfosten', 'x', 1]])
  // the check has nothing to say of an angle that fits and is free
  assert.deepEqual(reasons(check([post, rail], [j])), [])
})

test('a post with a rail from two sides: the two angles lie on two faces of the post, not on each other', () => {
  const boards = [post, rail, railLeft]
  const joints = [joint('rechts', 'riegel', 'pfosten', [angle({}, 'w1')]), joint('links', 'riegel-links', 'pfosten', [angle({}, 'w2')])]
  const c = check(boards, joints)
  assert.deepEqual(reasons(c), [])
  const [right, left] = c.bodies.map((b) => b.pieces[0].map(round))
  assert.deepEqual(span(right[0], 'x'), [60, 62], 'on the post\'s right face')
  assert.deepEqual(span(left[0], 'x'), [-2, 0], 'on its left face')
})

test('two joints whose angles take the same place are said, naming both; stating one elsewhere clears it', () => {
  // a second rail 40 mm below the first: the upper one's angle sits under it, the lower one's above it — the same
  // 40 mm of the post between them
  const boards = [post, rail, railBelow]
  const joints = (seat) => [joint('oben', 'riegel', 'pfosten', [angle({}, 'w1')]), joint('unten', 'riegel-unten', 'pfosten', [angle(seat ? { seat } : {}, 'w2')])]
  const c = check(boards, joints())
  assert.deepEqual(reasons(c), ['shared'])
  assert.deepEqual([c.problems[0].jointId, c.problems[0].other.jointId], ['oben', 'unten'])
  assert.deepEqual(c.bodies.map((b) => b.problems.map((p) => p.reason)), [['shared'], ['shared']], 'both are marked')
  const [f] = bodyFindings(project(boards, joints()))
  assert.equal(f.key, 'fastenerBody:oben:w1:shared:unten')
  assert.equal(f.severity, 'warning')
  assert.deepEqual(f.partIds, ['riegel', 'pfosten', 'riegel-unten'])
  assert.equal(f.text, 'riegel – pfosten (Stumpf): Winkel unter riegel – liegt auf dem Platz des Winkels oder der Platte von riegel-unten – pfosten (Stumpf)')
  // the lower rail's angle stated under it: each has its own place
  assert.deepEqual(reasons(check(boards, joints('-y'))), [])
})

test('an angle wider than its face is said with the face\'s size, its own and by how much; a leg longer than the face reaches too', () => {
  // 80 mm wide on faces 60 mm wide
  const wide = joint('j', 'riegel', 'pfosten', [fastener('w', 'angle_bracket', 80, 40, 1)])
  const c = check([post, rail], [wide])
  assert.deepEqual(c.problems.map((p) => [p.reason, p.faceMm, p.bodyMm, p.overMm]), [['wider', 60, 80, 20]])
  const [f] = bodyFindings(project([post, rail], [wide]))
  assert.equal(f.text, 'riegel – pfosten (Stumpf): Winkel unter riegel – 80 mm breit auf einer 60 mm breiten Fläche von pfosten: 20 mm zu breit')
  assert.equal(f.value, 20)
  assert.equal(findingValueText(f, words(de)), '20 mm zu groß')
  assert.equal(bodyFindings(project([post, rail], [wide]), en, 'en')[0].text,
    'riegel – pfosten (Butt): Angle bracket under riegel – 80 mm wide on a face of pfosten that is 60 mm wide: 20 mm too wide')
  // an overhang is said once: the 10 mm that hang over each side do not also "pass through" a part that lies flush
  // beside the face
  const beside = board('wange', 0, 0, 60, 600, 800, 18)
  assert.deepEqual(reasons(check([post, rail, beside], [wide])), ['wider'])
  // a rail 20 mm above the post's foot, its angle stated under it: the post's face reaches 20 mm there, the leg is 40
  const low = board('riegel', 60, 20, 0, 500, 40, 60)
  const under = joint('j', 'riegel', 'pfosten', [angle({ seat: '-y' })])
  assert.deepEqual(check([post, low], [under]).problems.map((p) => [p.reason, p.partId, p.faceMm, p.bodyMm, p.overMm]), [['legLong', 'pfosten', 20, 40, 20]])
  assert.match(bodyFindings(project([post, low], [under]))[0].text, /Schenkel 40 mm lang, die Fläche von pfosten reicht dort 20 mm weit: 20 mm zu lang/)
  // not stated, the app takes the corner above, where the leg has its face
  assert.equal(sideOf([post, low], joint('j', 'riegel', 'pfosten', [angle()])), '+y')
})

test('a part in the corner: the app takes the corner that is free; stated into the taken one, the finding names the part and the free corner', () => {
  const boards = [post, rail, block]
  const auto = joint('j', 'riegel', 'pfosten', [angle(), screws()])
  // under the rail stands the block: the angle goes above the rail, and the check has nothing to say
  const placed = placedBodies(auto, rail, post, boards)[0]
  assert.equal(placed.seat.how, 'moved')
  assert.equal(placed.seat.taken.seat.side, '+y')
  assert.deepEqual(placed.seat.candidates.map((c) => [c.seat.side, c.blockedBy]), [['-y', ['klotz']], ['+y', []]])
  assert.deepEqual(span(round(placed.pieces[0][0]), 'y'), [440, 480], 'the leg on the post runs up from the rail\'s top')
  assert.deepEqual(reasons(check(boards, [auto])), [])
  // its screws follow: into the rail's top face now
  assert.deepEqual(jointDrillings(auto, rail, post, boards).drillings.filter((d) => d.boardId === 'riegel').map((d) => d.into.face), ['max', 'max'])
  // without the other parts handed over nothing is asked, and the corner is the first one
  assert.equal(placedBodies(auto, rail, post)[0].seat.taken.seat.side, '-y')
  // stated under the rail, into the block
  const stated = joint('j', 'riegel', 'pfosten', [angle({ seat: '-y' })])
  const c = check(boards, [stated])
  assert.deepEqual(c.problems.map((p) => [p.reason, p.partId, p.free]), [['through', 'klotz', { kind: 'corner', side: '+y', partId: 'riegel' }]])
  const [f] = bodyFindings(project(boards, [stated]))
  assert.equal(f.key, 'fastenerBody:j:w:through:klotz')
  assert.deepEqual(f.partIds, ['riegel', 'pfosten', 'klotz'])
  assert.deepEqual(f.detail, { view: 'joint', jointId: 'j' })
  assert.equal(f.text, 'riegel – pfosten (Stumpf): Winkel unter riegel – geht durch klotz – frei wäre: über riegel')
  // a block above the rail as well: no corner of the joint is free, the app keeps the first one and says so
  const above = board('klotz-oben', 60, 440, 0, 60, 100, 60)
  const both = check([...boards, above], [auto])
  assert.equal(both.bodies[0].seat.how, 'usual')
  assert.deepEqual(both.problems.map((p) => [p.reason, p.partId, p.free]), [['through', 'klotz', null]])
  assert.match(bodyFindings(project([...boards, above], [auto]))[0].text, /geht durch klotz – kein Innenwinkel dieser Verbindung ist frei$/)
})

test('the stated side moves the body, the drillings of the angle\'s screws and where the tool comes from', () => {
  // a shelf unit: the shelf's angles sit above it (toward the side's middle); stated under it
  const side = board('seite', 0, 0, 0, 18, 720, 300, { materialId: 'spanplatte' })
  const shelf = board('boden', 18, 300, 0, 564, 18, 300, { materialId: 'spanplatte' })
  const brackets = (extra) => fastener('w', 'angle_bracket', 40, 40, 2, extra)
  const j = (extra = {}) => joint('j', 'boden', 'seite', [brackets(extra), screws()])
  const above = jointDrillings(j(), shelf, side, [side, shelf]), below = jointDrillings(j({ seat: '-y' }), shelf, side, [side, shelf])
  const holes = (r, id) => r.drillings.filter((d) => d.boardId === id).map((d) => [d.into.face, d.x, d.y])
  // into the side's face: 20 mm above the shelf's top (318 + 20), or 20 mm below its underside (300 − 20)
  assert.deepEqual(holes(above, 'seite'), [['max', 50, 338], ['max', 250, 338]])
  assert.deepEqual(holes(below, 'seite'), [['max', 50, 280], ['max', 250, 280]])
  // into the shelf: its top face, or its underside
  assert.deepEqual(holes(above, 'boden').map((h) => h[0]), ['max', 'max'])
  assert.deepEqual(holes(below, 'boden').map((h) => h[0]), ['min', 'min'])
  // the body
  assert.equal(round(fastenerBodies(j(), shelf, side)[1]).centre[1], 319)
  assert.equal(round(fastenerBodies(j({ seat: '-y' }), shelf, side)[1]).centre[1], 299)
  // the reach of the tool: the screws into the side are driven from inside the corner, at the height the angle's leg
  // lies at. A part under the shelf, installed before, is in the tool's way for an angle under the shelf — and not
  // for one above it
  const under = board('unterbau', 100, 200, 0, 300, 100, 300)
  const steps = [['unterbau'], ['seite', 'boden']].map((ids, i) => ({ id: `s${i}`, title: `Schritt ${i + 1}`, boardIds: ids }))
  const reach = (extra) => reachProblems(project([side, shelf, under], [j(extra)], { assemblySteps: steps })).map((r) => [r.throughId, r.blockerId, r.count])
  assert.deepEqual(reach({ seat: '+y' }), [])
  assert.deepEqual(reach({ seat: '-y' }), [['seite', 'unterbau', 2]])
})

test('nothing stated and nothing in the way: the body and the drillings are those of before, with and without the other parts', () => {
  const side = board('seite', 0, 0, 0, 18, 720, 300), shelf = board('boden', 18, 300, 0, 564, 18, 300), top = board('deckel', 0, 720, 0, 600, 18, 300)
  const j = joint('j', 'boden', 'seite', [fastener('w', 'angle_bracket', 40, 40, 2), screws({ quantity: 8 })])
  const alone = jointDrillings(j, shelf, side), among = jointDrillings(j, shelf, side, [side, shelf, top])
  assert.deepEqual(among.drillings, alone.drillings)
  assert.deepEqual(among.notes, alone.notes)
  assert.deepEqual(among.places, alone.places)
  assert.deepEqual(fastenerBodies(j, shelf, side, [side, shelf, top]), fastenerBodies(j, shelf, side))
  // the numbers an earlier build gave (tests/unit/drilling-bodies.test.mjs): the first angle 50 mm from the back, one
  // leg on the side above the shelf, one on the shelf's top
  assert.deepEqual(fastenerBodies(j, shelf, side).slice(0, 2).map(round), [{ centre: [19, 338, 50], size: [2, 40, 40] }, { centre: [38, 319, 50], size: [40, 2, 40] }])
  const seat = placedBodies(j, shelf, side, [side, shelf, top])[0].seat
  assert.equal(seat.how, 'usual')
  // the corner of before comes first also where another one's face reaches further: a short side panel 600 deep, a
  // shelf 100 deep — toward the side's middle is above the shelf (42 mm of face), in front of it are 500 mm
  const lowSide = board('seite', 0, 0, 0, 18, 100, 600), stub = board('boden', 18, 40, 0, 300, 18, 100)
  const placed = placedBodies(joint('k', 'boden', 'seite', [angle()]), stub, lowSide, [lowSide, stub])[0]
  assert.deepEqual(placed.seat.candidates.map((c) => c.seat.side), ['+y', '+z', '-y'])
  assert.equal(placed.seat.taken.seat.side, '+y')
})

test('what the rule cannot read is "not known", never silence', () => {
  const only = (boards, j) => check(boards, [j]).problems.map((p) => [p.reason, BODY_SEVERITY[p.reason]])
  // a part turned at an angle
  const turned = { ...rail, rotation: { x: 0, y: 0, z: 0.3 } }
  assert.deepEqual(only([post, turned], joint('j', 'riegel', 'pfosten', [angle()])), [['turned', 'unknown']])
  // parts that do not meet
  const far = board('riegel', 200, 400, 0, 500, 40, 60)
  assert.deepEqual(only([post, far], joint('j', 'riegel', 'pfosten', [angle()])), [['apart', 'unknown']])
  // two rails end to end, flush all round: no inner corner
  const next = board('riegel-2', 560, 400, 0, 500, 40, 60)
  assert.deepEqual(only([rail, next], joint('j', 'riegel', 'riegel-2', [angle()])), [['noCorner', 'unknown']])
  assert.deepEqual(fastenerBodies(joint('j', 'riegel', 'riegel-2', [angle()]), rail, next), [], 'and no body is drawn where none can sit')
  // a stated side that names no corner: in front, where rail and post end flush; and along the rail, across the joint
  const flush = check([post, rail], [joint('j', 'riegel', 'pfosten', [angle({ seat: '+z' })])])
  assert.deepEqual(flush.problems.map((p) => [p.reason, p.stated, p.statedWhy, p.at.side]), [['statedGone', '+z', 'noCorner', '-y']])
  assert.equal(check([post, rail], [joint('j', 'riegel', 'pfosten', [angle({ seat: '+x' })])]).problems[0].statedWhy, 'acrossJoint')
  const [f] = bodyFindings(project([post, rail], [joint('j', 'riegel', 'pfosten', [angle({ seat: '+z' })])]))
  assert.equal(f.severity, 'unknown')
  assert.equal(f.certainty, 'open')
  assert.equal(f.text, 'riegel – pfosten (Stumpf): Winkel unter riegel – angegeben ist „vorn“, dort bilden die Teile keinen Innenwinkel; er sitzt, wie die App wählt')
  // a turned part beside the corner: whether the angle passes through it is not known, and a corner that is surely free comes first
  const leaning = { ...block, id: 'schräg', name: 'schräg', rotation: { x: 0, y: 0, z: 0.2 } }
  const c = check([post, rail, leaning], [joint('j', 'riegel', 'pfosten', [angle({ seat: '-y' })])])
  assert.deepEqual(c.problems.map((p) => [p.reason, p.partId]), [['throughUnknown', 'schräg']])
  assert.equal(sideOf([post, rail, leaning], joint('j', 'riegel', 'pfosten', [angle()])), '+y')
  // every reason has its severity and its words in both languages
  for (const lang of [de, en]) for (const reason of BODY_REASONS) {
    const key = reason === 'through' ? 'through' : reason === 'legLong' ? 'legLong.bracket' : reason === 'statedGone' ? 'statedGone.noCorner' : reason
    assert.notEqual(lang(`fastenerBody.reason.${key}`), `fastenerBody.reason.${key}`, reason)
    assert.ok(['warning', 'unknown'].includes(BODY_SEVERITY[reason]), reason)
  }
})

test('several pieces of one joint on each other are said', () => {
  // three angles 40 mm wide along a seam of 60 mm: the outer ones hang over the face's ends, and all lie on each other
  const c = check([post, rail], [joint('j', 'riegel', 'pfosten', [fastener('w', 'angle_bracket', 40, 40, 3)])])
  assert.deepEqual(c.problems.map((p) => [p.reason, p.count ?? p.overMm]), [['overEdge', 10], ['crowded', 3]])
  // two angles of two rows of one joint, in the same corner: said once, at the first
  const two = check([post, rail], [joint('j', 'riegel', 'pfosten', [angle({}, 'w1'), angle({}, 'w2')])])
  assert.deepEqual(two.problems.map((p) => [p.reason, p.fastenerId, p.count]), [['crowded', 'w1', 2]])
  // one of them stated above the rail: each has its corner
  assert.deepEqual(reasons(check([post, rail], [joint('j', 'riegel', 'pfosten', [angle({}, 'w1'), angle({ seat: '+y' }, 'w2')])])), [])
})

test('a flat connector lies on the side its joint states, and its screws go into a face that is known', () => {
  const left = board('links', 0, 0, 0, 300, 18, 400), right = board('rechts', 300, 0, 0, 300, 18, 400)
  const plate = (extra = {}) => joint('j', 'links', 'rechts', [fastener('p', 'flat_connector', 40, 120, 1, extra), screws()])
  // as before: on top, and the drilling list says of its screws that the face is not known
  const before = placedBodies(plate(), left, right, [left, right])[0]
  assert.deepEqual(round(before.pieces[0][0]), { centre: [300, 19, 200], size: [120, 2, 40] })
  assert.equal(before.seat.how, 'usual')
  assert.deepEqual(jointDrillings(plate(), left, right).drillings.map((d) => d.into.face), [null, null, null, null])
  // stated underneath
  const under = placedBodies(plate({ seat: '-y' }), left, right, [left, right])[0]
  assert.deepEqual(round(under.pieces[0][0]), { centre: [300, -1, 200], size: [120, 2, 40] })
  assert.equal(under.seat.how, 'stated')
  assert.deepEqual(jointDrillings(plate({ seat: '-y' }), left, right).drillings.map((d) => d.into.face), ['min', 'min', 'min', 'min'])
  assert.deepEqual(reasons(check([left, right], [plate({ seat: '-y' })])), [])
  // across two faces with a step between them it does not lie on both
  const proud = board('rechts', 300, 0, 0, 300, 24, 400)
  assert.deepEqual(check([left, proud], [plate({ seat: '+y' })]).problems.map((p) => [p.reason, p.partId, p.overMm]), [['notFlush', 'links', 6]])
})

test('the list of findings has the check as a kind of its own, with keys that name the joint, the fastener and what it is about', () => {
  const p = project([post, rail, block], [joint('j', 'riegel', 'pfosten', [fastener('w', 'angle_bracket', 80, 40, 1, { seat: '-y' })])])
  const list = collectFindings(p, words(de), SOURCES)
  const mine = list.findings.filter((f) => f.kind === 'fastenerBody')
  assert.deepEqual(mine.map((f) => f.key).sort(), ['fastenerBody:j:w:through:klotz', 'fastenerBody:j:w:wider:pfosten'])
  for (const f of mine) {
    assert.equal(findingKindOfKey(f.key), 'fastenerBody')
    assert.equal(f.severity, 'warning')
    assert.equal(f.certainty, 'decided')
  }
  // the check is always worked out: never pending, never absent
  assert.ok(!list.pending.includes('fastenerBody') && !list.absent.includes('fastenerBody'))
  assert.equal(bodyProblemKey({ jointId: 'j', fastenerId: 'w', reason: 'turned' }), 'fastenerBody:j:w:turned')
  // a joint of an assembly that does not count is not asked
  const off = { ...p, assemblies: [{ ...p.assemblies[0], visible: false }] }
  assert.deepEqual(fastenerBodyCheck(off).bodies, [])
})

test('the drilling list, read whole, follows the corner the app takes', () => {
  // the frame with the block: the list drills the angle's screws into the rail's top face, as the 3D body sits
  const p = project([post, rail, block], [joint('j', 'riegel', 'pfosten', [angle(), screws()])])
  const plan = collectDrillings(p, { ...DEFAULT_ROWS, mode: 'off' })
  assert.deepEqual(plan.byBoard.get('riegel').map((d) => d.into.face), ['max', 'max'])
  const body = fastenerBodyCheck(p).bodies[0]
  assert.equal(body.seat.taken.seat.side, '+y')
})

test('the field in the file: kept on a bracket or plate, dropped and said elsewhere, and set through the script\'s door', async (t) => {
  assert.ok([...KNOWN_FIELDS.fastener].includes('seat'))
  const raw = project([post, rail], [joint('j', 'riegel', 'pfosten', [
    angle({ seat: '-y' }), fastener('x', 'angle_bracket', 40, 40, 1, { seat: 'unten' }), fastener('y', 'wood_screw', 4, 40, 2, { seat: '+y' }), fastener('p', 'flat_connector', 40, 120, 1, { seat: '+z' })
  ])])
  const loaded = validateProject(structuredClone(raw))
  assert.deepEqual(loaded.assemblies[0].joints[0].fasteners.map((f) => f.seat), ['-y', undefined, undefined, '+z'])
  const lines = describeLoadChanges(raw, loaded).filter((c) => /seat/.test(c.field))
  assert.deepEqual(lines.map((c) => [c.kind, c.field]), [['removed', 'joints[0].fasteners[1].seat'], ['removed', 'joints[0].fasteners[2].seat']])
  assert.match(formatLoadChange(lines[0], 'de'), /Sitz des Winkels oder der Platte entfernt \(„unten“\)/)
  assert.match(formatLoadChange(lines[0], 'en'), /where the angle or plate sits removed/)

  // through the script's door: updateJoint takes the fastener with its seat, and the file holds it
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-seat-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Mustergestell.abrichten.json')
  const saved = validateProject(project([{ ...post, partNo: 1 }, { ...rail, partNo: 2 }], [joint('j', 'riegel', 'pfosten', [angle()])]))
  await writeFile(file, projectFileContent(saved))
  const sha = async () => createHash('sha256').update(await readFile(file)).digest('hex')
  const set = (seat) => ({ action: 'updateJoint', args: ['a', 'j', { fasteners: [angle({ seat })] }] })
  const done = await editProject(file, { expectedSha256: await sha(), actions: [set('+y')] }, { ignoreAppState: true })
  assert.equal(done.ok, true, JSON.stringify(done.error))
  assert.equal(JSON.parse(await readFile(file, 'utf8')).assemblies[0].joints[0].fasteners[0].seat, '+y')
  assert.ok(done.changes.some((c) => /Sitz des Winkels oder der Platte/.test(c.text)), 'the change is said in the load report\'s words')
  // a side that is none is refused, and the file stays as it is
  const before = await sha()
  const refused = await editProject(file, { expectedSha256: before, actions: [set('oben')] }, { ignoreAppState: true })
  assert.equal(refused.ok, false)
  assert.equal(refused.error.code, 'rule')
  assert.equal(await sha(), before)
})
