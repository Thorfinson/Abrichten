// Guards the docked outputs of the manufacturing workspace (decision 0328): the nine workshop outputs — the bar plan is
// one of its own since decision 0383 — take one frame,
// a dialog in the design and assembly workspaces and a pane docked beside the model in the manufacturing workspace; one
// at a time there, no modal (Esc and the shortcuts stay the model's), closed with its workspace; and the rule that
// shares the main area between the output and the model (components/manufacturing/outputLayout).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { registerHooks } from 'node:module'
import { srcPath } from './src-paths.mjs'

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
const { useUIStore, topModal, dockedOutput, OUTPUT_FLAGS, DEFAULT_OUTPUT_SHARE } = await import('../../src/renderer/src/store/useUIStore.ts')
const rules = await import('../../src/renderer/src/components/manufacturing/outputLayout.ts')
const { MIN_CANVAS_PX, RIGHT_COLUMN_PX } = await import('../../src/renderer/src/components/layout/layoutRules.ts')

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const read = (rel) => readFile(join(ROOT, rel), 'utf8')
const ui = () => useUIStore.getState()
const open = () => OUTPUT_FLAGS.filter((flag) => ui()[flag])
const reset = (workspace = 'design') => { ui().setWorkspace('design'); useUIStore.setState(Object.fromEntries(OUTPUT_FLAGS.map((f) => [f, false]))); ui().setWorkspace(workspace) }

const PANELS = {
  showCuttingList: 'CuttingList.tsx', showBarPlanPanel: 'BarPlanPanel.tsx', showNestingPanel: 'NestingPanel.tsx', showBoringPanel: 'BoringPanel.tsx', showShopDrawingsPanel: 'ShopDrawingsPanel.tsx',
  showOrderListPanel: 'OrderListPanel.tsx', showBinderPanel: 'BinderPanel.tsx', showPlanSetPanel: 'PlanSetPanel.tsx', showKeyDimensionsPanel: 'KeyDimensionsPanel.tsx'
}

test('the nine outputs are the ones with a panel, each with its show-flag', () => {
  assert.deepEqual([...OUTPUT_FLAGS].sort(), Object.keys(PANELS).sort())
})

test('every output panel takes the one frame, and no dialog or close button of its own', async () => {
  for (const file of Object.values(PANELS)) {
    const text = await read(`components/panels/${file}`)
    assert.equal((text.match(/<OutputFrame\b/g) ?? []).length, 1, `${file}: one OutputFrame`)
    assert.doesNotMatch(text, /<Dialog\b/, `${file}: the frame is the dialog where one is shown`)
    assert.doesNotMatch(text, /\{t\('ui\.close'\)\}<\/Button>/, `${file}: the frame closes — a dialog with its last button, the docked pane with its ×`)
  }
  const frame = await read('components/manufacturing/OutputFrame.tsx')
  assert.match(frame, /role="region"/, 'docked, it is a region')
  assert.match(frame, /aria-labelledby=\{labelId\}/, 'named by its title')
  assert.doesNotMatch(frame, /aria-modal/, 'and no modal')
  assert.match(frame, /<Dialog \{\.\.\.props\}/, 'elsewhere it is the one dialog')
})

test('in the design and assembly workspaces an output is a dialog: the topmost modal, closed by Esc', () => {
  for (const workspace of ['design', 'assembly']) {
    reset(workspace)
    ui().setShowCuttingList(true)
    ui().setShowBinderPanel(true)
    assert.deepEqual(open(), ['showCuttingList', 'showBinderPanel'], `${workspace}: opening one leaves the other`)
    assert.equal(dockedOutput(ui()), null, `${workspace}: nothing docks`)
    assert.equal(topModal(ui()), 'showCuttingList')
    ui().closeTopModal()
    ui().closeTopModal()
    assert.deepEqual(open(), [])
  }
})

test('in the manufacturing workspace one output is docked: opening another replaces it, wherever it is opened from', () => {
  reset('manufacturing')
  ui().setShowCuttingList(true)
  assert.equal(dockedOutput(ui()), 'showCuttingList')
  // every setter is one way in: the column, the command palette, the Panels menu, a finding, a "change" link
  const setters = { showNestingPanel: 'setShowNestingPanel', showBoringPanel: 'setShowBoringPanel', showShopDrawingsPanel: 'setShowShopDrawingsPanel',
    showOrderListPanel: 'setShowOrderListPanel', showBinderPanel: 'setShowBinderPanel', showPlanSetPanel: 'setShowPlanSetPanel',
    showKeyDimensionsPanel: 'setShowKeyDimensionsPanel', showBarPlanPanel: 'setShowBarPlanPanel', showCuttingList: 'setShowCuttingList' }
  for (const [flag, setter] of Object.entries(setters)) {
    ui()[setter](true)
    assert.deepEqual(open(), [flag], `${setter} shows its output alone`)
    assert.equal(dockedOutput(ui()), flag)
  }
  ui().setShowCuttingList(false)
  assert.deepEqual(open(), [])
  assert.equal(dockedOutput(ui()), null)
})

test('a docked output is no modal: Esc and the shortcuts stay the model\'s, a real dialog on top still closes', () => {
  reset('manufacturing')
  ui().setShowBoringPanel(true)
  assert.equal(topModal(ui()), null, 'the docked output is not the topmost modal')
  ui().closeTopModal()
  assert.equal(ui().showBoringPanel, true, 'Esc does not close it')
  ui().setShowReleasePanel(true)
  assert.equal(topModal(ui()), 'showReleasePanel', 'the release gate over it is a dialog')
  ui().closeTopModal()
  assert.equal(ui().showReleasePanel, false)
  assert.equal(ui().showBoringPanel, true)
  // the other dialogs count as before in this workspace
  ui().setSettingsOpen(true)
  assert.equal(topModal(ui()), 'settingsOpen')
  ui().closeTopModal()
  ui().setShowBoringPanel(false)
})

test('leaving the manufacturing workspace closes the docked output; entering it keeps one open output and docks it', () => {
  for (const to of ['design', 'assembly']) {
    reset('manufacturing')
    ui().setShowOrderListPanel(true)
    ui().setWorkspace(to)
    assert.deepEqual(open(), [], `to ${to}: no dialog appears over the model nobody asked for`)
  }
  reset('design')
  ui().setShowBinderPanel(true)
  ui().setShowCuttingList(true)
  ui().setWorkspace('manufacturing')
  assert.deepEqual(open(), ['showCuttingList'], 'the one Esc would have closed first stays, alone')
  assert.equal(dockedOutput(ui()), 'showCuttingList')
  reset('design')
})

test('the split is a view preference: remembered in the browser, never out of bounds', () => {
  assert.equal(ui().outputShare, DEFAULT_OUTPUT_SHARE, 'two thirds until the person drags the divider')
  assert.equal(ui().outputModelShown, null, 'no choice yet: the window decides')
  ui().setOutputShare(0.5, false)
  assert.equal(ui().outputShare, 0.5)
  assert.equal(mem.has('abrichten-output-share'), false, 'a step of a drag is not remembered')
  ui().setOutputShare(0.55)
  assert.equal(mem.get('abrichten-output-share'), '0.55')
  for (const bad of [0, 1, -1, 2, NaN, Infinity]) ui().setOutputShare(bad)
  assert.equal(ui().outputShare, 0.55, 'a share that is none is not taken')
  ui().setOutputModelShown(false)
  assert.equal(mem.get('abrichten-output-model'), '0')
  ui().setOutputModelShown(true)
  assert.equal(mem.get('abrichten-output-model'), '1')
})

test('beside a docked output the model keeps 360 px — a case of its own beside the 560 px of an undocked canvas', () => {
  assert.equal(rules.MIN_MODEL_PX, 360)
  assert.ok(rules.MIN_MODEL_PX < MIN_CANVAS_PX, 'smaller than the canvas\' minimum of decision 0287')
  // the main area at 1280, 1440 and 1920 px of window, less the workspace's 288 px column
  for (const [area, want] of [[992, 626], [1152, 768], [1632, 1088]]) {
    const pane = rules.outputWidth(area, DEFAULT_OUTPUT_SHARE)
    assert.equal(pane, want, `area ${area}`)
    assert.ok(area - pane - rules.OUTPUT_DIVIDER_PX >= rules.MIN_MODEL_PX, `area ${area}: the model keeps its minimum`)
  }
  // any share, any area: never less than 360 px of model; the output at least its own minimum where both fit
  for (const area of [500, 736, 786, 992, 1152, 1632, 2272]) for (const share of [0.01, 0.2, 0.5, 2 / 3, 0.9, 0.99]) {
    const pane = rules.outputWidth(area, share)
    assert.ok(area - pane - rules.OUTPUT_DIVIDER_PX >= Math.min(rules.MIN_MODEL_PX, area - rules.OUTPUT_DIVIDER_PX), `area ${area}, share ${share}: model`)
    if (area >= rules.MIN_OUTPUT_PX + rules.OUTPUT_DIVIDER_PX + rules.MIN_MODEL_PX) assert.ok(pane >= rules.MIN_OUTPUT_PX, `area ${area}, share ${share}: output`)
    // a drag to that width gives the share back
    const back = rules.outputShareAt(pane, area)
    if (back !== null) assert.equal(rules.outputWidth(area, back), pane)
  }
  assert.equal(rules.outputShareAt(100, 0), null)
  // the same bounds as CSS
  assert.deepEqual(rules.outputWidthStyle(0.5), { width: '50%', minWidth: 'min(420px, calc(100% - 366px))', maxWidth: 'calc(100% - 366px)' })
})

test('the model starts hidden in a window under 1280 px, until the person chooses', () => {
  assert.equal(rules.modelShownIn(1280, null), true)
  assert.equal(rules.modelShownIn(1279, null), false)
  assert.equal(rules.modelShownIn(1024, true), true, 'shown when asked for')
  assert.equal(rules.modelShownIn(1920, false), false, 'put away when asked')
})

test('the right column beside a docked output: docked while output and model keep their minimums, else over the model', () => {
  const need = RIGHT_COLUMN_PX + rules.MIN_OUTPUT_PX + rules.OUTPUT_DIVIDER_PX + rules.MIN_MODEL_PX
  assert.equal(rules.rightColumnBesideOutput(need, true), 'docked')
  assert.equal(rules.rightColumnBesideOutput(need - 1, true), 'overlay')
  assert.equal(rules.rightColumnBesideOutput(1152, true), 'docked', 'a 1440 px window')
  assert.equal(rules.rightColumnBesideOutput(992, true), 'overlay', 'a 1280 px window')
  assert.equal(rules.rightColumnBesideOutput(600, false), 'docked', 'the model put away: no canvas to lie over')
})

test('App lays the dock between the column and the model, and the area both share is what is measured', async () => {
  const app = await read('App.tsx')
  const column = app.indexOf('<ManufacturingColumn />'), area = app.indexOf('ref={layout.areaRef}'), dock = app.indexOf('<OutputDock '), main = app.indexOf('<main ')
  assert.ok(column > 0 && column < area && area < dock && dock < main, 'column, area, dock, model')
  assert.match(app, /layout\.modelShown \? 'flex' : 'hidden'/, 'the model can be put away without unmounting its canvas')
})
