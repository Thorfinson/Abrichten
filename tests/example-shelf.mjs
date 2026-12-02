/*
 * An invented private project folder, for the tests of the published example (scripts/publish-example.mjs,
 * scripts/build-pages.mjs, tests/e2e/180-web-page.spec.ts): the shelf unit "Musterregal" with a few entries, some
 * carrying provenance, one that accepts a finding of the checks, notes that tell of the way of working, and files that
 * are nobody's to publish. Every name, size and sentence is made up; "K. Meier" and "R. Vogel" are no one.
 * With --two-languages its texts are stated as German, and some have their English beside them (spec 13): the
 * project's name and two entries, one read by a person in the window, one translated by a script and read by no one.
 *
 *   node tests/example-shelf.mjs FOLDER [--two-languages]   writes the folder (the end-to-end specs start it: they
 *                                                           cannot import the app)
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, translator } from '../scripts/lib/app.mjs'

const { projectFileContent } = await app('shared/projectFile.ts')
const { designFileContent, designFileName } = await app('shared/designFile.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const model = await app('renderer/src/design/designModel.ts')
// the list of findings, every check worked out as the scripts work it out, for the entry that accepts one (decision 0233)
const { findingsOfProject, DEFAULT_FINDINGS_SETTINGS } = await app('renderer/src/utils/findingsDocument.ts')
const { findingsNow } = await app('renderer/src/utils/findingStates.ts')
const { writeText } = await app('renderer/src/utils/texts.ts')
const t = await translator('de')

/** The project file's name in the private folder: not the name it is published under */
export const SOURCE_FILE = 'Musterregal.abrichten.json'
/** The invented person who decided, and the invented source: neither may be in anything published */
export const PERSON = 'K. Meier'
export const SOURCE = 'Chat vom 1. März, Abschnitt Material'
export const WORDING = 'Nimm für die Seiten das Multiplex.'
/** An invented person named in a part's name: that is the project's own text, which is reported and never changed */
export const NAMED_IN_PART = 'Vogel'
/**
 * The finding of the checks the invented person accepted, by its key, which names what it is about by id: the bottom
 * and the shelf, two parts of one role and one size that differ in thickness. And the reason she gave
 */
export const ACCEPTED_FINDING = 'sameMaterial:size:carcass:bo,fb'
export const ACCEPTED_REASON = 'Der Fachboden ist aus einem Reststück in 19 mm.'

const board = (id, name, [x, y, z], [w, h, d], partNo) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: 'carcass', partNo
})

/**
 * Musterregal: two sides, a shelf and a bottom, with two assembly steps whose notes tell of the way of working, and a
 * field the app does not know (it is kept, and loading names it: the load report has something to say)
 */
export const shelf = (stated = {}) => validateProject({
  werkstattNotiz: 'Keller',
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', ...stated, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-02-03T10:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('sl', 'Seite links', [0, 0, 0], [18, 700, 300], 1),
    board('sr', 'Seite rechts', [582, 0, 0], [18, 700, 300], 2),
    board('fb', 'Fachboden', [18, 350, 0], [564, 19, 280], 3),
    board('bo', 'Boden (Idee von R. Vogel)', [18, 0, 0], [564, 18, 300], 4)
  ] }],
  assemblySteps: [
    { id: 's1', title: 'Seiten und Boden', note: 'Reihenfolge wie im Chat besprochen, siehe #12.', boardIds: ['sl', 'sr', 'bo'] },
    { id: 's2', title: 'Fachboden einlegen', note: 'Erst nach dem Ölen.', boardIds: ['fb'] }
  ]
})

/**
 * Five entries and a bundle, written with the app's actions: a decision a named person took, with her wording and its
 * source, checked against the model; a requirement an assistant entered through a script; an open question with a
 * rejected variant; a finding; and a decision that accepts a finding of the checks, as the window writes it (a
 * decision that stands as the model is, with its reason, pointing at the finding by its key, checked against the
 * finding as it is). The provenance is what must not be published; the statements, the reasons and the pointers are.
 */
export function entries(project) {
  let design = model.emptyDesign(project.id)
  const apply = (action, args, extra = {}) => { design = model.applyDesignAction(design, action, args, { project, at: '2026-03-02', agent: 'person', by: PERSON, via: 'window', ...extra }).design }
  apply('addEntry', [{
    kind: 'decision', statement: 'Seiten aus 18 mm Multiplex', reason: 'Die Kanten bleiben sichtbar.', wording: WORDING, date: '2026-03-01', known: 'decided',
    variants: [{ text: 'Seiten aus Spanplatte', rejected: true, reason: 'Kanten sichtbar' }],
    provenance: { source: SOURCE, sourceKind: 'decisionLog', version: 'Stand 7' },
    links: [{ kind: 'part', id: 'sl' }, { kind: 'part', id: 'sr' }]
  }])
  apply('setStatus', ['E1', 'decided', 'trägt die Last'], { at: '2026-03-03' })
  apply('confirm', ['E1'], { at: '2026-03-03' })
  apply('addEntry', [{ kind: 'requirement', statement: 'Fachboden mindestens 18 mm', known: 'assumed', check: { kind: 'dimension', field: 'thickness', min: 18 },
    links: [{ kind: 'part', id: 'fb' }], relations: [{ kind: 'dependsOn', to: 'E1' }] }], { agent: 'ai', by: 'Assistent', via: 'script' })
  apply('addEntry', [{ kind: 'question', statement: 'Rückwand genagelt oder genutet?', variants: [{ text: 'genagelt' }, { text: 'genutet', rejected: true, reason: 'keine Fräse' }] }])
  apply('addEntry', [{ kind: 'finding', statement: 'Boden trägt die Seiten nicht allein', reason: 'Er steht zwischen ihnen.', status: 'decided', links: [{ kind: 'part', id: 'bo' }] }])
  // the findings as they are now: what a pointer at a finding is written and checked against
  const findings = findingsNow(findingsOfProject(project, t, 'de', { payloadKg: DEFAULT_FINDINGS_SETTINGS.payloadKg }, null), project)
  apply('addEntry', [{ kind: 'decision', status: 'inModel', statement: 'Boden und Fachboden bleiben verschieden dick', reason: ACCEPTED_REASON, date: '2026-03-04',
    links: [{ kind: 'finding', id: ACCEPTED_FINDING }] }], { at: '2026-03-04', findings })
  apply('confirm', ['E5'], { at: '2026-03-04', findings })
  apply('addBundle', [{ title: 'Korpus', entries: ['E1', 'E2'] }])
  apply('releaseBundle', ['B1'], { at: '2026-03-05' })
  return design
}

/**
 * The English the shelf has beside its German with --two-languages: the project's name and E1's statement and reason,
 * written by a person in the window (read, in step); E3's statement, written by a script (read by no person: "†")
 */
export const ENGLISH = Object.freeze({
  name: 'Sample shelf',
  E1: { statement: 'Sides of 18 mm multiplex', reason: 'The edges stay visible.' },
  E3: { statement: 'Back panel nailed or grooved?' }
})

/** The shelf with its texts stated as German and the project's name in English beside it, as a person writes it */
export const shelfInTwoLanguages = () => writeText('project', shelf({ textLanguage: 'de' }), 'name', 'en', ENGLISH.name, { by: 'person' }, 'de')

/** The entries of `project` (shelfInTwoLanguages) with the English of ENGLISH beside them, through the entries' own action */
export function entriesInTwoLanguages(project) {
  const translate = (design, id, ctx) => model.applyDesignAction(design, 'translateEntry', [id, 'en', ENGLISH[id]], { project, at: '2026-03-06', ...ctx }).design
  const inWindow = translate(entries(project), 'E1', { agent: 'person', by: PERSON, via: 'window' })
  return translate(inWindow, 'E3', { agent: 'ai', by: 'Assistent', via: 'script' })
}

/**
 * Write the private project folder: the project file, its entries, and two files that are not the project's to publish.
 * `twoLanguages`: its texts stated as German, with English beside some (shelfInTwoLanguages, entriesInTwoLanguages)
 */
export async function writeExampleSource(dir, { twoLanguages = false } = {}) {
  await mkdir(dir, { recursive: true })
  const project = twoLanguages ? shelfInTwoLanguages() : shelf()
  await writeFile(join(dir, SOURCE_FILE), projectFileContent(project))
  await writeFile(join(dir, designFileName(SOURCE_FILE)), designFileContent(twoLanguages ? entriesInTwoLanguages(project) : entries(project)))
  await writeFile(join(dir, 'Angebot Holzhandel.txt'), 'Angebot, nur für uns.\n')
  await writeFile(join(dir, 'notizen.md'), '# Notizen\n\nNicht für andere.\n')
  return join(dir, SOURCE_FILE)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [folder, ...flags] = process.argv.slice(2)
  if (!folder || flags.some((f) => f !== '--two-languages')) {
    process.stderr.write('Usage: node tests/example-shelf.mjs FOLDER [--two-languages]\n')
    process.exitCode = 2
  } else {
    process.stdout.write(`${await writeExampleSource(resolve(folder), { twoLanguages: flags.includes('--two-languages') })}\n`)
  }
}
