// A translation is in no fingerprint (decision 0419): the release, the plan set, a finding's mark, an entry's links and
// what an entry says (entryStanding) are the same with and without translations on every kind of object that holds
// texts — added, changed, read or not, with a stated base — and still move when an original text they hold changes.
// Each fingerprint the app keeps is a row of FINGERPRINTS: a new fingerprint adds itself here, with the texts it holds,
// or a translation could move it unseen (decision 0419 says so). Invented data: "Musterküche".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../../scripts/lib/app.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { releaseSnapshot } = await app('renderer/src/utils/release.ts')
const { modelPrints, modelFingerprint } = await app('renderer/src/utils/planSetLog.ts')
const { findingMark, boardsById } = await app('renderer/src/utils/findingStates.ts')
const { modelIndex, fingerprints } = await app('renderer/src/design/designRefs.ts')
const { entryStanding } = await app('renderer/src/design/designModel.ts')
const { textHash, writeText, withoutTranslations, TEXT_OWNERS } = await app('renderer/src/utils/texts.ts')

const board = (id, name, x, extra = {}) => ({ id, name, width: 600, height: 19, depth: 560, position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'spanplatte', color: '#d2b48c', ...extra })
const kitchen = () => validateProject({
  id: 'mk', name: 'Musterküche', textLanguage: 'de', roleFinishes: { worktop: { kind: 'oiled', note: 'Hartwachsöl' } },
  materialGrades: { fichte: { strengthClass: 'C24', source: 'Händler, visuell' } },
  customHardware: [{ id: 'h', name: 'Musterauszug', nameEn: 'Sample runner', category: 'slides', unitPrice: 0, accessories: [{ name: 'Kupplung', quantity: 1 }],
    basis: { status: 'estimated', source: 'Datenblatt' } }],
  assemblies: [{ id: 'a', name: 'Unterschrank links', shortName: 'Unterbau', visible: true, boards: [
    board('b1', 'Boden', 0, { cutouts: [{ id: 'c1', x: 40, z: 300, width: 80, depth: 80, purpose: 'Steckdose' }], materialReason: 'Sichtkante', finish: { kind: 'oiled', note: 'geölt' },
      compensation: { kind: 'foot', axis: 'y', plusMm: 10, note: 'Stellfuß' }, wallFixings: [{ id: 'w1', kind: 'hanger', quantity: 2, note: 'Schiene' }] }),
    board('b2', 'Ofen', 700, { role: 'appliance', installation: { source: 'Anleitung S. 4', niche: { width: { min: 560 } }, gaps: [{ side: '+y', mm: 5, note: 'Lüftung' }],
      connections: [{ name: 'Steckdose', x: 0, y: 0, z: 0, width: 80, height: 80, depth: 40 }], fixings: [{ side: '-x', note: 'zwei Schrauben' }] },
      weightKg: 30, weightBasis: { status: 'estimated', source: 'Datenblatt Ofen' } })
  ], joints: [{ id: 'j', type: 'screw', boardA: 'b1', boardB: 'b2', position: { x: 600, y: 9, z: 280 }, fasteners: [], note: 'vorbohren' }] }],
  assemblySteps: [{ id: 's', title: 'Korpus', note: 'zuerst die Seiten', boardIds: ['b1', 'b2'] }],
  room: { elements: [{ id: 'r', kind: 'socket', name: 'Steckdose', note: 'unter Putz', facing: '+z',
    position: { x: { value: 100, status: 'measured', source: 'Aufmaß', history: [{ value: 90, status: 'estimated', reason: 'Skizze' }] }, y: { value: 300, status: 'measured' }, z: { value: 0, status: 'measured' } },
    width: { value: 80, status: 'measured' }, height: { value: 80, status: 'measured' }, depth: { value: 40, status: 'measured', reason: 'nachgemessen' },
    keepFreeZones: [{ name: 'Kabel', depth: { value: 20, status: 'assumed' } }] }] },
  keyDimensions: [{ id: 'k', name: 'Lichte Höhe', a: { boardId: 'b1', face: '+y' }, b: { boardId: 'b2', face: '-y' }, target: 720, source: 'Datenblatt' }]
})
const entries = () => ({ format: 'abrichten-entwurf', version: 1, entries: [
  { id: 'E1', kind: 'decision', status: 'decided', statement: 'Arbeitsplatte aus Granit', reason: 'verträgt Hitze', wording: 'Granit, sonst nichts', toCheck: 'Muster ansehen',
    variants: [{ text: 'Eiche', rejected: true, reason: 'zu weich' }], provenance: { source: 'Gespräch', agent: 'person' }, web: { url: 'https://example.org/', title: 'Granit', passage: 'hart' },
    history: [{ status: 'decided', reason: 'Muster gesehen' }], links: [{ kind: 'part', id: 'b1' }] }
], bundles: [{ id: 'B1', title: 'Arbeitsplatte', entries: ['E1'] }] })

/** Every text each owner holds here, by kind of owner: written in English beside it, read or not, one by a person after */
const TRANSLATED = {
  project: ['name', 'roleFinishes.worktop.note', 'materialGrades.fichte.source'],
  assembly: ['name', 'shortName'],
  board: ['name', 'materialReason', 'finish.note', 'compensation.note', 'cutouts[id:c1].purpose', 'wallFixings[id:w1].note', 'installation.source',
    'installation.gaps[0].note', 'installation.connections[0].name', 'installation.fixings[0].note', 'weightBasis.source'],
  joint: ['note'], step: ['title', 'note'],
  roomElement: ['name', 'note', 'keepFreeZones[0].name', 'position.x.source', 'position.x.history[0].reason', 'depth.reason'],
  keyDimension: ['name', 'source'], hardware: ['accessories[0].name', 'basis.source'],
  entry: ['statement', 'reason', 'wording', 'toCheck', 'variants[0].text', 'variants[0].reason', 'history[0].reason', 'provenance.source', 'web.title', 'web.passage'],
  bundle: ['title']
}
/** Every owner of both files with English beside each of its texts that is there: by a script, by the assistant, by a person */
function translated(project, design) {
  let n = 0
  const tr = (kind, owner) => {
    let o = owner
    for (const path of TRANSLATED[kind]) {
      const writer = [{ by: 'script' }, { by: 'assistant', of: 'abcdef12' }, { by: 'person' }][n++ % 3]
      try { o = writeText(kind, o, path, 'en', `EN ${path}`, writer, 'de') } catch { /* that owner holds no such text */ }
    }
    return o
  }
  const p = {
    ...tr('project', project),
    assemblies: project.assemblies.map((a) => ({ ...tr('assembly', a), boards: a.boards.map((b) => tr('board', b)), joints: a.joints.map((j) => tr('joint', j)) })),
    assemblySteps: project.assemblySteps.map((s) => tr('step', s)),
    room: { ...project.room, elements: project.room.elements.map((e) => tr('roomElement', e)) },
    keyDimensions: project.keyDimensions.map((k) => tr('keyDimension', k)),
    customHardware: project.customHardware.map((h) => tr('hardware', h))
  }
  // an object whose own texts are stated as German (a base), the same as the project's
  p.assemblies[0].boards[1] = { ...p.assemblies[0].boards[1], translations: { ...p.assemblies[0].boards[1].translations, base: 'de' } }
  const d = { ...design, entries: design.entries.map((e) => tr('entry', e)), bundles: design.bundles.map((b) => tr('bundle', b)) }
  return { project: p, design: d }
}

/**
 * Every fingerprint of the app, and the original texts it holds (a change to each must move it). A new fingerprint adds
 * a row: what it gives for a project and its entries, and the texts it reads, if any.
 */
const FINGERPRINTS = [
  { name: 'the release (utils/release releaseSnapshot)', of: ({ project }) => releaseSnapshot(project),
    holds: [['board', 'b1', 'name'], ['board', 'b1', 'cutouts[id:c1].purpose'], ['board', 'b1', 'finish.note'], ['board', 'b1', 'wallFixings[id:w1].note'],
      ['board', 'b2', 'installation.source'], ['assembly', 'a', 'name'], ['joint', 'j', 'note'], ['keyDimension', 'k', 'name'], ['hardware', 'h', 'accessories[0].name']] },
  { name: 'the plan set (utils/planSetLog modelPrints, modelFingerprint)', of: ({ project }) => [modelPrints(project), modelFingerprint(project)],
    holds: [['board', 'b1', 'name'], ['keyDimension', 'k', 'source'], ['roomElement', 'r', 'name']] },
  { name: 'a finding\'s mark (utils/findingStates findingMark)', of: ({ project }) => ['b1', 'b2'].map((id) => findingMark({ severity: 'warning', partIds: [id], value: 1 }, boardsById(project))),
    holds: [['board', 'b1', 'materialReason'], ['board', 'b1', 'compensation.note'], ['board', 'b2', 'installation.gaps[0].note'], ['board', 'b2', 'weightBasis.source']] },
  { name: 'an entry\'s links (design/designRefs fingerprints)', of: ({ project }) => {
    const index = modelIndex(project)
    return [['part', 'b1'], ['joint', 'j'], ['cutout', 'c1'], ['roomElement', 'r'], ['step', 's']].map(([kind, id]) => fingerprints(index, { kind, id }))
  }, holds: [['board', 'b1', 'cutouts[id:c1].purpose'], ['roomElement', 'r', 'position.x.source'], ['roomElement', 'r', 'keepFreeZones[0].name'], ['roomElement', 'r', 'depth.reason']] },
  { name: 'what an entry says (design/designModel entryStanding)', of: ({ design }) => design.entries.map(entryStanding),
    holds: [['entry', 'E1', 'statement'], ['entry', 'E1', 'reason'], ['entry', 'E1', 'wording'], ['entry', 'E1', 'variants[0].text'], ['entry', 'E1', 'history[0].reason']] }
]

/** The owner of a kind and id in the two files, and a copy of both with its text at a path changed by a person */
function changed({ project, design }, kind, id, path) {
  const edit = (o) => writeText(kind, o, path, 'de', `${path} geändert`, { by: 'person' }, 'de')
  const p = structuredClone(project), d = structuredClone(design)
  const swap = (list) => list.map((o) => (o.id === id ? edit(o) : o))
  if (kind === 'board') p.assemblies = p.assemblies.map((a) => ({ ...a, boards: swap(a.boards) }))
  else if (kind === 'assembly') p.assemblies = swap(p.assemblies)
  else if (kind === 'joint') p.assemblies = p.assemblies.map((a) => ({ ...a, joints: swap(a.joints) }))
  else if (kind === 'roomElement') p.room = { ...p.room, elements: swap(p.room.elements) }
  else if (kind === 'keyDimension') p.keyDimensions = swap(p.keyDimensions)
  else if (kind === 'hardware') p.customHardware = swap(p.customHardware)
  else if (kind === 'entry') d.entries = swap(d.entries)
  else throw new Error(kind)
  return { project: p, design: d }
}

test('the fixture translates a text of every kind of owner', () => {
  assert.deepEqual(Object.keys(TRANSLATED).sort(), [...TEXT_OWNERS].sort())
  const { project, design } = translated(kitchen(), entries())
  const owners = [project, project.assemblies[0], ...project.assemblies[0].boards, project.assemblies[0].joints[0], project.assemblySteps[0], project.room.elements[0],
    project.keyDimensions[0], project.customHardware[0], design.entries[0], design.bundles[0]]
  for (const o of owners) assert.ok(Object.keys(o.translations?.en ?? {}).length, o.name ?? o.id)
  // every text of the fixture's list was there to translate: the bottom holds six of the board's texts, the oven six and a
  // reason for its material only in English (its field is empty)
  const count = owners.reduce((n, o) => n + Object.keys(o.translations.en).length, 0)
  assert.equal(count, Object.values(TRANSLATED).flat().length - TRANSLATED.board.length + 13)
})

test('every fingerprint is the same with and without translations on every kind of owner', () => {
  const plain = { project: kitchen(), design: entries() }
  const both = translated(plain.project, plain.design)
  for (const f of FINGERPRINTS) assert.deepEqual(f.of(both), f.of(plain), f.name)
  // a translation confirmed, made older, or taken away moves none either
  const later = translated(both.project, both.design)
  for (const f of FINGERPRINTS) assert.deepEqual(f.of(later), f.of(plain), `${f.name}, translated twice`)
})

test('every fingerprint still moves when an original text it holds changes', () => {
  const plain = { project: kitchen(), design: entries() }
  const both = translated(plain.project, plain.design)
  for (const f of FINGERPRINTS) {
    for (const [kind, id, path] of f.holds) {
      assert.notDeepEqual(f.of(changed(plain, kind, id, path)), f.of(plain), `${f.name}: ${kind} ${id} ${path}`)
      // and with its translation beside it: the original's change moves it all the same
      assert.notDeepEqual(f.of(changed(both, kind, id, path)), f.of(both), `${f.name}: ${kind} ${id} ${path}, translated`)
    }
  }
})

test('withoutTranslations takes an owner\'s own translations, of one owner or a list, and hands back what holds none', () => {
  const b = { id: 'b', name: 'Boden', translations: { en: { name: { text: 'Bottom', of: textHash('Boden') } } } }
  assert.deepEqual(withoutTranslations(b), { id: 'b', name: 'Boden' })
  assert.deepEqual(withoutTranslations([b, { id: 'c' }]), [{ id: 'b', name: 'Boden' }, { id: 'c' }])
  const none = [{ id: 'c' }]
  assert.equal(withoutTranslations(none), none)
  assert.equal(withoutTranslations(undefined), undefined)
  assert.equal(b.translations.en.name.text, 'Bottom', 'the owner itself is not touched')
})
