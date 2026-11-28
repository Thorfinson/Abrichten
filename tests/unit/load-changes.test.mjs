// Prüffälle mit bekannter Antwort: Was das Laden an einer Datei ändert, wird gemeldet.
// Wahrheit: die Datei, wie sie gelesen wurde. Ein gültiges Projekt lädt ohne Meldung.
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
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')

const board = (id, name, extra = {}) => ({ id, name, width: 600, height: 18, depth: 300, position: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#d2b48c', ...extra })
const project = (boards, joints = []) => ({ id: 'p1', name: 'Probe', assemblies: [{ id: 'a1', name: 'Regal', boards, joints }] })
const changes = (raw) => describeLoadChanges(raw, validateProject(structuredClone(raw)))

test('ein gültiges Projekt lädt ohne Meldung, auch ein zweites Mal', () => {
  const once = validateProject(project([board('b1', 'Boden')]))
  assert.deepEqual(describeLoadChanges(structuredClone(once), validateProject(structuredClone(once))), [])
})

test('eine Last, die über das Brett ragt, wird nicht still verworfen, sondern gemeldet', () => {
  const raw = project([board('b1', 'Arbeitsplatte', { loads: [{ id: 'l1', x: 550, z: 0, w: 100, d: 100, kg: 30 }] })])
  const ch = changes(raw)
  assert.equal(ch.length, 1)
  assert.equal(ch[0].kind, 'removed')
  assert.equal(ch[0].where, 'Arbeitsplatte')
  assert.match(ch[0].field, /^loads\[0\]$/)
  assert.equal(formatLoadChange(ch[0], 'de'), 'Arbeitsplatte: Last 1 entfernt (30 kg)')
})

test('ein Name mit Leerzeichen am Rand wird gemeldet, mit vorher und nachher', () => {
  const ch = changes(project([board('b1', 'Boden ')]))
  assert.deepEqual(ch.map((c) => [c.kind, c.field, c.before, c.after]), [['changed', 'name', 'Boden ', 'Boden']])
})

test('eine Verbindung zu einem fehlenden Brett wird gemeldet', () => {
  const j = { id: 'j1', type: 'screw', boardA: 'b1', boardB: 'fehlt', position: { x: 0, y: 0, z: 0 }, fasteners: [] }
  const ch = changes(project([board('b1', 'Boden')], [j]))
  assert.ok(ch.some((c) => c.kind === 'removed' && /joints\[0\]/.test(c.field)), JSON.stringify(ch))
})

// Listen ohne Kennung, doppelte Kennungen, Behälter im Pfad, Startfrage
test('ein Beschlag in der Mitte entfernt: genau eine Entfernung, keine falschen Änderungen dahinter', () => {
  const raw = project([board('b1', 'Seite', { hardware: [{ hardwareId: 'h1', quantity: 2 }, { hardwareId: 'h1', quantity: 5000 }, { hardwareId: 'h2', quantity: 2 }] })])
  const ch = changes(raw)
  assert.ok(ch.every((c) => c.kind === 'removed' || !/hardwareId/.test(c.field)), JSON.stringify(ch))
})

test('zwei Teile mit derselben Kennung: gemeldet, ohne erfundene Namens- oder Lageänderung', () => {
  const ch = changes(project([board('b1', 'Boden'), board('b1', 'Deckel', { position: { x: 0, y: 700, z: 0 } })]))
  assert.ok(ch.some((c) => c.kind === 'duplicate' && c.before === 'b1'), JSON.stringify(ch))
  assert.ok(!ch.some((c) => c.field === 'name' || c.field === 'position.y'), JSON.stringify(ch))
})

test('eine Änderung in einem Ausschnitt sagt, dass sie im Ausschnitt ist', () => {
  const raw = project([board('b1', 'Boden', { cutouts: [{ id: 'c1', shape: 'circle', x: 100, z: 100, width: 50, depth: 80 }] })])
  const ch = changes(raw)
  for (const c of ch) assert.match(formatLoadChange(c, 'de'), /Ausschnitt 1/, formatLoadChange(c, 'de'))
})

const { checkChangedFile } = await import('../../src/renderer/src/utils/changedFile.ts')
test('die Startfrage reicht die Datei wie gelesen weiter: was die Prüfung ändert, bleibt meldbar', () => {
  const raw = project([board('b1', 'Arbeitsplatte', { loads: [{ id: 'l1', x: 550, z: 0, w: 100, d: 100, kg: 30 }] })])
  const check = checkChangedFile('p1', JSON.stringify(raw))
  assert.equal(check.kind, 'ask')
  assert.equal(describeLoadChanges(check.raw, validateProject(structuredClone(check.raw))).length, 1)
})

test('ein gespeichertes Kurzwort mit 17 Buchstaben lädt ohne Meldung (früher „Regalkonstruktio 12“)', () => {
  const raw = project([board('b1', 'Boden')])
  raw.assemblies[0].shortName = 'Regalkonstruktion'
  assert.deepEqual(changes(raw), [])
})

test('a range given in reverse is reported as put in order, not as a removed entry (E18)', () => {
  const raw = { ...project([board('b1', 'Seite', { hardware: [{ hardwareId: 'schiene', quantity: 2 }] })]),
    customHardware: [{ id: 'schiene', name: 'Schiene', category: 'slides', unitPrice: 5, bridgesMm: [13, 12.5] }] }
  const ch = changes(raw)
  assert.deepEqual(ch.map((c) => c.kind), ['changed'])
  assert.equal(formatLoadChange(ch[0], 'de'), 'Schiene: überbrückter Spalt [13,12.5] → [12.5,13]')
  assert.equal(formatLoadChange(ch[0], 'en'), 'Schiene: bridged gap [13,12.5] → [12.5,13]')
  const map = changes({ ...project([board('b1', 'Seite')]), hardwareBridges: { 'catalogue-runner': [13, 12.5] } })
  assert.deepEqual(map.map((c) => [c.kind, c.field]), [['changed', 'hardwareBridges.catalogue-runner']])
})

// Part ids (E16, E17): joints, steps and scripts find parts by id across the whole project
test('the same part id in two assemblies is reported and made unique; joints keep the first part (E16)', () => {
  const raw = {
    id: 'p1', name: 'Probe',
    assemblies: [
      { id: 'a1', name: 'Regal', boards: [board('b1', 'Boden')], joints: [] },
      { id: 'a2', name: 'Anbau', boards: [board('b1', 'Deckel'), board('b2', 'Seite')],
        joints: [{ id: 'j1', type: 'screw', boardA: 'b1', boardB: 'b2', position: { x: 0, y: 0, z: 0 }, fasteners: [] }] }
    ]
  }
  const checked = validateProject(structuredClone(raw))
  const [boden, deckel] = [checked.assemblies[0].boards[0], checked.assemblies[1].boards[0]]
  assert.equal(boden.id, 'b1')
  assert.notEqual(deckel.id, 'b1')
  assert.equal(checked.assemblies[1].joints[0].boardA, 'b1')
  const ch = describeLoadChanges(raw, checked)
  assert.deepEqual(ch.map((c) => [c.kind, c.where, c.field]), [['changed', 'Deckel', 'id'], ['duplicate', 'Projekt', 'boards']])
  assert.equal(formatLoadChange(ch[1], 'de'), 'Projekt: zwei Einträge in „Teil“ haben dieselbe Kennung „b1“')
  // saved by the app, the file loads without a message
  assert.deepEqual(describeLoadChanges(structuredClone(checked), validateProject(structuredClone(checked))), [])
})

test('a repeated id within one assembly gets a new one too, and nothing else is reported for it', () => {
  const ch = changes(project([board('b1', 'Boden'), board('b1', 'Deckel', { position: { x: 0, y: 700, z: 0 } })]))
  assert.deepEqual(ch.map((c) => [c.kind, c.where, c.field]), [['duplicate', 'Regal', 'boards'], ['changed', 'Deckel', 'id']])
})

test('a part with an empty id is kept with a new id, and the report says so instead of "removed" (E17)', () => {
  const ch = changes(project([board('', 'Seite'), board('b2', 'Boden')]))
  assert.deepEqual(ch.map((c) => [c.kind, c.where, c.field, c.before]), [['changed', 'Seite', 'id', '']])
  assert.match(formatLoadChange(ch[0], 'de'), /^Seite: Kennung „“ → „[0-9a-f-]{8}/)
})

test('a part without an id gets one, and the report says so: the file should keep it (E17)', () => {
  const raw = project([board('b1', 'Boden')])
  delete raw.assemblies[0].boards[0].id
  const checked = validateProject(structuredClone(raw))
  const ch = describeLoadChanges(raw, checked)
  assert.deepEqual(ch.map((c) => [c.kind, c.where, c.field, c.after]), [['added', 'Boden', 'id', checked.assemblies[0].boards[0].id]])
  assert.match(formatLoadChange(ch[0], 'en'), /^Boden: id added \(„/)
})

test('die Felder der Werkstattausgabe werden in Worten gemeldet: Kantenband-Dicke, Scharnierseite', () => {
  const raw = project([board('b1', 'Tür', { edgeBanding: { e1: true, thickness: 12 }, hardware: [{ hardwareId: 'x', quantity: 2, edge: 'links' }] })])
  const ch = changes(raw)
  assert.deepEqual(ch.map((c) => formatLoadChange(c, 'de')), ['Tür: Kantenband, Dicke entfernt (12)', 'Tür: Beschlag 1, Kante entfernt („links“)'])
  assert.deepEqual(ch.map((c) => formatLoadChange(c, 'en')), ['Tür: edge banding, thickness removed (12)', 'Tür: hardware 1, edge removed („links“)'])
})