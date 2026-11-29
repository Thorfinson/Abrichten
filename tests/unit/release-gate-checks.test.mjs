// The release gate shows what the checks report now (decision 0273), informing and never blocking.
// Before: the gate said only, in grey, that releasing checks nothing, while the statics view said "does not hold:
// 2 parts critical". Known answers on an invented list of findings of a shelf "Musterregal":
//  - per group (statics with stability, room, collisions, all findings) the open findings by state; an accepted one is
//    not counted, a seen one is; the release's own finding is not counted;
//  - before the list's first run every row is pending; a group whose check is still being worked out is pending, never
//    0; the whole list then counts what is there and names what is still in progress;
//  - without a room the room row says there is none, not 0.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { releaseGateRows, GATE_GROUPS } = await import('../../src/renderer/src/utils/releaseChecks.ts')

const f = (kind, severity, state = 'open') => ({ key: `${kind}:${Math.random()}`, kind, severity, certainty: 'decided', partIds: [], text: '', detail: { view: 'release' }, state })
const byGroup = (rows) => Object.fromEntries(rows.map((r) => [r.group, r]))

test('per group the open findings by state; accepted ones and the release itself are not counted', () => {
  const findings = [
    f('statics', 'critical'), f('statics', 'critical', 'seen'), f('stability', 'unknown'), f('statics', 'notChecked'), f('statics', 'warning', 'accepted'),
    f('room', 'warning'), f('collision', 'critical'), f('collision', 'unknown'),
    f('glue', 'warning'), f('drilling', 'info'), f('release', 'warning')
  ]
  const rows = byGroup(releaseGateRows({ findings, pending: [] }, true))
  assert.deepEqual(GATE_GROUPS, ['statics', 'room', 'collision', 'all'])
  assert.deepEqual(rows.statics.counts, { critical: 2, warning: 0, unknown: 1, notChecked: 1 })
  assert.equal(rows.statics.state, 'critical')
  assert.equal(rows.statics.status, 'counted')
  assert.deepEqual(rows.room.counts, { critical: 0, warning: 1, unknown: 0, notChecked: 0 })
  assert.equal(rows.room.state, 'warning')
  assert.deepEqual(rows.collision.counts, { critical: 1, warning: 0, unknown: 1, notChecked: 0 })
  // every check, the glue too; not the info, the accepted warning nor the release's own finding
  assert.deepEqual(rows.all.counts, { critical: 3, warning: 2, unknown: 2, notChecked: 1 })
  // nothing open: ok, counted (the gate then says "nothing open", never a bare 0)
  const calm = byGroup(releaseGateRows({ findings: [f('drilling', 'info')], pending: [] }, true))
  assert.equal(calm.all.state, 'ok')
  assert.equal(calm.all.status, 'counted')
})

test('a check still being worked out is pending, never 0; without a room the room row says so', () => {
  for (const r of releaseGateRows(null, true)) assert.equal(r.status, 'pending', `${r.group} before the first run`)
  const rows = byGroup(releaseGateRows({ findings: [f('collision', 'critical')], pending: ['statics', 'stability', 'insertion'] }, false))
  assert.equal(rows.statics.status, 'pending')
  assert.deepEqual(rows.statics.pending, ['statics', 'stability'])
  assert.equal(rows.room.status, 'absent')
  assert.equal(rows.collision.status, 'counted')
  assert.equal(rows.all.status, 'partial')
  assert.deepEqual(rows.all.pending, ['statics', 'stability', 'insertion'])
  assert.equal(rows.all.counts.critical, 1)
})
