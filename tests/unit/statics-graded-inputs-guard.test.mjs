// Guard: every run of the statics reads the project's materials as their grade says (decision 0154,
// utils/materialGrades gradedMaterials). Before, the HUD's statics light ran the window's memoised run with the
// ungraded materials: for a timber graded "unknown" the light showed nothing to look at while the statics view and the
// list of findings said "not checked". There are two ways to run the statics, and both grade:
//  - the window's memoised run (store/useStaticStore staticSimulation) takes the materials from its caller: every
//    caller hands it gradedMaterials(project), directly or as a store selector;
//  - every other run takes its inputs from utils/activeParts staticInputs, which grades.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const SCRIPTS = srcPath('../../scripts/', import.meta.url)

async function sources(dir, pattern) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await sources(path, pattern))
    else if (pattern.test(entry.name)) out.push(path)
  }
  return out
}

/** The arguments of every call of `name(` in the text, split at the top level */
function callsOf(text, name) {
  const calls = []
  const re = new RegExp(`(?<![\\w.])${name}\\(`, 'g')
  for (let m; (m = re.exec(text));) {
    const args = ['']
    let depth = 0
    for (let i = m.index + m[0].length; i < text.length; i++) {
      const c = text[i]
      if (c === ')' && depth === 0) break
      if ('([{'.includes(c)) depth++
      if (')]}'.includes(c)) depth--
      if (c === ',' && depth === 0) { args.push(''); continue }
      args[args.length - 1] += c
    }
    calls.push(args.map((a) => a.trim()))
  }
  return calls
}

test('the window\'s memoised run gets graded materials from every caller', async () => {
  const callers = []
  for (const file of await sources(ROOT, /\.(ts|tsx)$/)) {
    const text = await readFile(file, 'utf8')
    const rel = relative(ROOT, file)
    // its definition names the parameters, not a caller's values
    const calls = callsOf(text, 'staticSimulation').filter((args) => !/^assemblies: Assembly\[\]/.test(args[0]))
    if (calls.length === 0) continue
    callers.push(rel)
    for (const args of calls) {
      const materials = args[2]
      assert.ok(materials, `${rel}: staticSimulation is called without the materials`)
      if (/^gradedMaterials\(\s*project\s*\)$/.test(materials)) continue
      assert.match(materials, /^\w+$/, `${rel}: the materials of the statics are "${materials}", not the graded ones`)
      const selector = new RegExp(`const ${materials} = useProjectStore\\(\\(s\\) => gradedMaterials\\(s\\.project\\)\\)`)
      assert.match(text, selector, `${rel}: "${materials}" is not the project's graded materials (utils/materialGrades gradedMaterials)`)
    }
  }
  // the statics view's hook, the HUD light and the list of findings
  assert.deepEqual(callers.sort(), ['components/findings/useFindings.ts', 'components/overlays/ContextHUD.tsx', 'store/useStaticStore.ts'],
    'a new caller of the window\'s statics run: it hands in gradedMaterials(project), and is named here')
})

test('every other run of the statics takes its inputs from staticInputs, which grades', async () => {
  const active = await readFile(join(ROOT, 'utils/activeParts.ts'), 'utf8')
  assert.match(active, /customMaterials: gradedMaterials\(project\)/, 'staticInputs hands on the graded materials')
  const files = [...await sources(ROOT, /\.(ts|tsx)$/), ...await sources(SCRIPTS, /\.mjs$/)]
  const runners = []
  for (const file of files) {
    const text = await readFile(file, 'utf8')
    const calls = callsOf(text, 'simulateStatics')
    // the simulation's own file defines it (and runs itself in none of its helpers with a project's materials)
    if (calls.length === 0 || file.endsWith(join('services', 'static-sim.ts'))) continue
    const rel = file.startsWith(ROOT) ? relative(ROOT, file) : `scripts/${relative(SCRIPTS, file)}`
    runners.push(rel)
    assert.match(text, /staticInputs\(/, `${rel} runs the statics without utils/activeParts staticInputs`)
    for (const args of calls) {
      assert.doesNotMatch(args.slice(1).join(','), /customMaterials\s*:/, `${rel} hands the statics materials of its own; staticInputs gives the graded ones`)
    }
  }
  assert.ok(runners.includes('utils/findingsDocument.ts') && runners.includes('scripts/evaluate-project.mjs') && runners.includes('store/useStaticStore.ts'),
    `the runs found: ${runners.join(', ')}`)
})
