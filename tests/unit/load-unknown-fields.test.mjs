// Fields this version does not know (E15): kept on every object and written back, and listed in the load
// report, so a misspelt field or a newer version's data does not pass unseen. Kept as they are, they change
// nothing, so on their own they do not make the project unsaved, and each is listed once per project.
// Invented shelf unit "Regal". The fixture holds every field of the file format, also those of the workshop output
// (thicknessAxis, a band thickness, a hinge side, lastPartNo) and of the room (spec 07, a cutout's purpose): a known
// field is never reported.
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
const { validateProject, KNOWN_FIELDS, FIELD_KINDS, MAP_KINDS } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange, isLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')

const fastener = () => ({ id: 'f1', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'pan', material: 'stainless', positions: [40, 150, 260], positionsFrom: 'max', positionsAcross: [6], fastenFrom: 'each', intoA: 1 })
// a bracket with the side of the joint it sits on (decision 0376): the field is kept only on a fastener with a body
const bracket = () => ({ id: 'f2', type: 'angle_bracket', diameter: 40, length: 40, quantity: 1, headType: 'countersunk', material: 'steel', seat: '-y' })
const full = () => ({
  // the file's format (decision 0170): this app's, so not kept in the project and not reported
  formatVersion: 2,
  id: 'p1', name: 'Regal', displayUnit: 'cm', language: 'en', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  // the language of the texts and their other language beside them, on every kind of object that holds texts (decision 0418)
  textLanguage: 'de', translations: { en: { name: { text: 'Shelf', of: '0a1b2c3d' } } },
  // a person's acceptance given in words outside the window, with the translations it holds (decision 0444)
  acceptedByWord: [{ by: 'the owner', at: '2026-01-02', wording: 'Accepted, all of it.', via: 'script', texts: { project: { en: { name: '0a1b2c3d' } } }, translations: { de: { wording: { text: 'Angenommen, alles.', of: '4e5f6a7b' } } } }],
  parameters: { H: 720 }, materialPrices: { fichte: 30 }, hardwareBridges: { 'catalogue-runner': [12.5, 13] },
  // how each material is bought, by material id: a glued sheet planed to thickness, of a batch not to be had again
  materialStock: { m1: [{ kind: 'sheet', lengthMm: 2500, widthMm: 1250, supplier: 'Holzhandel', allowanceMm: 3, lengthAllowanceMm: 10, oneOff: true }], granit: [{ kind: 'supplierCut', supplier: 'Steinmetz' }] },
  roleFinishes: { visible: { kind: 'lacquered', sealedEdges: true, note: 'seidenmatt' } },
  // a material's grade and how consumables are estimated (decisions 0154, 0155)
  materialGrades: { fichte: { strengthClass: 'C16', source: 'Händler, visuell' } },
  consumables: { glueKgPerSqm: 0.2, finishLPerSqm: 0.06, finishCoats: 3, beadMlPerM: 25, piecesPerBox: 100 },
  // what of the materials is on hand, as quantities (decision 0203)
  stockOnHand: [{ kind: 'bar', materialId: 'm1', thicknessMm: 45, widthMm: 45, qty: 3 }],
  // a note on a finding of the checks (decision 0211)
  findingNotes: [{ key: 'collision:b1:b2', state: 'accepted', kind: 'collision', severity: 'critical', reason: 'Nut wird vor Ort gefräst', basis: '0a1b2c3d', text: 'Regal 1 / Regal 2', at: '2026-01-03T00:00:00.000Z' }],
  laborHours: 2, laborRate: 40, overheadPct: 0.1,
  customMaterials: [{ id: 'm1', name: 'Platte', nameEn: 'Panel', category: 'panel', density: 700, eModul: 4000, bendingStrength: 14,
    compressiveStrength: 10, eModulAcross: 1500, bendingStrengthAcross: 8, kmod: 0.6, kdef: 0.8, defaultThickness: [18], color: '#ccbbaa', grain: true, look: 'veneer' }],
  customHardware: [{ id: 'h1', name: 'Schiene', nameEn: 'Runner', category: 'slides', drillingDiameter: 5, unitPrice: 4, manufacturer: 'X', bridgesMm: [12.5, 13],
    articleNo: 'R-450', nominalLengthMm: 450, loadCapacityKg: 30, accessories: [{ name: 'Kupplung', articleNo: 'K-1', quantity: 2, unitPrice: 1.5 }],
    // where the item's data come from and how they are known (decision 0364)
    basis: { status: 'estimated', source: 'Datenblatt Schiene' },
    drawerBox: { sideDeductionMm: 5, lengthDeductionMm: 10, heightDeductionMm: 30, bottomRaiseMm: 13, sideThicknessMm: 16, pushGapMm: 3 },
    translations: { en: { 'accessories[0].name': { text: 'Coupling', of: '93a4b5c6' } } } }],
  // a step with its own picture view (decision 0184)
  assemblySteps: [{ id: 's1', title: 'Seiten', note: 'zuerst', boardIds: ['b1'], bench: true, view: { from: { x: -1, y: 0.8, z: 1.35 }, frame: 'step' },
    translations: { en: { title: { text: 'Sides', of: '5f607182' } } } }],
  // where the order of the steps comes from (decision 0338, utils/assemblyOrderState)
  assemblyOrderState: 'suggested',
  // the room (spec 07): every field of an element, a value with a source, an open one
  room: { elements: [
    { id: 'r1', kind: 'socket', name: 'Steckdose', position: { x: { value: 100, status: 'measured', source: 'Aufmaß 1' }, y: { value: 340, status: 'photo', at: 'middle', life: 'toCheck', reason: 'Foto 2',
      history: [{ value: 330, status: 'estimated', source: 'Skizze', at: 'middle', life: 'superseded', reason: 'erste Schätzung' }] }, z: { value: 0, status: 'computed' } },
      width: { value: 80, status: 'estimated' }, height: { value: 80, status: 'assumed' }, depth: { status: 'open' },
      facing: '+z', tolerance: 2, toleranceSides: { '+z': 1 }, keepFree: { depth: { value: 60, status: 'measured' }, margin: { value: 10, status: 'estimated' } },
      keepFreeZones: [{ name: 'Kabel', depth: { value: 20, status: 'assumed' }, margin: { value: 0, status: 'assumed' }, sides: { '-y': { value: 300, status: 'assumed' } } }],
      note: 'unter Putz',
      translations: { base: 'de', en: { name: { text: 'Socket', of: '60718293' }, 'position.y.history[0].reason': { text: 'first estimate', of: '718293a4' } } } }
  ] },
  // the release for cutting (decision 0080): a time, a fingerprint, and per part, joint and data a hash
  release: { at: '2026-01-02T10:00:00.000Z', fingerprint: '0a1b2c3d4e5f60',
    parts: { b1: { label: 'Regal 1', name: 'Seite', groups: { name: '0a0a0a0a', size: '1b1b1b1b' } } },
    joints: { j1: { a: 'b2', b: 'b1', hash: '2c2c2c2c' } }, data: { materials: '3d3d3d3d', hardware: '4e4e4e4e' },
    // the translations at the release, apart from its fingerprint (decision 0428)
    texts: { project: { hash: '5f5f5f5f5f5f5f', count: 2 }, entries: { hash: '6a6a6a6a6a6a6a', count: 0 }, in: { lang: 'de', parts: { b2: 'en' } } } },
  assemblies: [
    { id: 'a1', name: 'Regal', visible: true, shortName: 'Regal', lastPartNo: 2, front: '+x', translations: { en: { shortName: { text: 'Shelf', of: '1b2c3d4e', ahead: true } } }, boards: [
      { id: 'b1', name: 'Seite', width: 18, height: 700, depth: 300, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
        materialId: 'm1', color: '#d2b48c', grainDirection: 'height', thicknessAxis: 'width', role: 'carcass', front: '+z', origin: 'stock', finish: { kind: 'oiled', faces: { min: 'raw' }, sealedEdges: true, note: 'Hartwachsöl' }, partNo: 1, writtenMark: '3b',
        edgeBanding: { e1: true, e2: false, e3: false, e4: false, thickness: 1 },
        cutouts: [{ id: 'c1', shape: 'circle', x: 50, z: 50, width: 20, depth: 20, uFrom: 'max', vFrom: 'min', purpose: 'Kabel', roomElementId: 'r1' }],
        // the machining of spec 08: a stopped groove and a chamfer
        machining: [{ id: 'g1', kind: 'groove', edge: 'e1', face: 'min', offset: 10, width: 8, depth: 6, length: 200, start: 50, startFrom: 'max' },
          { id: 'k1', kind: 'chamfer', edge: 'e2', face: 'max', size: 2 }],
        // its top sawn to a point (decision 0379): two cuts across the width that meet in a ridge
        endCuts: [{ end: 'max', across: 'width', cuts: [{ angle: 30, long: 'max' }, { angle: 20, long: 'min' }], ridge: 120 }],
        hardware: [{ hardwareId: 'h1', quantity: 2, edge: 'e3' }], loadKg: 10, weightKg: 5, weightBasis: { status: 'estimated', source: 'Datenblatt' }, deflectionLimit: 'shelf',
        // a wall fixing (decision 0091)
        wallFixings: [{ id: 'w1', kind: 'hanger', side: 'back', wallId: 'r1', quantity: 2, capacityKg: 40, heightMm: 650, note: 'Schiene' }],
        loads: [{ id: 'l1', x: 0, z: 0, kg: 5, w: 10, d: 10 }], heightFormula: 'H - 20',
        // the tolerance it takes up, and why its material differs (decisions 0153, 0152)
        compensation: { kind: 'shim', axis: 'y', minusMm: 2, plusMm: 5, note: 'Keile' }, materialReason: 'Sichtseite', carriesNothing: false, pieceOf: 'boden',
        translations: { en: { name: { text: 'Side', of: '2c3d4e5f', unread: 'script', app: true }, 'cutouts[id:c1].purpose': { of: '3d4e5f60', same: true } } } },
      { id: 'b2', name: 'Boden', width: 564, height: 18, depth: 300, position: { x: 18, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
        materialId: 'm1', color: '#d2b48c', partNo: 2, widthFormula: '564', depthFormula: '300',
        // an appliance's installation requirements (decision 0137), every field
        installation: { source: 'Anleitung S. 4', status: 'estimated', niche: { width: { min: 560, max: 570 }, height: { min: 590 }, depth: { min: 550 } },
          gaps: [{ side: '+y', mm: 5, note: 'Lüftung' }], connections: [{ name: 'Steckdose', x: 0, y: 0, z: 0, width: 100, height: 100, depth: 50 }],
          fixings: [{ side: '-x', note: 'zwei Schrauben' }] } }
    ], joints: [{ id: 'j1', type: 'screw', boardA: 'b2', boardB: 'b1', position: { x: 18, y: 9, z: 150 }, fasteners: [fastener(), bracket()], note: 'vorbohren', fastenFrom: 'a',
      translations: { en: { note: { text: 'pre-drill', of: '4e5f6071' } } } }] },
    // an object whose own texts are in English in a German project: its German beside them (Translations.base)
    { id: 'a2', name: 'Fach', parentId: 'a1', visible: true, boards: [], joints: [], translations: { base: 'en', de: { name: { text: 'Fach', of: 'a4b5c6d7' } } } }
  ],
  // the workshop's tolerances and a measured size (utils/toleranceChains)
  tolerances: { cutMm: 0.5, thicknessMm: 0.2, positionMm: 0.5 }, measured: { b1: { width: 18.2 } },
  // the workshop's settings of the sheet layout and the bar plan (decision 0265, utils/workshopSettings)
  workshopSettings: { sheetWidthMm: 2500, sheetHeightMm: 1250, sheetKerfMm: 4, allowRotation: true, sheetGrain: 'height', barStockMm: 3000, barKerfMm: 4, barTrimMm: 15 },
  // a key dimension (utils/keyDims): between the bottom's top face and … the side's top, with all its fields
  keyDimensions: [{ id: 'k1', name: 'Lichte Höhe', a: { boardId: 'b2', face: '+y' }, b: { boardId: 'b1', face: '+y' }, target: 682, minus: 0, plus: 1, limit: 'atMost',
    source: 'Datenblatt', compensatedBy: 'b2', checkStepId: 's1', mark: false, translations: { en: { name: { text: 'Clear height', of: '8293a4b5' } } } }],
  // the change list of the plan sets (utils/planSetLog): a revision with a change, the parts the last set saw
  planSets: { revisions: [{ n: 1, date: '2026-01-02T00:00:00.000Z', fingerprint: '0a1b2c3d', changes: [{ kind: 'changed', label: 'Regal 1 Seite', what: ['size'], id: 'b1', lang: 'de' }] }],
    parts: { b1: { l: 'Regal 1 Seite', s: '18×700×300', p: '0,0,0', r: '0,0,0', m: 'm1', o: '01234567' } }, jointsHash: '89abcdef', roomHash: '0123abcd', textsIn: { lang: 'de' } }
})

/** Every key in the checked project, by the kind of object it sits in. */
function keysByKind(value, kind, out = []) {
  if (Array.isArray(value)) { for (const x of value) keysByKind(x, kind, out); return out }
  if (!value || typeof value !== 'object') return out
  for (const [k, v] of Object.entries(value)) {
    out.push([kind, k])
    const child = FIELD_KINDS[kind][k]
    if (child) keysByKind(v, child, out)
    // a map by id: its keys are ids, what they hold is of the map's kind
    const each = MAP_KINDS[kind]?.[k]
    if (each && v && typeof v === 'object') for (const held of Object.values(v)) keysByKind(held, each, out)
  }
  return out
}

test('the fixture holds every known field of the file format (a new field must be added to it)', () => {
  const present = new Set(keysByKind(full(), 'project').map(([kind, k]) => `${kind}.${k}`))
  const missing = Object.entries(KNOWN_FIELDS).flatMap(([kind, fields]) => [...fields].map((k) => `${kind}.${k}`)).filter((k) => !present.has(k))
  assert.deepEqual(missing, [])
})

test('the fields of the release, key dimensions, plan sets, wall fixings and fastener places are named in words in the load report', () => {
  // German words differ from the field names, so a field without a word shows as its raw name
  const kinds = ['release', 'keyDimension', 'keyDimensionEnd', 'planSets', 'planSetRevision', 'planSetChange', 'wallFixing']
  const fields = [...kinds.flatMap((kind) => [...KNOWN_FIELDS[kind]]), 'positions', 'positionsFrom', 'positionsAcross', 'keyDimensions', 'wallFixings']
  const raw = fields.filter((k) => formatLoadChange({ kind: 'removed', where: 'Regal', field: k, before: 1 }, 'de').startsWith(`Regal: ${k} `))
  assert.deepEqual(raw.filter((k) => k !== 'id'), [])
})

test('every field the check writes is a known field (a new field must be listed in KNOWN_FIELDS)', () => {
  for (const raw of [full(), { assemblies: [{ boards: [{ width: 1, height: 1, depth: 1, position: { x: 0, y: 0, z: 0 } }] }] }]) {
    const checked = validateProject(structuredClone(raw))
    const unknown = keysByKind(checked, 'project').filter(([kind, k]) => !KNOWN_FIELDS[kind].has(k))
    assert.deepEqual(unknown, [])
  }
  // nothing to report but the standing note on the notes on findings of an earlier version (decision 0234): they are
  // a known field, kept as they are, and loading says that they no longer apply
  const report = describeLoadChanges(full(), validateProject(full()))
  assert.deepEqual(report, [{ kind: 'retired', where: 'Projekt', field: 'findingNotes', before: { accepted: 1, seen: 0 } }])
  assert.ok(!report.some(isLoadChange), 'which changes nothing')
})

test('an unknown field is kept on every object and listed, also on a fastener, a cutout and a load', () => {
  const raw = full()
  const side = raw.assemblies[0].boards[0]
  side.widhtFormula = 'B - 36'                              // misspelt
  side.cutouts[0].chamfer = 2
  side.loads[0].label = 'Bücher'
  raw.assemblies[0].joints[0].fasteners[0].pilotHole = 3
  raw.grainRule = 'strict'
  raw.materialStock.m1[0].sawnBy = 'Händler'                // in a map by material id: the id is no field, the form's are
  const checked = validateProject(structuredClone(raw))
  assert.equal(checked.materialStock.m1[0].sawnBy, 'Händler')
  const cSide = checked.assemblies[0].boards[0]
  assert.equal(cSide.widhtFormula, 'B - 36')
  assert.equal(cSide.cutouts[0].chamfer, 2)
  assert.equal(cSide.loads[0].label, 'Bücher')
  assert.equal(checked.assemblies[0].joints[0].fasteners[0].pilotHole, 3)
  assert.equal(checked.grainRule, 'strict')
  assert.equal(JSON.parse(JSON.stringify(checked)).assemblies[0].boards[0].cutouts[0].chamfer, 2)   // written back on save

  const ch = describeLoadChanges(raw, checked)
  assert.deepEqual(ch.map((c) => [c.kind, c.where, c.field]).sort(), [
    ['retired', 'Projekt', 'findingNotes'],
    ['unknown', 'Projekt', 'grainRule'],
    ['unknown', 'Projekt', 'materialStock.m1[0].sawnBy'],
    ['unknown', 'Regal', 'joints[0].fasteners[0].pilotHole'],
    ['unknown', 'Seite', 'cutouts[0].chamfer'],
    ['unknown', 'Seite', 'loads[0].label'],
    ['unknown', 'Seite', 'widhtFormula']
  ])
  assert.ok(ch.every((c) => !isLoadChange(c)), 'kept as they are: nothing changed')
  const line = formatLoadChange(ch.find((c) => c.field === 'cutouts[0].chamfer'), 'de')
  assert.equal(line, 'Seite: Ausschnitt 1, chamfer – unbekanntes Feld, bleibt unverändert erhalten (2)')
  assert.equal(formatLoadChange(ch.find((c) => c.field === 'widhtFormula'), 'en'), 'Seite: widhtFormula – unknown field, kept as it is („B - 36“)')
})

test('the store: unknown fields alone leave the project saved, and each is listed once per project', async () => {
  const mem = new Map()
  globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
  try {
    const { useProjectStore, isProjectDirty } = await import('../../src/renderer/src/store/useProjectStore.ts')
    const raw = full()
    raw.assemblies[0].boards[0].patina = 'oil'
    const first = useProjectStore.getState().loadProject(structuredClone(raw))
    // with it, once per project too: the notes on findings of an earlier version, kept and no longer applied
    assert.deepEqual(first.map((c) => [c.kind, c.field]), [['unknown', 'patina'], ['retired', 'findingNotes']])
    assert.equal(isProjectDirty(useProjectStore.getState()), false)
    // the auto-save at the next start, or the same file again: not listed again
    assert.deepEqual(useProjectStore.getState().loadProject(structuredClone(raw)), [])
    raw.assemblies[0].boards[1].patina = 'wax'
    assert.deepEqual(useProjectStore.getState().loadProject(structuredClone(raw)).map((c) => [c.where, c.field]), [['Boden', 'patina']])
  } finally {
    delete globalThis.localStorage
  }
})
