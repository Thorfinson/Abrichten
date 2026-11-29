// Guard: one colour per state, from one place (utils/stateColors.ts, decision 0181). The palette and the CSS tokens
// that mirror it agree; a state colour has one meaning (two states share one only where the palette says they mean
// the same); and no view writes a state colour of its own â€” a red, amber, green or violet utility, the `success`
// token or a palette hex â€” outside the palette. The views that still keep colours of their own are listed below with
// the reason, and the list can only shrink: a new file with a raw state colour fails, and so does a listed file that
// no longer has one (take it off the list). A line may say why a colour there is no state: `state-color-ok: <reason>`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const { STATE_COLORS, STATE_CLASSES, SAME_MEANING, UI_STATES, worstState, KNOWN_KINDS, KNOWN_STATE, knownKind, knownClass } = await import('../../src/renderer/src/utils/stateColors.ts')
const { ROOM_VALUE_STATUSES, ROOM_VALUE_LIVES } = await import('../../src/renderer/src/types/furniture.ts')

async function sources(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await sources(path))
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path)
  }
  return out
}

const cssName = (s) => (s === 'notChecked' ? 'not-checked' : s)

test('the CSS tokens mirror the palette, screen and soft', async () => {
  const css = await readFile(join(ROOT, 'index.css'), 'utf8')
  for (const s of UI_STATES) {
    if (s === 'draft') continue   // shares critical's colour (SAME_MEANING), no token of its own
    for (const [suffix, key] of [['', 'screen'], ['-soft', 'soft']]) {
      const m = css.match(new RegExp(`--color-state-${cssName(s)}${suffix}:\\s*(#[0-9a-f]{6})`, 'i'))
      assert.ok(m, `index.css has no --color-state-${cssName(s)}${suffix}`)
      assert.equal(m[1].toLowerCase(), STATE_COLORS[s][key], `--color-state-${cssName(s)}${suffix} differs from STATE_COLORS.${s}.${key}`)
    }
  }
})

test('two states share a colour only where they mean the same', () => {
  const together = (a, b) => SAME_MEANING.some((group) => group.includes(a) && group.includes(b))
  for (const a of UI_STATES) {
    for (const b of UI_STATES) {
      if (a >= b) continue
      for (const key of ['screen', 'print']) {
        if (STATE_COLORS[a][key] === STATE_COLORS[b][key]) assert.ok(together(a, b), `${a} and ${b} share ${key} ${STATE_COLORS[a][key]} without meaning the same`)
      }
      if (STATE_CLASSES[a].text === STATE_CLASSES[b].text) assert.ok(together(a, b), `${a} and ${b} share the class ${STATE_CLASSES[a].text}`)
    }
  }
  // ok is grey, never green (decision 0082): the one green is a release
  assert.notEqual(STATE_COLORS.ok.screen, STATE_COLORS.released.screen)
})

test('a light shows the worst state it counts, ok only when it counts nothing to look at', () => {
  assert.equal(worstState({ critical: 1, warning: 3 }), 'critical')
  assert.equal(worstState({ warning: 2, unknown: 1 }), 'warning')
  assert.equal(worstState({ unknown: 1 }), 'unknown')
  assert.equal(worstState({ notChecked: 4 }), 'notChecked')
  assert.equal(worstState({}), 'ok')
})

test('how a value is known has one key: it takes the palette\'s colours and adds none; every status of a room value has its place', () => {
  // decision 0218: known in the text's own colour, estimated as "with care", open as "not known"
  assert.deepEqual([...KNOWN_KINDS], ['known', 'estimated', 'open'])
  assert.deepEqual(KNOWN_STATE, { known: null, estimated: 'warning', open: 'unknown' })
  for (const k of KNOWN_KINDS) assert.equal(knownClass(k), KNOWN_STATE[k] ? STATE_CLASSES[KNOWN_STATE[k]].soft : '')
  const kinds = Object.fromEntries(ROOM_VALUE_STATUSES.map((s) => [s, knownKind(s)]))
  assert.deepEqual(kinds, { measured: 'known', photo: 'estimated', estimated: 'estimated', computed: 'known', assumed: 'estimated', open: 'open' })
  // a value's life counts too, the less sure of the two: a measured value to check again is "with care", a superseded one open
  assert.deepEqual(ROOM_VALUE_LIVES.map((l) => knownKind('measured', l)), ['known', 'estimated', 'open'])
  assert.equal(knownKind('open', 'toCheck'), 'open')
  // a status the key does not know is never shown as known
  assert.equal(knownKind('guessed'), 'open')
  assert.equal(knownKind(undefined), 'open')
})

/** Tailwind utilities in the hues of the states, the green of a success, and the hexes of the palette or of Tailwind's state hues */
const PALETTE_HEX = new Set(UI_STATES.flatMap((s) => [STATE_COLORS[s].screen, STATE_COLORS[s].print])
  .filter((h) => !['#a1a1aa', '#52525b', '#94a3b8', '#64748b'].includes(h)))   // the greys of ok and not checked are chrome greys too
const STATE_HEX = new Set([...PALETTE_HEX, '#fca5a5', '#fcd34d', '#c4b5fd', '#6ee7b7', '#22c55e', '#dc2626', '#f87171', '#fde68a',
  '#fecaca', '#10b981', '#fbbf24', '#d97706', '#16a34a', '#4ade80', '#b45309'])
const UTILITY = /\b(?:text|bg|border|ring|fill|stroke|outline|decoration|from|to|via|shadow|accent|divide)-(?:red|amber|yellow|orange|green|emerald|lime|rose|violet|purple|teal)-\d{2,3}\b/g
const SUCCESS = /\b(?:text|bg|border|ring|fill|stroke)-success(?:-dim|-text)?\b/g
const HEX = /(?:#|0x)([0-9a-f]{6})\b/gi
function rawColours(text) {
  const hits = []
  text.split('\n').forEach((line, i) => {
    if (/state-color-ok: \S/.test(line)) return
    const code = line.replace(/(^|[^:])\/\/.*$/, '$1').replace(/^\s*\*.*$/, '').replace(/\/\*.*?\*\//g, '')
    for (const m of code.matchAll(UTILITY)) hits.push(`${i + 1}: ${m[0]}`)
    for (const m of code.matchAll(SUCCESS)) hits.push(`${i + 1}: ${m[0]}`)
    for (const m of code.matchAll(HEX)) if (STATE_HEX.has(`#${m[1].toLowerCase()}`)) hits.push(`${i + 1}: ${m[0]}`)
  })
  return hits
}

/** Views that still keep colours of their own, and why. Migrate one and take it off this list. */
const KNOWN_LEFT = {
  'components/canvasTheme.ts': 'axis, measuring tool and dimension colours of the viewport, not states',
  'components/overlays/TranslateHandles3D.tsx': 'axis colours of the handles (x red, y green, z blue), not states',
  'components/overlays/RotationHandle3D.tsx': 'axis colours of the handles (x red, y green, z blue), not states',
  'components/overlays/ResizeHandles3D.tsx': 'axis colours of the handles (x red, y green, z blue), not states',
  'components/overlays/jointColors.ts': 'one colour per joint type (decision of E29), not states',
  'components/overlays/SnapIndicator3D.tsx': 'the craft accent of snapping, not a state',
  'services/static-calc.ts': 'the utilisation scale of the heat map (green to red), a scale, not states',
  'utils/drillingDiagram.ts': 'one colour per drilling source, not states',
  'components/views3d/RoomGeometry3D.tsx': 'the room\'s own cool colours and the amber of a keep-free zone (spec 07)',
  'components/views3d/RoomFindings3D.tsx': 'room findings in 3D: not yet migrated (room area)',
  'components/views3d/RoomGap3D.tsx': 'gaps to the wall in 3D: not yet migrated (room area)',
  'components/views3d/Board3D.tsx': 'the board body: not yet migrated (editing area)',
  'components/views3d/Machining3D.tsx': 'machining inlays: not yet migrated (editing area)',
  'components/panels/StaticSummaryPanel.tsx': 'the statics view: not yet migrated (statics area)',
  'components/panels/TolerancePanel.tsx': 'a reference table: not yet migrated',
  'components/panels/CuttingList.tsx': 'not yet migrated (workshop outputs)',
  'components/panels/NestingPanel.tsx': 'not yet migrated (workshop outputs)',
  'components/panels/KeyDimensionsPanel.tsx': 'not yet migrated (workshop outputs)',
  'components/ai/ChatPanel.tsx': 'not yet migrated',
  'design/DesignEntryForm.tsx': 'the design module: not yet migrated',
  'design/DesignHudPill.tsx': 'the design module: not yet migrated',
  'design/DesignMarks.tsx': 'the design module: not yet migrated',
  'design/DesignPanel.tsx': 'the design module: not yet migrated',
  'design/DesignPartSection.tsx': 'the design module: not yet migrated',
  'design/designUi.tsx': 'the design module: not yet migrated',
  'utils/binderDrawings.ts': 'print colours of the drawings: not yet migrated (document builders)',
  'utils/binder.ts': 'print colours of the binder: not yet migrated (document builders)',
  'utils/nesting.ts': 'print colour of a part that does not fit: not yet migrated (document builders)',
  'utils/cutListDocument.ts': 'print colour of the design notes: not yet migrated (document builders)'
}

test('no view writes a state colour of its own outside the palette; the list of those left only shrinks', async () => {
  const offenders = {}
  for (const file of await sources(ROOT)) {
    const rel = relative(ROOT, file)
    if (rel === 'utils/stateColors.ts') continue
    const hits = rawColours(await readFile(file, 'utf8'))
    if (hits.length) offenders[rel] = hits
  }
  const fresh = Object.keys(offenders).filter((f) => !(f in KNOWN_LEFT)).map((f) => `${f}: ${offenders[f].join(', ')}`)
  assert.deepEqual(fresh, [], 'these write state colours of their own: take them from utils/stateColors (STATE_CLASSES, STATE_COLORS)')
  const clean = Object.keys(KNOWN_LEFT).filter((f) => !(f in offenders))
  assert.deepEqual(clean, [], 'these no longer keep colours of their own: take them off KNOWN_LEFT')
  // the scan is not blind: the files it knows to keep colours of their own are found
  assert.ok(Object.keys(offenders).length >= 10, `only ${Object.keys(offenders).length} files found`)
})

test('the HUD, the 3D overlays, the layout, the findings, the workspaces and the release mark take their state colours from the palette', async () => {
  const covered = ['components/overlays/ContextHUD.tsx', 'components/overlays/RoomHudPill.tsx', 'components/overlays/hudLight.ts',
    'components/overlays/CollisionOverlay3D.tsx', 'components/overlays/KeyDimensions3D.tsx', 'components/overlays/StaticOverlay3D.tsx',
    'components/overlays/StaticLegend.tsx', 'components/release/ReleaseMark.tsx', 'utils/releaseText.ts',
    'components/findings/FindingsPanel.tsx', 'components/findings/FindingsHudPill.tsx', 'utils/findings.ts',
    // since decision 0218: the room's list, the drawer calculators and the release gate
    'components/panels/RoomPanel.tsx', 'components/panels/DrawerCalcPanel.tsx', 'components/panels/DrawerTravelCheck.tsx', 'components/release/ReleasePanel.tsx',
    'components/findings/FindingHover3D.tsx', 'utils/stepPictureMarks.ts', 'components/ui/KnownKey.tsx']
  for (const rel of covered) {
    assert.ok(!(rel in KNOWN_LEFT), `${rel} is meant to be covered`)
    const text = await readFile(join(ROOT, rel), 'utf8')
    assert.match(text, /stateColors|hudLight/, `${rel} does not read the palette`)
  }
})
