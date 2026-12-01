// One state, said once (decision 0329). The release state stood four times on one screen of the binder — the dialog's
// band over the paper's three marks — and the manufacturing workspace's release card was framed in the critical red
// for a project that had simply never been released. Now:
//  - an output docked in the manufacturing workspace has no band of its own (the workspace's band above it says the
//    state, with the way to the release gate); in a dialog the band stays;
//  - the paper keeps every mark: nothing is taken from what is printed or previewed;
//  - the release card is neutral for a draft never released, in the warning state when a release no longer holds, in
//    the released state while it does;
//  - an output's count in the column is a number with a dot, no amber chip.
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
const { releaseCardState } = await import('../../src/renderer/src/components/manufacturing/releaseCard.ts')
const { STATE_CLASSES, SAME_MEANING } = await import('../../src/renderer/src/utils/stateColors.ts')
const { releaseMarkHtml, withReleaseMark } = await import('../../src/renderer/src/utils/releaseText.ts')

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const read = (rel) => readFile(join(ROOT, rel), 'utf8')
const WITH_STATE = ['CuttingList.tsx', 'BarPlanPanel.tsx', 'NestingPanel.tsx', 'BoringPanel.tsx', 'ShopDrawingsPanel.tsx', 'OrderListPanel.tsx', 'BinderPanel.tsx', 'PlanSetPanel.tsx']

test('the release card: neutral for a draft, the warning state when a release no longer holds, released while it does', () => {
  assert.equal(releaseCardState('draft'), null, 'never released: no state colour, the words say it')
  assert.equal(releaseCardState('void'), 'warning', 'a release that no longer holds is what to look at')
  assert.equal(releaseCardState('released'), 'released')
  // none of them is the draft's red: that stays on the outputs themselves (decision 0181)
  const red = new Set(SAME_MEANING.flat().map((s) => STATE_CLASSES[s].border))
  for (const state of ['draft', 'void', 'released']) {
    const look = releaseCardState(state)
    if (look) assert.equal(red.has(STATE_CLASSES[look].border), false, state)
  }
})

test('every output that carries the release state shows its band through the frame: in a dialog, not where docked', async () => {
  for (const file of WITH_STATE) {
    const text = await read(`components/panels/${file}`)
    assert.equal((text.match(/<OutputReleaseMark mark=\{release\}/g) ?? []).length, 1, `${file}: one band, the frame's`)
    assert.doesNotMatch(text, /<ReleaseMark\b/, `${file}: no band of its own, which would repeat the workspace's`)
  }
  const frame = await read('components/manufacturing/OutputFrame.tsx')
  const band = frame.slice(frame.indexOf('export function OutputReleaseMark'))
  assert.match(band, /const docked = useOutputIsDocked\(\)\s+if \(docked\) return null\s+return <ReleaseMark mark=\{mark\}/, 'left out where docked, the same band in a dialog')
})

test('the workspace\'s band says the state and leads to the release gate', async () => {
  const text = await read('components/manufacturing/ManufacturingWorkspace.tsx')
  const band = text.slice(text.indexOf('export function ManufacturingBand'), text.indexOf('export function ManufacturingColumn'))
  assert.ok(band.length > 200, 'the band\'s source is found')
  assert.match(band, /data-testid="manufacturing-release" data-state=\{mark\.state\}>\{mark\.title\}/)
  assert.match(band, /onClick=\{\(\) => openRelease\(true\)\}/)
  assert.match(band, /t\('release\.manage'\) : t\('release\.toGate'\)/, 'in the words of an output\'s own band')
})

test('the column: the card takes its look from the one rule, and a count is no amber chip', async () => {
  const text = await read('components/manufacturing/ManufacturingWorkspace.tsx')
  assert.match(text, /releaseCardState\(mark\.state\)/)
  assert.doesNotMatch(text, /STATE_CLASSES\.draft/, 'no draft red in the column')
  assert.doesNotMatch(text, /STATE_CLASSES\.warning\.bg/, 'no amber chip on the outputs')
  assert.match(text, /data-testid="manufacturing-out-count" data-state=\{worst\(mine\)\}/)
  assert.match(text, /STATE_CLASSES\[worst\(mine\)\]\.dot/, 'the dot of the worst finding counted')
})

test('the paper keeps every mark: on top, in the title and at the foot of every printed page', () => {
  const mark = { state: 'draft', title: 'Entwurf – nicht freigegeben', changes: [], line: 'Entwurf – nicht freigegeben' }
  const page = withReleaseMark('<html><head><title>Musterregal</title></head><body><h1>Zuschnittliste</h1></body></html>', mark)
  assert.equal(page.split('Entwurf – nicht freigegeben').length - 1, 3)
  assert.match(page, /<title>\[Entwurf – nicht freigegeben\] Musterregal<\/title>/)
  assert.match(releaseMarkHtml(mark), /class="release-mark"[\s\S]*class="release-mark-page"/)
})
