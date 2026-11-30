// The manufacturing workspace's "Findings for the workshop" is a component of its own
// (components/manufacturing/WorkshopFindings.tsx), with the rule of which findings concern the workshop beside it
// (workshopKinds.ts), so how the findings are listed can be reworked without touching the workspace's layout
// (ManufacturingWorkspace.tsx: the band, the release card, the index of the outputs, the cross-checks). Moved, not
// changed: the same kinds, the same order, the same rows, and the same finding in the column as before
// (tests/e2e/136-manufacturing.spec.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { registerHooks } from 'node:module'
import { srcPath } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { WORKSHOP_KINDS, workshopFindings } = await import('../../src/renderer/src/components/manufacturing/workshopKinds.ts')

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const read = (rel) => readFile(join(ROOT, rel), 'utf8')
const finding = (key, kind, severity) => ({ key, kind, severity, text: key, partIds: [], detail: { view: 'card' } })

test('the workshop\'s findings: its kinds, what needs attention, in the list\'s order', () => {
  assert.deepEqual([...WORKSHOP_KINDS], ['collision', 'drilling', 'machining', 'cutout', 'glue', 'keyDimension', 'installation', 'release', 'crossCheck'])
  const all = [
    finding('a', 'statics', 'critical'), finding('b', 'collision', 'critical'), finding('c', 'drilling', 'warning'), finding('d', 'keyDimension', 'unknown'),
    finding('e', 'release', 'info'), finding('f', 'room', 'warning'), finding('g', 'crossCheck', 'critical'), finding('h', 'machining', 'notChecked')
  ]
  // not the statics' or the room's; not what is only for the record (a draft is "info"); the order kept (worst first)
  assert.deepEqual(workshopFindings(all).map((f) => f.key), ['b', 'c', 'd', 'g', 'h'])
  assert.deepEqual(workshopFindings(undefined), [], 'no list yet: none to count — the section says it is pending')
})

test('the section is its own component; the column only places it', async () => {
  const column = await read('components/manufacturing/ManufacturingWorkspace.tsx')
  assert.match(column, /<WorkshopFindings findings=\{workshop\} pending=\{!findings\} \/>/)
  assert.match(column, /workshopFindings\(findings\?\.findings\)/, 'the same findings are listed and counted per output')
  for (const own of ['data-testid="manufacturing-finding"', 'openFindingDetail', 'showFindingPart', 'manufacturing.findingsNone', 'manufacturing.allFindings', 'manufacturing.more'])
    assert.equal(column.includes(own), false, `the column no longer holds ${own}`)
  const section = await read('components/manufacturing/WorkshopFindings.tsx')
  assert.match(section, /export function WorkshopFindings\(\{ findings, pending \}/)
  assert.match(section, /data-testid="manufacturing-finding" data-kind=\{f\.kind\} data-severity=\{f\.severity\}/)
  assert.match(section, /onClick=\{\(\) => showFindingPart\(f\)\}/, 'a finding leads to its part')
  assert.match(section, /onClick=\{\(\) => openFindingDetail\(f\)\}/, 'and to the view of its check')
  assert.match(section, /pending \? <p[^>]*>\{t\('findings\.hudPending'\)\}/, 'a list not worked out yet is said, never "none"')
  assert.match(section, /const SHOWN = 8/)
})
