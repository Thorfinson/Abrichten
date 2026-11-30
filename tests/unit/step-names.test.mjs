// Guards the names of the step list (utils/stepNames, decision 0326): steps that follow each other and share a leading
// part — up to and including ": " or " › " — form a run, whose header says that part once while each row says what
// differs; a step that shares none stands on its own with its whole title. A title is free text: the rule works on
// plain text and does nothing where nothing is shared. Invented titles.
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
const { sharedLead, stepRuns, rowName, leadLabel, titleKind, runOf, LEAD_SEPARATORS } = await import('../../src/renderer/src/utils/stepNames.ts')

test('two titles share the longest leading part that ends in a separator and leaves each something of its own', () => {
  assert.deepEqual([...LEAD_SEPARATORS], [': ', ' › '])
  // the path, not only the kind
  assert.equal(sharedLead('Unterbau: Musterschrank › Rahmen, Abschnitt 1', 'Unterbau: Musterschrank › Rahmen, Abschnitt 4 (5)'), 'Unterbau: Musterschrank › ')
  // only the kind where the paths part
  assert.equal(sharedLead('Korpus: Musterschrank › Musterboden', 'Korpus: Musterregal › Musterseite'), 'Korpus: ')
  assert.equal(sharedLead('Korpus: Musterregal', 'Korpus: Musterschrank'), 'Korpus: ')
  // a path of another depth shares what both begin with
  assert.equal(sharedLead('Unterbau: Musterschrank › Rahmen', 'Unterbau: Musterschrank › Aufsatz › Rahmen'), 'Unterbau: Musterschrank › ')
  // a comma and a dash close no leading part: what follows them is the step's own name
  assert.equal(sharedLead('Musterregal, Abschnitt 1', 'Musterregal, Abschnitt 2'), '')
  assert.equal(sharedLead('Musterregal – verschrauben', 'Musterregal – leimen'), '')
  // the same letters are no shared part
  assert.equal(sharedLead('Sockel', 'Sockel (2)'), '')
  assert.equal(sharedLead('Musterregal aufstellen', 'Musterregal ausrichten'), '')
  // nothing shared, nothing to say
  assert.equal(sharedLead('Korpus: Musterregal', 'Rückwand: Musterregal'), '')
  assert.equal(sharedLead('', ''), '')
  // a title that is only the leading part has nothing of its own: no run from it
  assert.equal(sharedLead('Korpus: ', 'Korpus: Musterregal'), '')
  assert.equal(sharedLead('Korpus: Musterregal › ', 'Korpus: Musterregal › Musterboden'), 'Korpus: ')
  // a separator at the very start is no leading part
  assert.equal(sharedLead(': Musterregal', ': Musterschrank'), '')
  // two steps with the same title share its leading part
  assert.equal(sharedLead('Korpus: Musterregal', 'Korpus: Musterregal'), 'Korpus: ')
})

test('steps that follow each other and share a leading part are a run; the others stand on their own', () => {
  const titles = [
    'Sockel',                                              // 0
    'Unterbau: Musterschrank › Rahmen, Abschnitt 1',       // 1
    'Unterbau: Musterschrank › Rahmen, Abschnitt 4',       // 2
    'Unterbau: Musterschrank › Rahmen, Abschnitt 1 (2)',   // 3
    'Sockel (2)',                                          // 4
    'Unterbau: Musterschrank › Rahmen, Abschnitt 2',       // 5
    'Korpus: Musterschrank › Musterboden',                 // 6
    'Korpus: Musterschrank › Musterseite (2)',             // 7
    'Arbeitsplatte',                                       // 8
    'Arbeitsplatte (2)'                                    // 9
  ]
  const runs = stepRuns(titles)
  assert.deepEqual(runs, [
    { from: 0, to: 0, lead: '' },
    { from: 1, to: 3, lead: 'Unterbau: Musterschrank › ' },
    { from: 4, to: 4, lead: '' },
    // one step of the same kind between others: on its own, with its whole title
    { from: 5, to: 5, lead: '' },
    { from: 6, to: 7, lead: 'Korpus: Musterschrank › ' },
    { from: 8, to: 8, lead: '' },
    { from: 9, to: 9, lead: '' }
  ])
  // every step is in exactly one, in order
  assert.deepEqual(runs.flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, k) => r.from + k)), titles.map((_, i) => i))
  // what the rows of a run say: only what differs — never the same text twice in a row for two different titles
  const run = runs[1]
  const rows = titles.slice(run.from, run.to + 1).map((t) => rowName(t, run.lead))
  assert.deepEqual(rows, ['Rahmen, Abschnitt 1', 'Rahmen, Abschnitt 4', 'Rahmen, Abschnitt 1 (2)'])
  // the lead and the row together are the title
  for (let i = run.from; i <= run.to; i++) assert.equal(run.lead + rowName(titles[i], run.lead), titles[i])
  assert.equal(runOf(runs, 2), runs[1])
  assert.equal(runOf(runs, 4), runs[2])
  assert.equal(runOf(runs, 99), undefined)
})

test('a run takes the longest part its first two steps share and goes on while the next title begins with it', () => {
  // the first two share the path: the third, of another path, ends the run
  assert.deepEqual(stepRuns(['Korpus: Musterschrank › A', 'Korpus: Musterschrank › B', 'Korpus: Musterregal › C']), [
    { from: 0, to: 1, lead: 'Korpus: Musterschrank › ' },
    { from: 2, to: 2, lead: '' }
  ])
  // the first two share only the kind: every step of that kind after them belongs to the run
  assert.deepEqual(stepRuns(['Korpus: Musterregal › C', 'Korpus: Musterschrank › A', 'Korpus: Musterschrank › B', 'Fronten']), [
    { from: 0, to: 2, lead: 'Korpus: ' },
    { from: 3, to: 3, lead: '' }
  ])
  // a title that is only the leading part does not go on a run
  assert.deepEqual(stepRuns(['Korpus: Musterregal › A', 'Korpus: Musterregal › B', 'Korpus: Musterregal › ']), [
    { from: 0, to: 1, lead: 'Korpus: Musterregal › ' },
    { from: 2, to: 2, lead: '' }
  ])
})

test('free text: nothing shared gives no run, and renaming a step takes it out of its run', () => {
  const free = ['Zuerst die Musterwand ausmessen', 'Dann das Musterregal aufstellen', 'Schritt 3', 'Schritt 4', '']
  assert.deepEqual(stepRuns(free), free.map((_, i) => ({ from: i, to: i, lead: '' })))
  assert.deepEqual(stepRuns([]), [])
  assert.deepEqual(stepRuns(['Korpus: Musterregal']), [{ from: 0, to: 0, lead: '' }])
  const before = stepRuns(['Korpus: Musterregal › A', 'Korpus: Musterregal › B', 'Korpus: Musterregal › C'])
  assert.deepEqual(before, [{ from: 0, to: 2, lead: 'Korpus: Musterregal › ' }])
  // the middle one renamed: three steps on their own, each with its whole title
  assert.deepEqual(stepRuns(['Korpus: Musterregal › A', 'Hier leimen', 'Korpus: Musterregal › C']), [0, 1, 2].map((i) => ({ from: i, to: i, lead: '' })))
})

test('a header says the leading part without its closing separator; the kind before ": " is told apart', () => {
  assert.equal(leadLabel('Unterbau: Musterschrank › '), 'Unterbau: Musterschrank')
  assert.equal(leadLabel('Korpus: '), 'Korpus')
  assert.equal(leadLabel(''), '')
  assert.deepEqual(titleKind('Korpus: Musterschrank › Musterboden'), { kind: 'Korpus:', rest: 'Musterschrank › Musterboden' })
  assert.deepEqual(titleKind('Unterbau: Musterschrank'), { kind: 'Unterbau:', rest: 'Musterschrank' })
  // no kind: all of it is the name
  assert.deepEqual(titleKind('Sockel (2)'), { kind: '', rest: 'Sockel (2)' })
  assert.deepEqual(titleKind('Korpus'), { kind: '', rest: 'Korpus' })
  assert.deepEqual(titleKind(': Musterregal'), { kind: '', rest: ': Musterregal' })
  assert.deepEqual(titleKind('Korpus: '), { kind: '', rest: 'Korpus: ' })
  // kind and rest together are the title
  for (const title of ['Korpus: Musterschrank › Musterboden', 'Sockel (2)', 'Hinweis: erst ausrichten: dann schrauben']) {
    const { kind, rest } = titleKind(title)
    assert.equal(kind ? `${kind} ${rest}` : rest, title)
  }
  assert.equal(rowName('Sockel (2)', ''), 'Sockel (2)')
  assert.equal(rowName('Sockel (2)', 'Korpus: '), 'Sockel (2)')
})

test('a plan the size the app is made for: most rows lose their shared words, and no two neighbours of a run read alike', () => {
  // 40 steps of one path with counters, single steps of other kinds between them
  const titles = []
  for (let i = 0; i < 40; i++) {
    titles.push(`Unterbau: Musterschrank › Rahmen, Abschnitt ${1 + (i % 5)}${i >= 5 ? ` (${1 + Math.floor(i / 5)})` : ''}`)
    if (i % 9 === 8) titles.push(i % 2 ? 'Sockel' : `Sockel (${i})`)
  }
  const runs = stepRuns(titles)
  const inRun = runs.filter((r) => r.lead)
  assert.equal(inRun.length, 5)
  assert.ok(inRun.every((r) => r.lead === 'Unterbau: Musterschrank › '))
  for (const r of inRun) {
    const rows = titles.slice(r.from, r.to + 1).map((t) => rowName(t, r.lead))
    assert.equal(new Set(rows).size, rows.length)
    assert.ok(rows.every((x) => x.length <= 'Rahmen, Abschnitt 5 (8)'.length))
  }
})

test('the step list is a tree of tree items with one tab stop; its keys are the tree keys, taken before the stepping keys', async () => {
  const { readFile } = await import('node:fs/promises')
  const { srcPath } = await import('./src-paths.mjs')
  const src = (await readFile(srcPath('../../src/renderer/src/components/panels/AssemblyWorkspace.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  assert.match(src, /role="tree"/)
  assert.ok((src.match(/role="treeitem"/g) ?? []).length >= 2, 'the rows of the steps and the headers of the runs')
  assert.match(src, /aria-level=\{level\}/)
  assert.match(src, /aria-expanded=\{open\}/)
  assert.match(src, /treeStep\(/)
  assert.match(src, /r\.tabIndex = r === stop \? 0 : -1/, 'one tab stop')
  // the workspace's stepping keys listen on the window before any element sees a key: the list's keys are taken there,
  // by a listener added when the module loads (before every listener a component adds), and go no further
  assert.match(src, /^if \(typeof window !== 'undefined'\) window\.addEventListener\('keydown', onStepListKey, true\)$/m)
  assert.match(src, /e\.stopImmediatePropagation\(\)/)
  // a click with the pointer leaves the keys with the workspace
  assert.match(src, /if \(e\.detail > 0\) e\.currentTarget\.blur\(\)/)
  // the names are not cut: no truncate and no line clamp on a row of the list
  const list = src.slice(src.indexOf('export function AssemblyStepList'), src.indexOf('export function AssemblyTimeline'))
  assert.ok(list.length > 1000)
  assert.doesNotMatch(list, /\btruncate\b|line-clamp|text-ellipsis/)
})
