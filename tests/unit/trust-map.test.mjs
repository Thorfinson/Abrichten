// The trust map per function and code version (decision 0173, scripts/trust-map.mjs, docs/dev/trust-map.md). Known answers:
//  - every source, test file, defect row and decision the map names exists (a renamed file or row fails here, not on the
//    page);
//  - the light follows the evidence: no test is not reliable, an open defect of high severity is not reliable, a limit
//    not fixed is "with care", tests and only fixed defects are reliable; "fixed … Still open" counts as partly;
//  - the code version and each function's code hash change with its sources, and only with them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, cp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FUNCTIONS, defectRows, lightOf, short, trustMap, trustMapPage } from '../../scripts/trust-map.mjs'

test('every source, test, defect row and decision the map names exists, and the page is made from them', async () => {
  const map = await trustMap()
  assert.equal(map.functions.length, FUNCTIONS.length)
  assert.match(map.codeVersion, /^[0-9a-f]{12}$/)
  for (const f of map.functions) {
    assert.ok(f.tests.every((t) => t.cases > 0), `${f.id}: every test file has tests`)
    assert.match(f.code, /^[0-9a-f]{12}$/)
  }
  const page = trustMapPage(map)
  assert.ok(page.startsWith('# Trust map\n'))
  for (const f of map.functions) assert.ok(page.includes(`\`${f.code}\``), f.id)
  assert.ok(new Set(FUNCTIONS.map((f) => f.id)).size === FUNCTIONS.length, 'ids are unique')
})

test('a known limit cut short keeps the row\'s form: a code span the cut runs through is closed, links lead from docs/dev', async () => {
  const text = 'the cut list names every cutout that is not built (`cutoutWarnings` in `utils/geometry.ts`), see [decision 0132](decisions-log/0132-x.md)'
  const cut = short(text, 80)
  assert.equal(cut, 'the cut list names every cutout that is not built (`cutoutWarnings` in `utils/g`…')
  assert.equal((cut.split('`').length - 1) % 2, 0, 'every code span is closed')
  assert.equal(short('held, see [decision 0021](decisions-log/0021-x.md)'), 'held, see [decision 0021](../decisions-log/0021-x.md)')
  assert.equal(short('short'), 'short')
  // on the page as it is: no row leaves a code span open
  for (const line of trustMapPage(await trustMap()).split('\n').filter((l) => l.startsWith('| '))) {
    assert.equal((line.split('`').length - 1) % 2, 0, line.slice(0, 80))
  }
})

test('the light follows the evidence', () => {
  const tested = [{ file: 'x', cases: 3 }]
  assert.equal(lightOf({ tests: [{ file: 'x', cases: 0 }], limits: [] }), 'not')
  assert.equal(lightOf({ tests: tested, limits: [{ status: 'confirmed', severity: 'high' }] }), 'not')
  assert.equal(lightOf({ tests: tested, limits: [{ status: 'partly', severity: 'high' }] }), 'care')
  assert.equal(lightOf({ tests: tested, limits: [{ status: 'unclear', severity: 'medium' }] }), 'care')
  assert.equal(lightOf({ tests: tested, limits: [{ status: 'fixed', severity: 'high' }] }), 'reliable')
  const rows = defectRows([
    '| W1 | **x** | `a` | high | fixed: measured from the front |',
    '| W2 | **x** | `a` | medium | fixed for the list. Still open: the panel |',
    '| R01, blocker | x | partly: per board |',
    '| E9 | **x** | `a` | medium | unclear: not run |'
  ].join('\n'))
  assert.deepEqual([...rows].map(([id, r]) => [id, r.status, r.severity]), [['W1', 'fixed', 'high'], ['W2', 'partly', 'medium'], ['R01', 'partly', ''], ['E9', 'unclear', 'medium']])
})

test('the code version and a function\'s hash change with its sources, and only with them', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'abrichten-trust-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const here = new URL('../../', import.meta.url)
  for (const d of ['src', 'scripts', 'docs/decisions-log', 'tests/unit']) await cp(new URL(d, here), join(root, d), { recursive: true })
  await cp(new URL('docs/known-defects.md', here), join(root, 'docs/known-defects.md'))
  await cp(new URL('package.json', here), join(root, 'package.json'))
  const before = await trustMap(root)
  const file = join(root, 'src/renderer/src/utils/barCutting.ts')
  await writeFile(file, `${await readFile(file, 'utf8')}\n// a change\n`)
  const after = await trustMap(root)
  assert.notEqual(after.codeVersion, before.codeVersion)
  const changed = after.functions.filter((f, i) => f.code !== before.functions[i].code).map((f) => f.id)
  assert.deepEqual(changed, ['output.barPlan'])
})
