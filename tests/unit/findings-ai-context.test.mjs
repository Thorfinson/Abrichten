// The AI assistant reads the list of findings the window shows (utils/findingsContext.ts, decision 0236): one function
// turns the list, with where the person stands with each finding, into text for the system prompt. Known answers, on an
// invented shelf unit "Regal" whose shelf reaches into its side and whose back panel has a cut-out off the part:
//  - an open finding stands with its severity, its check and the check's own sentence, worst first; a seen one says so;
//  - a finding an entry accepts stands apart, with the entry and its reason, never among the open ones; one that changed
//    since is open again and names the entry;
//  - what the statics sections of the context say already — a part's rating, the stability, the load balance — is not
//    repeated but counted, unless it is accepted (those sections do not say that); what they do not say is listed:
//    what lies on a part that carries nothing, a piece of several plates;
//  - a check that was not worked out is said; a list that is not there yet reads "not worked out", never "none";
//  - the lines keep a stated budget, and what does not fit is counted by open and accepted;
//  - the words are the window's, plural forms and all;
//  - one place builds it: the chat asks the one function, and nothing else in the assistant's context collects findings.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { app, translator } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const { collectFindings } = await app('renderer/src/utils/findings.ts')
const { applyStates, boardsById, findingMark } = await app('renderer/src/utils/findingStates.ts')
const { findingsContextText, FINDINGS_CONTEXT_BUDGET } = await app('renderer/src/utils/findingsContext.ts')
const { saidByStaticsSections, serializeProjectContext } = await app('renderer/src/services/chat.ts')
const { findingsOfProject, DEFAULT_FINDINGS_SETTINGS } = await app('renderer/src/utils/findingsDocument.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { translateFrom } = await app('renderer/src/services/contactText.ts')
const de = await translator('de')
const en = await translator('en')
// the German words as a plain object, for a translation without the i18n runtime
const deWords = JSON.parse(await readFile(srcPath('../../src/renderer/src/i18n/de.json', import.meta.url), 'utf8'))

const board = (id, w, h, d, [x, y, z], extra = {}) => ({
  id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#ccbb99', ...extra
})
// a carcass, a shelf 8 mm into the left side, a groove that is too deep, and a back panel with a cut-out off the part
const project = validateProject({
  id: 'regal', name: 'Regal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: [
    board('sl', 18, 700, 300, [0, 0, 0]), board('sr', 18, 700, 300, [582, 0, 0]),
    // the bottom with a groove deeper than the part
    board('boden', 564, 18, 300, [18, 0, 0], { machining: [{ id: 'm1', kind: 'groove', edge: 'e1', face: 'max', offset: 20, width: 8, depth: 30 }] }),
    board('deckel', 564, 18, 300, [18, 682, 0]),
    board('fb', 564, 18, 280, [10, 300, 0]),
    board('rw', 564, 664, 6, [18, 18, 300], { cutouts: [{ id: 'c1', shape: 'rect', x: 5000, z: 50, width: 40, depth: 40 }] })
  ] }]
})
const words = (t = de, lang = 'de') => ({ t, lang, unit: 'mm', part: (id) => id })
const SOURCES = { statics: null, drillings: null, crossChecks: null, suggested: null }
const checks = (sources = SOURCES, w = words()) => collectFindings(project, w, { ...sources, design: null })
const boards = boardsById(project)
const stated = (list, by = {}) => applyStates(list, boards, { acceptances: null, seen: null, ...by })
const KEY = 'collision:fb:sl'
const of = (list, key) => list.findings.find((f) => f.key === key)

test('open findings stand with severity, check and the check\'s sentence, worst first; accepted ones apart, with entry and reason', () => {
  const list = checks()
  const collision = of(list, KEY)
  const cutout = list.findings.find((f) => f.kind === 'cutout')
  assert.ok(collision && cutout, 'the fixture has a collision and a cut-out off its part')
  const open = findingsContextText(stated(list, { seen: { [cutout.key]: findingMark(cutout, boards) } }), de)
  const lines = open.split('\n')
  assert.equal(lines[0], `## Befunde der Prüfungen (die Liste, die das Fenster zeigt, in den Worten der Prüfungen; ihre Zeilen höchstens ${FINDINGS_CONTEXT_BUDGET} Zeichen)`)
  assert.match(lines[1], /^Offen, brauchen Aufmerksamkeit \(\d+ Befunde\):$/)
  const at = (text) => lines.findIndex((l) => l.includes(text))
  assert.equal(lines[at(collision.text)], `- [kritisch · Kollisionen] ${collision.text}`)
  assert.equal(lines[at(cutout.text)], `- [Warnung · Ausschnitte · gesehen] ${cutout.text}`, 'seen is said beside the check: it is still to do')
  assert.ok(at(collision.text) < at(cutout.text), 'worst first, as in the window')
  assert.doesNotMatch(open, /Angenommen/)
  assert.ok(lines.at(-1).startsWith('Gesammelt aus den Prüfungen der App'), 'the list\'s limits are said with it')

  // an entry accepts the collision: it leaves the open ones and stands apart with the entry and the reason
  const acceptance = { key: KEY, entryId: 'E3', reason: 'Nut wird\nvor Ort gefräst', mark: findingMark(collision, boards) }
  const accepted = findingsContextText(stated(list, { acceptances: [acceptance] }), de).split('\n')
  const head = accepted.findIndex((l) => l.startsWith('Angenommen (1 Befund): Die Person lässt ihn mit Begründung so'))
  assert.ok(head > 0)
  assert.equal(accepted[head + 1], `- [kritisch · Kollisionen] ${collision.text} – angenommen mit E3: Nut wird vor Ort gefräst`)
  assert.equal(accepted.filter((l) => l.includes(collision.text)).length, 1, 'named once, as accepted, never as open')
  assert.ok(accepted.slice(1, head).every((l) => !l.includes(collision.text)))
  // accepted as it was, and changed since: open again, and the entry is named
  const changed = findingsContextText(stated(list, { acceptances: [{ ...acceptance, mark: '0'.repeat(14) }] }), de)
  assert.ok(changed.includes(`- [kritisch · Kollisionen] ${collision.text} (Mit E3 angenommen, seither geändert: wieder offen)`))
  assert.doesNotMatch(changed, /Angenommen \(/)
  // in the other language the same list
  const english = findingsContextText(stated(checks(SOURCES, words(en, 'en')), { acceptances: [acceptance] }), en)
  assert.match(english, /\nAccepted \(1 finding\): the person leaves it as it is, with a reason/)
  assert.match(english, / – accepted by E3: Nut wird vor Ort gefräst\n/)
})

test('what the statics sections say already is counted, not repeated, unless it is accepted; what they do not say is listed', () => {
  // the whole list, every check worked out, as the window has it after its second stage
  const list = findingsOfProject(project, de, 'de', DEFAULT_FINDINGS_SETTINGS, null)
  const fromStatics = list.findings.filter((f) => saidByStaticsSections(f) && f.severity !== 'info')
  assert.ok(fromStatics.length > 0, 'the shelf pushed aside gives the statics something to say')
  const text = findingsContextText(stated(list), de, { said: saidByStaticsSections })
  for (const f of fromStatics) assert.ok(!text.includes(f.text), `repeated: ${f.text}`)
  assert.ok(text.includes(`${fromStatics.length} weitere${fromStatics.length === 1 ? 'r Befund der Statik und der Standsicherheit steht' : ' Befunde der Statik und der Standsicherheit stehen'} oben in den Abschnitten zur Statik`), text)
  assert.ok(text.includes(of(list, KEY).text), 'a finding of another check is listed')
  // without the rule every finding that asks for attention is listed
  const all = findingsContextText(stated(list), de)
  for (const f of fromStatics) assert.ok(all.includes(f.text))
  assert.doesNotMatch(all, /oben in den Abschnitten zur Statik/)
  // the statics sections of the same context do say them: the part is named there
  const sections = serializeProjectContext(project, 'de', DEFAULT_FINDINGS_SETTINGS.payloadKg)
  for (const f of fromStatics.filter((x) => x.detail.view === 'statics')) assert.ok(sections.split('Statik-Warnungen')[1]?.includes(f.partIds[0]), f.key)
  if (fromStatics.some((x) => x.key === 'statics:balance')) assert.match(sections, /Lastbilanz: /)
  if (fromStatics.some((x) => x.kind === 'stability')) assert.ok(sections.includes(de('sim.stability.title')))
  // an accepted finding of the statics is named as accepted: the statics sections do not know that
  const one = fromStatics[0]
  const accepted = findingsContextText(stated(list, { acceptances: [{ key: one.key, entryId: 'E7', reason: 'wird verstärkt', mark: findingMark(one, boards) }] }), de, { said: saidByStaticsSections })
  assert.ok(accepted.includes(`${one.text} – angenommen mit E7: wird verstärkt`))

  // the rule itself: a part's rating, the stability and the balance are said by the statics sections; these are not
  const f = (key, kind, detail) => ({ key, kind, detail })
  assert.equal(saidByStaticsSections(f('statics:fb', 'statics', { view: 'statics', boardId: 'fb' })), true)
  assert.equal(saidByStaticsSections(f('statics:balance', 'statics', { view: 'stability' })), true)
  assert.equal(saidByStaticsSections(f('stability:fb,sl', 'stability', { view: 'stability' })), true)
  assert.equal(saidByStaticsSections(f('racking:fb,sl', 'stability', { view: 'stability' })), true)
  assert.equal(saidByStaticsSections(f('statics:onIdle:blende', 'statics', { view: 'statics', boardId: 'blende' })), false, 'what lies on a part that carries nothing')
  assert.equal(saidByStaticsSections(f('statics:facing:blende', 'statics', { view: 'card' })), false, 'a facing counted as a support')
  assert.equal(saidByStaticsSections(f('piece:a,b', 'statics', { view: 'card' })), false, 'a piece of several plates')
  assert.equal(saidByStaticsSections(f(KEY, 'collision', { view: 'collision' })), false)
})

test('not worked out is said and never reads as "none"; the lines keep their budget and what does not fit is counted', () => {
  // no list yet: before the window's first run
  const none = findingsContextText(null, de)
  assert.match(none, /Die Prüfungen sind noch nicht berechnet\. Über Befunde ist hier nichts gesagt; das heißt nicht, dass es keine gibt\./)
  assert.doesNotMatch(none, /Kein offener Befund/)
  // the statics and the drilling list not worked out: named
  const pending = findingsContextText(stated(checks({ crossChecks: null, suggested: null })), de)
  assert.match(pending, /\nNoch nicht berechnet: Statik, Standsicherheit, Bohrungen\n/)
  assert.match(pending, /\nNicht vorhanden: Entwurfseinträge, Querprüfungen\n/)
  // an acceptance whose check was not worked out: not known, said
  const waiting = findingsContextText(stated(checks({ crossChecks: null, suggested: null }), { acceptances: [{ key: 'statics:boden', entryId: 'E2', reason: 'wird verstärkt', mark: 'aa' }] }), de)
  assert.match(waiting, /\n1 Annahme zu einer Prüfung, die nicht berechnet oder nicht vorhanden ist: ob ihr Befund noch gemeldet wird, ist nicht bekannt\n/)
  // nothing that asks for attention: said, with what that is worth
  const calm = findingsContextText(stated({ findings: checks().findings.filter((f) => f.severity === 'info'), pending: [], absent: [] }), de)
  assert.match(calm, /\nKein offener Befund in dieser Liste\. Das ist kein Nachweis, dass es hält\.\n/)
  assert.match(calm, /\n\d+ Befunde? nur zur Kenntnis \(etwa der Stand der Freigabe\) (ist|sind) hier nicht aufgeführt\.\n/)

  // a small budget: lines are taken worst first while they fit, the rest is counted, by open and accepted
  const list = checks()
  const asking = list.findings.filter((f) => f.severity !== 'info')
  assert.ok(asking.length >= 3)
  const last = asking.at(-1)
  const full = stated(list, { acceptances: [{ key: last.key, entryId: 'E9', reason: 'bleibt so', mark: findingMark(last, boards) }] })
  const firstLine = findingsContextText(full, de).split('\n')[2]
  const tight = findingsContextText(full, de, { budget: firstLine.length + 1 })
  assert.ok(tight.includes(firstLine), 'the worst finding fits')
  const said = /Nicht aufgeführt, weil die Zeilen sonst zu lang würden: (\d+) offene und (\d+) angenommene Befunde\./.exec(tight)
  assert.deepEqual(said?.slice(1).map(Number), [asking.length - 2, 1], tight)
  assert.equal(tight.split('\n').filter((l) => l.startsWith('- [')).length, 1)
  assert.match(tight.split('\n')[0], new RegExp(`höchstens ${firstLine.length + 1} Zeichen`))
  assert.doesNotMatch(findingsContextText(full, de), /Nicht aufgeführt, weil/)
})

test('the words are the window\'s: a translation without plural forms would give raw keys', () => {
  const list = stated(checks())
  const plain = findingsContextText(list, translateFrom(deWords))
  assert.match(plain, /findings\.ai\.open/, 'the one function is asked with the i18n runtime\'s t, as the chat does')
  assert.doesNotMatch(findingsContextText(list, de), /findings\.[a-zA-Z.]+/)
})

test('one place builds it: the chat asks the one function, and nothing else in the assistant\'s context collects findings', async () => {
  const read = (path) => readFile(srcPath(`../../src/renderer/src/${path}`, import.meta.url), 'utf8')
  const chat = await read('components/ai/ChatPanel.tsx')
  // the list comes from the one hook, with the rule of what the statics sections say, and goes into the prompt once
  assert.match(chat, /const findingsContext = useFindingsContext\(saidByStaticsSections\)/)
  assert.equal(chat.match(/findingsRef\.current\(\)/g).length, 1)
  // what the assistant is told has one place since spec 11 (assistant/context.ts): the chat hands it the list of
  // findings and the entries, and there the project comes first, then the findings, then the entries, as before
  assert.match(chat, /assistantContext\(\{[^}]*findings: findingsRef\.current\(\),\s*entries: designAiContext\(/)
  const context = await read('assistant/context.ts')
  assert.match(context, /projectStateContext\([^\n]*\) \+\s*`\\n\$\{input\.findings\}\\n` \+\s*input\.entries/)
  assert.match(context, /stable: assistantRules\(project, language\)/)
  // the hook: the window's list (useFindings), the i18n runtime's t, the one text function; no check of its own
  const hook = await read('components/findings/useFindingsContext.ts')
  assert.match(hook, /const \{ t \} = useTranslation\(\)/)
  assert.match(hook, /const list = useFindings\(\)/)
  assert.match(hook, /findingsContextText\(list, /)
  // nothing else of the assistant's context collects findings, and the text function runs no check
  for (const file of ['components/ai/ChatPanel.tsx', 'assistant/context.ts', 'assistant/loop.ts', 'services/chat.ts', 'design/designAi.ts', 'design/designView.ts', 'components/findings/useFindingsContext.ts', 'utils/findingsContext.ts']) {
    assert.doesNotMatch(await read(file), /collectFindings|findingsOfProject|applyStates\(/, `${file} builds findings of its own`)
  }
  for (const file of ['utils/findingsContext.ts', 'components/findings/useFindingsContext.ts']) assert.doesNotMatch(await read(file), /from '[^']*\/design\//, `${file} imports the design module`)
})
