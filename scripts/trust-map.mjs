#!/usr/bin/env node
/*
 * The trust map (decision 0173): each function of the app a planner relies on — the parts of the statics, the workshop
 * outputs, the checks, the file handling — with a light (reliable, with care, not reliable), its tests, its known limits
 * from docs/known-defects.md and its decisions, tied to a code version: a hash over the sources of that function. A
 * planner or a planning tool reads it before trusting a result; a tool checks with --check whether the page still
 * belongs to the code it has.
 *
 *   node scripts/trust-map.mjs              write docs/dev/trust-map.md
 *   node scripts/trust-map.mjs --json       the map as JSON on stdout (for tools), nothing written
 *   node scripts/trust-map.mjs --check      exit code 0: the page is that of the code now; 1: regenerate it
 *
 * The light follows from the evidence, never from a hand: no test → not reliable; a linked known defect of high
 * severity that is not fixed → not reliable; any linked limit not fixed (partly, open, confirmed, unclear) → with care;
 * tests and every linked defect fixed → reliable. "Reliable" means only that: what the app computes is tested and has no
 * open defect on this list. It is no proof, and the statics stays a planning aid (docs/user/statics.md).
 */
import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SRC = 'src/renderer/src/'
export const PAGE = 'docs/dev/trust-map.md'

/** The functions: what each is, its sources (from src/renderer/src unless they start with src/), its tests, the rows of
 *  docs/known-defects.md that limit it, and the decisions behind it */
export const FUNCTIONS = Object.freeze([
  // ── statics ──
  { id: 'statics.solver', area: 'statics', name: 'Plates and panels (finite elements)', modules: ['services/static-fe.ts', 'utils/fe/plate.ts', 'utils/fe/planeStress.ts', 'utils/fe/grid.ts', 'utils/fe/band.ts', 'utils/fe/contact.ts'],
    tests: ['sim-plate', 'sim-plane', 'sim-smooth', 'sim-shape', 'sim-mesh', 'sim-order'], defects: ['S11', 'S13', 'S14', 'S16', 'S33', 'S34', 'S36', 'S42', 'S44', 'S48', 'S52'], decisions: ['0120', '0166', '0168', '0195'] },
  { id: 'statics.loadPath', area: 'statics', name: 'Load path, supports and the load balance', modules: ['services/static-sim.ts', 'utils/activeParts.ts', 'utils/carriesNothing.ts', 'utils/pieces.ts'],
    tests: ['sim-loadpath', 'sim-supports', 'statics-balance', 'statics-selfcheck', 'sim-unsupported', 'sim-gaps', 'sim-counter', 'sim-spec10', 'carries-nothing', 'pieces', 'statics-graded-inputs-guard', 'free-post', 'thick-metal'], defects: ['S1', 'S2', 'S5', 'S8', 'S9', 'S10', 'S23', 'S26', 'S35', 'S39', 'S41', 'S43', 'S47', 'S49', 'S56', 'S58'], decisions: ['0006', '0009', '0013', '0024', '0025', '0122', '0124', '0164', '0197', '0198', '0220', '0223', '0471'] },
  { id: 'statics.joints', area: 'statics', name: 'Joints and fasteners in the statics', modules: ['services/static-sim.ts', 'utils/fastenerPath.ts'],
    tests: ['sim-joints', 'fastener-path', 'sim-counter', 'pieces'], defects: ['S17', 'S18', 'S20', 'S21', 'S28', 'S37', 'R02', 'R06', 'S53', 'S57'], decisions: ['0020', '0021', '0027', '0123', '0161', '0165', '0197'] },
  { id: 'statics.contacts', area: 'statics', name: 'Contact reports and advice', modules: ['services/static-sim.ts', 'services/contactText.ts'],
    tests: ['sim-supports', 'sim-proof'], defects: ['S7', 'R01', 'R03', 'R04', 'R05', 'R08'], decisions: ['0014', '0026', '0162'] },
  { id: 'statics.materials', area: 'statics', name: 'Material values, payload, deflection limits', modules: ['data/materials.ts', 'services/static-calc.ts', 'utils/grainUse.ts', 'utils/materialGrades.ts'],
    tests: ['sim-materials', 'calc-static', 'sim-grain', 'grain-required', 'sim-deflection', 'grades-consumables'], defects: ['S4', 'S22', 'S24', 'S25', 'S27', 'S32', 'S45', 'S46'], decisions: ['0002', '0022', '0023', '0060', '0061', '0062', '0154', '0163'] },
  { id: 'statics.runners', area: 'statics', name: 'Drawers on runners, shelf pins, wall fixings', modules: ['services/static-sim.ts'],
    tests: ['sim-runners', 'sim-wall', 'sim-counter', 'sim-spec10'], defects: ['S6', 'S38', 'S50', 'S54', 'S55'], decisions: ['0091', '0121'] },
  { id: 'statics.stability', area: 'statics', name: 'Tipping and racking of a free-standing piece', modules: ['utils/stability.ts'],
    tests: ['stability', 'statics-stability-view', 'sim-spec10'], defects: ['S40'], decisions: ['0092', '0094'] },
  { id: 'statics.buildStates', area: 'statics', name: 'Each assembly step as built', modules: ['utils/buildStates.ts', 'utils/stepFrames.ts', 'utils/stepPieces.ts'],
    tests: ['build-states', 'assembly-step-form', 'assembly-fixed-form', 'step-statements', 'step-frames', 'step-pieces'], defects: ['R07', 'S51'], decisions: ['0093', '0167', '0212', '0215', '0472'] },
  // ── workshop outputs ──
  { id: 'output.cutList', area: 'outputs', name: 'Cut list (cut size, grain, banding, cutouts)', modules: ['utils/cutListDocument.ts', 'utils/cuttingDims.ts', 'utils/boardFace.ts', 'utils/geometry.ts'],
    tests: ['workshop-output', 'cutout-touch', 'boardGeometry', 'export-documents', 'pieces', 'cut-list-sawn-only', 'shop-drawings-parts-list'], defects: ['W5', 'W12', 'W13', 'W14', 'W15', 'W16', 'W17', 'W18', 'W22', 'W27', 'W35'], decisions: ['0028', '0132', '0223', '0384', '0390'] },
  { id: 'output.nesting', area: 'outputs', name: 'Sheet layout', modules: ['utils/nesting.ts', 'utils/nestingDocument.ts', 'utils/stockForms.ts'],
    tests: ['calc-nesting', 'stock-forms', 'sheet-allowance'], defects: ['W6', 'W21'], decisions: ['0134', '0135', '0205'] },
  { id: 'output.barPlan', area: 'outputs', name: 'Bar plan', modules: ['utils/barCutting.ts', 'utils/barPlanDocument.ts', 'utils/supplyUnits.ts'],
    tests: ['calc-bars', 'stock-forms', 'bar-plan-output', 'supply-units'], defects: ['W20', 'W42', 'W44'], decisions: ['0202', '0383', '0472'] },
  { id: 'output.orderList', area: 'outputs', name: 'Order list', modules: ['utils/orderList.ts', 'utils/consumables.ts', 'utils/supplyUnits.ts'],
    tests: ['order-list', 'supply-units', 'name-words', 'grades-consumables', 'stock-on-hand', 'order-line-state', 'order-list-graded-and-glue', 'sheet-allowance', 'fastener-material', 'cut-list-sawn-only', 'instruction-cover-fasteners'], defects: ['W29', 'W31', 'W32', 'W33', 'W35'], decisions: ['0053', '0134', '0135', '0155', '0202', '0203', '0204', '0205', '0384', '0392', '0472'] },
  { id: 'output.drillings', area: 'outputs', name: 'Drilling list and diagrams', modules: ['utils/drillings.ts', 'utils/fastenerSeat.ts', 'utils/drillingDocument.ts', 'services/boring-calc.ts'],
    tests: ['drillings', 'fastener-positions', 'fastener-direction', 'drilling-reach', 'calc-face', 'bracket-split-gap', 'fastener-seat'], defects: ['W1', 'W2', 'W3', 'W4', 'W24', 'W28', 'W10', 'W30', 'W36'], decisions: ['0030', '0101', '0130', '0200', '0376'] },
  { id: 'output.dxf', area: 'outputs', name: 'DXF', modules: ['utils/dxf.ts', 'utils/dxfDocument.ts'],
    tests: ['dxf-combined', 'workshop-dxf'], defects: ['W8', 'W11'], decisions: ['0131', '0132'] },
  { id: 'output.machining', area: 'outputs', name: 'Grooves, rebates, chamfers, miters', modules: ['utils/machining.ts'],
    tests: ['machining'], defects: ['E28'], decisions: ['0032', '0033'] },
  { id: 'output.endCuts', area: 'outputs', name: 'End cuts: the body of a part sawn at an angle, in the views, the cut list and the drawings', modules: ['utils/endCuts.ts', 'utils/partBody.ts', 'utils/endCutText.ts', 'utils/boardGeometry.ts'],
    tests: ['end-cuts', 'end-cuts-outputs'], defects: ['W37', 'W38', 'W39', 'W40', 'W41', 'E53'], decisions: ['0379', '0380', '0381', '0382'] },
  { id: 'output.shopDrawings', area: 'outputs', name: 'Shop drawings and the binder', modules: ['utils/faceDrawing.ts', 'utils/binder.ts', 'utils/binderDrawings.ts'],
    tests: ['binder', 'plan-set', 'part-sheet', 'plan-set-room', 'shop-drawings-parts-list', 'binder-lists'], defects: ['W19', 'W43', 'W44'], decisions: ['0103', '0104', '0201', '0207', '0390', '0391'] },
  { id: 'output.cost', area: 'outputs', name: 'Cost list', modules: ['utils/costExport.ts'],
    tests: ['dlg-cutting-cost'], defects: ['W25', 'W26'], decisions: [] },
  // ── checks ──
  { id: 'check.collisions', area: 'checks', name: 'Collisions', modules: ['utils/collision.ts'],
    tests: ['calc-collision', 'collision-always', 'contact-limits', 'end-cuts'], defects: ['E1', 'E25', 'E26', 'S9'], decisions: ['0100', '0160', '0380'] },
  { id: 'check.keyDimensions', area: 'checks', name: 'Key dimensions', modules: ['utils/keyDims.ts', 'utils/compensation.ts', 'utils/toleranceChains.ts', 'utils/gapReport.ts', 'utils/limits.ts'],
    tests: ['key-dimensions', 'compensation-variants', 'tolerance-chains', 'gap-report', 'niche-limits'], defects: ['E44', 'E45'], decisions: ['0102', '0153', '0222', '0225', '0226'] },
  { id: 'check.release', area: 'checks', name: 'Release for cutting', modules: ['utils/release.ts', 'utils/releaseText.ts'],
    tests: ['release-gate', 'workshop-release'], defects: [], decisions: ['0080', '0081', '0085'] },
  { id: 'check.room', area: 'checks', name: 'The room as reference', modules: ['utils/roomModel.ts', 'utils/roomChecks.ts'],
    tests: ['room-checks', 'room-model', 'room-never-counts'], defects: [], decisions: ['0040', '0041', '0042', '0043', '0133'] },
  { id: 'check.assembly', area: 'checks', name: 'Assembly order, insertion and reach', modules: ['utils/assemblySteps.ts', 'utils/insertionPaths.ts', 'utils/drillingReach.ts', 'utils/insertionWays.ts', 'utils/insertionSuggested.ts'],
    tests: ['assembly-order', 'insertion-paths', 'drilling-reach', 'assembly-order-reach', 'assembly-order-insertion', 'insertion-without-steps', 'closed-cutout-insertion', 'step-picture-marks', 'step-order-shut-out', 'step-statements'], defects: ['E30', 'E51', 'E52', 'W47'], decisions: ['0031', '0140', '0141', '0206', '0210', '0214', '0217', '0231', '0378', '0472'] },
  { id: 'check.fastenerBodies', area: 'checks', name: 'The bodies of brackets and plates: their faces, other parts, other brackets', modules: ['utils/fastenerBodyCheck.ts', 'utils/fastenerSeat.ts', 'utils/drillingBodies.ts'],
    tests: ['fastener-seat', 'drilling-bodies'], defects: ['W36'], decisions: ['0376', '0377'] },
  { id: 'check.outputs', area: 'checks', name: 'The outputs against each other; impact of a change', modules: ['utils/outputCrossCheck.ts', 'utils/impactReport.ts'],
    tests: ['output-cross-check'], defects: [], decisions: ['0172'] },
  { id: 'check.findings', area: 'checks', name: 'The one list of findings, its document and where a person stands with a finding', modules: ['utils/findings.ts', 'utils/findingsDocument.ts', 'utils/findingStates.ts', 'utils/findingNotes.ts', 'utils/findingsContext.ts'],
    tests: ['findings', 'findings-document', 'finding-keys', 'finding-acceptance', 'finding-notes', 'finding-certainty', 'findings-design-door', 'findings-ai-context'], defects: ['W34', 'E42'], decisions: ['0180', '0211', '0213', '0216', '0231', '0233', '0234', '0236'] },
  // ── files ──
  { id: 'files.load', area: 'files', name: 'Opening a file: what loading checks, changes and reports', modules: ['utils/validateProject.ts', 'utils/loadChanges.ts', 'utils/fileFormat.ts'],
    tests: ['load-changes', 'load-unknown-fields', 'store-validate', 'file-format-version', 'file-format-new-fields', 'size-formula'], defects: ['E14', 'E15', 'E16', 'E17', 'E18', 'E19'], decisions: ['0008', '0015', '0016', '0017', '0170', '0230'] },
  { id: 'files.save', area: 'files', name: 'Saving: safe write, guarded project write', modules: ['src/main/safeWrite.ts', 'src/shared/projectFile.ts'],
    tests: ['save-file'], defects: ['E4', 'E10', 'E11', 'E12', 'E37'], decisions: ['0011', '0018', '0170'] },
  { id: 'files.openFile', area: 'files', name: 'The open file, outside changes, what the app holds', modules: ['src/main/lastFile.ts', 'src/main/appState.ts', 'services/projectFile.ts', 'src/main/startFile.ts'],
    tests: ['file-changed', 'app-state', 'start-file'], defects: ['E5', 'E9', 'E22', 'E23', 'E24'], decisions: ['0019', '0171', '0221'] },
  { id: 'files.scripts', area: 'files', name: 'Scripts: headless editing and export', modules: ['../../../scripts/edit-project.mjs', '../../../scripts/export-documents.mjs', '../../../scripts/check-project.mjs', '../../../scripts/evaluate-project.mjs', '../../../scripts/check-cases.mjs'],
    tests: ['project-file-edit', 'project-file-edit-ids', 'export-documents', 'output-cross-check', 'check-cases', 'evaluate-contract'], defects: [], decisions: ['0110', '0111', '0171', '0196', '0224', '0232'] }
])

const LIGHT = { reliable: 'reliable', care: 'with care', not: 'not reliable' }

/** A source path as the map lists it, to a path from the repository root */
const repoPath = (m) => (m.startsWith('src/') ? m : m.startsWith('../../../') ? m.slice(9) : `${SRC}${m}`)
const sha = (text) => createHash('sha256').update(text).digest('hex')

/** The rows of docs/known-defects.md: id → { severity, status (its first word), text } */
export function defectRows(markdown) {
  const rows = new Map()
  for (const line of markdown.split(/\r?\n/)) {
    const m = /^\| ([A-Z]\d+)(?:, [a-z]+)? \| (.*) \|$/.exec(line)
    if (!m) continue
    const cells = m[2].split(' | ')
    const status = cells[cells.length - 1].trim()
    const severity = cells.length >= 4 ? cells[cells.length - 2].trim() : ''
    let word = /^(fixed|partly|open|confirmed|unclear)/i.exec(status)?.[1].toLowerCase() ?? 'open'
    // "fixed for the store … Still open: …" is fixed only in part
    if (word === 'fixed' && /\b(still open|open:)/i.test(status)) word = 'partly'
    rows.set(m[1], { severity, status: word, text: status })
  }
  return rows
}

/** The light of a function from its evidence (see the head of this file) */
export function lightOf({ tests, limits }) {
  if (!tests.some((t) => t.cases > 0)) return 'not'
  if (limits.some((l) => l.status !== 'fixed' && /^high/.test(l.severity) && l.status !== 'partly')) return 'not'
  if (limits.some((l) => l.status !== 'fixed')) return 'care'
  return 'reliable'
}

/** The map for the code as it is now */
export async function trustMap(root = ROOT) {
  const defects = defectRows(await readFile(join(root, 'docs/known-defects.md'), 'utf8'))
  const decisionFiles = await readdir(join(root, 'docs/decisions-log'))
  const functions = []
  const allSources = []
  for (const f of FUNCTIONS) {
    const sources = []
    for (const m of f.modules) {
      const text = await readFile(join(root, repoPath(m)), 'utf8')
      sources.push(`${repoPath(m)}\0${sha(text)}`)
    }
    allSources.push(...sources)
    const tests = []
    for (const t of f.tests) {
      const text = await readFile(join(root, 'tests/unit', `${t}.test.mjs`), 'utf8')
      tests.push({ file: `tests/unit/${t}.test.mjs`, cases: (text.match(/^test\(/gm) ?? []).length })
    }
    const limits = f.defects.map((id) => {
      const row = defects.get(id)
      if (!row) throw new Error(`${f.id}: ${id} is no row of docs/known-defects.md`)
      return { id, ...row }
    })
    const decisions = f.decisions.map((n) => {
      const file = decisionFiles.find((d) => d.startsWith(`${n}-`))
      if (!file) throw new Error(`${f.id}: no decision ${n}`)
      return { n, file: `docs/decisions-log/${file}` }
    })
    const evidence = { tests, limits }
    functions.push({ id: f.id, area: f.area, name: f.name, light: LIGHT[lightOf(evidence)], code: sha(sources.join('\n')).slice(0, 12), modules: f.modules.map(repoPath), tests, limits, decisions })
  }
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  return { codeVersion: sha([...new Set(allSources)].sort().join('\n')).slice(0, 12), package: pkg.version, functions }
}

const AREAS = { statics: 'Statics', outputs: 'Workshop outputs', checks: 'Checks', files: 'Files and scripts' }
const cell = (s) => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
/** A known limit as the page shows it: its links made to lead from docs/dev (the row was written for docs/), and cut to
 *  `n` characters. A cut that runs through a code span closes it, or the rest of the table row would read as code. */
export function short(s, n = 140) {
  const text = s.replace(/\]\((decisions-log|specs|user|dev)\//g, '](../$1/')
  if (text.length <= n) return text
  const cut = text.slice(0, n - 1).trimEnd()
  return `${cut}${(cut.split('`').length - 1) % 2 ? '`' : ''}…`
}

/** The page */
export function trustMapPage(map) {
  const lines = [
    '# Trust map',
    '',
    `Generated by \`scripts/trust-map.mjs\` for code version \`${map.codeVersion}\` (package ${map.package}); do not edit by hand. \`node scripts/trust-map.mjs --check\` says whether it still belongs to the code; \`--json\` gives it to a tool. Why it is so: [decision 0173](../decisions-log/0173-a-trust-map-per-function-and-code-version.md).`,
    '',
    '- **reliable:** tested, and no known defect of this function is open. No proof: read the limits in [known-defects.md](../known-defects.md) and, for the statics, the [statics guide](../user/statics.md#limits).',
    '- **with care:** tested, with a known limit that is fixed only in part, open, or unclear.',
    '- **not reliable:** no test, or a known defect of high severity that is open.',
    '- **Code:** a hash over the function\'s sources; a line of the map holds for the code with that hash.',
    ''
  ]
  for (const [area, title] of Object.entries(AREAS)) {
    lines.push(`## ${title}`, '', '| Function | Light | Tests | Known limits | Decisions | Code |', '|---|---|---|---|---|---|')
    for (const f of map.functions.filter((x) => x.area === area)) {
      const tests = f.tests.map((t) => `\`${t.file.replace('tests/unit/', '')}\` (${t.cases})`).join(', ')
      const open = f.limits.filter((l) => l.status !== 'fixed')
      const fixed = f.limits.filter((l) => l.status === 'fixed').map((l) => l.id)
      const limits = [
        ...open.map((l) => `${l.id} ${l.status}: ${short(l.text.replace(/^[a-z ]+:\s*/i, ''))}`),
        ...(fixed.length ? [`fixed: ${fixed.join(', ')}`] : [])
      ].join('<br>') || '–'
      const decisions = f.decisions.map((d) => `[${d.n}](../decisions-log/${d.file.split('/').pop()})`).join(', ') || '–'
      lines.push(`| ${cell(f.name)} | ${f.light} | ${tests} | ${cell(limits)} | ${decisions} | \`${f.code}\` |`)
    }
    lines.push('')
  }
  return lines.join('\n')
}

async function main(argv) {
  const map = await trustMap()
  if (argv.includes('--json')) { process.stdout.write(JSON.stringify(map, null, 2) + '\n'); return 0 }
  const page = trustMapPage(map)
  const path = join(ROOT, PAGE)
  if (argv.includes('--check')) {
    const now = await readFile(path, 'utf8').catch(() => '')
    const same = now.replace(/\r\n/g, '\n') === page
    process[same ? 'stdout' : 'stderr'].write(same ? `${PAGE} belongs to code version ${map.codeVersion}.\n` : `${PAGE} is not that of the code now (${map.codeVersion}): run node scripts/trust-map.mjs.\n`)
    return same ? 0 : 1
  }
  await writeFile(path, page, 'utf8')
  process.stdout.write(`${PAGE}: code version ${map.codeVersion}, ${map.functions.length} functions\n`)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code })
}
