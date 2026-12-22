// The fields that came with format 2 (decision 0170, utils/fileFormat FORMAT_FIELDS). Format 1 was frozen as the fields
// of waves 1 to 4; the same wave that named the format also added fields elsewhere: a part's deflection limit
// (decision 0163), its compensation (0153) and the reason for its other material (0152), the project's material grades
// (0154) and consumable rates (0155), and a step's picture view (0184). An app of format 1 knows none of them, so a
// copy for format 1 must leave each out and name it, and the frozen list must not have taken one in.
// The fields added since are format 2 by themselves (no list to keep up), and the same holds for each: a part that
// carries nothing (0220) and a leg of a piece of several plates (0223), a finish per face (0228), a key dimension's
// limit on one side (0225), the workshop's tolerances and the measured sizes (0226), how a fastener's pieces are split
// between its two parts (0200), the room's hash of a plan set (0201) and the stock on hand (0203); and, in a stock
// form of a material (held in a map by material id), the allowances of rough stock (0202, 0205) and the mark of a
// material that cannot be bought again (0204); and the notes on findings of the checks (0211); and the workshop's
// settings of the sheet layout and the bar plan (0265); and the look a material of the project names for the realistic
// view (0371); and the ends of a part sawn at an angle (0379). Those notes are no
// longer written or applied (an accepted finding is an entry of the design module, 0233), but a file that has them
// keeps them (0234): the field stays a field this app knows, is checked and kept on loading, and a copy for format 1
// leaves it out and names it like the others. Loading says, in a line that changes nothing, that they no longer apply.
// Known answers, on an invented shelf unit "Musterregal" that sets every one of them:
//  - validated, the project keeps them all (the test is not about fields the loader drops);
//  - the copy for format 1 holds none of them and no format field, and names each with the part, the step or the
//    project it belongs to; nothing else is left out;
//  - the copy for format 2 leaves nothing out;
//  - the copy for format 1 opens here again with nothing to report;
//  - format 1's frozen list knows no field this app does not know, and none of them;
//  - every field this app knows beyond format 1 is named here: a new field is added to the list and the fixture, so
//    it is seen to be left out.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../../scripts/lib/app.mjs'

const { validateProject, KNOWN_FIELDS } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges, isLoadChange } = await app('renderer/src/utils/loadChanges.ts')
const { FORMAT_FIELDS, projectForFormat } = await app('renderer/src/utils/fileFormat.ts')
const { FORMAT_VERSION } = await app('shared/projectFile.ts')

/** What came with format 2 besides the format field itself: kind of object and field */
const NEW_IN_FORMAT_2 = [
  ['board', 'deflectionLimit'], ['board', 'compensation'], ['board', 'materialReason'],
  ['project', 'materialGrades'], ['project', 'consumables'], ['step', 'view'],
  // added after the format was named: the model's and the manufacturing output's fields
  ['board', 'carriesNothing'], ['board', 'pieceOf'], ['finish', 'faces'], ['keyDimension', 'limit'],
  ['project', 'tolerances'], ['project', 'measured'],
  ['fastener', 'intoA'], ['fastener', 'positionsAcross'], ['planSets', 'roomHash'], ['project', 'stockOnHand'],
  ['stockForm', 'allowanceMm'], ['stockForm', 'lengthAllowanceMm'], ['stockForm', 'oneOff'],
  ['project', 'findingNotes'], ['project', 'workshopSettings'],
  // the state of the assembly order (decision 0338)
  ['project', 'assemblyOrderState'],
  // the look a material names for the realistic view (decision 0371)
  ['material', 'look'],
  // a value the assistant filled in is estimated until a person confirms it (decision 0364)
  ['board', 'weightBasis'], ['installation', 'status'], ['customHardware', 'basis'],
  // the side of its joint a bracket or plate sits on (decision 0376)
  ['fastener', 'seat'],
  // the ends of a part sawn at an angle (decision 0379)
  ['board', 'endCuts'],
  // every text in German and English (decision 0418): the language of the texts, and the other language beside them on
  // every kind of object that holds texts
  ['project', 'textLanguage'], ['project', 'translations'], ['assembly', 'translations'], ['board', 'translations'], ['joint', 'translations'],
  ['step', 'translations'], ['roomElement', 'translations'], ['keyDimension', 'translations'], ['customHardware', 'translations'],
  // translations accepted on a person's word outside the window (decision 0444)
  ['project', 'acceptedByWord'],
  // a step built on the bench (decision 0457)
  ['step', 'bench'],
  // what is written on the cut piece (decision 0467)
  ['board', 'writtenMark'],
  // a release keeps the translations apart from its fingerprint, and a plan set's change its part's id (decision 0428)
  ['release', 'texts'], ['planSetChange', 'id'],
  // the language a record's labels and names are written in (E89)
  ['planSets', 'textsIn'], ['planSetChange', 'lang']
]
/** The kinds of object that came with them: no kinds of format 1 */
const NEW_KINDS = ['compensation', 'consumables', 'stepView', 'tolerances', 'stockOnHand', 'findingNote', 'workshopSettings', 'valueBasis', 'endCut', 'endCutFace',
  'translations', 'translatedText', 'wordAcceptance', 'releaseTexts', 'releaseTextsHash', 'recordedIn']

const board = (id, name, w, h, d, pos, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#d2b48c', ...extra })
/** A text's other language beside it (decision 0418): the record of a translation */
const en = (path, text) => ({ en: { [path]: { text, of: '0a1b2c3d' } } })
const musterregal = () => validateProject({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  textLanguage: 'de', translations: en('name', 'Sample shelf'),
  acceptedByWord: [{ by: 'the owner', at: '2026-01-02', wording: 'Accepted, all of it.', via: 'script', texts: { project: { en: { name: '0a1b2c3d' } } } }],
  room: { elements: [{ id: 'w', kind: 'wall', name: 'Wand hinten', facing: '+z', position: { x: { value: 0, status: 'measured' }, y: { value: 0, status: 'measured' }, z: { value: -100, status: 'measured' } },
    width: { value: 3000, status: 'measured' }, height: { value: 2500, status: 'measured' }, depth: { value: 100, status: 'assumed' }, translations: en('name', 'Back wall') }] },
  materialGrades: { fichte: { strengthClass: 'C24', source: 'visuell sortiert, Händler' } },
  consumables: { glueKgPerSqm: 0.2, piecesPerBox: 100 },
  stockOnHand: [{ kind: 'sheet', materialId: 'fichte', thicknessMm: 19, qty: 2 }],
  tolerances: { cutMm: 0.5 }, measured: { boden: { width: 561.5 } },
  workshopSettings: { sheetWidthMm: 2500, barStockMm: 3000 },
  customMaterials: [{ id: 'nuss', name: 'Nussbaum furniert', nameEn: 'Walnut veneer', category: 'panel', density: 650, eModul: 9000, bendingStrength: 30, defaultThickness: [19], color: '#6b4a32', grain: true, look: 'oakVeneer' }],
  findingNotes: [{ key: 'collision:boden:seite', state: 'seen', kind: 'collision', severity: 'critical', text: 'Regal 2 / Regal 3', at: '2026-01-03T00:00:00.000Z' }],
  customHardware: [{ id: 'auszug', name: 'Musterauszug', nameEn: 'Sample runner', category: 'slides', unitPrice: 12, basis: { status: 'estimated', source: 'Datenblatt Musterauszug' },
    translations: en('basis.source', 'Data sheet of the sample runner') }],
  // bars bought rough, a batch that cannot be bought again; and a form as format 1 knows it
  materialStock: { fichte: [{ kind: 'bar', lengthMm: 3000, supplier: 'Holzhandel', allowanceMm: 4, lengthAllowanceMm: 20, oneOff: true }, { kind: 'sheet', lengthMm: 2500, widthMm: 1250 }] },
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, translations: en('name', 'Shelf'), boards: [
    board('fuss', 'Stellfuß', 40, 100, 40, [0, 0, 0], { compensation: { kind: 'foot', axis: 'y', minusMm: 10, plusMm: 15 },
      // its top sawn at an angle (decision 0379)
      endCuts: [{ end: 'max', across: 'width', cuts: [{ angle: 10, long: 'max' }] }] }),
    board('seite', 'Seite links', 19, 720, 400, [0, 100, 0], { role: 'carcass', writtenMark: '3b', materialReason: 'Sichtseite am Ende', finish: { kind: 'oiled', faces: { min: 'raw' } },
      translations: en('name', 'Side left') }),
    board('boden', 'Fachboden', 562, 19, 400, [19, 400, 0], { deflectionLimit: 'shelf' }),
    board('blende', 'Sockelblende', 562, 100, 19, [19, 0, 381], { carriesNothing: true }),
    board('winkel', 'Winkel', 40, 4, 400, [19, 396, 0]),
    board('schenkel', 'Winkel Schenkel', 4, 40, 400, [19, 356, 0], { pieceOf: 'winkel' }),
    // an appliance whose requirements and weight the assistant filled in: estimated (decision 0364)
    board('ofen', 'Musterofen', 560, 590, 550, [700, 0, 0], { weightKg: 34, weightBasis: { status: 'estimated', source: 'Datenblatt Musterofen' },
      installation: { source: 'Datenblatt Musterofen', status: 'estimated', gaps: [{ side: '+y', mm: 5 }] } })
  ], joints: [{ id: 'j1', type: 'screw', boardA: 'boden', boardB: 'seite', position: { x: 19, y: 409, z: 200 },
    fasteners: [{ id: 'f1', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel', fastenFrom: 'each', intoA: 1, positionsAcross: [10, 10, 20, 20] }],
    note: 'vorbohren', translations: en('note', 'pre-drill') }] }],
  assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['fuss', 'seite', 'boden'], bench: true, view: { from: { x: -1, y: 0.8, z: 1.35 }, frame: 'step' }, translations: en('title', 'Carcass') }],
  assemblyOrderState: 'suggested',
  keyDimensions: [{ id: 'k1', name: 'Fuge am Boden', a: { boardId: 'boden', face: '+y' }, b: { boardId: 'seite', face: '+y' }, target: 401, minus: 1, limit: 'atLeast',
    translations: en('name', 'Gap at the shelf') }],
  planSets: { revisions: [{ n: 1, date: '2026-01-02T00:00:00.000Z', fingerprint: '0a1b2c3d', changes: [] },
    { n: 2, date: '2026-01-03T00:00:00.000Z', fingerprint: '1a2b3c4d', changes: [{ kind: 'changed', label: 'Regal 3 Fachboden', what: ['size'], id: 'boden' }] }],
  parts: {}, jointsHash: '89abcdef', roomHash: '0123abcd' },
  // a release with the translations at it (decision 0428)
  release: { at: '2026-01-04T00:00:00.000Z', fingerprint: '0a1b2c3d4e5f60', parts: {}, joints: {}, data: {}, texts: { project: { hash: '0123456789abcd', count: 6 } } }
})

test('the project keeps every field that came with format 2', () => {
  const p = musterregal()
  const [fuss, seite, boden] = p.assemblies[0].boards
  assert.deepEqual(fuss.compensation, { kind: 'foot', axis: 'y', minusMm: 10, plusMm: 15 })
  assert.deepEqual(fuss.endCuts, [{ end: 'max', across: 'width', cuts: [{ angle: 10, long: 'max' }] }])
  assert.equal(seite.materialReason, 'Sichtseite am Ende')
  assert.equal(boden.deflectionLimit, 'shelf')
  assert.deepEqual(p.materialGrades, { fichte: { strengthClass: 'C24', source: 'visuell sortiert, Händler' } })
  assert.deepEqual(p.consumables, { glueKgPerSqm: 0.2, piecesPerBox: 100 })
  assert.equal(p.assemblySteps[0].bench, true)
  assert.deepEqual(p.assemblySteps[0].view, { from: { x: -1, y: 0.8, z: 1.35 }, frame: 'step' })
  const [, , , blende, , schenkel] = p.assemblies[0].boards
  assert.equal(blende.carriesNothing, true)
  assert.equal(schenkel.pieceOf, 'winkel')
  assert.deepEqual(seite.finish, { kind: 'oiled', faces: { min: 'raw' } })
  assert.equal(p.assemblies[0].joints[0].fasteners[0].intoA, 1)
  assert.deepEqual(p.assemblies[0].joints[0].fasteners[0].positionsAcross, [10, 10, 20, 20])
  assert.equal(p.keyDimensions[0].limit, 'atLeast')
  assert.equal(p.planSets.roomHash, '0123abcd')
  assert.equal(p.planSets.revisions[1].changes[0].id, 'boden')
  assert.deepEqual(p.release.texts, { project: { hash: '0123456789abcd', count: 6 } })
  assert.deepEqual(p.stockOnHand, [{ kind: 'sheet', materialId: 'fichte', thicknessMm: 19, qty: 2 }])
  assert.deepEqual(p.tolerances, { cutMm: 0.5 })
  assert.deepEqual(p.measured, { boden: { width: 561.5 } })
  assert.deepEqual(p.workshopSettings, { sheetWidthMm: 2500, barStockMm: 3000 })
  assert.equal(p.assemblyOrderState, 'suggested')
  assert.equal(p.customMaterials[0].look, 'oakVeneer')
  const ofen = p.assemblies[0].boards[6]
  assert.deepEqual(ofen.weightBasis, { status: 'estimated', source: 'Datenblatt Musterofen' })
  assert.equal(ofen.installation.status, 'estimated')
  assert.deepEqual(p.customHardware[0].basis, { status: 'estimated', source: 'Datenblatt Musterauszug' })
  assert.deepEqual(p.findingNotes, [{ key: 'collision:boden:seite', state: 'seen', kind: 'collision', severity: 'critical', text: 'Regal 2 / Regal 3', at: '2026-01-03T00:00:00.000Z' }])
  // the language of the texts and a translation on every kind of object that holds texts (decision 0418)
  assert.equal(p.textLanguage, 'de')
  assert.deepEqual(p.acceptedByWord, [{ by: 'the owner', at: '2026-01-02', wording: 'Accepted, all of it.', via: 'script', texts: { project: { en: { name: '0a1b2c3d' } } } }])
  for (const [owner, text] of [[p, 'Sample shelf'], [p.assemblies[0], 'Shelf'], [seite, 'Side left'], [p.room.elements[0], 'Back wall'], [p.keyDimensions[0], 'Gap at the shelf']]) {
    assert.equal(owner.translations.en.name.text, text)
  }
  assert.equal(p.assemblies[0].joints[0].translations.en.note.text, 'pre-drill')
  assert.equal(p.assemblySteps[0].translations.en.title.text, 'Carcass')
  assert.equal(p.customHardware[0].translations.en['basis.source'].text, 'Data sheet of the sample runner')
  // kept, and said: a file of this format that holds the notes reports them as kept and no longer applied (0234)
  const own = JSON.parse(projectForFormat(p, FORMAT_VERSION).content)
  const said = describeLoadChanges(own, validateProject(structuredClone(own)))
  assert.deepEqual(said, [{ kind: 'retired', where: 'Projekt', field: 'findingNotes', before: { accepted: 0, seen: 1 } }])
  assert.ok(!said.some(isLoadChange))
  assert.deepEqual(p.materialStock.fichte[0], { kind: 'bar', lengthMm: 3000, allowanceMm: 4, lengthAllowanceMm: 20, supplier: 'Holzhandel', oneOff: true })
  for (const [kind, field] of NEW_IN_FORMAT_2) assert.ok(KNOWN_FIELDS[kind].has(field), `${kind}.${field} is a field this app knows`)
})

test('a copy for format 1 leaves each of them out and names it, and nothing else', () => {
  const out = projectForFormat(musterregal(), 1)
  const file = JSON.parse(out.content)
  assert.equal('formatVersion' in file, false)
  assert.equal('materialGrades' in file, false)
  assert.equal('consumables' in file, false)
  const [fuss, seite, boden] = file.assemblies[0].boards
  assert.equal('compensation' in fuss, false)
  assert.equal('endCuts' in fuss, false)
  assert.equal('materialReason' in seite, false)
  assert.equal('deflectionLimit' in boden, false)
  assert.equal('view' in file.assemblySteps[0], false)
  assert.equal('bench' in file.assemblySteps[0], false)
  for (const field of ['stockOnHand', 'tolerances', 'measured', 'findingNotes', 'workshopSettings', 'assemblyOrderState']) assert.equal(field in file, false, field)
  assert.equal('carriesNothing' in file.assemblies[0].boards[3], false)
  assert.equal('pieceOf' in file.assemblies[0].boards[5], false)
  assert.deepEqual(seite.finish, { kind: 'oiled' }, 'the finish stays, without its faces')
  assert.equal('intoA' in file.assemblies[0].joints[0].fasteners[0], false)
  assert.equal('positionsAcross' in file.assemblies[0].joints[0].fasteners[0], false)
  assert.equal('limit' in file.keyDimensions[0], false)
  assert.equal('roomHash' in file.planSets, false)
  assert.equal('id' in file.planSets.revisions[1].changes[0], false)
  assert.equal(file.planSets.revisions[1].changes[0].label, 'Regal 3 Fachboden')
  assert.equal('texts' in file.release, false)
  assert.equal(file.release.fingerprint, '0a1b2c3d4e5f60')
  assert.equal('look' in file.customMaterials[0], false)
  // an older app does not know "estimated": the values stay, their marks are left out and named
  assert.deepEqual(file.assemblies[0].boards[6].installation, { source: 'Datenblatt Musterofen', gaps: [{ side: '+y', mm: 5 }] })
  assert.equal(file.assemblies[0].boards[6].weightKg, 34)
  assert.equal('weightBasis' in file.assemblies[0].boards[6], false)
  assert.equal('basis' in file.customHardware[0], false)
  assert.equal(file.customMaterials[0].color, '#6b4a32', 'the material stays, without its look')
  // the texts stay in their fields; the language of the texts and every translation are left out (decision 0418)
  assert.equal('textLanguage' in file, false)
  assert.equal(JSON.stringify(file).includes('"translations"'), false)
  assert.equal(seite.name, 'Seite links')
  // a stock form stays with what format 1 knows of it: bought at the finished section there, and said
  assert.deepEqual(file.materialStock, { fichte: [{ kind: 'bar', lengthMm: 3000, supplier: 'Holzhandel' }, { kind: 'sheet', lengthMm: 2500, widthMm: 1250 }] })
  // each named once, with where it belongs
  assert.deepEqual(out.leftOut.map((f) => [f.where, f.path]).sort((a, b) => a[1].localeCompare(b[1])), [
    ['Projekt', 'acceptedByWord'],
    ['Stellfuß', 'assemblies[0].boards[0].compensation'],
    ['Stellfuß', 'assemblies[0].boards[0].endCuts'],
    ['Seite links', 'assemblies[0].boards[1].finish.faces'],
    ['Seite links', 'assemblies[0].boards[1].materialReason'],
    ['Seite links', 'assemblies[0].boards[1].translations'],
    ['Seite links', 'assemblies[0].boards[1].writtenMark'],
    ['Fachboden', 'assemblies[0].boards[2].deflectionLimit'],
    ['Sockelblende', 'assemblies[0].boards[3].carriesNothing'],
    ['Winkel Schenkel', 'assemblies[0].boards[5].pieceOf'],
    ['Musterofen', 'assemblies[0].boards[6].installation.status'],
    ['Musterofen', 'assemblies[0].boards[6].weightBasis'],
    ['Regal', 'assemblies[0].joints[0].fasteners[0].intoA'],
    ['Regal', 'assemblies[0].joints[0].fasteners[0].positionsAcross'],
    ['Regal', 'assemblies[0].joints[0].translations'],
    ['Regal', 'assemblies[0].translations'],
    ['Projekt', 'assemblyOrderState'],
    ['Projekt', 'assemblySteps[0].bench'],
    ['Projekt', 'assemblySteps[0].translations'],
    ['Projekt', 'assemblySteps[0].view'],
    ['Projekt', 'consumables'],
    ['Musterauszug', 'customHardware[0].basis'],
    ['Musterauszug', 'customHardware[0].translations'],
    ['Nussbaum furniert', 'customMaterials[0].look'],
    ['Projekt', 'findingNotes'],
    ['Fuge am Boden', 'keyDimensions[0].limit'],
    ['Fuge am Boden', 'keyDimensions[0].translations'],
    ['Projekt', 'materialGrades'],
    ['Projekt', 'materialStock.fichte[0].allowanceMm'],
    ['Projekt', 'materialStock.fichte[0].lengthAllowanceMm'],
    ['Projekt', 'materialStock.fichte[0].oneOff'],
    ['Projekt', 'measured'],
    ['Projekt', 'planSets.revisions[1].changes[0].id'],
    ['Projekt', 'planSets.roomHash'],
    ['Projekt', 'release.texts'],
    ['Wand hinten', 'room.elements[0].translations'],
    ['Projekt', 'stockOnHand'],
    ['Projekt', 'textLanguage'],
    ['Projekt', 'tolerances'],
    ['Projekt', 'translations'],
    ['Projekt', 'workshopSettings']
  ])
  assert.deepEqual(out.kept, [])
  // what format 1 knows stays: the parts, their role, the step with its parts
  assert.equal(seite.role, 'carcass')
  assert.deepEqual(file.assemblySteps[0].boardIds, ['fuss', 'seite', 'boden'])
  assert.equal(file.assemblies[0].joints[0].fasteners[0].fastenFrom, 'each')
  assert.equal(file.planSets.jointsHash, '89abcdef')
  assert.equal(file.keyDimensions[0].target, 401)
  // the values left out are handed back, so the caller can say what is lost
  assert.equal(out.leftOut.find((f) => f.field === 'deflectionLimit').value, 'shelf')
})

test('a copy for this app\'s own format leaves nothing out; the copy for format 1 opens here with nothing to report', () => {
  const p = musterregal()
  const own = projectForFormat(p, FORMAT_VERSION)
  assert.deepEqual(own.leftOut, [])
  assert.equal(JSON.parse(own.content).assemblies[0].boards[2].deflectionLimit, 'shelf')
  assert.equal(JSON.parse(own.content).materialStock.fichte[0].allowanceMm, 4)
  const back = JSON.parse(projectForFormat(p, 1).content)
  const loaded = validateProject(structuredClone(back))
  assert.deepEqual(describeLoadChanges(back, loaded), [])
  assert.equal(loaded.assemblies[0].boards[2].deflectionLimit, undefined, 'the older app\'s file has the general limit again')
})

test('format 1\'s frozen list holds none of them, and no field this app does not know', () => {
  for (const [kind, field] of NEW_IN_FORMAT_2) {
    assert.ok(!(FORMAT_FIELDS[1][kind] ?? []).includes(field), `${kind}.${field} came with format 2: not in format 1's list`)
  }
  // the kinds of object that came with them are no kinds of format 1
  for (const kind of NEW_KINDS) {
    assert.ok(KNOWN_FIELDS[kind], `${kind} is a kind of object this app knows`)
    assert.equal(FORMAT_FIELDS[1][kind], undefined, `${kind} is no kind of format 1`)
  }
  // a frozen list is never ahead of the app: every field of format 1 is still known (none renamed away unseen)
  for (const [kind, fields] of Object.entries(FORMAT_FIELDS[1])) {
    assert.ok(KNOWN_FIELDS[kind], `kind ${kind}`)
    for (const f of fields) assert.ok(KNOWN_FIELDS[kind].has(f), `${kind}.${f}`)
  }
  // what the app knows beyond format 1 holds the format field and each of them (a field added later is format 2 by
  // itself, decision 0170: no list to keep up)
  const added = Object.entries(KNOWN_FIELDS).filter(([kind]) => FORMAT_FIELDS[1][kind])
    .flatMap(([kind, fields]) => [...fields].filter((f) => !FORMAT_FIELDS[1][kind].includes(f)).map((f) => `${kind}.${f}`))
  for (const name of ['project.formatVersion', ...NEW_IN_FORMAT_2.map(([k, f]) => `${k}.${f}`)]) assert.ok(added.includes(name), name)
  // and nothing beyond them: a field added to the app is named in this test, with a value in the fixture
  assert.deepEqual(added.filter((name) => name !== 'project.formatVersion').sort(), NEW_IN_FORMAT_2.map(([k, f]) => `${k}.${f}`).sort())
  assert.deepEqual(Object.keys(KNOWN_FIELDS).filter((kind) => !FORMAT_FIELDS[1][kind]).sort(), [...NEW_KINDS].sort())
})
