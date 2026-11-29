// The model coloured by role (decision 0208). Before, the 3D view showed every part in its own colour, so the model did
// not show which parts are of which role, nor which have none. Known answers:
//  - a part's colour in the role view is its role's colour of the parts drawer; a part without a role is red;
//  - it is a state of the window: off at start, toggled, and the project is not touched;
//  - guard: the 3D part reads the colour through the one function, and the window offers the switch in the
//    manufacturing workspace and the command palette.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { app } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const mem = new Map()
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } })
const { roleColorOf, ROLE_COLORS, NO_ROLE_COLOR } = await app('renderer/src/utils/boardGroups.ts')
const { useUIStore } = await app('renderer/src/store/useUIStore.ts')
const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const read = (file) => readFile(srcPath(`../../src/renderer/src/${file}`, import.meta.url), 'utf8')

test('a part is shown in its role\'s colour of the parts drawer; one without a role is red', () => {
  assert.equal(roleColorOf({ role: 'carcass' }), ROLE_COLORS.carcass)
  assert.equal(roleColorOf({ role: 'worktop' }), ROLE_COLORS.worktop)
  assert.equal(roleColorOf({}), NO_ROLE_COLOR)
  assert.equal(new Set(Object.values(ROLE_COLORS)).size, Object.keys(ROLE_COLORS).length, 'every role its own colour')
  assert.ok(!Object.values(ROLE_COLORS).includes(NO_ROLE_COLOR))
})

test('it is a state of the window: off at start, toggled, and the project stays as it is', () => {
  const before = useProjectStore.getState().project
  assert.equal(useUIStore.getState().colorByRole, false)
  useUIStore.getState().toggleColorByRole()
  assert.equal(useUIStore.getState().colorByRole, true)
  assert.equal(useProjectStore.getState().project, before)
  useUIStore.getState().toggleColorByRole()
  assert.equal(useUIStore.getState().colorByRole, false)
})

test('guard: the 3D part reads the colour through the one function; the switch is in the workspace and the palette', async () => {
  const part = await read('components/views3d/Board3D.tsx')
  assert.match(part, /s\.colorByRole\) \? roleColorOf\(board\) : board\.color/)
  assert.match(part, /color=\{shownColor\}/)
  assert.doesNotMatch(part, /ROLE_COLORS/, 'no second table of role colours in the 3D part')
  assert.match(await read('components/manufacturing/ManufacturingWorkspace.tsx'), /checked=\{colorByRole\} onChange=\{toggleColorByRole\}/)
  assert.match(await read('components/layout/CommandPalette.tsx'), /toggle-color-by-role[\s\S]{0,700}toggleColorByRole\(\)/)
})
