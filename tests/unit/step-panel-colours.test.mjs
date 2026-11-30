// Guard: in the assembly workspace's step panel a state colours a marker — a dot, a mark of a character or two, a few
// words of lead — and never a sentence (decision 0323, which extends 0181: the palette says what a colour means, this
// says how far it reaches). Every file of the panel takes a state's text colour only through the three places of
// components/panels/StepLines.tsx: StateDot, StateMark and leadClass. A file that writes a state's text colour itself
// (the way a whole line became amber, red or violet) makes this test fail; the one sign of a result in the design
// module's section carries a `state-marker-ok: <reason>` note. What the window really paints is held end to end
// (tests/e2e/262-step-panel-list.spec.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { srcPath } from './src-paths.mjs'

const ROOT = '../../src/renderer/src/'
/** The files that make up the step panel (components/panels/AssemblyModePanel.tsx mounts them all) */
const PANEL = [
  'components/panels/AssemblyModePanel.tsx', 'components/panels/AssemblyLevels.tsx', 'components/panels/AssemblyStepParts.tsx',
  'components/panels/StepFasteners.tsx', 'components/panels/StepViewPicker.tsx', 'components/panels/WorkshopTips.tsx',
  'components/modelling/CompensationStepSection.tsx', 'design/DesignMarks.tsx'
]
const LINES = 'components/panels/StepLines.tsx'
/** A state's colour on text: the palette's text classes, the tokens behind them, the design module's tone helpers */
const TEXT_COLOUR = /STATE_CLASSES(?:\.\w+|\[[^\]]+\])\.(?:soft|text)\b|\btext-state-|\bknownClass\(|\bnotOkTone\(|\bresultTone\(/
const OK = /state-marker-ok:\s*\S/
/** Files that still paint text in a state's colour; this list may only shrink */
const KNOWN_LEFT = []

const source = async (file) => (await readFile(srcPath(`${ROOT}${file}`, import.meta.url), 'utf8')).split(/\r?\n/)

test('no file of the step panel writes a state\'s text colour itself', async () => {
  const offenders = []
  for (const file of PANEL) {
    const lines = await source(file)
    assert.ok(lines.length > 5, file)
    lines.forEach((line, i) => {
      if (!TEXT_COLOUR.test(line) || /^\s*import\b/.test(line)) return
      if (OK.test(line) || OK.test(lines[i - 1] ?? '')) return
      offenders.push(`${file}:${i + 1}  ${line.trim().slice(0, 140)}`)
    })
  }
  const left = offenders.filter((o) => !KNOWN_LEFT.some((k) => o.startsWith(`${k}:`)))
  assert.deepEqual(left, [], `a state's colour on text outside StepLines:\n${left.join('\n')}`)
  // the list only shrinks: a file that is clean leaves it
  for (const k of KNOWN_LEFT) assert.ok(offenders.some((o) => o.startsWith(`${k}:`)), `${k} is clean now: take it off KNOWN_LEFT`)
})

test('the one place: a dot, a mark and a lead take the colour; the sentence of a line does not', async () => {
  const text = (await source(LINES)).join('\n')
  // exactly the mark and the lead write a state's text colour
  assert.equal((text.match(/STATE_CLASSES\[state\]\.soft/g) ?? []).length, 2, 'StateMark and leadClass')
  assert.match(text, /export function StateMark\([^)]*children: string/, 'a mark is a string of a character or two, not a node')
  assert.match(text, /export const leadClass = /)
  assert.match(text, /export function StateDot\(/)
  // a line: its row and its sentence in the body colour, the lead through leadClass
  const view = text.slice(text.indexOf('export function StepLineView'), text.indexOf('export function StepLineList'))
  assert.ok(view.length > 100)
  assert.match(view, /<li className="[^"]*text-chrome-secondary[^"]*"/)
  assert.doesNotMatch(view, /STATE_CLASSES/, 'the line view itself writes no state colour')
  const body = text.slice(text.indexOf('export function LineBody'), text.indexOf('export function StepLineView'))
  assert.match(body, /className=\{leadClass\(line\.state\)\} data-lead/)
})

test('the guard sees a painted line', () => {
  for (const line of [
    'const lineClass = (l) => (l.warn ? STATE_CLASSES.warning.soft : "text-white/70")',
    '<li className={STATE_CLASSES[state].text}>{l.text}</li>',
    '<p className="text-state-critical-soft">…</p>',
    '<span className={`block ${notOkTone(kind)}`}>{reasons}</span>'
  ]) assert.ok(TEXT_COLOUR.test(line), line)
  for (const line of ['<span className={STATE_CLASSES.warning.dot} />', 'className={`rounded border ${STATE_CLASSES.warning.border} ${STATE_CLASSES.warning.bg}`}', '<StateDot state="warning" />']) {
    assert.ok(!TEXT_COLOUR.test(line), line)
  }
})
