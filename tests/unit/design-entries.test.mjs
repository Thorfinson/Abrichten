// The design module's entries (specs 06 and 09; decisions 0070–0073): decisions, requirements, questions,
// findings, measurements and sources beside the project file, pointing into the model by id and copying no
// values. Known answers, on an invented shelf unit "Musterregal":
//  - reading a file: a valid one reads with its unknown fields kept and named; a typo is a problem, never a
//    guess, and nothing of such a file is used;
//  - one entry on two parts: both parts list it, its value is read live, a proposed entry is visible before
//    the model changes;
//  - a change to a part an entry concerns (size, position, material, joints) makes it "to check" with the
//    aspect; a part that is gone is reported, never dropped; a field link follows only its field;
//  - criteria: a dimension range, a joint type, a machining step, a part role give met / not met / unknown;
//  - the four kinds of "not OK yet", per entry and per part; a superseded entry is never used;
//  - the view for an AI: the entries around a part with their neighbours and why each is shown.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const model = await import('../../src/renderer/src/design/designModel.ts')
const { designReport, partSummary, filterEntries, designCounts } = await import('../../src/renderer/src/design/designChecks.ts')
const { modelIndex, fingerprints, fingerprint } = await import('../../src/renderer/src/design/designRefs.ts')
const text = await import('../../src/renderer/src/design/designText.ts')
const { designView, designViewText } = await import('../../src/renderer/src/design/designView.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const { designFileName, DESIGN_FORMAT } = await import('../../src/shared/designFile.ts')

const de = translateFrom(JSON.parse(await readFile(new URL('../../src/renderer/src/i18n/de.json', import.meta.url), 'utf8')))
const en = translateFrom(JSON.parse(await readFile(new URL('../../src/renderer/src/i18n/en.json', import.meta.url), 'utf8')))

const board = (id, name, [x, y, z], [w, h, d], extra = {}) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: 'carcass', ...extra
})
const screw = (id, a, b) => ({ id, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fastenFrom: 'b',
  fasteners: [{ id: `${id}-f`, type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] })

/** Musterregal: two sides, a bottom and a shelf; the bottom screwed to the left side */
function shelf(edit = (p) => p) {
  return validateProject(edit({
    id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de',
    assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
      board('sl', 'Seite links', [0, 0, 0], [18, 700, 300]),
      board('sr', 'Seite rechts', [582, 0, 0], [18, 700, 300]),
      board('bo', 'Boden', [18, 0, 0], [564, 18, 300]),
      board('fb', 'Fachboden', [18, 350, 0], [564, 19, 280], { machining: [{ id: 'g1', kind: 'groove', edge: 'e2', face: 'min', offset: 10, width: 4, depth: 3 }] })
    ], joints: [screw('j1', 'sl', 'bo')] },
    { id: 'variante', name: 'Variante', visible: false, boards: [board('vb', 'Boden breit', [0, 0, 400], [800, 18, 300])], joints: [] }],
    room: { elements: [{ id: 'wall', kind: 'wall', name: 'Wand hinten', position: { x: { value: -100, status: 'measured' }, y: { value: 0, status: 'measured' }, z: { value: -100, status: 'measured' } },
      width: { value: 3000, status: 'measured' }, height: { value: 2500, status: 'measured' }, depth: { value: 100, status: 'measured' }, facing: '+z' }] }
  }))
}
const set = (p, id, patch) => ({ ...p, assemblies: p.assemblies.map((a) => ({ ...a, boards: a.boards.map((b) => (b.id === id ? { ...b, ...patch } : b)) })) })
const ctx = (project, extra = {}) => ({ project, at: '2026-03-02', agent: 'person', ...extra })
const apply = (design, project, action, args, extra) => model.applyDesignAction(design, action, args, ctx(project, extra))
const words = (project, t = de, lang = 'de') => ({ t, lang, unit: project.displayUnit, index: modelIndex(project) })

/** One decision on both sides, written against the model as it is */
function withDecision(project) {
  const { design, returned } = apply(model.emptyDesign(project.id), project, 'addEntry', [{
    kind: 'decision', statement: 'Seiten aus 18 mm Multiplex', wording: 'Beide Seiten aus Multiplex, sichtbar geölt.', date: '2026-03-01',
    variants: [{ text: 'Seiten aus Spanplatte', rejected: true, reason: 'Kanten sichtbar' }],
    links: [{ kind: 'part', id: 'sl' }, { kind: 'part', id: 'sr' }]
  }])
  assert.equal(returned, 'E1')
  return design
}

test('the entries file sits beside the project file, named after it', () => {
  assert.equal(designFileName('Musterregal.abrichten.json'), 'Musterregal.abrichten.entwurf.json')
  assert.equal(designFileName('Regal.JSON'), 'Regal.entwurf.json')
  assert.equal(designFileName('Regal'), 'Regal.entwurf.json')
})

test('a file reads with its unknown fields kept and named; a typo is a problem and nothing of the file is used', () => {
  const project = shelf()
  const design = withDecision(project)
  const raw = { ...structuredClone(design), colour: 'blau', entries: [{ ...structuredClone(design.entries[0]), mood: 'gut' }] }
  const ok = model.readDesign(raw)
  assert.deepEqual(ok.problems, [])
  assert.deepEqual(ok.unknown, ['file.colour', 'E1.mood'])
  assert.equal(ok.design.entries[0].mood, 'gut', 'kept as read')

  const typo = model.readDesign({ ...raw, entries: [{ ...raw.entries[0], status: 'decidd' }] })
  assert.equal(typo.design, null)
  assert.deepEqual(typo.problems, [{ code: 'value', where: 'E1', field: 'status', value: 'decidd' }])
  assert.equal(text.problemText(typo.problems[0], de), 'E1: „status“ hat einen ungültigen Wert (decidd)')

  const twice = model.readDesign({ ...raw, entries: [raw.entries[0], raw.entries[0]] })
  assert.deepEqual(twice.problems.map((p) => p.code), ['duplicate'])
  assert.equal(model.readDesignText('{ nicht json').problems[0].code, 'notJson')
  assert.equal(model.readDesign({ assemblies: [] }).problems[0].code, 'format', 'a project file is no entries file')
  assert.equal(text.problemText(model.readDesign({ ...raw, version: '1' }).problems[0], de), 'Datei: unbekannte Version (1)')
  const newer = model.readDesign({ ...raw, version: 2 })
  assert.equal(newer.newer, true)
  assert.ok(newer.design, 'a newer file is shown')
  assert.equal(raw.format, DESIGN_FORMAT)
})

test('one entry on two parts: both list it; it holds fingerprints, never a value; a proposed entry is visible at once', () => {
  const project = shelf()
  const design = withDecision(project)
  const e = design.entries[0]
  assert.equal(e.status, 'proposed')
  assert.deepEqual(e.history, [{ status: 'proposed', at: '2026-03-02', agent: 'person' }])
  assert.deepEqual(e.provenance, { at: '2026-03-02', agent: 'person' })
  assert.deepEqual(Object.keys(e.links[0].seen), ['size', 'position', 'material', 'role', 'joints', 'machining'])
  // no number of the model is in the file: only ids, words and fingerprints (hex digits, left out here)
  const file = JSON.stringify(design, (k, v) => (k === 'seen' ? Object.keys(v) : v))
  for (const value of ['700', '300', '582', 'multiplex"']) assert.ok(!file.includes(value), `the file holds ${value}`)

  const report = designReport(design, project)
  assert.deepEqual(partSummary(report, 'sl').entries.map((r) => r.entry.id), ['E1'])
  assert.deepEqual(partSummary(report, 'sr').entries.map((r) => r.entry.id), ['E1'])
  assert.deepEqual(filterEntries(report, 'proposed').map((r) => r.entry.id), ['E1'], 'proposed, shown before the model changes')
  assert.deepEqual(report.byId.get('E1').notOk, ['unchecked'], 'nobody has checked it against the model yet')

  // checked: nothing is open any more
  const confirmed = apply(design, project, 'confirm', ['E1']).design
  assert.deepEqual(designReport(confirmed, project).byId.get('E1').notOk, [])
  assert.deepEqual(confirmed.entries[0].checked, { at: '2026-03-02', agent: 'person' })
})

test('a value an entry shows is read from the model, so it follows a change', () => {
  let project = shelf()
  const design = apply(withDecision(project), project, 'link', ['E1', { kind: 'part', id: 'fb', field: 'thickness' }]).design
  const value = (p) => text.linkValueText(design.entries[0].links.find((l) => l.field === 'thickness'), words(p))
  assert.equal(value(project), 'Dicke 19 mm')
  project = set(project, 'fb', { height: 22 })
  assert.equal(value(project), 'Dicke 22 mm')
})

test('a change to a part an entry concerns makes it "to check", with what changed; a part that is gone is reported, never dropped', () => {
  const project = shelf()
  const design = apply(withDecision(project), project, 'confirm', ['E1']).design
  const reasons = (p) => designReport(design, p).byId.get('E1').reasons.map((r) => [r.code, r.aspects?.join(',') ?? r.link?.id])
  assert.deepEqual(reasons(project), [])
  assert.deepEqual(reasons(set(project, 'sl', { width: 19 })), [['changed', 'size']])
  assert.deepEqual(reasons(set(project, 'sr', { position: { x: 600, y: 0, z: 0 } })), [['changed', 'position']])
  assert.deepEqual(reasons(set(project, 'sl', { materialId: 'eiche' })), [['changed', 'material']])
  // a joint added to the right side
  const joined = { ...project, assemblies: project.assemblies.map((a, i) => (i === 0 ? { ...a, joints: [...a.joints, screw('j2', 'sr', 'bo')] } : a)) }
  assert.deepEqual(reasons(joined), [['changed', 'joints']])
  // a name or a part number is no change of the design
  assert.deepEqual(reasons(set(project, 'sl', { name: 'Seite L', partNo: 9 })), [])

  const gone = { ...project, assemblies: project.assemblies.map((a, i) => (i === 0 ? { ...a, boards: a.boards.filter((b) => b.id !== 'sr') } : a)) }
  const r = designReport(design, gone).byId.get('E1')
  assert.deepEqual(reasons(gone), [['missing', 'sr']])
  assert.equal(r.missing, true)
  assert.equal(r.toCheck, true)
  assert.deepEqual(filterEntries(designReport(design, gone), 'missing').map((x) => x.entry.id), ['E1'])
  assert.equal(design.entries[0].links.length, 2, 'the pointer stays in the file')
  assert.equal(text.reasonText(r.reasons[0], words(gone)), 'zeigt auf Teil sr – fehlt im Modell')
  // confirming does not confirm a pointer at nothing away
  assert.throws(() => apply(design, gone, 'confirm', ['E1']), (e) => e.code === 'noChange', 'the same check on the same day changes nothing')
  const again = apply(design, gone, 'confirm', ['E1'], { at: '2026-03-03' }).design
  assert.equal(designReport(again, gone).byId.get('E1').missing, true)
  // unlinking it on purpose is how it is dealt with
  const unlinked = apply(again, gone, 'unlink', ['E1', 'part', 'sr']).design
  assert.equal(designReport(unlinked, gone).byId.get('E1').missing, false)
})

test('an entry that reads one field follows that field only', () => {
  const project = shelf()
  const design = apply(apply(model.emptyDesign(project.id), project, 'addEntry', [{
    kind: 'measurement', statement: 'Tiefe der Seite nach dem Aufmaß', known: 'measured', links: [{ kind: 'part', id: 'sl', field: 'depth' }]
  }]).design, project, 'confirm', ['E1']).design
  const toCheck = (p) => designReport(design, p).byId.get('E1').toCheck
  assert.equal(toCheck(set(project, 'sl', { width: 19, position: { x: 5, y: 0, z: 0 } })), false)
  assert.equal(toCheck(set(project, 'sl', { depth: 320 })), true)
  assert.deepEqual(fingerprints(modelIndex(project), { kind: 'part', id: 'sl', field: 'depth' }), { depth: fingerprint(300) })
})

test('joints, cutouts and room elements are pointed at by id too', () => {
  let project = shelf((p) => ({ ...p, assemblies: p.assemblies.map((a, i) => (i === 0 ? { ...a, boards: a.boards.map((b) => (b.id === 'sr' ? { ...b, cutouts: [{ id: 'kabel', x: 50, z: 50, width: 60, depth: 60, purpose: 'Kabel' }] } : b)) } : a)) }))
  const design = apply(model.emptyDesign(project.id), project, 'addEntry', [{
    kind: 'finding', statement: 'Kabeldurchlass und Wandabstand', links: [{ kind: 'joint', id: 'j1' }, { kind: 'cutout', id: 'kabel' }, { kind: 'roomElement', id: 'wall' }]
  }]).design
  const w = words(project)
  assert.deepEqual(design.entries[0].links.map((l) => text.linkTitle(l, w)),
    ['Schraubenverbindung Regal 1 Seite links – Regal 3 Boden', 'Ausschnitt „Kabel“ in Regal 2 Seite rechts', 'Raum: Wand hinten'])
  // the entry about the cutout is listed with its part
  assert.deepEqual(partSummary(designReport(design, project), 'sr').entries.map((r) => r.entry.id), ['E1'])
  assert.throws(() => apply(design, project, 'link', ['E1', { kind: 'joint', id: 'gibt-es-nicht' }]), (e) => e.code === 'linkMissing')
  project = set(project, 'sr', { cutouts: [{ id: 'kabel', x: 50, z: 80, width: 60, depth: 60, purpose: 'Kabel' }] })
  assert.deepEqual(designReport(design, project).byId.get('E1').reasons.filter((r) => r.code === 'changed').map((r) => r.link.kind), ['cutout'])
})

test('criteria: a dimension range, a joint type, a machining step, a part role — met, not met or unknown, with the value read', () => {
  const project = shelf()
  let design = model.emptyDesign(project.id)
  const add = (statement, check, links) => { design = apply(design, project, 'addEntry', [{ kind: 'requirement', statement, check, links: links.map((id) => ({ kind: 'part', id })) }]).design }
  add('Fachboden 18 bis 20 mm', { kind: 'dimension', field: 'thickness', min: 18, max: 20 }, ['fb', 'bo'])
  add('Boden geschraubt', { kind: 'jointType', type: 'screw' }, ['bo', 'sr', 'vb'])
  add('Tropfnut unten', { kind: 'machining', machining: 'groove', face: 'min' }, ['fb', 'bo'])
  add('Korpusteil', { kind: 'role', role: 'carcass' }, ['fb'])
  add('Ohne Kriterium', undefined, ['fb'])
  const report = designReport(design, project)
  const results = (id) => report.byId.get(id).results.map((r) => [r.partId, r.result, r.value ?? r.why ?? ''])
  assert.deepEqual(results('E1'), [['fb', 'met', 19], ['bo', 'met', 18]])
  assert.deepEqual(results('E2'), [['bo', 'met', ''], ['sr', 'notMet', ''], ['vb', 'unknown', 'notCounted']])
  assert.equal(report.byId.get('E2').result, 'notMet')
  assert.deepEqual(results('E3'), [['fb', 'met', ''], ['bo', 'notMet', '']])
  assert.deepEqual(results('E4'), [['fb', 'met', '']])
  assert.equal(report.byId.get('E5').result, null)
  assert.ok(report.byId.get('E5').reasons.some((r) => r.code === 'noCriterion'), 'a requirement the app cannot evaluate is unchecked')
  assert.ok(report.byId.get('E2').reasons.some((r) => r.code === 'criterionUnknown' && r.part === 'vb'), 'unknown is never met')
  const w = words(project)
  assert.equal(text.checkText(design.entries[0].check, w), 'Dicke 18 mm bis 20 mm')
  assert.equal(text.resultText(report.byId.get('E1').results[0], w), 'Regal 4 Fachboden: erfüllt (19 mm)')
  assert.equal(text.checkText(design.entries[2].check, words(project, en, 'en')), 'machining "groove" on face min')
  // the model changes, the result follows
  assert.deepEqual(designReport(design, set(project, 'fb', { height: 22 })).byId.get('E1').results[0].result, 'notMet')
})

test('the four kinds of "not OK yet", per entry and per part; a superseded entry stays and is never used', () => {
  const project = shelf()
  let design = model.emptyDesign(project.id)
  const add = (entry, extra) => { const out = apply(design, project, 'addEntry', [entry], extra); design = out.design; return out.returned }
  const q = add({ kind: 'question', statement: 'Fachboden fest oder lose?', links: [{ kind: 'part', id: 'fb' }] })
  const old = add({ kind: 'decision', statement: 'Fachboden 16 mm', status: 'decided', links: [{ kind: 'part', id: 'fb' }] }, { agent: 'ai' })
  const req = add({ kind: 'requirement', statement: 'Fachboden mindestens 18 mm', status: 'inModel', check: { kind: 'dimension', field: 'thickness', min: 18 }, links: [{ kind: 'part', id: 'fb' }] })
  const neu = add({ kind: 'decision', statement: 'Fachboden 19 mm', known: 'assumed', links: [{ kind: 'part', id: 'fb', field: 'thickness' }], relations: [{ kind: 'dependsOn', to: q }] })
  const reader = add({ kind: 'finding', statement: 'Durchbiegung bei 19 mm unkritisch', status: 'decided', relations: [{ kind: 'reads', to: old }] })
  design = apply(design, project, 'supersede', [neu, old, 'nachgerechnet']).design
  for (const id of [q, req, neu, reader]) design = apply(design, project, 'confirm', [id]).design

  const thin = set(project, 'fb', { height: 16 })
  const report = designReport(design, thin)
  const kinds = (id) => report.byId.get(id).reasons.map((r) => `${r.kind}:${r.code}`)
  assert.deepEqual(kinds(q), ['outdated:changed', 'uncertain:openQuestion'])
  assert.deepEqual(kinds(req), ['outdated:changed', 'contradictory:notMetInModel'], 'entered in the model, but the model does not meet it')
  assert.deepEqual(kinds(neu), ['outdated:changed', 'uncertain:restsOnQuestion', 'uncertain:known'])
  assert.deepEqual(kinds(reader), ['outdated:supersededSource'], 'it read a value of an entry that is superseded')
  const superseded = report.byId.get(old)
  assert.equal(superseded.superseded, true)
  assert.deepEqual(superseded.supersededBy, [neu])
  assert.deepEqual([superseded.reasons, superseded.results, superseded.notOk], [[], [], []], 'never used')
  assert.deepEqual(design.entries.find((e) => e.id === old).history.map((h) => h.status), ['decided', 'superseded'])
  assert.equal(design.entries.find((e) => e.id === old).history[1].reason, 'nachgerechnet')

  const part = partSummary(report, 'fb')
  assert.deepEqual(part.entries.map((r) => r.entry.id), [q, req, neu])
  assert.deepEqual(part.superseded.map((r) => r.entry.id), [old])
  assert.deepEqual(part.counts, { unchecked: 0, uncertain: 2, outdated: 3, contradictory: 1 })
  assert.deepEqual(part.results, { met: 0, notMet: 1, unknown: 0 })
  assert.deepEqual(filterEntries(report, 'all').map((r) => r.entry.id), [q, req, neu, reader, old], 'superseded last')
  assert.deepEqual(designCounts(report), { notOk: 4, toCheck: 4, open: 1, total: 4 })

  // a decision an AI took, not a person, reads as uncertain until a person decides it
  let ai = apply(model.emptyDesign(project.id), project, 'addEntry', [{ kind: 'decision', statement: 'Boden 18 mm', status: 'decided', links: [{ kind: 'part', id: 'bo' }] }], { agent: 'ai' }).design
  ai = apply(ai, project, 'confirm', ['E1']).design
  assert.deepEqual(designReport(ai, project).byId.get('E1').reasons.map((r) => r.code), ['decidedBy'])
  ai = apply(apply(ai, project, 'setStatus', ['E1', 'proposed'], { agent: 'ai' }).design, project, 'setStatus', ['E1', 'decided']).design
  assert.deepEqual(designReport(ai, project).byId.get('E1').reasons, [], 'decided by a person now')
  assert.deepEqual(designReport(ai, project).byId.get('E1').open, true, 'decided, not in the model yet')
})

test('the actions refuse what would not be the rule, and a change that changes nothing', () => {
  const project = shelf()
  const design = withDecision(project)
  const code = (action, args) => { try { apply(design, project, action, args); return 'applied' } catch (e) { return e.code } }
  assert.equal(code('addEntry', [{ kind: 'decision', statement: 'x', links: [{ kind: 'part', id: 'weg' }] }]), 'linkMissing')
  assert.equal(code('addEntry', [{ kind: 'decision', statement: 'x', colour: 'rot' }]), 'unknownField')
  assert.equal(code('addEntry', [{ kind: 'decision', statement: '' }]), 'invalid')
  assert.equal(code('addEntry', [{ id: 'E1', kind: 'decision', statement: 'x' }]), 'idTaken')
  assert.equal(code('addEntry', [{ kind: 'decision', statement: 'x', links: [{ kind: 'part', id: 'sl', seen: { size: 'x' } }] }]), 'seenGiven')
  assert.equal(code('addEntry', [{ kind: 'decision', statement: 'x', relations: [{ kind: 'supersedes', to: 'E1' }] }]), 'useSupersede')
  assert.equal(code('addEntry', [{ kind: 'decision', statement: 'x', checked: { at: '2026-01-01' } }]), 'notGiven')
  assert.equal(code('addEntry', [{ kind: 'decision', statement: 'x', provenance: 'Werkstatt' }]), 'invalid')
  assert.equal(code('setStatus', ['E1', 'proposed']), 'noChange')
  assert.equal(code('setStatus', ['E1', 'superseded']), 'useSupersede')
  assert.equal(code('updateEntry', ['E1', { status: 'decided' }]), 'notEditable')
  assert.equal(code('updateEntry', ['E1', { statement: 'Seiten aus 18 mm Multiplex' }]), 'noChange')
  assert.equal(code('relate', ['E1', 'dependsOn', 'E9']), 'noEntry')
  assert.equal(code('supersede', ['E1', 'E1']), 'self')
  assert.equal(code('frobnicate', []), 'unknownAction')
  // null removes an optional field; an id once given is never given again
  const plain = apply(design, project, 'updateEntry', ['E1', { wording: null, variants: null }]).design
  assert.equal(plain.entries[0].wording, undefined)
  const two = apply(plain, project, 'addEntry', [{ kind: 'source', statement: 'Herstellerblatt Multiplex' }]).design
  assert.equal(two.lastEntryNo, 2)
  const without = { ...two, entries: two.entries.filter((e) => e.id !== 'E2') }
  assert.equal(apply(without, project, 'addEntry', [{ kind: 'source', statement: 'neu' }]).returned, 'E3')
  assert.throws(() => apply(without, project, 'addEntry', [{ id: 'E2', kind: 'source', statement: 'neu' }]), (e) => e.code === 'idUsed')
  assert.equal(text.refusalText({ code: 'linkMissing', params: { kind: 'part', id: 'weg' } }, de), 'Teil weg gibt es im Modell nicht; ein neuer Bezug zeigt nur auf etwas, das da ist.')
})

test('bundles: a set of entries released together, by a person', () => {
  const project = shelf()
  let design = withDecision(project)
  const out = apply(design, project, 'addBundle', [{ title: 'Seiten', entries: ['E1'] }])
  design = out.design
  assert.equal(out.returned, 'B1')
  assert.throws(() => apply(design, project, 'releaseBundle', ['B1'], { agent: 'ai' }), (e) => e.code === 'releaseByPerson')
  design = apply(design, project, 'releaseBundle', ['B1'], { by: 'Planerin' }).design
  assert.deepEqual(design.bundles[0].released, { at: '2026-03-02', by: 'Planerin', agent: 'person' })
  assert.deepEqual(model.readDesign(JSON.parse(JSON.stringify(design))).problems, [])
})

test('the view for an AI: the entries around a part, their neighbours, why each is shown, what is left out', () => {
  const project = shelf()
  let design = withDecision(project)
  design = apply(design, project, 'addEntry', [{ kind: 'requirement', statement: 'Seiten mindestens 18 mm', check: { kind: 'dimension', field: 'thickness', min: 18 }, links: [{ kind: 'part', id: 'sl' }] }]).design
  design = apply(design, project, 'addEntry', [{ kind: 'source', statement: 'Herstellerblatt Multiplex', relations: [] }]).design
  design = apply(design, project, 'relate', ['E1', 'reads', 'E3']).design
  design = apply(design, project, 'addEntry', [{ kind: 'decision', statement: 'Boden 18 mm', links: [{ kind: 'part', id: 'bo' }] }]).design
  const view = designView(design, project, { partIds: ['sl'] }, de, 'de')
  assert.deepEqual(view.entries.map((e) => [e.id, e.path]), [['E1', 'betrifft Regal 1 Seite links'], ['E2', 'betrifft Regal 1 Seite links'], ['E3', 'liest aus E1']])
  assert.deepEqual(view.leftOut, { superseded: 0, others: 1 })
  assert.deepEqual(view.entries[1].results, ['Regal 1 Seite links: erfüllt (18 mm)'])
  const out = designViewText(view, de, 'Musterregal.abrichten.entwurf.json')
  assert.match(out, /^Entwurfseinträge \(Entwurfsmodul, Datei Musterregal\.abrichten\.entwurf\.json\)/)
  assert.match(out, /- E1 \[Entscheidung, vorgeschlagen\] Seiten aus 18 mm Multiplex \(weil: betrifft Regal 1 Seite links\)/)
  assert.match(out, /Ausgelassen: 0 weitere abgelöste und 1 weitere Einträge\./)
  // a topic, and without a question the open and not-OK ones
  assert.deepEqual(designView(design, project, { topic: 'multiplex' }, de, 'de').entries.map((e) => e.id), ['E1', 'E3'])
  assert.deepEqual(designView(design, project, {}, en, 'en').entries.map((e) => e.path), ['open or not OK', 'open or not OK', 'open or not OK'])
})

test('the AI context gets the entries only when the module is there', async () => {
  const { useDesignStore, OFF } = await import('../../src/renderer/src/design/useDesignStore.ts')
  const { designAiContext } = await import('../../src/renderer/src/design/designAi.ts')
  const project = shelf()
  useDesignStore.setState({ ...OFF })
  assert.equal(designAiContext(project, ['sl'], 'de'), '', 'no entries file: the context is as without the module')
  useDesignStore.setState({ ...OFF, status: 'invalid', name: 'Musterregal.abrichten.entwurf.json' })
  assert.equal(designAiContext(project, ['sl'], 'de'), '', 'a file that cannot be used gives nothing')
  useDesignStore.setState({ ...OFF, status: 'loaded', name: 'Musterregal.abrichten.entwurf.json', design: withDecision(project) })
  const out = designAiContext(project, ['sl'], 'en')
  assert.match(out, /Design entries \(design module, file Musterregal\.abrichten\.entwurf\.json\)/)
  assert.match(out, /- E1 \[Decision, proposed\] Seiten aus 18 mm Multiplex \(because: concerns Regal 1 Seite links\)/)
  assert.match(out, /unchecked: never checked against the model/)
  useDesignStore.setState({ ...OFF })
})
