// Guard: a finding is one row, the same in the three places that show findings, and what can be done with it stands in
// one place (decision 0334). Before, the list of findings, the manufacturing workspace's column and the properties card
// each wrote their own row — a paragraph with its own buttons —, and a row of the list carried "Open", "Seen",
// "Accept …" and more. Held here, by the source:
//  - the three places show their findings through the one tree (components/findings/FindingTree), which renders the
//    one row (FindingRow); none writes a finding's sentence itself;
//  - a row of the tree builds what stands under it only while it is unfolded;
//  - a row has one "Open" at most: on its line while it is not opened, in its action row once it is;
//  - where a person stands with a finding — seen, accept, reopen, its entry — and "Ask the assistant" are offered by
//    FindingActions alone, a component that takes the finding as its prop;
//  - a state colours a marker, never a sentence (decision 0323): none of these files writes a state's text colour.
// How it behaves in the window: tests/e2e/274-findings-summary.spec.ts, 275-findings-column-and-card.spec.ts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { srcPath } from './src-paths.mjs'

const read = (rel) => readFile(srcPath(`../../src/renderer/src/${rel}`, import.meta.url), 'utf8')
const TREE = 'components/findings/FindingTree.tsx'
const ROW = 'components/findings/FindingRow.tsx'
const ACTIONS = 'components/findings/FindingActions.tsx'
const MARKS = 'components/findings/FindingMarks.tsx'
/** The three places that show findings */
const PLACES = ['components/findings/FindingsPanel.tsx', 'components/manufacturing/WorkshopFindings.tsx', 'components/findings/PartFindingsSection.tsx']
/** A state's colour on text: the palette's text classes and the tokens behind them */
const TEXT_COLOUR = /STATE_CLASSES(?:\.\w+|\[[^\]]+\])\.(?:soft|text)\b|\btext-state-/

test('the list, the workshop\'s column and the properties card show findings through the one tree and its one row', async () => {
  for (const rel of PLACES) {
    const text = await read(rel)
    assert.match(text, /<FindingTree\b/, `${rel} shows its findings as the tree`)
    assert.doesNotMatch(text, /\{f\.text\}|finding\.text\}/, `${rel} writes a finding's sentence itself`)
    assert.doesNotMatch(text, /openFindingDetail|showFindingPart\(f\)/, `${rel} follows a finding itself: the row does`)
  }
  const tree = await read(TREE)
  assert.match(tree, /<FindingRow\b/)
  assert.equal((tree.match(/<FindingRow\b/g) ?? []).length, 1, 'one place renders a finding')
  // a group and a part build their rows only while they are unfolded
  assert.match(tree, /if \(open\) under\(g\.id, g\.children, 2\)/)
  assert.match(tree, /if \(open\) for \(const f of c\.findings\) out\.push\(/)
  // the keyboard: the one function of the trees, taken on the window so the arrows walk the list in every workspace
  assert.match(tree, /import \{ treeStep \} from '\.\.\/\.\.\/utils\/treeKeys'/)
  assert.match(tree, /window\.addEventListener\('keydown', onTreeKey, true\)/)
  assert.match(tree, /role="tree"/)
})

test('a row is one line with its dot, its parts as chips and its sentence, cut at the end; the whole sentence where it is opened', async () => {
  const row = await read(ROW)
  assert.match(row, /findingLine\(f, /, 'the line is the finding\'s sentence with its parts as references (utils/findingLine)')
  assert.match(row, /<SeverityDot severity=\{f\.severity\}/)
  assert.match(row, /<PartRef\b/)
  assert.match(row, /lines === 1 \? 'truncate' : 'line-clamp-2/, 'one line, or two in the list and the card')
  // the step and "unsure" stand in the line of the list of findings (decision 0216), elsewhere in the opened row
  assert.match(row, /\.\.\.\(hints && f\.step !== undefined \?/)
  assert.match(row, /\.\.\.\(hints && f\.certainty === 'unsure' \?/)
  assert.match(await read(PLACES[0]), /<FindingTree\b[^>]*lines=\{2\} hints /, 'the list says them in the line')
  for (const rel of PLACES.slice(1)) assert.doesNotMatch(await read(rel), /<FindingTree\b[^>]*\bhints\b/, `${rel} keeps its line for the sentence`)
  assert.match(row, /title=\{f\.text\}/, 'the whole sentence is the row\'s tooltip')
  // opened: the whole sentence in the check's words, and the actions under it
  const detail = row.slice(row.indexOf('{opened && ('))
  assert.ok(detail.length > 200)
  assert.match(detail, /data-testid="finding-text">\{f\.text\}</)
  assert.match(detail, /<FindingActions finding=\{f\}/)
  assert.ok(detail.indexOf('data-testid="finding-text"') < detail.indexOf('<FindingActions'), 'the actions stand under the whole sentence')
  // why a part is rated as it is comes from the one function that says it (decision 0317)
  assert.match(row, /import \{ ratedText \} from '\.\.\/\.\.\/utils\/staticReason'/)
})

test('one "Open" per row at most, and one place for what else can be done with a finding', async () => {
  const row = await read(ROW)
  // on the line only while the row is not opened …
  assert.equal((row.match(/data-row-open/g) ?? []).length, 1)
  assert.match(row, /\{!opened && \(\s*<button type="button" onClick=\{\(\) => openFindingDetail\(f\)\} data-testid="finding-open" data-row-open/)
  assert.match(row, /opacity-0 pointer-events-none group-hover:opacity-100/, 'shown while the pointer is on the row')
  assert.match(row, /group-focus-visible:opacity-100/, 'and while the keyboard is')
  // … and in the action row once it is
  const actions = await read(ACTIONS)
  assert.equal((actions.match(/data-row-open/g) ?? []).length, 1)
  assert.match(actions, /export function FindingActions\(\{ finding: f, present \}: \{ finding: Finding; present\?: \(\) => string\[\] \}\)/, 'the finding is its prop')
  for (const id of ['finding-seen', 'finding-accept', 'finding-reopen', 'finding-entry', 'finding-reason-input']) {
    assert.match(actions, new RegExp(`data-testid="${id}"`), id)
    for (const rel of [ROW, TREE, ...PLACES]) assert.doesNotMatch(await read(rel), new RegExp(`data-testid="${id}"`), `${rel} offers ${id} itself`)
  }
  assert.equal((row.match(/<button\b/g) ?? []).length, 1, 'a row has no button of its own but "Open"')
  // "Ask the assistant" (decision 0361) is one more action of a finding: mounted there, once, for all three places
  assert.match(actions, /<AskAssistant finding=\{f\} className=\{FINDING_ACTION_CLASS\} \/>/)
  for (const rel of [ROW, TREE, ...PLACES]) assert.doesNotMatch(await read(rel), /AskAssistant/, `${rel} mounts it itself`)
})

test('a state colours a marker, never a sentence, in everything that shows findings', async () => {
  for (const rel of [...PLACES, TREE, ROW, ACTIONS]) {
    const lines = (await read(rel)).split(/\r?\n/)
    const hits = lines.map((l, i) => (TEXT_COLOUR.test(l) && !/^\s*import\b/.test(l) ? `${rel}:${i + 1}  ${l.trim().slice(0, 120)}` : null)).filter(Boolean)
    assert.deepEqual(hits, [], 'a state\'s colour on text')
  }
  // the marker is the step panel's dot, and the word of a severity takes its colour through the step panel's lead
  const marks = await read(MARKS)
  assert.match(marks, /import \{ StateDot \} from '\.\.\/panels\/StepLines'/)
  assert.match(marks, /return <StateDot state=\{severity\}/)
  assert.doesNotMatch(marks, TEXT_COLOUR)
  assert.match(await read(ROW), /className=\{leadClass\(/)
})
