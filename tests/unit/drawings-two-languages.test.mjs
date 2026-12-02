// The drawings and the binder in German and in English (spec 13, part P3c2; decision 0433): the shop drawings, the DXF,
// the plan set and the workshop binder say every text a person wrote in the language they are printed in, through the
// one resolver (utils/textMarks printTextsOf). Known answers on an invented shelf "Musterregal", its texts written in
// German, each with its English beside it but two: the back panel's name has none (it stands in German with "[DE]" on
// an English print), and the bottom's English a script wrote that no person has read (it carries "†").
//  - a part's label follows the language ("Regal 3" / "Shelf 3"), its number stays; the project's, the parts', the
//    assembly's, a step's names, a cut-out's purpose and a joint's note in the print's language;
//  - a print's head line says the language of its texts and counts, once per text, what it printed in the other
//    language and with "†", and its foot note says what "†" means; a German print of German texts marks nothing;
//  - a project that states no language for its texts prints exactly as before, with no head line;
//  - the binder counts once for all its sections; the DXF says it as comments and above the parts; the plan set names
//    the room's elements in its language.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { writeText } = await app('renderer/src/utils/texts.ts')
const { printTextsOf } = await app('renderer/src/utils/textMarks.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { shopDrawingsHtml, drawnParts } = await app('renderer/src/utils/binderDrawings.ts')
const { binderHtml, BINDER_SECTIONS } = await app('renderer/src/utils/binder.ts')
const { dxfDocument } = await app('renderer/src/utils/dxfDocument.ts')
const { planSetHtml, planSetSpecs } = await app('renderer/src/utils/planSet.ts')
const { workshopOutput } = await app('renderer/src/utils/machiningOutput.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { DEFAULT_BAR_SETTINGS } = await app('renderer/src/utils/barCutting.ts')

const T = { de: await translator('de'), en: await translator('en') }
const DATE = new Date('2026-02-03T12:00:00')

const board = (id, name, size, pos, extra = {}) => ({
  id, name, width: size[0], height: size[1], depth: size[2], position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'spanplatte', color: '#d2b48c', ...extra
})
const screw = (id) => ({ id, type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' })

/** The shelf as written, in German: no language stated for its texts unless `textLanguage` */
const written = (textLanguage) => ({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-02-03T10:00:00.000Z',
  ...(textLanguage ? { textLanguage } : {}),
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
    board('seite-l', 'Seite links', [18, 720, 300], [0, 0, 0], { partNo: 1 }),
    board('seite-r', 'Seite rechts', [18, 720, 300], [582, 0, 0], { partNo: 2 }),
    board('boden', 'Boden', [564, 18, 300], [18, 0, 0], { partNo: 3 }),
    board('fach', 'Fachboden', [564, 18, 280], [18, 360, 0], { partNo: 4, cutouts: [{ id: 'kabel', x: 100, z: 200, width: 60, depth: 40, purpose: 'Kabel' }] }),
    board('rueckwand', 'Rückwand', [600, 720, 8], [0, 0, -8], { partNo: 5, materialId: 'hdf' }),
    board('kuehlschrank', 'Kühlschrank', [600, 820, 560], [700, 0, 0], { partNo: 6, role: 'appliance' })
  ], joints: [
    { id: 'j1', type: 'screw', boardA: 'boden', boardB: 'seite-l', position: { x: 0, y: 0, z: 0 }, fasteners: [screw('f1')], note: 'vorbohren' },
    { id: 'j2', type: 'screw', boardA: 'boden', boardB: 'seite-r', position: { x: 0, y: 0, z: 0 }, fasteners: [screw('f2')] }
  ] }],
  assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['seite-l', 'seite-r', 'boden'] }, { id: 's2', title: 'Fachboden', boardIds: ['fach', 'rueckwand'] }]
})

/** The English beside a German text, by the app's own rule (utils/texts writeText): a person's is in step, a script's
 *  is not read by a person */
const en = (kind, owner, path, text, by = 'person') => writeText(kind, owner, path, 'en', text, by === 'person' ? { by } : { by: 'script' }, 'de')

/** "Musterregal" with its texts in German and English but the back panel's name; the bottom's English a script's */
function musterregal() {
  let p = written('de')
  p = en('project', p, 'name', 'Sample shelf')
  const names = { 'seite-l': 'Side left', 'seite-r': 'Side right', boden: 'Bottom', fach: 'Shelf board', kuehlschrank: 'Fridge' }
  const a = p.assemblies[0]
  const boards = a.boards.map((b) => {
    let x = names[b.id] ? en('board', b, 'name', names[b.id], b.id === 'boden' ? 'script' : 'person') : b
    if (b.id === 'fach') x = en('board', x, 'cutouts[id:kabel].purpose', 'Cable')
    return x
  })
  const joints = a.joints.map((j) => (j.note ? en('joint', j, 'note', 'pre-drill') : j))
  p = { ...p, assemblies: [{ ...en('assembly', a, 'name', 'Shelf'), boards, joints }] }
  p.assemblySteps = p.assemblySteps.map((s) => en('step', s, 'title', s.id === 's1' ? 'Carcass' : 'Shelf board'))
  return validateProject(p)
}

const drawings = (p, lang, only, tx) => shopDrawingsHtml(p, { lang, t: T[lang], workshop: workshopOutput(p, T[lang], lang), release: releaseMarkOf(p, T[lang], lang), date: DATE, ...(tx ? { tx } : {}) }, only)
const binderOf = (p, lang, sections = BINDER_SECTIONS.filter((s) => s !== 'labels'), tx) => binderHtml(p, {
  sections, date: DATE, sheet: { widthMm: 2800, heightMm: 2070, kerfMm: 3 }, bars: DEFAULT_BAR_SETTINGS,
  workshop: workshopOutput(p, T[lang], lang), planSheets: planSetSpecs([]), planRevision: 'Rev. 1'
}, { t: T[lang], lang, release: releaseMarkOf(p, T[lang], lang), ...(tx ? { tx } : {}) })
const count = (s, re) => (s.match(re) ?? []).length

test('the shop drawings in English: every text in English, the untranslated one with its tag, the unread one with "†"', () => {
  const p = musterregal()
  const html = drawings(p, 'en')
  assert.match(html, /<title>\[Draft – not released\] Sample shelf – Shop drawings<\/title>/)
  assert.match(html, /<h1>Sample shelf<\/h1>/)
  // a part's name in its title block, its label in the other column: the word follows the language, the number stays
  assert.match(html, />Side left<\/text>/)
  assert.match(html, />Bottom†<\/text>/, 'a script\'s translation no person read')
  assert.match(html, />Rückwand \[DE\]<\/text>/, 'no English: the German with its tag')
  assert.match(html, />Shelf 1<\/text>/)
  assert.doesNotMatch(html, />Regal \d<\/text>/)
  assert.match(html, /<strong>Shelf<\/strong>/, 'the assembly under each drawing')
  assert.match(html, /for Cable/, 'what the cut-out is for')
  // the head line: the language of the texts, one text in the other language, one not read — each counted once,
  // though the bottom is named in its own drawing and in the drillings of both sides
  assert.match(html, /<p [^>]*data-texts>Texts in English · 1 in the other language \[DE\] · 1 not read by a person \(†\)<\/p>/)
  assert.match(html, /<p [^>]*data-texts-foot>† Entered by a script or the assistant and not read by a person\.<\/p>/)
  // one part's sheet: titled in English, its own count
  const one = drawings(p, 'en', 'rueckwand')
  assert.match(one, /<h1>Sample shelf – Shelf 5 Rückwand \[DE\]<\/h1>/)
  assert.match(one, /data-texts>Texts in English · 1 in the other language \[DE\]<\/p>/)
  assert.doesNotMatch(one, /data-texts-foot/, 'nothing unread on this sheet')
})

test('the shop drawings in German: the German texts as written, nothing marked', () => {
  const p = musterregal()
  const html = drawings(p, 'de')
  assert.match(html, /<h1>Musterregal<\/h1>/)
  assert.match(html, />Boden<\/text>/, 'the German is the original: no "†" for the English a script wrote')
  assert.match(html, />Rückwand<\/text>/)
  assert.match(html, />Regal 1<\/text>/)
  assert.match(html, /für Kabel/)
  assert.match(html, /<p [^>]*data-texts>Texte auf Deutsch<\/p>/)
  assert.doesNotMatch(html, /\[EN\]|\[DE\]|†|data-texts-foot/)
})

test('a project that states no language prints exactly as before, with no head line', () => {
  const plain = validateProject(written())
  const html = drawings(plain, 'en')
  assert.doesNotMatch(html, /data-texts|\[DE\]|†/)
  assert.match(html, />Seite links<\/text>/, 'as written, in whatever language')
  assert.match(html, /<h1>Musterregal<\/h1>/)
  // and the translations written into a project that states none are not read: the same bytes
  const kept = validateProject({ ...musterregal(), textLanguage: undefined })
  assert.equal(drawings(kept, 'en'), html)
})

test('the parts a set draws: labelled in the resolver\'s language, the name as plain text with its tag and "†"', () => {
  const p = musterregal()
  const parts = drawnParts(p, printTextsOf(p, 'en'))
  assert.deepEqual(parts.map((x) => x.label), ['Shelf 1', 'Shelf 2', 'Shelf 3', 'Shelf 4', 'Shelf 5'], 'every sawn part, not the fridge')
  assert.deepEqual(parts.map((x) => x.name), ['Side left', 'Side right', 'Bottom†', 'Shelf board', 'Rückwand [DE]'])
  // without a resolver: in the language the texts are written in
  assert.deepEqual(drawnParts(p).map((x) => `${x.label} ${x.name}`), ['Regal 1 Seite links', 'Regal 2 Seite rechts', 'Regal 3 Boden', 'Regal 4 Fachboden', 'Regal 5 Rückwand'])
})

test('the binder in English: one count for all its sections, on its first page', () => {
  const p = musterregal()
  const html = binderOf(p, 'en')
  assert.match(html, /<div class="cover">\n<h1>Sample shelf<\/h1>/)
  assert.match(html, /@top-left\{content:"Sample shelf"/, 'the page margins')
  // the head line once, on the cover; the foot note once, at the end
  assert.equal(count(html, /data-texts>/g), 1)
  assert.match(html, /data-texts>Texts in English · 1 in the other language \[DE\] · 1 not read by a person \(†\)<\/p>\n<dl>/)
  assert.equal(count(html, /data-texts-foot>/g), 1)
  // the drawings, the drillings, the assembly instruction: in English
  const drillings = html.slice(html.indexOf('data-section="drillings"'), html.indexOf('data-section="orderList"'))
  assert.match(drillings, /<h2>Shelf 3 Bottom†<\/h2>/)
  const assembly = html.slice(html.indexOf('data-section="assembly"'), html.indexOf('data-section="planSet"'))
  assert.match(assembly, /Step 1 of 2 · Carcass<\/h2>/)
  assert.match(assembly, /Step 2 of 2 · Shelf board<\/h2>/)
  assert.match(assembly, /<td>Rückwand \[DE\]<\/td>/, 'a part of a step, untranslated: with its tag')
  assert.match(assembly, /, pre-drill<\/li>/, 'a joint\'s note beside its fasteners')
  // the plan set's sheets: the project in their title blocks, the labels in English
  const plan = html.slice(html.indexOf('data-section="planSet"'))
  assert.match(plan, />Sample shelf<\/text>/)
  assert.match(plan, /data-plan-label>Shelf \d<\/text>/)
  // the labels to stick on: label, name, assembly
  const labels = binderOf(p, 'en', ['labels'])
  assert.match(labels, /data-part-label><b>Shelf 5<\/b><span>Rückwand \[DE\]<\/span>/)
  assert.match(labels, /<span>[^<]*Shelf<\/span><\/div>/, 'the assembly on the label')
  // without a cover the line stands under the first section's head
  assert.match(labels, /<\/small><\/div><p [^>]*data-texts>Texts in English · 1 in the other language \[DE\] · 1 not read by a person \(†\)<\/p><div class="labels">/)
})

test('the binder in German, and of a project that states no language: as written, no line', () => {
  const p = musterregal()
  const de = binderOf(p, 'de')
  assert.match(de, /<h1>Musterregal<\/h1>/)
  assert.match(de, /data-texts>Texte auf Deutsch<\/p>/)
  assert.doesNotMatch(de, /\[EN\]|\[DE\]|†|data-texts-foot/)
  const plain = binderOf(validateProject(written()), 'en')
  assert.doesNotMatch(plain, /data-texts|\[DE\]|†/)
})

test('a resolver handed in counts the document: the binder\'s, and the drawings\'', () => {
  const p = musterregal()
  const tx = printTextsOf(p, 'en')
  binderOf(p, 'en', ['drawings', 'assembly'], tx)
  assert.deepEqual(tx.tally(), { lang: 'en', stated: true, tagged: 1, unread: 1 })
  const own = printTextsOf(p, 'en')
  drawings(p, 'en', 'seite-l', own)
  // the side's sheet names the bottom (its drillings' source): counted, unread
  assert.deepEqual(own.tally(), { lang: 'en', stated: true, tagged: 0, unread: 1 })
})

test('the DXF in English: the names in English, its head lines as comments and above the parts', () => {
  const p = musterregal()
  const dxf = dxfDocument(p, { t: T.en, lang: 'en', release: releaseMarkOf(p, T.en, 'en') })
  assert.match(dxf, /^999\nDraft – not released\n999\nTexts in English · 1 in the other language \[DE\] · 1 not read by a person \(†\)\n999\n† Entered by a script/, 'the mark first, then the texts')
  assert.match(dxf, /\n1\nShelf 3  Bottom†  564x300x18mm/)
  assert.match(dxf, /\n1\nShelf 5  Rückwand \[DE\]  /)
  assert.match(dxf, /\n1\nfor Cable\n/)
  // the head lines as text on the TEXT layer, above the tallest part (720 mm)
  assert.match(dxf, /0\nTEXT\n8\nTEXT\n10\n0\.000\n20\n752\.000\n30\n0\.0\n40\n8\n1\nTexts in English/)
  // German: the names as written, a line without counts, no foot note
  const de = dxfDocument(p, { t: T.de, lang: 'de', release: releaseMarkOf(p, T.de, 'de') })
  assert.match(de, /\n1\nRegal 3  Boden  564x300x18mm/)
  assert.match(de, /^999\nEntwurf – nicht freigegeben\n999\nTexte auf Deutsch\n0\nSECTION/)
  // a project that states no language: no head line at all
  const plain = validateProject(written())
  assert.match(dxfDocument(plain, { t: T.en, lang: 'en', release: releaseMarkOf(plain, T.en, 'en') }), /^999\nDraft – not released\n0\nSECTION/)
})

test('the plan set in English: the project, the labels and the room\'s elements, with its head line on the first sheet', () => {
  const m = (value) => ({ value, status: 'measured' })
  const wall = { id: 'wl', kind: 'wall', name: 'Wand links', facing: '+x', position: { x: m(-100), y: m(0), z: m(-100) }, width: m(100), height: m(2500), depth: m(3000) }
  const socket = { id: 'so', kind: 'socket', name: 'Steckdose', facing: '+z', position: { x: m(300), y: m(300), z: m(-8) }, width: m(80), height: m(80), depth: m(10) }
  let p = { ...musterregal(), room: { elements: [en('roomElement', wall, 'name', 'Left wall'), socket] } }
  const html = planSetHtml(p, planSetSpecs([]), { t: T.en, lang: 'en', release: releaseMarkOf(p, T.en, 'en'), revision: 'Rev. 1' })
  assert.match(html, /<title>\[Draft – not released\] Sample shelf – Plan set<\/title>/)
  assert.match(html, /data-face-label>Left wall<\/text>/)
  assert.match(html, /data-shape-label>Steckdose \[DE\]<\/text>/)
  assert.match(html, /data-plan-label>Shelf \d<\/text>/)
  assert.doesNotMatch(html, /data-plan-label>Regal/)
  // the line stands on the first sheet, above its drawing, so it is no page of its own
  assert.match(html, /<div class="plan-sheet"><p [^>]*data-texts>Texts in English · 1 in the other language \[DE\]<\/p><svg/)
  assert.equal(count(html, /data-texts>/g), 1)
  // German: as written
  p = { ...p, textLanguage: 'de' }
  const de = planSetHtml(p, planSetSpecs([]), { t: T.de, lang: 'de', release: releaseMarkOf(p, T.de, 'de'), revision: 'Rev. 1' })
  assert.match(de, /data-face-label>Wand links<\/text>/)
  assert.match(de, /data-shape-label>Steckdose<\/text>/)
})
