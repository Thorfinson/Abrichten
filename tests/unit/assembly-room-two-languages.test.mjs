// The assembly workspace, the room and the key dimensions in German and English (spec 13 part P3d; decisions 0420, 0431,
// 0435). An invented shelf "Musterregal", its texts written in German, most of them in English beside them, one not
// translated, one a script translated and no person read; an invented room and an invented oven:
//  - a step's title and note, a room element's name and the source of a value, a key dimension's name and source are
//    read in either language, the untranslated one in German with its tag where only plain text fits;
//  - the printed instruction in each language: the texts in it, "[DE]" on the untranslated one, "†" on the unread one,
//    the head line that counts them and the foot note that says what "†" means; in German nothing to tag;
//  - lists are the same lists in both languages: fastener lines grouped by the note as stored, part lines by the name as
//    stored, wall fixings by the note as stored;
//  - merged and split steps keep their translations, and say where one side is the older;
//  - a value that is replaced takes the translations of its source and reason into its history;
//  - a stated key dimension is named through the resolver, a niche size never (its name is the app's word), and its
//    source carries the appliance's translation; a fixing joint carries the translation of the note it is made from.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { textHash, textsOf, shownText, textState } = await app('renderer/src/utils/texts.ts')
const { printTextsOf } = await app('renderer/src/utils/textMarks.ts')
const { planAssembly, fastenerLines, lineNote, partLines, mergeWithNext, splitStep, splitTitle, hardwareLines, accessoryName } = await app('renderer/src/utils/assemblySteps.ts')
const { assemblyInstructionHtml, wallFixingLines, keyDimensionStepLines, lineText } = await app('renderer/src/utils/assemblyInstructions.ts')
const { keyDimensionChecks, keyDimName, keyDimSource, keyDimensionLine } = await app('renderer/src/utils/keyDims.ts')
const { withHistory } = await app('renderer/src/utils/roomModel.ts')
const { elementName, cutoutPurposeText, roomFindingText, zoneName } = await app('renderer/src/utils/roomText.ts')
const { fixingJoints, nicheKeyDimensions } = await app('renderer/src/utils/installation.ts')
const { queriedParts } = await app('renderer/src/utils/evaluation.ts')
const tDe = await translator('de'), tEn = await translator('en')

/** A translation made to the German text as it is: in step */
const inStep = (text, original) => ({ text, of: textHash(original) })
const board = (id, name, w, h, d, pos, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
const screw = (id, quantity) => ({ id, type: 'wood_screw', diameter: 4, length: 40, quantity, headType: 'countersunk', material: 'steel' })

/** The invented shelf: German texts, English beside most of them */
const musterregal = (over = {}) => validateProject({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', textLanguage: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  translations: { en: { name: inStep('Sample shelf', 'Musterregal') } },
  assemblies: [{ id: 'a', name: 'Regal', shortName: 'Regal', visible: true,
    translations: { en: { name: inStep('Shelf', 'Regal'), shortName: inStep('Shelf', 'Regal') } },
    boards: [
      board('sl', 'Seite links', 19, 720, 300, [0, 0, 0], {
        wallFixings: [{ id: 'w1', kind: 'hanger', side: 'back', quantity: 2, capacityKg: 40, note: 'Dübel 8' }],
        translations: { en: { name: inStep('Left side', 'Seite links'), 'wallFixings[id:w1].note': inStep('dowel 8', 'Dübel 8') } } }),
      board('sr', 'Seite rechts', 19, 720, 300, [581, 0, 0], { translations: { en: { name: inStep('Right side', 'Seite rechts') } } }),
      // a name nobody translated
      board('bo', 'Boden', 562, 19, 300, [19, 0, 0])
    ],
    joints: [
      { id: 'j1', type: 'screw', boardA: 'bo', boardB: 'sl', position: { x: 9, y: 9, z: 150 }, note: 'vorbohren', fasteners: [screw('f1', 3)], translations: { en: { note: inStep('pre-drill', 'vorbohren') } } },
      { id: 'j2', type: 'screw', boardA: 'bo', boardB: 'sr', position: { x: 590, y: 9, z: 150 }, note: 'vorbohren', fasteners: [screw('f2', 3)] }
    ] }],
  assemblySteps: [
    { id: 's1', title: 'Seiten stellen', note: 'Erst ausrichten', boardIds: ['sl', 'sr'],
      // the note a script translated: no person read it
      translations: { en: { title: inStep('Stand the sides', 'Seiten stellen'), note: { ...inStep('Align first', 'Erst ausrichten'), unread: 'script' } } } },
    // its note is not translated
    { id: 's2', title: 'Boden', note: 'zu zweit', boardIds: ['bo'], translations: { en: { title: inStep('Bottom', 'Boden') } } }
  ],
  keyDimensions: [{ id: 'k1', name: 'Lichte Breite', a: { boardId: 'sl', face: '+x' }, b: { boardId: 'sr', face: '-x' }, target: 562, minus: 0, plus: 1, source: 'Datenblatt', checkStepId: 's2',
    translations: { en: { name: inStep('Clear width', 'Lichte Breite') } } }],
  ...over
})

test('the texts of steps, parts and key dimensions read in either language; the untranslated one in German, tagged where plain', () => {
  const p = musterregal()
  const [s1, s2] = p.assemblySteps
  const en = textsOf(p, 'en'), de = textsOf(p, 'de')
  assert.equal(en('step', s1, 'title'), 'Stand the sides')
  assert.equal(de('step', s1, 'title'), 'Seiten stellen')
  const note = en.shown('step', s2, 'note')
  assert.deepEqual([note.text, note.own, note.lang], ['zu zweit', false, 'de'])
  assert.equal(en.print('step', s2, 'note'), 'zu zweit [DE]', 'plain text carries the tag of the language it stands in')
  assert.equal(en.print('step', s1, 'note'), 'Align first†', 'a script\'s translation no person read carries "†"')
  // the key dimension through the resolver; a caller that gives only a language reads it as the file holds it
  const [k1] = keyDimensionChecks(p)
  assert.equal(keyDimName(k1, en), 'Clear width')
  assert.equal(keyDimName(k1, de), 'Lichte Breite')
  assert.equal(keyDimName(k1, 'en'), 'Lichte Breite')
  assert.equal(keyDimSource(k1, en), 'Datenblatt [DE]')
  assert.match(keyDimensionLine(k1, tEn, en, (id) => id), /^K1 Clear width: .* · source: Datenblatt \[DE\]$/)
  // the lines of a step: the key dimension's lead and the wall fixing's note in the language asked for
  assert.deepEqual(keyDimensionStepLines([k1], 's2', tEn, en).map((l) => l.lead), ['K1 Clear width'])
  assert.match(lineText(wallFixingLines([p.assemblies[0].boards[0]], tEn, 'en', en)[0], (id) => id), /, dowel 8$/)
  assert.match(lineText(wallFixingLines([p.assemblies[0].boards[0]], tDe, 'de', de)[0], (id) => id), /, Dübel 8$/)
  // the parts the evaluation interface lists, by label and name in the language asked for
  assert.deepEqual(queriedParts(p, {}, 'en').map((x) => `${x.label} ${x.name}`), ['Shelf 1 Left side', 'Shelf 2 Right side', 'Shelf 3 Boden [DE]'])
  assert.deepEqual(queriedParts(p, {}).map((x) => `${x.label} ${x.name}`), ['Regal 1 Seite links', 'Regal 2 Seite rechts', 'Regal 3 Boden'])
})

test('the printed instruction in each language: its texts, the tags, "†", the head line and the foot note', () => {
  const p = musterregal()
  const plan = planAssembly(p)
  const en = assemblyInstructionHtml(p, plan, { steps: [] }, tEn, 'en', [], { keyDims: keyDimensionChecks(p) })
  for (const said of ['Sample shelf', 'Stand the sides', 'Bottom', 'Left side', 'Right side', 'pre-drill', 'Shelf 1', 'K1 Clear width', 'dowel 8']) assert.ok(en.includes(said), said)
  assert.ok(en.includes('zu zweit [DE]'), 'the untranslated note with its tag')
  assert.ok(en.includes('Boden [DE]'), 'the untranslated name with its tag')
  assert.ok(en.includes('Align first†'), 'the unread translation with "†"')
  const head = /<p class="texts" data-texts-line data-lang="en">([^<]*)<\/p>/.exec(en)?.[1]
  assert.match(head ?? '', /^Texts in English · \d+ in the other language \[DE\] · 1 not read by a person \(†\)$/)
  assert.match(en, /data-texts-foot>† Entered by a script or the assistant and not read by a person\./)
  // in German every text is its own: no tag, no "†", no foot note; the head line says the language only
  const de = assemblyInstructionHtml(p, plan, { steps: [] }, tDe, 'de', [], { keyDims: keyDimensionChecks(p) })
  for (const said of ['Musterregal', 'Seiten stellen', 'Erst ausrichten', 'zu zweit', 'Seite links', 'vorbohren', 'Regal 1', 'K1 Lichte Breite', 'Dübel 8']) assert.ok(de.includes(said), said)
  assert.ok(!/\[(DE|EN)\]|†/.test(de))
  assert.match(de, /data-texts-line data-lang="de">Texte auf Deutsch<\/p>/)
  assert.ok(!de.includes('data-texts-foot'))
  // a project that states no language for its texts prints them as written, without a head line
  const plain = validateProject({ ...p, textLanguage: undefined })
  assert.ok(!assemblyInstructionHtml(plain, planAssembly(plain), { steps: [] }, tEn, 'en').includes('data-texts-line'))
})

test('a list is the same list in both languages: grouped by the texts as stored, said in the language asked for', () => {
  const p = musterregal()
  const plan = planAssembly(p)
  const joints = plan.steps[1].joints
  const en = printTextsOf(p, 'en'), de = textsOf(p, 'de')
  // two joints with the same note as stored are one line, whichever language says it
  const lines = fastenerLines(joints)
  assert.equal(lines.length, 1)
  assert.equal(lines[0].qty, 6)
  assert.equal(lineNote(lines[0], en), 'pre-drill')
  assert.equal(lineNote(lines[0], de), 'vorbohren')
  // the parts by their names as stored: the same lines, in the same order
  const boards = p.assemblies[0].boards
  const linesEn = partLines(boards, en), linesDe = partLines(boards, de)
  assert.deepEqual(linesEn.map((l) => l.boardIds), linesDe.map((l) => l.boardIds))
  assert.deepEqual(linesEn.map((l) => l.name), ['Left side', 'Right side', 'Boden [DE]'])
  assert.deepEqual(wallFixingLines(boards, tEn, 'en', en).length, wallFixingLines(boards, tDe, 'de', de).length)
})

test('merged steps keep their translations: in step where both were, the older side said where one was not', () => {
  const p = musterregal()
  // s1's note is translated, s2's is not: the English side lacks a piece, so it is the older side
  const [merged] = mergeWithNext(p.assemblySteps, 's1', new Set(), 'de')
  assert.equal(merged.note, 'Erst ausrichten\nzu zweit')
  assert.equal(merged.title, 'Seiten stellen')
  assert.equal(shownText('step', merged, 'title', 'en', 'de').text, 'Stand the sides')
  assert.equal(textState('step', merged, 'note', 'de'), 'translationOlder')
  assert.equal(merged.translations.en.note.text, 'Align first')
  assert.equal(merged.translations.en.note.unread, 'script', 'what no person read stays so marked')
  // both translated, both read: the merged note is in step in both languages
  const both = musterregal({ assemblySteps: [
    { ...p.assemblySteps[0], translations: { en: { title: inStep('Stand the sides', 'Seiten stellen'), note: inStep('Align first', 'Erst ausrichten') } } },
    { ...p.assemblySteps[1], translations: { en: { title: inStep('Bottom', 'Boden'), note: inStep('in pairs', 'zu zweit') } } }
  ] })
  const [m2] = mergeWithNext(both.assemblySteps, 's1', new Set(), 'de')
  assert.equal(textState('step', m2, 'note', 'de'), 'inStep')
  assert.equal(shownText('step', m2, 'note', 'en', 'de').text, 'Align first\nin pairs')
  // a project that states no language joins the fields as before
  const plain = mergeWithNext([{ id: 'a', title: 'A', note: 'x', boardIds: [] }, { id: 'b', title: 'B', note: 'y', boardIds: [] }], 'a')
  assert.deepEqual(plain, [{ id: 'a', title: 'A', note: 'x\ny', boardIds: [] }])
})

test('a split step\'s title is written in both languages, in the step\'s language, in step', () => {
  const p = musterregal()
  const [s1] = p.assemblySteps
  const say = (l, title) => (l === 'de' ? tDe : tEn)('montage.splitStepTitle', { title })
  // the window writes English, the step's fields are German: the new step says it is German
  const made = splitTitle(s1, say, 'de', 'en')
  assert.equal(made.title, 'Seiten stellen (2)')
  assert.equal(made.translations.base, 'de')
  assert.deepEqual(made.translations.en.title, inStep('Stand the sides (2)', 'Seiten stellen (2)'))
  const steps = splitStep(p.assemblySteps, 's1', ['sr'], { id: 's1b', ...made })
  assert.deepEqual(steps.map((s) => [s.id, s.boardIds]), [['s1', ['sl']], ['s1b', ['sr']], ['s2', ['bo']]])
  assert.equal(shownText('step', steps[1], 'title', 'en', 'de').text, 'Stand the sides (2)')
  assert.equal(textState('step', steps[1], 'title', 'de'), 'inStep')
  // the step that stays keeps its texts and their translations
  assert.deepEqual(steps[0].translations, s1.translations)
  // a title without English gets none there; the window in the project's language adds no language of its own
  const bare = splitTitle({ id: 'x', title: 'Deckel', boardIds: [] }, say, 'de', 'de')
  assert.deepEqual(bare, { title: 'Deckel (2)' })
})

test('a replaced value takes the translations of its source and reason into its history', () => {
  const open = { status: 'open' }
  const before = { id: 'e1', kind: 'socket', name: 'Steckdose', position: { x: open, y: open, z: open },
    width: { value: 80, status: 'measured', source: 'Zollstock', reason: 'erste Messung' }, height: open, depth: open,
    translations: { en: { name: inStep('Socket', 'Steckdose'), 'width.source': inStep('folding rule', 'Zollstock'), 'width.reason': inStep('first reading', 'erste Messung') } } }
  // measured again with the laser, a new reason: the old source's and reason's English go with the old value
  const next = { ...before, width: { value: 82, status: 'measured', source: 'Laser', reason: 'nachgemessen' } }
  const kept = withHistory(before, next)
  assert.deepEqual(kept.width.history, [{ value: 80, status: 'measured', source: 'Zollstock', reason: 'erste Messung' }])
  assert.deepEqual(kept.translations.en['width.history[0].source'], inStep('folding rule', 'Zollstock'))
  assert.deepEqual(kept.translations.en['width.history[0].reason'], inStep('first reading', 'erste Messung'))
  assert.equal(kept.translations.en['width.source'], undefined, 'not the new source\'s translation')
  assert.equal(kept.translations.en['width.reason'], undefined, 'not the new reason\'s translation')
  assert.equal(textsOf({ textLanguage: 'de' }, 'en')('roomElement', kept, 'width.history[0].source'), 'folding rule')
  // the same source again: its translation stays with the value and goes with the old one too
  const again = withHistory(before, { ...before, width: { value: 81, status: 'measured', source: 'Zollstock' } })
  assert.deepEqual(again.translations.en['width.source'], inStep('folding rule', 'Zollstock'))
  assert.deepEqual(again.translations.en['width.history[0].source'], inStep('folding rule', 'Zollstock'))
  // the element's name in the room's words, a cut-out's purpose in a print
  const room = { elements: [kept] }
  assert.equal(elementName(room, 'e1', textsOf({ textLanguage: 'de' }, 'en')), 'Socket')
  assert.equal(elementName(room, 'e1'), 'Steckdose')
  const part = { ...board('b', 'Rückwand', 600, 700, 8, [0, 0, 0]), cutouts: [{ id: 'c1', x: 10, z: 10, width: 80, depth: 80, purpose: 'Kabel', roomElementId: 'e1' }],
    translations: { en: { 'cutouts[id:c1].purpose': inStep('cable', 'Kabel') } } }
  assert.equal(cutoutPurposeText(part.cutouts[0], room, tEn, { tx: printTextsOf({ textLanguage: 'de' }, 'en'), board: part }), tEn('room.purpose.print', { what: 'cable (Socket)' }))
  // a further zone by its name in the language asked for
  const zoned = { ...kept, keepFreeZones: [{ name: 'Kabelweg', depth: open }], translations: { en: { ...kept.translations.en, 'keepFreeZones[0].name': inStep('cable run', 'Kabelweg') } } }
  assert.equal(zoneName({ elementId: 'e1', zone: 0, zoneName: 'Kabelweg' }, { t: tEn, room: { elements: [zoned] }, tx: textsOf({ textLanguage: 'de' }, 'en') }), 'cable run')
  assert.match(roomFindingText({ kind: 'keepFree', state: 'conflict', boardId: 'b', elementId: 'e1', zone: 0, zoneName: 'Kabelweg', depth: 5 },
    { t: tEn, unit: 'mm', lang: 'en', part: () => 'Shelf 1', room: { elements: [zoned] }, tx: textsOf({ textLanguage: 'de' }, 'en') }), /Socket · cable run/)
})

test('a niche size is named by the app\'s word, never through the resolver; its source carries the appliance\'s translation', () => {
  const req = { source: 'Einbauanleitung S. 3', niche: { width: { min: 560, max: 568 } }, fixings: [{ side: '-x', note: 'von innen schrauben' }] }
  const oven = board('oven', 'Backofen', 558, 595, 550, [19, 418, 10], { role: 'appliance', installation: req,
    translations: { en: { name: inStep('Oven', 'Backofen'), 'installation.source': inStep('installation guide p. 3', 'Einbauanleitung S. 3'), 'installation.fixings[0].note': inStep('screw from inside', 'von innen schrauben') } } })
  const p = validateProject({
    id: 'mk', name: 'Musterküche', displayUnit: 'mm', language: 'de', textLanguage: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    assemblies: [{ id: 'h', name: 'Hochschrank', visible: true, joints: [], boards: [oven,
      board('links', 'links', 18, 2000, 580, [0, 0, 0]), board('rechts', 'rechts', 18, 2000, 580, [578, 0, 0])] }]
  })
  const [width] = nicheKeyDimensions(p)
  const en = textsOf(p, 'en')
  assert.equal(keyDimName(width, en), 'Niche width')
  assert.equal(keyDimName(width, textsOf(p, 'de')), 'Nische Breite')
  assert.equal(keyDimSource(width, en), 'installation guide p. 3')
  assert.equal(keyDimSource(width, textsOf(p, 'de')), 'Einbauanleitung S. 3')
  // a key dimension whose name stands in a translation, but which is a niche size: the app's word still
  assert.equal(keyDimName({ ...width, dim: { ...width.dim, translations: { en: { name: inStep('wrong', 'Nische Breite') } } } }, en), 'Niche width')
  // the joint a fixing side asks for carries the note's translation, in the part's language
  const [joint] = fixingJoints(p, 'oven')
  assert.equal(joint.note, 'von innen schrauben')
  assert.deepEqual(joint.translations, { base: 'de', en: { note: inStep('screw from inside', 'von innen schrauben') } })
  assert.equal(textsOf(p, 'en')('joint', joint, 'note'), 'screw from inside')
})

test('an accessory of an item of the project\'s own is named in the language asked for', () => {
  const item = { id: 'ms', name: 'Musterschiene', nameEn: 'Sample runner', category: 'slides', accessories: [{ name: 'Kupplung', quantity: 2 }],
    translations: { en: { 'accessories[0].name': inStep('coupling', 'Kupplung') } } }
  const part = board('sh', 'Schublade', 500, 100, 400, [0, 0, 0], { hardware: [{ hardwareId: 'ms', quantity: 2 }] })
  const [line] = hardwareLines([part], [item])
  const p = { textLanguage: 'de' }
  assert.equal(accessoryName(line, 0, textsOf(p, 'en')), 'coupling')
  assert.equal(accessoryName(line, 0, textsOf(p, 'de')), 'Kupplung')
})
