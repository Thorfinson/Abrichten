// Guards the printed list of findings (utils/findings.ts findingsPrintHtml, decision 0334): it is grouped as the
// window's list is — by check, worst check first, and within a check by part where a part has several findings —
// with every check and every part unfolded, each finding with its whole sentence and its parts by number and name.
// Before, the page was one flat table, worst first, with the check repeated in a column of every row. The export
// document `findings` is the same page (tests/unit/findings-document.test.mjs holds that, byte for byte).
// Invented findings of a shelf "Musterregal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { findingsPrintHtml } = await app('renderer/src/utils/findings.ts')
const { groupFindings } = await app('renderer/src/utils/findingGroups.ts')
const de = await translator('de')

const TITLES = { s1: 'Regal 2 Musterseite links', b: 'Regal 1 Musterboden', f: 'Regal 4 Musterfach' }
const words = { t: de, lang: 'de', unit: 'mm', part: (id) => TITLES[id] ?? id }
const finding = (key, kind, severity, parts, text, extra = {}) => ({ key, kind, severity, certainty: 'decided', partIds: parts, text, detail: { view: 'card' }, ...extra })

/** As the list gives them: worst first, then by check */
const FINDINGS = [
  finding('statics:s1', 'statics', 'critical', ['s1'], 'Regal 2 Musterseite links: ohne Auflager'),
  finding('reach:j1', 'reach', 'critical', ['b', 's1'], 'Holzschraube durch Regal 1 Musterboden: Regal 2 Musterseite links (Schritt 1) ist im Weg (2 Stück)', { step: 1, certainty: 'unsure' }),
  finding('drilling:b:j1:edge', 'drilling', 'warning', ['b', 's1'], 'Regal 1 Musterboden: Schraube mit Regal 2 Musterseite links · die Auflage ist zu kurz für einen Randabstand von 50 mm – über die Länge verteilt'),
  finding('drilling:b:j2:edge', 'drilling', 'warning', ['b', 'f'], 'Regal 1 Musterboden: Schraube mit Regal 4 Musterfach · die Teile berühren sich nicht – keine Bohrungen'),
  finding('drilling:f:j3:jig', 'drilling', 'warning', ['f'], 'Regal 4 Musterfach: Reihenhöhen sind geschätzt – vor dem Bohren prüfen'),
  finding('statics:onIdle:s1', 'statics', 'unknown', ['s1', 'f'], 'Regal 2 Musterseite links sieht aus wie eine Blende, und Regal 4 Musterfach liegt darauf'),
  finding('build:st1:notChecked', 'buildState', 'notChecked', ['s1', 'b'], 'In diesem Schritt nicht geprüft: Regal 2 Musterseite links, Regal 1 Musterboden', { step: 0 }),
  finding('release', 'release', 'info', [], 'Entwurf – nicht freigegeben')
]
const list = (pending = []) => ({ findings: FINDINGS, pending, absent: ['design'] })

/** The rows of the table in their order: a check's heading, a part's heading, a finding (by its sentence) */
function rows(html) {
  return [...html.matchAll(/<tr data-(check|part-group|severity)(?:="([^"]*)")?>(.*?)<\/tr>/g)].map(([, what, value, inner]) => {
    const text = inner.replace(/<[^>]+>/g, '\t').split('\t').map((s) => s.trim()).filter(Boolean)
    return what === 'check' ? `# ${value} | ${text.join(' ')}` : what === 'part-group' ? `## ${text.join(' ')}` : `${value} | ${text.join(' | ')}`
  })
}

test('the page is grouped as the window\'s list: a heading per check with its counts, a heading per part with several findings', () => {
  const html = findingsPrintHtml('Musterregal', list(), FINDINGS, words)
  assert.deepEqual(rows(html), [
    '# statics | Statik – 1 kritisch, 1 nicht bekannt',
    '## Regal 2 Musterseite links – 2 Befunde',
    'critical | kritisch | Regal 2 Musterseite links | Regal 2 Musterseite links: ohne Auflager',
    'unknown | nicht bekannt | Regal 2 Musterseite links, Regal 4 Musterfach | Regal 2 Musterseite links sieht aus wie eine Blende, und Regal 4 Musterfach liegt darauf',
    '# reach | Erreichbarkeit – 1 kritisch',
    'critical | kritisch | (unsicher) | Regal 1 Musterboden, Regal 2 Musterseite links | Schritt 2 | Holzschraube durch Regal 1 Musterboden: Regal 2 Musterseite links (Schritt 1) ist im Weg (2 Stück)',
    '# drilling | Bohrungen – 3 Warnung',
    '## Regal 1 Musterboden – 2 Befunde',
    'warning | Warnung | Regal 1 Musterboden, Regal 2 Musterseite links | Regal 1 Musterboden: Schraube mit Regal 2 Musterseite links · die Auflage ist zu kurz für einen Randabstand von 50 mm – über die Länge verteilt',
    'warning | Warnung | Regal 1 Musterboden, Regal 4 Musterfach | Regal 1 Musterboden: Schraube mit Regal 4 Musterfach · die Teile berühren sich nicht – keine Bohrungen',
    'warning | Warnung | Regal 4 Musterfach | Regal 4 Musterfach: Reihenhöhen sind geschätzt – vor dem Bohren prüfen',
    '# buildState | Bauzustand – 1 nicht geprüft',
    'notChecked | nicht geprüft | Regal 2 Musterseite links, Regal 1 Musterboden | Schritt 1 | In diesem Schritt nicht geprüft: Regal 2 Musterseite links, Regal 1 Musterboden',
    '# release | Freigabe – 1 zur Kenntnis',
    'info | zur Kenntnis | ganzes Modell | Entwurf – nicht freigegeben'
  ])
  // the same order as the window's groups, every finding once, each with its whole sentence
  assert.deepEqual([...html.matchAll(/<tr data-check="([^"]+)"/g)].map((m) => m[1]), groupFindings(FINDINGS).map((g) => g.kind))
  assert.equal((html.match(/<tr data-severity="/g) ?? []).length, FINDINGS.length)
  for (const f of FINDINGS) assert.ok(html.includes(f.text.replace(/&/g, '&amp;')), f.key)
  // no id of a part is written into the page
  assert.doesNotMatch(html, /\bs1\b|data-part="/)
  assert.match(html, /<h1>Befunde – Musterregal<\/h1>/)
  assert.match(html, /8 von 8 gezeigt/)
})

test('what the window\'s filters leave is grouped the same way; a check without a finding left has no heading', () => {
  const shown = FINDINGS.filter((f) => f.kind === 'drilling' || f.kind === 'release')
  const html = findingsPrintHtml('Musterregal', list(), shown, words)
  assert.deepEqual([...html.matchAll(/<tr data-check="([^"]+)"/g)].map((m) => m[1]), ['drilling', 'release'])
  assert.equal((html.match(/<tr data-severity="/g) ?? []).length, 4)
  assert.match(html, /4 von 8 gezeigt/)
  // nothing shown: the table is empty, and the page still says what it is
  const none = findingsPrintHtml('Musterregal', list(), [], words)
  assert.deepEqual(rows(none), [])
  assert.match(none, /0 von 8 gezeigt/)
})

test('a check still being worked out says so in its heading, and the foot names every such check: never "nothing found"', () => {
  const html = findingsPrintHtml('Musterregal', list(['statics', 'stability']), FINDINGS, words)
  assert.ok(rows(html).includes('# statics | Statik – 1 kritisch, 1 nicht bekannt – noch nicht berechnet'))
  // the stability has no finding yet: no heading that could read as a result, and the foot says it is not worked out
  assert.doesNotMatch(html, /data-check="stability"/)
  assert.match(html, /<p>Noch nicht berechnet: Statik, Standsicherheit<\/p>/)
  assert.match(html, /<p>Nicht vorhanden: Entwurfseinträge<\/p>/)
})
