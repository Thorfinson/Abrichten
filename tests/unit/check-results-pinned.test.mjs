// Pins the results of the checks that cost a run, so that work on their speed (decision 0260) cannot change them: the
// statics (every board's rating, numbers, field, reactions, contacts, balance, stability), the build state of every
// assembly step, the suggested order, the insertion and reach checks and the list of findings, on invented models — the
// row of cabinets "Musterzeile" (tests/e2e/large-fixture.ts) at two sizes, nudged by 1 mm and with a joint taken out.
// Each result is held as a fingerprint (SHA-256 of its canonical JSON) taken from the code before the work on speed;
// the runs go in an order that exercises the cache of finite-element solutions (cold, again, after a change), and
// every run must give its fingerprint whatever ran before it. When a check's rule is changed on purpose, its new
// fingerprints are written here with the change (`PRINT=1 node --test tests/unit/check-results-pinned.test.mjs`).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { app, translator } from '../../scripts/lib/app.mjs'

const { largeKitchen } = await import('../e2e/large-fixture.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { staticInputs } = await app('renderer/src/utils/activeParts.ts')
const { simulateStatics, clearStaticCache } = await app('renderer/src/services/static-sim.ts')
const { buildStates } = await app('renderer/src/utils/buildStates.ts')
const { suggestSteps } = await app('renderer/src/utils/assemblySteps.ts')
const { insertionPaths } = await app('renderer/src/utils/insertionPaths.ts')
const { reachProblems } = await app('renderer/src/utils/drillingReach.ts')
const { findingsOfProject, DEFAULT_FINDINGS_SETTINGS } = await app('renderer/src/utils/findingsDocument.ts')
const t = await translator('en')

/** Canonical JSON: maps and sets as their entries in order, typed arrays as arrays; the run's time and how many boards
 *  it solved (the rest came from the cache) are not results */
const canonical = (x) => JSON.stringify(x, (k, v) => {
  if (k === 'durationMs' || k === 'solved') return undefined
  if (v instanceof Map) return { map: [...v] }
  if (v instanceof Set) return { set: [...v] }
  if (ArrayBuffer.isView(v)) return Array.from(v)
  return v
})
const print = (x) => createHash('sha256').update(canonical(x)).digest('hex').slice(0, 16)

const models = () => {
  const small = validateProject(largeKitchen({ cabinets: 4, wall: 2 }))
  const large = validateProject(largeKitchen())
  const nudged = structuredClone(large)
  const moved = nudged.assemblies[0].boards.find((b) => b.id === 'u5-l')
  moved.position = { ...moved.position, x: moved.position.x + 1 }
  const loose = structuredClone(large)
  loose.assemblies[0].joints = loose.assemblies[0].joints.filter((j) => j.id !== 'j-u7-b-u7-r')
  return { small, large, nudged, loose }
}
const statics = (p, payloadKg = 20) => { const { boards, options } = staticInputs(p); return simulateStatics(boards, { payloadKg, ...options }) }

const PINNED = {
  // the statics changed on purpose: decision 0405 (a door hung on its side by a joint at one edge is held by a couple: it
  // hangs as a cantilever, the pull of its couple is shown, what carries it is said net), decisions 0397 (a joint's row of
  // fasteners), 0398 (a part bears at the middle of what it rests on), a member's moment read where it peaks, 0399 (solid
  // wood's values of its class), 0400 (buckling as a column), and 0411–0413 (rigid parts shared by statics, bearing across
  // the grain, loads where they touch material). Before: 62151b257dbf498b, 92a6e863d83f21c4, 2549f9527e9803ce,
  // 12404f8e975feb38, 2680019982a18850
  'statics small': 'bee111b16072bb25',
  'statics large': '5bb4273a90258063',
  'statics large again': '5bb4273a90258063',
  'statics nudged': '9ddb1829f46cc569',
  'statics loose': 'ad64f1bdc8305dcf',
  'statics large, empty': '30db3ff3daf80f01',
  // a build state has one field more, the parts that rest on a part not installed yet (decision 0339): empty in every
  // state of these models, and without it the fingerprints are those of before (3c12428ddf79f315, fd664b979fb0b189)
  'build states small': 'b6579ba551351548',
  'build states large': '6cac276e85dfb731',
  'build states nudged': '6cac276e85dfb731',
  // the order changed with decision 0339: a part waits for everything it rests on, so a back panel that stands on the
  // bottom goes in after it and a top that lies on a back panel's edge after that panel (57 steps where there were 54)
  'suggested order large': 'a11b829b5c2f311f',
  // a part is followed along its way by its own length and a metre more (decision 0460): no part's state changed, the
  // ways along the row name fewer parts in the way (was d09f80f94b98ab23). A standing sheet that is fastened to one side
  // only says the side it comes from (decision 0472, the field `against`); without the field the results are those of
  // before (4062cdb075d05718)
  'insertion large': '69b513837b9d5c0e',
  // two screws on a joint 100 mm long no longer lie on one spot (decision 0458): the same reports, each screw's place
  // 25 mm further out (were c49b6f9391e42f81 and, below, fec90911f5c201b3, 57587a44c1d78a88)
  'reach large': '7e516e2455fde1fa',
  // the same findings with the same words; the list's order no longer reads a finding's words but its parts' stored
  // names and its key (decision 0434: the same order in both languages), so findings whose sentences are equal (the
  // reach of two screws through one side) stand in the order of their keys (were 43569fe6919c0b01, 7210c5c8af796446)
  'findings large': '78cf240f273a3a9c',
  // the one finding about putting in says that tilting is not checked, and is therefore not decided (decision 0472; was
  // b97c9b55e897c01a)
  'findings nudged': '574c55c85cbcebb7'
}

test('the checks that cost a run give the results pinned before the work on their speed', () => {
  const m = models()
  clearStaticCache()
  const got = {}
  got['statics small'] = print(statics(m.small))
  got['statics large'] = print(statics(m.large))
  got['build states small'] = print(buildStates(m.small))
  got['statics large again'] = print(statics(m.large))
  got['statics nudged'] = print(statics(m.nudged))
  got['build states large'] = print(buildStates(m.large))
  got['statics loose'] = print(statics(m.loose))
  got['build states nudged'] = print(buildStates(m.nudged))
  got['statics large, empty'] = print(statics(m.large, 0))
  let n = 0
  got['suggested order large'] = print(suggestSteps(m.large, (kind, path, bay, joining) => [kind, path ?? '', bay ?? '', (joining ?? []).join('+')].join('/'), () => `s${++n}`))
  got['insertion large'] = print(insertionPaths(m.large))
  got['reach large'] = print(reachProblems(m.large))
  got['findings large'] = print(findingsOfProject(m.large, t, 'en', DEFAULT_FINDINGS_SETTINGS, null))
  got['findings nudged'] = print(findingsOfProject(m.nudged, t, 'en', DEFAULT_FINDINGS_SETTINGS, null))
  if (process.env.PRINT) console.log(JSON.stringify(got, null, 2))
  assert.deepEqual(got, PINNED)
})

test('the statics of a model are the same from a cold cache as after other models were run', () => {
  const m = models()
  clearStaticCache()
  const cold = print(statics(m.nudged))
  clearStaticCache()
  statics(m.large); buildStates(m.small); statics(m.loose)
  assert.equal(print(statics(m.nudged)), cold)
})
