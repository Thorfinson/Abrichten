// Guards that read the sources through the TypeScript compiler (tests/unit/ts-scan.mjs), not through text patterns
// (T10 in docs/known-defects.md). The compiler resolves each property to its declaration, so a guard names exactly the
// places that read a field, through unions, Pick and Omit, `x['field']` and destructuring, and no comment, string or
// field of the same name elsewhere counts. Each guard first checks that the scan finds what it must (a scan that broke
// would find nothing and pass).
//  - Which joints count is decided in utils/activeParts.ts (decision 0010): the guard of joints-belong-to-boards.test.mjs
//    scanned ".joints" as text and exempted nine files whose ".joints" is something else (a step's, a statics member's, a
//    release map, a comment); a rule broken in one of those passed. Now only the places that read Assembly.joints are
//    named, each with its reason.
//  - utils/beam.ts is a reference beam solver for the tests (sim-beam, sim-plate), not app code (T7): no app module
//    imports it, so its tests pin no output of the app.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { importersOf, readersOf } from './ts-scan.mjs'

test('guard: Assembly.joints is read only where it is stored and changed; which joints count is utils/activeParts.ts', () => {
  const readers = [...new Set(readersOf('Assembly', 'joints').map((r) => r.file))].sort()
  // the scan works: the one place that decides which joints count reads them
  assert.ok(readers.includes('utils/activeParts.ts'), readers.join(', '))
  const allowed = {
    'utils/activeParts.ts': 'decides which joints count (activeJoints, countingJoints)',
    'store/useProjectStore.ts': 'stores and changes them, where they are stored',
    'components/panels/JointDialog.tsx': 'edits one joint where it is stored',
    // a design entry may point at any joint by its id, wherever it is stored; it counts none (spec 06)
    'design/designRefs.ts': 'finds the joint an entry points at by its id',
    // the modelling tools (decisions 0150, 0151) move, re-point or share a part's joints where they are stored, and skip a
    // pair that has a joint anywhere; which joints count they take from countingJoints
    'utils/bulkEdit.ts': 'moves the joints of the parts a plane edit moves, where they are stored',
    'utils/splitPart.ts': 're-points and shares the joints of a split part, where they are stored',
    'utils/jointsFromContacts.ts': 'skips a pair that already has a joint, wherever it is stored',
    // a design variant is a copy of an assembly (decision 0366): its joints are copied where they are stored; it counts none
    'utils/variantCopy.ts': 'copies the joints of an assembly for its variant, where they are stored',
    // their dialogs name a joint the plan lists by its id, wherever it is stored
    'components/modelling/PlaneEditDialog.tsx': 'names a joint of the plan by its id',
    'components/modelling/SplitPartDialog.tsx': 'names a joint of the plan by its id',
    // a joint's note and its translation (decision 0418): every joint holds them wherever it is stored; none is counted
    'utils/texts.ts': 'lists every joint among the objects that hold texts, where it is stored',
    'utils/validateProject.ts': 'reads each loaded joint\'s translations where it is stored',
    // the store's text actions (decision 0422): a joint's note in either language, written where the joint is stored
    'store/textActions.ts': 'finds and writes the texts of one joint where it is stored; counts none'
  }
  assert.deepEqual(readers.filter((f) => !Object.hasOwn(allowed, f)), [], 'a new reader of Assembly.joints: count joints through utils/activeParts.ts')
})

test('guard: utils/beam.ts is a reference for the tests, imported by no app module', () => {
  // the scan works: a module every list imports has importers
  assert.ok(importersOf('utils/activeParts.ts').length > 5)
  assert.deepEqual(importersOf('utils/beam.ts'), [])
})
