// Every finding in German and English (spec 13, part P3e; decision 0434): the one list of findings (utils/findings)
// says every text a person wrote that a finding names through the resolver handed in, and nothing that tells one
// finding from another reads a text. Known answers on invented projects "Musterküche" and "Musterregal", their texts
// written in German, most of them in English beside them:
//  - the same list in both languages: the same keys in the same order, the same marks (utils/findingStates), the same
//    groups — although the parts' names sort the other way round in English;
//  - a finding seen or accepted (by an entry) in one language is seen or accepted in the other;
//  - the names in each language: a part by its label and name, a key dimension's name, a compensating part's note, an
//    appliance's source and connection zone, where an estimated weight comes from, a further zone of a room element, a cut-out's purpose; a name with no
//    text in the language in the other one with its tag, one a script wrote with "†"; a project that states no language
//    for its texts as written;
//  - the document in one language: the texts as a print says them (an older text's newer side with its tag), the head
//    line that counts them and the foot note for "†";
//  - a cross-check's difference names its part by the same key whichever language the outputs named it in.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { textHash } = await app('renderer/src/utils/texts.ts')
const { collectFindings } = await app('renderer/src/utils/findings.ts')
const { findingWords, findingsOfProject, findingsHtml } = await app('renderer/src/utils/findingsDocument.ts')
const { applyStates, boardsById, findingMark, findingsNow } = await app('renderer/src/utils/findingStates.ts')
const { groupFindings } = await app('renderer/src/utils/findingGroups.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { crossCheckFindings } = await app('renderer/src/components/findings/crossCheckSource.ts')
const tDe = await translator('de'), tEn = await translator('en')

/** The record of a translation made to match `original`; `extra`: ahead, unread */
const made = (text, original, extra = {}) => ({ text, of: textHash(original), ...extra })
const en = (records) => ({ translations: { en: records } })
const board = (id, name, [x, y, z], [w, h, d], extra = {}) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#d2b48c', ...extra
})

/**
 * "Musterküche", its texts in German: a base cabinet and a wall cabinet whose parts collide (in English the wall
 * cabinet's word sorts after the base cabinet's, in German before it), a part that should compensate a key dimension
 * but compensates along another axis, and an oven whose estimated requirements say where they come from and name a
 * connection zone that the back panel reaches into; its estimated weight says where it comes from.
 */
function musterkueche(textLanguage = 'de') {
  return validateProject({
    formatVersion: 2, id: 'mk', name: 'Musterküche', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    ...(textLanguage ? { textLanguage } : {}),
    ...en({ name: made('Sample kitchen', 'Musterküche') }),
    assemblies: [
      { id: 'u', name: 'Unterschrank', shortName: 'Unterschrank', visible: true, joints: [], ...en({ name: made('Base cabinet', 'Unterschrank'), shortName: made('Base', 'Unterschrank') }), boards: [
        board('u-seite', 'Seite links', [2000, 0, 0], [18, 700, 300], en({ name: made('Left side', 'Seite links') })),
        board('u-boden', 'Boden', [2010, 0, 0], [564, 18, 300], en({ name: made('Bottom', 'Boden', { unread: 'script' }) })),
        board('fuss', 'Stellfuß', [2300, 0, 400], [40, 100, 40], {
          compensation: { kind: 'foot', axis: 'x', minusMm: 10, plusMm: 15, note: 'Stellfuß 100–125' },
          ...en({ name: made('Foot', 'Stellfuß'), 'compensation.note': made('Levelling foot 100–125', 'Stellfuß 100–125') })
        })
      ] },
      { id: 'h', name: 'Hängeschrank', shortName: 'Hängeschrank', visible: true, joints: [], ...en({ name: made('Wall cabinet', 'Hängeschrank'), shortName: made('Wall', 'Hängeschrank') }), boards: [
        // its German name changed after its English was made: the English is the older side
        board('h-seite', 'Seite', [3000, 1500, 0], [18, 700, 300], en({ name: made('Side', 'Seitenteil') })),
        // no English: it stands in German, with its tag
        board('h-zarge', 'Zarge', [3010, 1500, 0], [564, 18, 300])
      ] },
      { id: 'k', name: 'Hochschrank', shortName: 'Hochschrank', visible: true, joints: [], ...en({ name: made('Tall cabinet', 'Hochschrank'), shortName: made('Tall', 'Hochschrank') }), boards: [
        board('links', 'Seite links', [0, 0, 0], [18, 2000, 560], en({ name: made('Left side', 'Seite links') })),
        board('rechts', 'Seite rechts', [582, 0, 0], [18, 2000, 560], en({ name: made('Right side', 'Seite rechts') })),
        board('rw', 'Rückwand', [0, 0, -10], [600, 2000, 8], en({ name: made('Back panel', 'Rückwand') })),
        board('ofen', 'Musterofen', [20, 800, 0], [560, 590, 550], {
          role: 'appliance', weightKg: 34, weightBasis: { status: 'estimated', source: 'Datenblatt S. 3' },
          installation: { source: 'Anleitung S. 4', status: 'estimated', connections: [{ name: 'Stromanschluss', x: 0, y: 0, z: -20, width: 100, height: 100, depth: 20 }] },
          ...en({ name: made('Sample oven', 'Musterofen'), 'installation.source': made('Manual p. 4', 'Anleitung S. 4'), 'installation.connections[0].name': made('Power connection', 'Stromanschluss'),
            'weightBasis.source': made('Data sheet p. 3', 'Datenblatt S. 3') })
        })
      ] }
    ],
    keyDimensions: [
      { id: 'k1', name: 'Bodenstärke', a: { boardId: 'u-boden', face: '-y' }, b: { boardId: 'u-boden', face: '+y' }, target: 18, minus: 0, plus: 0, compensatedBy: 'fuss',
        ...en({ name: made('Bottom thickness', 'Bodenstärke') }) }
    ]
  })
}

/** The checks that cost a run are not asked: what is said is said from the model alone */
const SOURCES = { statics: null, drillings: null, crossChecks: null, suggested: null, design: null }
const list = (p, lang) => collectFindings(p, findingWords(p, lang === 'de' ? tDe : tEn, lang), SOURCES)
const keys = (l) => l.findings.map((f) => f.key)
const byKey = (l, key) => l.findings.find((f) => f.key === key)
const grouping = (l) => groupFindings(l.findings, l.pending).map((g) => [g.kind, g.children.map((c) => (c.type === 'part' ? ['part', c.partId, c.findings.map((f) => f.key)] : c.finding.key))])

test('the same list in both languages: the same keys in the same order, the same marks, the same groups', () => {
  const p = musterkueche()
  const de = list(p, 'de'), eng = list(p, 'en')
  assert.ok(de.findings.length >= 5, keys(de).join(' '))
  assert.deepEqual(keys(eng), keys(de))
  const boards = boardsById(p)
  assert.deepEqual(eng.findings.map((f) => findingMark(f, boards)), de.findings.map((f) => findingMark(f, boards)))
  assert.deepEqual(grouping(eng), grouping(de))
  assert.deepEqual([eng.pending, eng.absent], [de.pending, de.absent])
  // the two collisions: the wall cabinet's first in both languages (by the names as the file holds them) — by their
  // words, English would put the base cabinet's first
  const collisions = eng.findings.filter((f) => f.kind === 'collision')
  assert.deepEqual(collisions.map((f) => f.partIds[0].slice(0, 2)), ['h-', 'u-'])
  assert.ok(collisions[0].text.localeCompare(collisions[1].text) > 0, `${collisions[0].text} sorts after ${collisions[1].text} by its words`)
  // the marks the window and an entry compare with are the same too
  const nowDe = findingsNow(de, p), nowEn = findingsNow(eng, p)
  for (const k of keys(de)) assert.equal(nowEn.get(k)?.mark, nowDe.get(k)?.mark, k)
})

test('a finding seen or accepted in one language is seen or accepted in the other', () => {
  const p = musterkueche()
  const boards = boardsById(p)
  const de = list(p, 'de')
  const comp = byKey(de, 'compensation:k1'), collision = de.findings.find((f) => f.kind === 'collision')
  const by = {
    acceptances: [{ key: comp.key, entryId: 'E1', reason: 'Der Fuß wird gedreht eingebaut', mark: findingMark(comp, boards) }],
    seen: { [collision.key]: findingMark(collision, boards) }
  }
  for (const lang of ['de', 'en']) {
    const stated = applyStates(list(p, lang), boards, by)
    assert.equal(byKey(stated, comp.key).state, 'accepted', lang)
    assert.equal(byKey(stated, comp.key).acceptance.entryId, 'E1', lang)
    assert.equal(byKey(stated, collision.key).state, 'seen', lang)
    assert.deepEqual([stated.waiting, stated.unneeded], [[], []], lang)
  }
})

test('the names in each language: parts, a key dimension, a note, a source and a connection zone', () => {
  const p = musterkueche()
  const de = list(p, 'de'), eng = list(p, 'en')
  const collision = (l, prefix) => l.findings.find((f) => f.kind === 'collision' && f.partIds[0].startsWith(prefix)).text
  assert.match(collision(de, 'u-'), /^Unterschrank 1 Seite links × Unterschrank 2 Boden: /)
  // a name a script wrote and no person read carries "†"
  assert.match(collision(eng, 'u-'), /^Base 1 Left side × Base 2 Bottom†: /)
  // no English: the German name with its tag; an older English stands as it is (the window marks it beside the text)
  assert.match(collision(de, 'h-'), /^Hängeschrank 1 Seite × Hängeschrank 2 Zarge: /)
  assert.match(collision(eng, 'h-'), /^Wall 1 Side × Wall 2 Zarge \[DE\]: /)

  assert.match(byKey(de, 'compensation:k1').text, /^K1 Bodenstärke: Unterschrank 3 Stellfuß gleicht in einer anderen Richtung aus \(.*\(Stellfuß 100–125\)\)$/)
  assert.match(byKey(eng, 'compensation:k1').text, /^K1 Bottom thickness: Base 3 Foot .*\(Levelling foot 100–125\)\)$/)

  assert.match(byKey(de, 'installation:estimated:ofen').text, /^Hochschrank 4 Musterofen: Die Einbauvorgaben sind geschätzt: vom Assistenten übernommen \(Anleitung S\. 4\)/)
  assert.match(byKey(eng, 'installation:estimated:ofen').text, /^Tall 4 Sample oven: The installation requirements are estimated: filled in by the assistant \(Manual p\. 4\)/)
  assert.match(byKey(de, 'installation:ofen').text, /^Hochschrank 4 Musterofen: Stromanschluss: nicht frei – Hochschrank 3 Rückwand$/)
  assert.match(byKey(eng, 'installation:ofen').text, /^Tall 4 Sample oven: Power connection: not free – Tall 3 Back panel$/)

  // where an estimated weight comes from (a citation, said as the resolver says a quote)
  assert.match(byKey(de, 'statics:weightEstimated:ofen').text, /Quelle: Datenblatt S. 3$/)
  assert.match(byKey(eng, 'statics:weightEstimated:ofen').text, /Source: Data sheet p. 3$/)

  // a project that states no language for its texts: every text as written, without a tag or a mark, in either window
  const plain = musterkueche(null)
  assert.match(collision(list(plain, 'en'), 'h-'), /^Hängeschrank 1 Seite × Hängeschrank 2 Zarge: /)
  assert.match(byKey(list(plain, 'en'), 'compensation:k1').text, /^K1 Bodenstärke: Unterschrank 3 Stellfuß .*\(Stellfuß 100–125\)\)$/)
  assert.deepEqual(keys(list(plain, 'en')), keys(de))
})

/**
 * "Musterregal" in a room: a socket whose further zone ("Kabel") the plinth enters, and a back panel whose cut-out
 * for the socket a post blocks.
 */
function musterregal() {
  const m = (value) => ({ value, status: 'measured' })
  const box = (x, y, z, w, h, d) => ({ position: { x: m(x), y: m(y), z: m(z) }, width: m(w), height: m(h), depth: m(d) })
  const socket = {
    id: 'socket', kind: 'socket', name: 'Steckdose', ...box(400, 300, 0, 80, 80, 12), facing: '+z',
    keepFreeZones: [{ name: 'Kabel', depth: m(20), sides: { '-y': m(300) } }],
    ...en({ name: made('Socket', 'Steckdose'), 'keepFreeZones[0].name': made('Cable', 'Kabel') })
  }
  const hole = [{ id: 'c1', x: 380, z: 290, width: 100, depth: 100, purpose: 'Steckdose', roomElementId: 'socket' }]
  return validateProject({
    formatVersion: 2, id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', textLanguage: 'de',
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    assemblies: [{ id: 'a', name: 'Regal', shortName: 'Regal', visible: true, joints: [], ...en({ name: made('Shelf', 'Regal'), shortName: made('Shelf', 'Regal') }), boards: [
      board('back', 'Rückwand', [10, 0, 40], [600, 700, 8], { cutouts: hole, ...en({ name: made('Back panel', 'Rückwand'), 'cutouts[id:c1].purpose': made('Socket outlet', 'Steckdose') }) }),
      board('post', 'Pfosten', [420, 0, 12], [40, 700, 28], en({ name: made('Post', 'Pfosten') })),
      board('plinth', 'Sockelblende', [380, 100, 5], [120, 100, 10], en({ name: made('Plinth', 'Sockelblende') }))
    ] }],
    room: { elements: [socket] }
  })
}

test('the room: a further zone by its name and a cut-out by its purpose, in each language', () => {
  const p = musterregal()
  const de = list(p, 'de'), eng = list(p, 'en')
  assert.deepEqual(keys(eng), keys(de))
  const zone = (l) => l.findings.find((f) => f.key.startsWith('room:plinth:socket:keepFree:0'))
  const cut = (l) => l.findings.find((f) => f.key === 'room-cutout:back:c1')
  assert.ok(zone(de) && cut(de), keys(de).join(' '))
  assert.match(zone(de).text, / · Kabel/)
  assert.match(zone(eng).text, / · Cable/)
  assert.match(cut(de).text, /Ausschnitt 1 \(Steckdose\)/)
  assert.match(cut(eng).text, /Cut-out 1 \(Socket outlet\)/)
  // the room's own report is the model's: the same in both languages
  assert.equal(findingMark(zone(eng), boardsById(p)), findingMark(zone(de), boardsById(p)))
})

test('the document in one language: the texts as the print says them, counted in its head line, "†" at its foot', () => {
  const p = musterkueche()
  const doc = (lang) => {
    const t = lang === 'de' ? tDe : tEn
    const found = findingsOfProject(p, t, lang, { payloadKg: 20 }, null)
    return { found, html: findingsHtml(p, found, found.findings, { t, lang, release: releaseMarkOf(p, t, lang) }) }
  }
  const { found, html } = doc('en')
  assert.match(html, /<h1>Findings – Sample kitchen<\/h1>|<h1>[^<]*Sample kitchen[^<]*<\/h1>/)
  // the older English is not printed as current: the newer German with its tag
  assert.match(html, /Wall 1 Seite \[DE\] × Wall 2 Zarge \[DE\]/)
  assert.match(html, /Base 2 Bottom†/)
  assert.match(html, /<p data-texts="en">Texts in English · \d+ in the other language \[DE\] · 1 not read by a person \(†\)<\/p>/)
  assert.match(html, /<p data-texts-foot>† Entered by a script or the assistant and not read by a person\.<\/p>/)
  // the same findings as the German document, by key and in order
  assert.deepEqual(keys(found), keys(doc('de').found))
  const german = doc('de').html
  assert.match(german, /<p data-texts="de">Texte auf Deutsch/)
  assert.match(german, /Hängeschrank 1 Seite × Hängeschrank 2 Zarge/)
  // a project that states no language for its texts: no head line, no foot note
  const plain = musterkueche(null)
  const plainFound = findingsOfProject(plain, tEn, 'en', { payloadKg: 20 }, null)
  assert.doesNotMatch(findingsHtml(plain, plainFound, plainFound.findings, { t: tEn, lang: 'en', release: releaseMarkOf(plain, tEn, 'en') }), /data-texts/)
})

test('a cross-check difference names its part by one key, whichever language the outputs named it in', () => {
  const p = musterkueche()
  const report = (part) => ({ settings: {}, differences: 1, checks: [{ id: 'parts', a: 'cutList', b: 'nesting', compared: 1, differences: [{ what: 'missing', part, expected: '700 × 300 × 18' }] }] })
  const of = (part) => crossCheckFindings(report(part), p, tDe)[0]
  for (const part of ['Unterschrank 1 Seite links', 'Base 1 Left side', 'Hängeschrank 1 Seite', 'Wall 1 Side', 'Wall 1 Seite [DE]']) {
    const item = of(part)
    assert.equal(item.partIds.length, 1, part)
    assert.equal(item.key, `parts:missing:${item.partIds[0]}`, part)
  }
  assert.equal(of('Base 1 Left side').key, of('Unterschrank 1 Seite links').key)
  assert.equal(of('Wall 1 Side').key, of('Hängeschrank 1 Seite').key)
})
