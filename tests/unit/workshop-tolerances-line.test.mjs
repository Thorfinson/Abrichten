// The workshop tolerances stay with the key dimensions; the sheet layout and the bar plan point to them (decision
// 0395). Before: how exactly the workshop holds a size (Project.tolerances, decision 0226) was edited at the foot of the
// key dimensions panel and said nowhere else; someone looked for it beside the other workshop settings, the sheet and
// the bars, and found nothing there.
//  - the one line: every kind with its ± mm, a kind that is not stated named as such (never 0), "none stated" without
//    any — German and English, in the numbers of the key dimensions panel's own fields;
//  - the line reads only: the sources of the line hold no field and call no action that changes the tolerances, the
//    block of the key dimensions panel is still the one place that does, and the manufacturing workspace still may not
//    change them (decision 0320: there it is the workshop settings and nothing else of the design).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const { tolerancesLine } = await app('renderer/src/utils/toleranceChains.ts')
const { lockedIn } = await app('renderer/src/store/designLock.ts')
const de = await translator('de'), en = await translator('en')

test('the line names each kind with its ± mm, a kind not stated as such, and says when none is stated', () => {
  assert.equal(tolerancesLine({ cutMm: 0.5, thicknessMm: 0.2, positionMm: 1 }, de, 'de'), 'Zuschnitt ± 0,5 mm · Dicke ± 0,2 mm · Lage ± 1 mm')
  assert.equal(tolerancesLine({ cutMm: 0.5, thicknessMm: 0.2, positionMm: 1 }, en, 'en'), 'cut size ± 0.5 mm · thickness ± 0.2 mm · position ± 1 mm')
  // one that is not stated is never 0 (decision 0226): it is said, between the ones that are
  assert.equal(tolerancesLine({ cutMm: 0.5, positionMm: 1 }, de, 'de'), 'Zuschnitt ± 0,5 mm · Dicke nicht angegeben · Lage ± 1 mm')
  assert.equal(tolerancesLine({ thicknessMm: 0.3 }, en, 'en'), 'cut size not stated · thickness ± 0.3 mm · position not stated')
  // a stated 0 is a statement
  assert.equal(tolerancesLine({ cutMm: 0 }, de, 'de'), 'Zuschnitt ± 0 mm · Dicke nicht angegeben · Lage nicht angegeben')
  // none: one word for the whole, in every form "none" comes in
  for (const none of [undefined, null, {}]) {
    assert.equal(tolerancesLine(none, de, 'de'), 'keine angegeben')
    assert.equal(tolerancesLine(none, en, 'en'), 'none stated')
  }
})

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8')

test('the line reads only: one place edits the tolerances, and the manufacturing workspace may not change them', () => {
  const line = read('components/panels/WorkshopTolerancesLine.tsx')
  // no field of its own and no action on the tolerances: it states them and leads to their place
  assert.doesNotMatch(line, /<input|CommitInput|setTolerances/)
  assert.match(line, /tolerancesLine\(/)
  assert.match(line, /openWorkshopTolerances\(\)/)
  assert.match(line, /data-testid="workshop-change-tolerances"/)
  // both places of the workshop settings show it: the sheet layout's sheet and the bar plan's bars are one component
  const fields = read('components/panels/WorkshopSettingsFields.tsx')
  assert.match(fields, /<WorkshopTolerancesLine /)
  assert.doesNotMatch(fields, /setTolerances/)
  // the one place that changes them is the key dimensions panel's block
  const panels = join(ROOT, 'components/panels')
  const editing = readdirSync(panels).filter((f) => /\.tsx?$/.test(f) && /setTolerances\(/.test(readFileSync(join(panels, f), 'utf8')))
  assert.deepEqual(editing, ['KeyDimensionsPanel.tsx'])
  assert.match(read('components/panels/KeyDimensionsPanel.tsx'), /data-testid="workshop-tolerances"/)
  // decision 0320: the manufacturing workspace changes the workshop settings, not the tolerances; the assembly
  // workspace neither
  assert.equal(lockedIn('manufacturing', 'workshopSettings'), false)
  assert.equal(lockedIn('manufacturing', 'tolerances'), true)
  assert.equal(lockedIn('assembly', 'tolerances'), true)
  assert.equal(lockedIn('design', 'tolerances'), false)
})
