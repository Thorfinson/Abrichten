// A value the assistant fills into the model is estimated until a person confirms it (spec 11 part 5, acceptance
// criterion 10; decision 0364), in the one key for how a value is known (decision 0218). Known answers, on an invented
// kitchen unit "Musterküche" — two sides and an oven between them:
//  - the mark sits with the value: `installation.status`, `weightBasis` beside `weightKg`, `basis` on a hardware item
//    of the project's own; a file keeps them, drops what is no mark, and a file without them is as before;
//  - the store marks (markEstimated) and a person confirms (confirmEstimated): the mark goes, the source line stays;
//    neither a script nor the assistant confirms — refused in one sentence;
//  - after a run of the assistant every such value it made or changed is marked, also one whose mark it took off; a
//    copy keeps what its original has;
//  - the checks that use an estimated value say so: the installation check, and the list of findings for the
//    requirements, a weight and a hardware item whose gap the statics reads.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator, WORDS } from '../../scripts/lib/app.mjs'

const { useProjectStore, scratchProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { useUIStore } = await app('renderer/src/store/useUIStore.ts')
const { setDesignLockSource } = await app('renderer/src/store/designLock.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await app('renderer/src/utils/loadChanges.ts')
const { projectFileContent } = await app('shared/projectFile.ts')
const { assistantMarks, cleanValueBasis, estimatedValues, withConfirmed, withEstimated } = await app('renderer/src/utils/estimatedValues.ts')
const { cleanInstallation, installationChecks } = await app('renderer/src/utils/installation.ts')
const { installationEstimatedText } = await app('renderer/src/utils/installationText.ts')
const { collectFindings } = await app('renderer/src/utils/findings.ts')
const { knownKind } = await app('renderer/src/utils/stateColors.ts')
const { ActionRefusal, PROJECT_ACTIONS, estimatedAfterRun, personOnly, runActions } = await app('renderer/src/store/projectActions.ts')

const de = await translator('de')
const SHEET = '„Musterofen – Einbau“ · https://hersteller.example/musterofen/einbau · gelesen am 2026-11-30'
const board = (id, name, w, h, d, x, y, z, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#d2b48c', ...extra })
const REQUIREMENTS = { niche: { width: { min: 560, max: 568 } }, gaps: [{ side: '+y', mm: 5 }] }
const musterkueche = (ofen = {}, more = {}) => ({
  id: 'mk', name: 'Musterküche', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'k', name: 'Hochschrank', visible: true, joints: [], boards: [
    board('links', 'Seite links', 18, 2000, 560, 0, 0, 0), board('rechts', 'Seite rechts', 18, 2000, 560, 582, 0, 0),
    board('ofen', 'Musterofen', 560, 590, 550, 20, 800, 0, { role: 'appliance', ...ofen })
  ] }],
  ...more
})
const store = () => useProjectStore.getState()
const ofen = (p = store().project) => p.assemblies[0].boards.find((b) => b.id === 'ofen')
const past = () => useProjectStore.temporal.getState().pastStates.length
const findings = (p) => collectFindings(p, { t: de, lang: 'de', unit: 'mm', part: (id) => p.assemblies.flatMap((a) => a.boards).find((b) => b.id === id)?.name ?? id }, { statics: null })

beforeEach(() => {
  setDesignLockSource(() => useUIStore.getState().workspace)
  useUIStore.getState().setWorkspace('design')
})

test('"estimated" is the key\'s word; a file keeps the marks, drops what is none, and a file without them is as before', () => {
  assert.equal(knownKind('estimated'), 'estimated')
  assert.deepEqual(cleanValueBasis({ status: 'estimated', source: '  Datenblatt\n Seite 3 ' }), { status: 'estimated', source: 'Datenblatt  Seite 3' })
  assert.deepEqual(cleanValueBasis({ status: 'known', source: 'Waage' }), { source: 'Waage' }, 'a status the key does not hold is not kept: no status reads as known')
  assert.equal(cleanValueBasis({ status: 'sicher' }), undefined)
  assert.equal(cleanValueBasis('estimated'), undefined)
  assert.deepEqual(cleanInstallation({ ...REQUIREMENTS, source: 'Blatt', status: 'estimated' }), { source: 'Blatt', status: 'estimated', ...REQUIREMENTS })
  assert.equal(cleanInstallation({ ...REQUIREMENTS, status: 'measured' }).status, undefined)
  assert.deepEqual(cleanInstallation({ source: 'Blatt', status: 'estimated' }), { source: 'Blatt' }, 'estimated says how requirements are known: without one it says nothing')

  const raw = musterkueche({ weightKg: 34, weightBasis: { status: 'estimated', source: SHEET }, installation: { source: SHEET, status: 'estimated', ...REQUIREMENTS } },
    { customHardware: [{ id: 'auszug', name: 'Musterauszug', nameEn: 'Sample runner', category: 'slides', unitPrice: 12, basis: { status: 'estimated', source: SHEET } }] })
  const p = validateProject(structuredClone(raw))
  assert.deepEqual(ofen(p).weightBasis, { status: 'estimated', source: SHEET })
  assert.equal(ofen(p).installation.status, 'estimated')
  assert.deepEqual(p.customHardware[0].basis, { status: 'estimated', source: SHEET })
  assert.deepEqual(describeLoadChanges(raw, p), [], 'nothing to report: every field is known and kept')
  // a mark without its value is none
  assert.equal('weightBasis' in JSON.parse(JSON.stringify(validateProject(musterkueche({ weightBasis: { status: 'estimated' } })).assemblies[0].boards[2])), false)

  // old files (criterion 15): a project without any of this is the same bytes after the file check, and no mark appears
  const old = musterkueche({ weightKg: 34, installation: { source: 'Anleitung S. 4', ...REQUIREMENTS } }, { customHardware: [{ id: 'auszug', name: 'Musterauszug', nameEn: 'Sample runner', category: 'slides', unitPrice: 12 }] })
  const loaded = validateProject(structuredClone(old))
  assert.deepEqual(describeLoadChanges(old, loaded), [])
  assert.equal(projectFileContent(loaded), projectFileContent(validateProject(JSON.parse(projectFileContent(loaded)))))
  assert.doesNotMatch(projectFileContent(loaded), /"status"|weightBasis|"basis"/)
  assert.deepEqual(estimatedValues(loaded), [])
  assert.deepEqual(installationChecks(loaded).map((c) => c.estimated ?? false), [false])
})

test('the store marks a value and a person confirms it: the mark goes, the source stays, each one undo step', () => {
  store().loadProject(musterkueche({ weightKg: 34, installation: { source: 'Anleitung S. 4', ...REQUIREMENTS } }, { customHardware: [{ id: 'auszug', name: 'Musterauszug', nameEn: 'Sample runner', category: 'slides', unitPrice: 12 }] }))
  assert.deepEqual(estimatedValues(store().project), [])
  const steps = past()
  store().markEstimated([{ kind: 'installation', id: 'ofen', source: SHEET }, { kind: 'weight', id: 'ofen', source: SHEET }, { kind: 'hardware', id: 'auszug' },
    // a value that is not there is passed over, and what is no mark too
    { kind: 'weight', id: 'links' }, { kind: 'installation', id: 'rechts' }, { kind: 'hardware', id: 'nicht-da' }, { kind: 'farbe', id: 'ofen' }, 'ofen'])
  assert.equal(past(), steps + 1)
  assert.deepEqual(estimatedValues(store().project), [
    { kind: 'installation', id: 'ofen', counts: true, source: SHEET }, { kind: 'weight', id: 'ofen', counts: true, source: SHEET }, { kind: 'hardware', id: 'auszug', counts: false }
  ])
  assert.equal(ofen().installation.source, SHEET, 'the source given is the value\'s source line')
  assert.equal(store().project.assemblies[0].boards[0].weightBasis, undefined)
  // the same marks again change nothing
  const marked = store().project
  store().markEstimated([{ kind: 'weight', id: 'ofen', source: SHEET }])
  assert.equal(store().project, marked)

  store().confirmEstimated('installation', 'ofen')
  assert.equal(past(), steps + 2)
  assert.deepEqual(ofen().installation, { source: SHEET, ...REQUIREMENTS }, 'confirmed: known, and where it is from stays said')
  store().confirmEstimated('weight', 'ofen')
  assert.deepEqual(ofen().weightBasis, { source: SHEET })
  assert.equal(ofen().weightKg, 34)
  store().confirmEstimated('hardware', 'auszug')
  assert.equal('basis' in store().project.customHardware[0], false, 'a basis that says nothing more is not kept')
  assert.deepEqual(estimatedValues(store().project), [])
  // confirming what is not marked changes nothing
  const known = store().project
  store().confirmEstimated('weight', 'ofen')
  assert.equal(store().project, known)

  // where the design is read only, neither is done (the store's one rule)
  store().markEstimated([{ kind: 'weight', id: 'ofen' }])
  useUIStore.getState().setWorkspace('assembly')
  const locked = store().project
  store().confirmEstimated('weight', 'ofen')
  assert.equal(store().project, locked)
})

test('neither a script nor the assistant confirms a value; both may mark one', () => {
  assert.deepEqual(PROJECT_ACTIONS.confirmEstimated, [['installation', 'weight', 'hardware'], 'id'])
  for (const door of ['script', 'assistant']) {
    assert.equal(personOnly('confirmEstimated', ['weight', 'ofen'], de, door), WORDS.de.door.confirmValueByPerson)
    assert.equal(personOnly('markEstimated', [[{ kind: 'weight', id: 'ofen' }]], de, door), null)
    const scratch = scratchProjectStore(validateProject(musterkueche({ weightKg: 34, weightBasis: { status: 'estimated' } })))
    assert.throws(() => runActions(scratch, [{ action: 'confirmEstimated', args: ['weight', 'ofen'] }], { t: de, lang: 'de', door }),
      (err) => err instanceof ActionRefusal && err.message === WORDS.de.door.confirmValueByPerson)
    assert.equal(estimatedValues(scratch.getState().project).length, 1, 'nothing was confirmed')
  }
  assert.match(WORDS.en.door.confirmValueByPerson, /Only a person confirms an estimated value/)
})

test('after a run of the assistant every such value it made or changed is marked; a copy keeps what its original has', () => {
  const before = validateProject(musterkueche({ weightKg: 34, installation: { source: 'Anleitung S. 4', ...REQUIREMENTS } },
    { customHardware: [{ id: 'auszug', name: 'Musterauszug', nameEn: 'Sample runner', category: 'slides', unitPrice: 12 }] }))
  assert.deepEqual(assistantMarks(before, before), [], 'what a person entered and nobody touched stays known')
  const change = (edit) => { const p = structuredClone(before); edit(p); return assistantMarks(before, p) }
  // changed requirements, a changed weight, a changed item
  assert.deepEqual(change((p) => { ofen(p).installation.gaps[0].mm = 10 }), [{ kind: 'installation', id: 'ofen' }])
  assert.deepEqual(change((p) => { ofen(p).weightKg = 36 }), [{ kind: 'weight', id: 'ofen' }])
  assert.deepEqual(change((p) => { p.customHardware[0].unitPrice = 14 }), [{ kind: 'hardware', id: 'auszug' }])
  // new values: on a part that had none, on a new part, a new item
  assert.deepEqual(change((p) => { p.assemblies[0].boards[0].weightKg = 9 }), [{ kind: 'weight', id: 'links' }])
  assert.deepEqual(change((p) => { p.assemblies[0].boards.push(board('herd', 'Musterherd', 560, 50, 500, 20, 700, 0, { weightKg: 12, installation: { gaps: [{ side: '-y', mm: 20 }] } })) }),
    [{ kind: 'installation', id: 'herd' }, { kind: 'weight', id: 'herd' }])
  assert.deepEqual(change((p) => { p.customHardware.push({ id: 'griff', name: 'Mustergriff', nameEn: 'Sample handle', category: 'handles', unitPrice: 3 }) }), [{ kind: 'hardware', id: 'griff' }])
  // a copy of a part whose values a person entered is no new value
  assert.deepEqual(change((p) => { p.assemblies[0].boards.push({ ...structuredClone(ofen(p)), id: 'ofen-2', position: { x: 20, y: 1400, z: 0 } }) }), [])
  // a value already marked is left alone; one whose mark was taken off is marked again
  const marked = withEstimated(before, [{ kind: 'weight', id: 'ofen', source: SHEET }, { kind: 'installation', id: 'ofen' }, { kind: 'hardware', id: 'auszug' }])
  assert.deepEqual(assistantMarks(before, marked), [])
  assert.deepEqual(assistantMarks(marked, before), [{ kind: 'installation', id: 'ofen' }, { kind: 'weight', id: 'ofen' }, { kind: 'hardware', id: 'auszug' }],
    'taking a mark off is confirming: the assistant cannot')
  assert.deepEqual(assistantMarks(marked, withConfirmed(marked, 'weight', 'ofen')), [{ kind: 'weight', id: 'ofen' }])
  // a value taken away needs no mark
  assert.deepEqual(change((p) => { delete ofen(p).installation; delete ofen(p).weightKg; p.customHardware = [] }), [])

  // the door's rule after a run: marked through the store, and said
  const scratch = scratchProjectStore(before)
  runActions(scratch, [{ action: 'updateBoard', args: ['k', 'ofen', { weightKg: 36 }] }], { t: de, lang: 'de', door: 'assistant' })
  const said = estimatedAfterRun(scratch, before, de)
  assert.deepEqual(said.marks, [{ kind: 'weight', id: 'ofen' }])
  assert.deepEqual(ofen(scratch.getState().project).weightBasis, { status: 'estimated' })
  assert.equal(estimatedAfterRun(scratch, before, de), null, 'nothing left to mark')
})

test('the checks that use an estimated value say so, and no longer once a person confirmed it', () => {
  const p = validateProject(musterkueche(
    { weightKg: 34, weightBasis: { status: 'estimated', source: SHEET }, installation: { source: SHEET, status: 'estimated', ...REQUIREMENTS }, hardware: [{ hardwareId: 'auszug', quantity: 2 }] },
    { customHardware: [{ id: 'auszug', name: 'Musterauszug', nameEn: 'Sample runner', category: 'slides', unitPrice: 12, bridgesMm: [12.5, 13], basis: { status: 'estimated', source: SHEET } }] }))
  // the installation check carries it, and says it in the words the card and the assistant's reading use
  const [check] = installationChecks(p)
  assert.equal(check.estimated, true)
  assert.equal(installationEstimatedText(check, de), `Die Einbauvorgaben sind geschätzt: vom Assistenten übernommen (${SHEET}) und von keiner Person bestätigt. Die Prüfung rechnet mit ihnen; „erfüllt“ heißt erfüllt gegen diese Werte.`)
  assert.equal(installationEstimatedText({ estimated: true }, de), WORDS.de.install.estimatedNoSource)
  assert.equal(installationEstimatedText({ source: SHEET }, de), null)
  // the list of findings: a warning each, unsure, in the check that reads the value
  const order = ['statics:weightEstimated:ofen', 'statics:hardwareEstimated:auszug', 'installation:estimated:ofen']
  const said = findings(p).findings.filter((f) => /[eE]stimated/.test(f.key)).sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
  assert.deepEqual(said.map((f) => [f.key, f.kind, f.severity, f.certainty, f.partIds]), [
    ['statics:weightEstimated:ofen', 'statics', 'warning', 'unsure', ['ofen']],
    ['statics:hardwareEstimated:auszug', 'statics', 'warning', 'unsure', ['ofen']],
    ['installation:estimated:ofen', 'installation', 'warning', 'unsure', ['ofen']]
  ])
  assert.equal(said[0].text, `Musterofen: Das Gewicht (34 kg) ist geschätzt: vom Assistenten übernommen und von keiner Person bestätigt. Die Statik rechnet damit. Quelle: ${SHEET}`)
  assert.match(said[1].text, /^Beschlag „Musterauszug“ ist geschätzt: .* Die Statik rechnet mit dem Spalt, den er überbrückt\. Quelle: /)
  assert.match(said[2].text, /^Musterofen: Die Einbauvorgaben sind geschätzt: /)
  // an item whose data no check reads, and a value of an assembly that does not count, are not findings
  const idle = structuredClone(p)
  delete idle.customHardware[0].bridgesMm
  idle.assemblies[0].visible = false
  assert.deepEqual(findings(idle).findings.filter((f) => /[eE]stimated/.test(f.key)), [])
  assert.deepEqual(estimatedValues(idle).map((v) => [v.kind, v.counts]), [['installation', false], ['weight', false], ['hardware', false]], 'they stay marked all the same')
  // confirmed by a person: known, and nothing is said any more
  const confirmed = ['installation', 'weight'].reduce((q, kind) => withConfirmed(q, kind, 'ofen'), withConfirmed(p, 'hardware', 'auszug'))
  assert.deepEqual(findings(confirmed).findings.filter((f) => /[eE]stimated/.test(f.key)), [])
  assert.equal(installationChecks(confirmed)[0].estimated, undefined)
  assert.equal(installationChecks(confirmed)[0].source, SHEET)
})

test('the words exist in both languages', () => {
  for (const lang of ['de', 'en']) {
    const w = WORDS[lang]
    for (const key of ['confirm', 'confirmTitle', 'weight', 'weightNoSource', 'hardware', 'hardwareNoSource']) assert.equal(typeof w.estimated[key], 'string', `${lang} estimated.${key}`)
    for (const key of ['estimated', 'estimatedNoSource']) assert.equal(typeof w.install[key], 'string', `${lang} install.${key}`)
    for (const key of ['weightEstimated', 'hardwareEstimated', 'estimatedFrom', 'estimatedNoSource']) assert.equal(typeof w.findings.text[key], 'string', `${lang} findings.text.${key}`)
    for (const key of ['confirmValueByPerson', 'markedEstimated_one', 'markedEstimated_other']) assert.equal(typeof w.door[key], 'string', `${lang} door.${key}`)
  }
})
