// Selbstprüfung der Statik mit bekannter Antwort:
// - gleiche Eingabe = gleiches Ergebnis, unabhängig von der Reihenfolge der Bretter und von früheren Rechnungen;
// - jede Last ist verbucht: hinein = am Boden + im Kreis verworfen + steckt in Teilen ohne Auflager;
// - wo ein Kreis Last verwirft, sind die beteiligten Bretter „unsicher“, statt still „ok“.
// Wahrheit: Erhaltung der Kraft und die Gleichheit eines Möbels mit sich selbst, nicht die frühere Ausgabe.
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
const sim = await import('../../src/renderer/src/services/static-sim.ts')

const bd = (id, x0, x1, y0, y1, z0, z1, extra = {}) => ({ id, name: id, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
  position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', ...extra })
// eine Schraubverbindung hält nur mit eingetragener Schraube (services/static-sim fastenedJoint)
const j = (a, b, type = 'screw', fasteners = type === 'screw' ? [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk' }] : []) => ({ id: a + b, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
// a butt joint holds only with fasteners; an end face that only touches holds nothing
const SCHRAUBE = [{ id: 's', type: 'wood_screw', diameter: 5, length: 80, quantity: 2, headType: 'countersunk' }]
const PINS = { hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 4 }] }

const MX = { materialId: 'multiplex-birke' }
const FAELLE = {
  // Regal: Boden zwischen zwei Seiten verschraubt, eine Kiste außermittig
  regal: { boards: [bd('links', 0, 18, 0, 700, 0, 300), bd('rechts', 1018, 1036, 0, 700, 0, 300),
    bd('boden', 18, 1018, 400, 418, 0, 300, { weightKg: 10 }), bd('kiste', 218, 418, 418, 518, 50, 250, { weightKg: 30 })],
    joints: [j('boden', 'links'), j('boden', 'rechts')] },
  // Kreis: zwei Böden Stirn an Stirn, jeder an seiner Seite und der Mittelwand verschraubt
  kreis: { boards: [bd('links', 0, 18, 0, 700, 0, 300), bd('mitte', 500, 518, 0, 700, 0, 300), bd('rechts', 1018, 1036, 0, 700, 0, 300),
    bd('boden A', 18, 500, 400, 418, 0, 300, { weightKg: 10 }), bd('boden B', 518, 1018, 400, 418, 0, 300, { weightKg: 10 }),
    bd('kiste', 400, 640, 418, 518, 50, 250, { weightKg: 30 })],
    joints: [j('boden A', 'links'), j('boden A', 'mitte'), j('boden B', 'mitte'), j('boden B', 'rechts')] },
  // ein Fachboden aus zwei losen Hälften auf Bodenträgern zwischen zwei Seiten, in der Mitte stumpf gestoßen
  haelften: { boards: [bd('links', 0, 18, 0, 720, 0, 300, MX), bd('rechts', 582, 600, 0, 720, 0, 300, MX),
    bd('hälfte A', 18, 300, 400, 419, 0, 300, { ...MX, ...PINS }), bd('hälfte B', 300, 582, 400, 419, 0, 300, { ...MX, ...PINS })], joints: [] },
  // zwei Hälften, die in der Mitte 2 mm ineinandergreifen, ohne Nutverbindung: sie halten sich nicht (Entscheidung 0090)
  verzahnt: { boards: [bd('links', 0, 18, 0, 720, 0, 300, MX), bd('rechts', 582, 600, 0, 720, 0, 300, MX),
    bd('hälfte A', 18, 301, 400, 419, 0, 300, MX), bd('hälfte B', 299, 582, 400, 419, 0, 300, MX)],
    joints: [j('hälfte A', 'links'), j('hälfte B', 'rechts')] },
  // Pfostenrahmen: zwei Pfosten auf einer Schiene, Balken oben, zwei angeschraubte Auflagen
  pfosten: { boards: [bd('schiene', 0, 1000, 0, 80, 0, 50), bd('post', 0, 40, 80, 780, 0, 40), bd('post2', 900, 940, 80, 780, 0, 40),
    bd('balken', 0, 1000, 780, 830, 0, 40, { weightKg: 30 }),
    bd('auflage unten', 40, 900, 300, 340, 0, 50, { weightKg: 50 }), bd('auflage oben', 40, 900, 520, 560, 0, 50, { weightKg: 50 })],
    joints: [j('post', 'schiene'), j('post2', 'schiene'), j('post', 'balken'), j('post2', 'balken'), j('post', 'auflage unten', 'butt', SCHRAUBE),
      j('post', 'auflage oben', 'butt', SCHRAUBE), j('post2', 'auflage unten', 'butt', SCHRAUBE), j('post2', 'auflage oben', 'butt', SCHRAUBE)] },
}
const run = (boards, joints, kg = 20) => sim.simulateStatics(boards, { payloadKg: kg, joints })
const sig = (r) => `${r.status}|${r.uMax.toFixed(6)}|${r.totalLoadN.toFixed(3)}|${JSON.stringify(r.unsure ?? null)}`

for (const [name, { boards, joints }] of Object.entries(FAELLE)) {
  test(`${name}: umgekehrte Reihenfolge der Bretter und Verbindungen ergibt dasselbe`, () => {
    sim.clearStaticCache(); const a = run(boards, joints)
    sim.clearStaticCache(); const b = run([...boards].reverse(), [...joints].reverse())
    for (const [id, r] of a.results) assert.equal(sig(b.results.get(id)), sig(r), `${id}`)
    assert.deepEqual([b.critical, b.warning, b.unsupported, b.unsureCount], [a.critical, a.warning, a.unsupported, a.unsureCount])
  })
  test(`${name}: frühere Rechnungen ändern das Ergebnis nicht`, () => {
    sim.clearStaticCache(); const a = run(boards, joints)
    for (const kg of [0, 60, 5]) run(boards, joints, kg)
    run(FAELLE.pfosten.boards, FAELLE.pfosten.joints, 33)
    const b = run(boards, joints)
    for (const [id, r] of a.results) assert.equal(sig(b.results.get(id)), sig(r), `${id}`)
  })
  test(`${name}: Bilanz geht auf – hinein = Boden + verworfen + steckt fest`, () => {
    sim.clearStaticCache(); const { balance: b } = run(boards, joints)
    assert.ok(b.inN > 0)
    assert.ok(Math.abs(b.inN - b.floorN - b.droppedN - b.stuckN) < 0.05, JSON.stringify(b))
  })
}

for (const [name, { boards, joints }] of Object.entries(FAELLE)) {
  if (!joints.length) continue
  test(`${name}: A und B einer Verbindung tauschen ergibt dasselbe (Reihenfolge des Anklickens)`, () => {
    sim.clearStaticCache(); const a = run(boards, joints)
    sim.clearStaticCache(); const b = run(boards, joints.map((x) => ({ ...x, boardA: x.boardB, boardB: x.boardA })))
    for (const [id, r] of a.results) assert.equal(sig(b.results.get(id)), sig(r), `${id}`)
  })
}

test('zwei lose Hälften: der stumpfe Stoß in der Mitte trägt nicht, beide Hälften kippen von ihren Bodenträgern und melden ihn', () => {
  // vorher hielten sich die Hälften über ihre Stirnseiten gegenseitig, ein Kreis mit verworfener Last
  sim.clearStaticCache(); const s = run(FAELLE.haelften.boards, FAELLE.haelften.joints)
  assert.equal(s.balance.droppedN, 0)
  assert.equal(s.unsureCount, 0)
  for (const [id, other] of [['hälfte A', 'hälfte B'], ['hälfte B', 'hälfte A']]) {
    const r = s.results.get(id)
    assert.equal(r.status, 'unsupported', id)
    assert.deepEqual(r.unproven.map((u) => [u.by, u.kind]), [[other, 'end']], `${id}: die Seite hält über die Bodenträger, die Mitte nicht`)
  }
  // the seam is one contact with both halves; loose shelves on pins: what carries them is shelf pins, not a screw between them
  assert.equal(s.unprovenCount, 1)
  assert.deepEqual(s.contacts.map((c) => [c.a, c.b, c.class, c.why.code, c.remedies.map((x) => x.remedy)]), [['hälfte A', 'hälfte B', 'movable', 'bothMove', ['pins']]])
})

test('zwei ineinandergreifende Hälften ohne Nutverbindung: die Überlappung trägt nichts, kein Kreis, jede Hälfte hängt an ihrer Seite', () => {
  sim.clearStaticCache(); const s = run(FAELLE.verzahnt.boards, FAELLE.verzahnt.joints)
  // Früher hielten sich die Stirnseiten, die 2 mm ineinander liegen, gegenseitig wie in einer Nut: ein Kreis, der offen
  // blieb. Eine Nut ohne Nut- oder Falzverbindung schneidet die Werkstattausgabe nicht (eine Nuttiefe, Entscheidung 0090):
  // die Überlappung ist gemeldet und trägt nichts, es geht nichts im Kreis, alles kommt am Boden an
  assert.equal(s.balance.droppedN, 0)
  assert.ok(Math.abs(s.balance.floorN - s.balance.inN) < 0.05)
  for (const [id, other, side] of [['hälfte A', 'hälfte B', 'links'], ['hälfte B', 'hälfte A', 'rechts']]) {
    const r = s.results.get(id)
    assert.deepEqual(r.unproven.map((u) => [u.by, u.kind]), [[other, 'overlap']], id)
    assert.equal((r.unsure ?? []).some((x) => x.reason === 'kreis'), false, id)
    // an seiner einen Seite verschraubt: ein Kragarm, dessen Moment nicht geprüft ist (unsicher, nicht still ok)
    assert.ok(r.unsure.some((x) => x.reason === 'eingespannt' && x.withId === side), `${id} hängt als Kragarm an ${side}`)
  }
  assert.deepEqual(s.contacts.map((c) => [c.a, c.b, c.kind]), [['hälfte A', 'hälfte B', 'overlap']])
})


test('ein Gerät auf dem Boden ohne eigene Bewertung gibt sein Gewicht an den Boden, nicht „steckt fest“', () => {
  // ein Standgerät auf dem Boden hat keine eigene Bewertung und gehört in der Bilanz doch zum Boden
  const geraet = bd('gerät', 0, 500, 0, 800, 0, 500, { materialId: 'stahl', role: 'appliance', weightKg: 35 })
  sim.clearStaticCache(); const s = run([...FAELLE.regal.boards, { ...geraet, position: { x: 2000, y: 0, z: 0 } }], FAELLE.regal.joints)
  assert.ok(s.balance.stuckN < 0.01, JSON.stringify(s.balance))
  assert.ok(Math.abs(s.balance.floorN - s.balance.inN) < 0.05)
})

test('Regal ohne Kreis: nichts verworfen, nichts unsicher, alles am Boden', () => {
  sim.clearStaticCache(); const s = run(FAELLE.regal.boards, FAELLE.regal.joints)
  assert.equal(s.balance.droppedN, 0)
  assert.equal(s.unsureCount, 0)
  assert.ok(Math.abs(s.balance.floorN - s.balance.inN) < 0.05)
})

test('zwei Rechenwege: gezeigt wird der ungünstigere, die Zählung folgt dem Gezeigten; „folge“ nur, wo die fehlende Last zählt', () => {
  sim.clearStaticCache(); const s = run(FAELLE.verzahnt.boards, FAELLE.verzahnt.joints)
  for (const r of s.results.values()) {
    for (const u of (r.unsure ?? []).filter((x) => x.reason === 'wahl')) assert.ok(r.uMax >= u.uOther - 1e-3, `${r.boardId}: gezeigt ${r.uMax}, andersherum ${u.uOther}`)
    for (const u of (r.unsure ?? []).filter((x) => x.reason === 'folge')) assert.ok(u.kg >= 0.5 && u.kg >= 0.02 * r.totalLoadN / 9.81, `${r.boardId}: ${u.kg} kg`)
  }
  const shown = (st) => [...s.results.values()].filter((r) => r.status === st).length
  assert.deepEqual([s.critical, s.warning, s.unsupported], [shown('critical'), shown('warning'), shown('unsupported')])
})
