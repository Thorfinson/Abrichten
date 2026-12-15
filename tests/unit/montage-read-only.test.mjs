// Guards the rule "the assembly workspace (Montage) reads the design and writes only the
// assembly plan" (store/designLock.ts), from three sides:
//  1. the project store: every action that is not about the plan or the file is refused
//     in the assembly workspace — and does change the design in the design workspace, so
//     the check is not empty. A new store action without an entry here fails the test;
//  2. undo and redo (services/history.ts): in the assembly workspace they take back plan
//     changes only; in the manufacturing workspace plan changes and the workshop settings
//     (decision 0320), which the store takes there too and the screen does not grey;
//  3. the screen: every function or component that calls a design-changing action reads
//     the lock (useDesignLocked / isDesignLocked) or says why it need not
//     (`design-lock-ok: <reason>`); no one but services/history.ts calls undo/redo, and a
//     direct write past the store's `set` says why it is safe.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')
const { designChanged, refusesChange, isDesignLocked, setDesignLockedNotice, readOnlyHintText } = await import('../../src/renderer/src/store/designLock.ts')
const { undo, redo } = await import('../../src/renderer/src/services/history.ts')
const { materials } = await import('../../src/renderer/src/data/materials.ts')
const { textHash } = await import('../../src/renderer/src/utils/texts.ts')
const { hardwareItems } = await import('../../src/renderer/src/data/hardware.ts')

const store = () => useProjectStore.getState()
const ui = () => useUIStore.getState()
const told = []
setDesignLockedNotice((kind) => told.push(kind))

const board = (id, extra = {}) => ({ id, name: id, width: 600, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 }, ...extra })
const newBoard = { name: 'Neu', width: 300, height: 300, depth: 18, position: { x: 0, y: 0, z: 0 } }
const { id: _id, ...materialData } = materials[0]
const v = (value) => ({ value, status: 'measured' })
/** A room element (spec 07): reference geometry, part of the design */
const wallElement = (id) => ({ id, kind: 'wall', name: id, position: { x: v(0), y: v(0), z: v(-100) }, width: v(3000), height: v(2500), depth: v(100), facing: '+z' })

/** A key dimension (utils/keyDims): an annotation of the design */
const keyDim = (id) => ({ id, name: id, a: { boardId: 'a1', face: '+y' }, b: { boardId: 'b1', face: '-y' }, target: 100, minus: 0, plus: 1 })

function fixture() {
  ui().setWorkspace('design')
  store().loadProject({
    // texts in two languages (spec 13): two parts that say their own language and hold an English name, one read; a
    // name of its own (the loader's word would stand in both languages, and the language of the texts hang on it)
    name: 'Probe', textLanguage: 'de',
    parameters: { H: 720 },
    customMaterials: [{ ...materials[0], id: 'cm1', name: 'Eigen' }],
    // an item the assistant filled in: estimated until a person confirms it (decision 0364)
    customHardware: [{ id: 'h1', name: 'Griff', nameEn: 'Handle', category: 'handle', unitPrice: 3, basis: { status: 'estimated' } }],
    assemblies: [
      { id: 'A', name: 'Korpus', boards: [board('a1', { heightFormula: 'H', partNo: 5, translations: { base: 'de', en: { name: { text: 'A one', of: textHash('a1'), unread: 'script' } } } }), board('a2', { partNo: 7, cutouts: [{ id: 'c1', x: 100, z: 100, width: 50, depth: 50 }] })],
        joints: [{ id: 'j1', type: 'butt', boardA: 'a1', boardB: 'a2', position: { x: 0, y: 0, z: 0 }, fasteners: [] }] },
      // p1: a post through a1's thickness (a notch around it, decision 0151)
      { id: 'B', name: 'Sockel', boards: [board('b1', { translations: { base: 'de', en: { name: { text: 'B one', of: textHash('b1') } } } }), board('p1', { width: 40, height: 40, depth: 100, position: { x: 100, y: 100, z: -40 } })], joints: [] }
    ],
    assemblySteps: [{ id: 's1', title: 'Eins', boardIds: ['a1'] }, { id: 's2', title: 'Zwei', boardIds: ['b1'] }],
    room: { elements: [wallElement('r0')] },
    keyDimensions: [keyDim('k0')],
    // a note on a finding as an earlier version kept it in the file (decisions 0211, 0234)
    findingNotes: [{ key: 'collision:a1:b1', state: 'accepted', kind: 'collision', severity: 'critical', reason: 'Nut wird vor Ort gefräst' }]
  })
  told.length = 0
}
beforeEach(fixture)

/** Every action that changes the design, with arguments that do change it. */
const DESIGN_ACTIONS = {
  addAssembly: ['Neu'],
  removeAssembly: ['B'],
  renameAssembly: ['A', 'Anders'],
  setAssemblyShortName: ['A', 'Kor'],
  renumberParts: [],
  moveAssembly: ['B', 'A', 'inside'],
  toggleAssemblyVisibility: ['A'],
  addBoard: ['A', newBoard],
  updateBoard: ['A', 'a1', { width: 500 }],
  removeBoard: ['A', 'a2'],
  duplicateBoard: ['A', 'a1'],
  removeBoards: ['A', ['a1', 'a2']],
  duplicateBoards: ['A', ['a1', 'a2']],
  nudgeBoards: ['A', ['a1'], { x: 10, y: 0, z: 0 }],
  setBoardsRole: ['A', ['a1'], 'carcass'],
  moveBoardToAssembly: ['A', 'a2', 'B'],
  moveBoardsToAssembly: ['A', ['a2'], 'B'],
  addJoint: ['A', { type: 'screw', boardA: 'a1', boardB: 'b1', position: { x: 0, y: 0, z: 0 }, fasteners: [] }],
  updateJoint: ['A', 'j1', { type: 'glued' }],
  removeJoint: ['A', 'j1'],
  addBoardsBatch: ['A', [newBoard]],
  addAssemblyWithBoards: ['Import', [newBoard]],
  setParameter: ['H', 700],
  removeParameter: ['H'],
  renameParameter: ['H', 'HH'],
  setMaterialPrice: [materials[0].id, 12.5],
  addCustomMaterial: [{ ...materialData, name: 'Neu' }],
  removeCustomMaterial: ['cm1'],
  updateCustomMaterial: ['cm1', { name: 'Anders' }],
  addCustomHardware: [{ name: 'Knopf', nameEn: 'Knob', category: 'handle', unitPrice: 1 }],
  removeCustomHardware: ['h1'],
  updateCustomHardware: ['h1', { bridgesMm: [12.5, 13] }],
  setHardwareBridges: [hardwareItems[0].id, [1, 3]],
  setLaborDetails: [5, 40, 0.1],
  addHardwareToBoard: ['A', 'a1', hardwareItems[0].id, 1],
  setRoom: [{ elements: [wallElement('r1')] }],
  setRoomElement: [wallElement('r2')],
  removeRoomElement: ['r0'],
  // the release for cutting is a statement about the design (decision 0080)
  setReleased: [true],
  setKeyDimension: [keyDim('k1')],
  removeKeyDimension: ['k0'],
  // modelling (decisions 0131–0137): the front of an assembly's parts
  setAssemblyFront: ['A', '+x'],
  setMaterialStock: [materials[0].id, [{ kind: 'sheet', lengthMm: 2500, widthMm: 1250 }]],
  // stock on hand as quantities (decision 0203): the order list reads it
  setStockOnHand: [[{ kind: 'sheet', materialId: materials[0].id, thicknessMm: 18, qty: 2 }]],
  setRoleFinish: ['visible', { kind: 'lacquered' }],
  // modelling tools (decisions 0150–0158)
  editByPlane: [{ axis: 'y', at: 360, by: 15 }],
  splitBoard: ['A', 'a1', { axis: 'y', at: 360 }],
  notchAround: ['A', 'a1', 'p1', { clearance: 2 }],
  addJoints: [[{ type: 'butt', boardA: 'a1', boardB: 'b1', position: { x: 0, y: 0, z: 0 }, fasteners: [] }]],
  setMaterialReason: ['A', ['a1'], 'Sichtseite'],
  setMaterialGrade: ['fichte', { strengthClass: 'C16' }],
  setConsumables: [{ glueKgPerSqm: 0.2 }],
  setCompensation: ['A', 'a1', { kind: 'foot', axis: 'y', plusMm: 20 }],
  // the workshop's tolerances and a part's measured sizes (decision 0226): entered in the design workspace
  setTolerances: [{ cutMm: 0.5 }],
  // the workshop's settings of the sheet layout and the bar plan (decision 0265): a release holds them, so they are design
  setWorkshopSettings: [{ sheetWidthMm: 2500, barStockMm: 3000 }],
  setMeasured: ['a1', { width: 601 }],
  setCountingAssemblies: [['A']],
  // a value marked as estimated with its source, and one a person confirms (decision 0364)
  markEstimated: [[{ kind: 'hardware', id: 'h1', source: 'Datenblatt' }]],
  confirmEstimated: ['hardware', 'h1'],
  replaceMaterial: ['spanplatte', 'mdf'],
  replaceHardware: ['h1', null, true],
  updateCutout: ['A', 'a2', 'c1', { x: 120 }]
}
/** What the assembly workspace may change: the plan, and what is about the file. */
const PLAN_ACTIONS = {
  setAssemblySteps: [[{ id: 's9', title: 'Neu', boardIds: ['a2'] }]],
  addAssemblyStep: ['Drei'],
  updateAssemblyStep: ['s1', { title: 'Erster' }],
  // a step's own picture view is part of the plan (decision 0184)
  setAssemblyStepView: ['s1', { from: { x: -1, y: 0.8, z: 1.35 }, frame: 'step' }],
  // a step built on the bench is part of the order (decision 0457)
  setAssemblyStepBench: ['s1', true],
  removeAssemblyStep: ['s1'],
  moveAssemblyStep: ['s2', 0],
  assignBoardsToStep: [['a2'], 's1'],
  // a suggested order, and whether the order is a suggestion or confirmed (decision 0338): part of the plan
  applySuggestedSteps: [[{ id: 's9', title: 'Neu', boardIds: ['a2'] }]],
  setAssemblyOrderState: ['confirmed'],
  setProjectName: ['Neu'],
  setDisplayUnit: ['cm'],
  setLanguage: ['en'],
  // the language the texts are written in is about the file (decision 0422)
  setTextLanguage: ['en'],
  // the record of a printed plan set is about the documents (decision 0103)
  recordPlanSet: [],
  // a note on a finding that an earlier version left in the file is taken away (decision 0234): it changes no part and
  // no output. Nothing else is written there: an accepted finding is an entry of the design module (decision 0233)
  setFindingNote: ['collision:a1:b1', null]
}
/** Not a change of the open project's content: tested on their own below. */
const FILE_ACTIONS = ['markSaved', 'loadProject', 'resetProject']
/** The texts in two languages: a translation follows the lock of its text (decision 0422) — a part's, as here, is the
 *  design; a step's the plan (tests/unit/texts-actions.test.mjs). Not in the screen's scan below: utils/texts holds pure
 *  functions of the same names (confirmTexts, setTextBase) that change no project. */
const TEXT_ACTIONS = {
  setTexts: [{ board: 'a1' }, 'en', { name: 'One' }],
  setTextBase: [{ board: 'a2' }, 'en'],
  confirmTexts: [{ board: 'a1' }, 'en'],
  // "confirm all shown" of the Texts panel (decision 0442): several objects in one change
  confirmManyTexts: [[{ target: { board: 'a1' } }]],
  takeTextTable: ['en', [{ old: 'One', new: 'a1' }]],
  markTextsUnread: ['script', [{ target: { board: 'b1' }, lang: 'en', path: 'name' }]]
}
/** A script's only (the store refuses the window and the assistant), tested below as the script writes: a translation
 *  accepted on a person's word (decision 0444) follows the lock of its text as any other change of it */
const SCRIPT_ACTIONS = ['acceptByWord']
/** Every action that changes the design where its arguments name the design */
const LOCKED_ACTIONS = { ...DESIGN_ACTIONS, ...TEXT_ACTIONS }
/** Design actions the manufacturing workspace takes all the same (decision 0320): the workshop
 *  settings are set where the sheets are cut. A release still holds them; the assembly workspace keeps them read only. */
const MANUFACTURING_ACTIONS = ['setWorkshopSettings']

const actionNames = () => Object.entries(store()).filter(([, v]) => typeof v === 'function').map(([k]) => k)

test('every store action is sorted: design, plan or file (a new one must say which)', () => {
  const known = new Set([...Object.keys(LOCKED_ACTIONS), ...Object.keys(PLAN_ACTIONS), ...FILE_ACTIONS, ...SCRIPT_ACTIONS])
  const unsorted = actionNames().filter((n) => !known.has(n))
  assert.deepEqual(unsorted, [], `add these to DESIGN_ACTIONS or PLAN_ACTIONS: ${unsorted.join(', ')}`)
})

test('in the design workspace each design action does change the design (the check below is not empty)', () => {
  for (const [name, args] of Object.entries(LOCKED_ACTIONS)) {
    fixture()
    const before = store().project
    store()[name](...structuredClone(args))
    assert.ok(designChanged(before, store().project), `${name} changed nothing — fix its arguments here`)
  }
})

test('in the assembly workspace every design action is refused, says where it belongs and leaves no undo step', () => {
  for (const [name, args] of Object.entries(LOCKED_ACTIONS)) {
    fixture()
    ui().setWorkspace('assembly')
    const before = store().project
    const steps = useProjectStore.temporal.getState().pastStates.length
    const result = store()[name](...structuredClone(args))
    assert.equal(store().project, before, `${name} changed the project in the assembly workspace`)
    assert.ok(!result || (Array.isArray(result) && result.length === 0), `${name} answered ${JSON.stringify(result)} although nothing was made`)
    assert.equal(useProjectStore.temporal.getState().pastStates.length, steps, `${name} left an undo step`)
    assert.deepEqual(told, ['change'], `${name} did not tell the user`)
  }
})

// decision 0182: the manufacturing workspace reads the design as the assembly workspace does; releasing waits for
// the design workspace (decision 0081), printing a plan set is about the documents and goes through; the workshop
// settings change there (decision 0320, tested below)
test('in the manufacturing workspace every design action but the workshop settings is refused as in the assembly workspace', () => {
  for (const [name, args] of Object.entries(LOCKED_ACTIONS)) {
    if (MANUFACTURING_ACTIONS.includes(name)) continue
    fixture()
    ui().setWorkspace('manufacturing')
    const before = store().project
    const steps = useProjectStore.temporal.getState().pastStates.length
    store()[name](...structuredClone(args))
    assert.equal(store().project, before, `${name} changed the project in the manufacturing workspace`)
    assert.equal(useProjectStore.temporal.getState().pastStates.length, steps, `${name} left an undo step`)
    assert.deepEqual(told, ['change'], `${name} did not tell the user`)
  }
  fixture()
  ui().setWorkspace('manufacturing')
  const before = store().project
  store().recordPlanSet()
  assert.notEqual(store().project, before, 'a printed plan set is recorded')
  assert.ok(!designChanged(before, store().project))
})

// decision 0320: the workshop settings change in the manufacturing workspace, one undo step each, and ⌘Z takes them
// back and forth there; a part change is still refused, and so is the undo of one. The assembly workspace refuses them.
test('in the manufacturing workspace the workshop settings change and ⌘Z takes them back; a part change is still refused', () => {
  store().updateBoard('A', 'a1', { width: 500 })          // design, in the design workspace
  ui().setWorkspace('manufacturing')
  for (const name of MANUFACTURING_ACTIONS) {
    const before = store().project
    const steps = useProjectStore.temporal.getState().pastStates.length
    store()[name](...structuredClone(DESIGN_ACTIONS[name]))
    assert.notEqual(store().project, before, `${name} was refused in the manufacturing workspace`)
    assert.equal(useProjectStore.temporal.getState().pastStates.length, steps + 1, `${name} left no undo step`)
    assert.ok(!refusesChange(before, store().project, 'manufacturing'), `${name} changed more than the manufacturing workspace may`)
    assert.ok(refusesChange(before, store().project, 'assembly'), `${name} is still read only in the assembly workspace`)
    useProjectStore.temporal.getState().undo()
  }
  assert.deepEqual(told, [])
  store().setWorkshopSettings({ sheetWidthMm: 2500 })
  assert.deepEqual(store().project.workshopSettings, { sheetWidthMm: 2500 })
  // a part change is refused as before, and says where it belongs
  const settled = store().project
  store().updateBoard('A', 'a1', { width: 400 })
  assert.equal(store().project, settled)
  assert.deepEqual(told, ['change'])
  told.length = 0
  // ⌘Z takes back the settings, not the part change made in the design workspace
  assert.equal(undo(), true)
  assert.equal(store().project.workshopSettings, undefined, 'the settings are undone')
  const before = store().project
  assert.equal(undo(), false, 'the design change is not undone here')
  assert.equal(store().project, before)
  assert.equal(store().project.assemblies[0].boards[0].width, 500)
  assert.deepEqual(told, ['undo'])
  assert.equal(redo(), true, 'the settings come back')
  assert.deepEqual(store().project.workshopSettings, { sheetWidthMm: 2500 })
  // in the assembly workspace they are read only, their undo too
  told.length = 0
  ui().setWorkspace('assembly')
  const held = store().project
  store().setWorkshopSettings({ sheetWidthMm: 2000 })
  assert.equal(store().project, held, 'refused in the assembly workspace')
  assert.equal(undo(), false, 'and taking them back waits too')
  assert.equal(store().project, held)
  assert.deepEqual(told, ['change', 'undo'])
})

// one rule: the sheet layout greys its fields (useDesignLocked('workshopSettings')) exactly where the store refuses them
test('the screen greys the workshop settings where the store refuses them, in every workspace', async () => {
  const { WORKSPACES, designLockedIn } = await import('../../src/renderer/src/store/useUIStore.ts')
  const refused = {}
  for (const workspace of WORKSPACES) {
    fixture()
    ui().setWorkspace(workspace)
    const before = store().project
    store().setWorkshopSettings({ sheetKerfMm: 4 })
    refused[workspace] = store().project === before
    assert.equal(designLockedIn(ui(), 'workshopSettings'), refused[workspace], `${workspace}: the screen and the store disagree`)
    assert.equal(isDesignLocked('workshopSettings'), refused[workspace], `${workspace}: the lock's source and the screen disagree`)
  }
  assert.deepEqual(refused, { design: false, assembly: true, manufacturing: false })
  // the rest of the design stays read only there, releasing too (decision 0081)
  assert.equal(designLockedIn({ workspace: 'manufacturing' }), true)
  assert.equal(designLockedIn({ workspace: 'manufacturing' }, 'release'), true)
  assert.equal(designLockedIn({ workspace: 'manufacturing' }, 'assemblies'), true)
  assert.equal(designLockedIn({ workspace: 'assembly' }, 'assemblySteps'), false, 'the plan changes in the assembly workspace')
})

// The hint of what the lock greys names the workspace shown: the manufacturing workspace showed "In der Montage nur zum
// Lesen" (in the release dialog and the sheet layout). So did the entries panel's reason.
test('the read-only hint names the workspace shown, in both languages; the entries panel\'s reason too', async () => {
  for (const lang of ['de', 'en']) {
    const json = JSON.parse(await readFile(new URL(`../../src/renderer/src/i18n/${lang}.json`, import.meta.url), 'utf8'))
    const t = (key, values = {}) => key.split('.').reduce((o, k) => o[k], json).replace(/\{\{(\w+)\}\}/g, (_, k) => values[k])
    const manufacturing = readOnlyHintText(t, 'manufacturing', false)
    const assembly = readOnlyHintText(t, 'assembly', false)
    assert.match(manufacturing, lang === 'de' ? /^In der Fertigung nur zum Lesen – ändern im Entwurf \(Ctrl\+1\)$/ : /^Read only in manufacturing – change it in the design \(Ctrl\+1\)$/)
    assert.doesNotMatch(manufacturing, /Montage|assembly/i)
    assert.match(assembly, lang === 'de' ? /Montage/ : /assembly/)
    assert.doesNotMatch(assembly, /Fertigung|manufacturing/i)
    assert.match(t('design.panel.readOnlyManufacturing'), lang === 'de' ? /Fertigung/ : /manufacturing/)
    assert.doesNotMatch(t('design.panel.readOnlyManufacturing'), /Montage|assembly/i)
  }
  const sync = await readFile(new URL('../../src/renderer/src/design/designSync.ts', import.meta.url), 'utf8')
  assert.match(sync, /workspace === 'manufacturing' \? 'design\.panel\.readOnlyManufacturing' : 'design\.panel\.readOnlyAssembly'/, 'the entries panel names the workspace shown')
  const hook = await readFile(new URL('../../src/renderer/src/hooks/useDesignLocked.ts', import.meta.url), 'utf8')
  assert.match(hook, /readOnly: readOnlyHintText\(/, 'every greyed control takes its hint from readOnlyHintText')
})

test('in the assembly workspace the plan and the file data change, the design does not', () => {
  for (const [name, args] of Object.entries(PLAN_ACTIONS)) {
    fixture()
    ui().setWorkspace('assembly')
    const before = store().project
    store()[name](...structuredClone(args))
    assert.notEqual(store().project, before, `${name} was refused in the assembly workspace`)
    assert.ok(!designChanged(before, store().project), `${name} changed the design`)
    assert.deepEqual(told, [], `${name} told the user off`)
  }
})

test('opening or starting a project works in the assembly workspace', () => {
  ui().setWorkspace('assembly')
  store().loadProject({ name: 'Anderes', assemblies: [{ id: 'X', name: 'X', boards: [board('x1')], joints: [] }] })
  assert.equal(store().project.name, 'Anderes')
  store().resetProject()
  assert.equal(store().project.assemblies.length, 0)
  assert.deepEqual(told, [])
})

test('⌘Z in the assembly workspace takes back plan changes only; the design takes back its own', () => {
  store().updateBoard('A', 'a1', { width: 500 })          // design, in the design workspace
  ui().setWorkspace('assembly')
  store().updateAssemblyStep('s1', { title: 'Erster' })   // plan, in the assembly workspace
  assert.equal(undo(), true)
  assert.equal(store().project.assemblySteps[0].title, 'Eins', 'the plan change is undone')
  const before = store().project
  assert.equal(undo(), false, 'the design change is not undone here')
  assert.equal(store().project, before)
  assert.deepEqual(told, ['undo'])
  assert.equal(redo(), true, 'the plan change comes back')
  assert.equal(store().project.assemblySteps[0].title, 'Erster')
  ui().setWorkspace('design')
  undo()
  assert.equal(undo(), true, 'in the design workspace the design change is undone')
  assert.equal(store().project.assemblies[0].boards[0].width, 600)
  ui().setWorkspace('assembly')
  told.length = 0
  assert.equal(redo(), false, 'redoing the design change waits for the design workspace')
  assert.deepEqual(told, ['redo'])
})

test('entering the assembly workspace closes the design tools and the context menu', () => {
  const flags = ['showKorpusPanel', 'showDrawerCalcPanel', 'showHingeCalcPanel', 'showTolerancePanel',
    'showParametersPanel', 'showMaterialsPanel', 'showChatPanel', 'showJointDialog']
  useUIStore.setState({ ...Object.fromEntries(flags.map((f) => [f, true])), showCuttingList: true,
    contextMenu: { x: 1, y: 1, assemblyId: 'A', boardId: 'a1' } })
  ui().setWorkspace('assembly')
  for (const f of flags) assert.equal(ui()[f], false, `${f} stays open`)
  assert.equal(ui().contextMenu, null)
  assert.equal(ui().showCuttingList, true, 'reading panels stay open')
})

// ── the screen ──────────────────────────────────────────────────────────────────────

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
/** Not the screen: the store applies the lock, the rest holds no calls */
const SKIP = /^(store|types|i18n|data)\//
/** Services that change the design for the screen (services/partNumbers.ts) */
const DESIGN_SERVICES = ['renumberPartsAsked', 'setShortNameTold']
const READS_LOCK = /useDesignLocked\(|isDesignLocked\(|designLockedIn\b/
const SAYS_WHY = /design-lock-ok: \S/

async function sources(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await sources(path))
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path)
  }
  return out
}
/** The code without comments (a comment neither calls nor reads anything) */
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
/** A file cut at its top-level declarations: each component or function on its own,
 *  with the comment right above it (where a `design-lock-ok` reason sits) */
const TOP = /^(export\s+)?(default\s+)?(async\s+)?(function|const|let|class)\b/
const COMMENT = /^\s*(\/\/|\/\*|\*)/
function declarations(text) {
  const lines = text.split('\n')
  const parts = []
  let current = null
  lines.forEach((line, i) => {
    if (TOP.test(line)) {
      let above = i
      while (above > 0 && COMMENT.test(lines[above - 1])) above--
      current = { line: i + 1, text: '', note: lines.slice(above, i).join('\n') }
      parts.push(current)
    }
    if (current) current.text += line + '\n'
  })
  return parts
}

test('every function or component that can change the design reads the lock (or says why not)', async () => {
  const actions = [...Object.keys(DESIGN_ACTIONS), ...DESIGN_SERVICES]
  const uses = new RegExp(`\\b(${actions.join('|')})\\b`)
  const offenders = []
  let checked = 0
  for (const file of await sources(ROOT)) {
    const rel = relative(ROOT, file)
    if (SKIP.test(rel)) continue
    for (const part of declarations(await readFile(file, 'utf8'))) {
      const found = code(part.text).match(uses)
      if (!found) continue
      checked++
      if (!READS_LOCK.test(code(part.text)) && !SAYS_WHY.test(part.note + part.text)) offenders.push(`${rel}:${part.line} (${found[1]})`)
    }
  }
  assert.ok(checked >= 25, `only ${checked} places found — has the scan gone blind?`)
  assert.deepEqual(offenders, [], 'these change the design without reading the lock (store/designLock.ts)')
})

test('undo and redo go through services/history.ts only', async () => {
  const offenders = []
  for (const file of await sources(ROOT)) {
    const rel = relative(ROOT, file)
    if (rel === 'services/history.ts' || rel.startsWith('store/')) continue
    code(await readFile(file, 'utf8')).split('\n').forEach((text, i) => {
      const line = text.replace(/'[^']*'|"[^"]*"|`[^`]*`/g, "''")   // a text key like 'actions.undo' is no call
      // s.undo, .undo(), passing .undo along, or { undo } taken from the history store
      if (/\.(undo|redo)\b/.test(line) || (/\b(undo|redo)\b/.test(line) && /temporal/.test(line))) offenders.push(`${rel}:${i + 1}  ${text.trim()}`)
    })
  }
  assert.deepEqual(offenders, [], 'call undo()/redo() from services/history.ts, which keeps to the design lock')
})

test('a direct write to the project store, past its lock, says why it is safe', async () => {
  const offenders = []
  for (const file of await sources(ROOT)) {
    const rel = relative(ROOT, file)
    if (rel.startsWith('store/')) continue
    const lines = (await readFile(file, 'utf8')).split('\n')
    lines.forEach((line, i) => {
      if (/useProjectStore\.setState\(|temporal\.setState\(/.test(code(line)) && !SAYS_WHY.test(line) && !SAYS_WHY.test(lines[i - 1] ?? '')) {
        offenders.push(`${rel}:${i + 1}  ${line.trim()}`)
      }
    })
  }
  assert.deepEqual(offenders, [])
})
