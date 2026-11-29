// The room list's first line (utils/roomSummary.ts, decision 0282): conflicts, within a tolerance and unknown, over
// the findings against the room and the cutouts with a purpose; together the room's counts (roomCounts), so the
// line and the HUD never disagree. A source guard holds the order of the list: the line, the findings and the
// cutouts before the elements, and the key of how a value is known under the intro.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const { roomSummary } = await import('../../src/renderer/src/utils/roomSummary.ts')
const { roomCounts } = await import('../../src/renderer/src/utils/roomChecks.ts')

const finding = (state) => ({ kind: 'intersects', state, boardId: 'b', elementId: 'e' })
const cutout = (state) => ({ boardId: 'b', n: 1, state, behind: [] })

test('conflicts, tolerances and unknowns are counted over the findings and the cutouts', () => {
  const report = {
    findings: [finding('conflict'), finding('conflict'), finding('tolerance'), finding('unknown'), finding('unknown')],
    purposes: [cutout('blocked'), cutout('lost'), cutout('missing'), cutout('tolerance'), cutout('unknown'), cutout('noElement'), cutout('clear')]
  }
  assert.deepEqual(roomSummary(report), { conflicts: 5, tolerance: 2, unknown: 4 })
  // the same numbers as the room's counts: problems are the conflicts and the tolerances
  const counts = roomCounts(report)
  const s = roomSummary(report)
  assert.equal(counts.problems, s.conflicts + s.tolerance)
  assert.equal(counts.unknown, s.unknown)
})

test('nothing found is zero of each, not a word of "ok"', () => {
  assert.deepEqual(roomSummary({ findings: [], purposes: [cutout('clear')] }), { conflicts: 0, tolerance: 0, unknown: 0 })
})

test('the room list says what it finds before it lists the elements, and keys its colours before the values', async () => {
  const source = await readFile(join(ROOT, 'components/panels/RoomPanel.tsx'), 'utf8')
  const at = (needle) => { const i = source.indexOf(needle); assert.ok(i >= 0, needle); return i }
  assert.ok(at('data-testid="room-summary"') < at("t('room.panel.findings')"))
  assert.ok(at("t('room.panel.findings')") < at("t('room.panel.purposes')"))
  assert.ok(at("t('room.panel.purposes')") < at("t('room.panel.elements')"))
  assert.ok(at('<KnownKey') < at('data-testid="room-summary"'))
  assert.match(source, /SECTION_LABEL_CLASS/)
})
