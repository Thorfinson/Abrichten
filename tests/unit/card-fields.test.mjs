// The properties card, calm by default (utils/cardFields, decision 0251): one list of every field of the card with
// when it shows — always, when set (else under "+ N more"), or by a condition of its own — and the default of each
// field that waits. The list is held against the card's sources both ways: every field the card draws through
// CardField is on it, and every field on it is drawn. Which control of the card lies in which field is held by the
// end-to-end spec tests/e2e/190-calm-interface.spec.ts in the browser.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import { srcPath } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const { CARD_FIELDS, askedFields, cardFieldFacts, fieldIsSet, fieldWaits, waitingFields } = await import('../../src/renderer/src/utils/cardFields.ts')

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
/** The files the single part's card is drawn from */
const CARD_FILES = ['components/overlays/FloatingPropertiesCard.tsx', 'components/overlays/PartFrontFields.tsx', 'components/overlays/PartFinishField.tsx',
  'components/modelling/PartModellingFields.tsx']

test('every field the card draws is on the one list, and every field on the list is drawn', async () => {
  const used = []
  for (const rel of CARD_FILES) {
    const text = await readFile(ROOT + rel, 'utf8')
    for (const [, id] of text.matchAll(/<CardField id="(\w+)"/g)) used.push(id)
  }
  const listed = CARD_FIELDS.map((f) => f.id)
  assert.equal(new Set(listed).size, listed.length, 'one entry per field')
  assert.deepEqual([...new Set(used)].sort(), [...listed].sort())
  assert.equal(new Set(used).size, used.length, 'each field is drawn in one place')
})

test('the list says for each field what its default is, or why it always shows, or its condition', () => {
  for (const f of CARD_FIELDS) {
    assert.ok(['always', 'whenSet', 'byCondition'].includes(f.shows), f.id)
    if (f.shows === 'whenSet') assert.ok(typeof f.default === 'string' && f.default.length > 10, `${f.id}: its default`)
    if (f.shows === 'byCondition') assert.ok(typeof f.condition === 'string' && f.condition.length > 10, `${f.id}: its condition`)
  }
  // the conditions the card had keep their place: installation, the statics fields, joints, building group
  const byCondition = CARD_FIELDS.filter((f) => f.shows === 'byCondition').map((f) => f.id).sort()
  assert.deepEqual(byCondition, ['buildingGroup', 'installation', 'joints', 'load', 'weight'])
})

const batten = { id: 'latte', name: 'Latte', width: 44, height: 24, depth: 600, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#eee' }
const project = (boards, extra = {}) => ({ name: 'Musterregal', assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints: [] }], ...extra })
const facts = (board, extra = {}, asked = new Set(), assembly = {}) => cardFieldFacts(project([board, ...(extra.boards ?? [])], extra), assembly, board, asked)

test('a plain batten shows what is set; the fields at their default wait under "+ N more"', () => {
  const f = facts({ ...batten, grainDirection: 'depth' })
  assert.deepEqual(waitingFields('material', f), ['thicknessAxis', 'origin', 'finish', 'compensation', 'carries', 'pieceOf', 'writtenMark', 'measured', 'materialReason'])
  assert.deepEqual(waitingFields('transform', f), ['front', 'assemblyFront'])
  assert.deepEqual(waitingFields('edges', f), ['edgeThickness'])
  for (const id of ['name', 'sizes', 'position', 'rotation', 'material', 'role', 'grain', 'edgeBanding', 'cutouts', 'machining']) assert.equal(fieldWaits(id, f), false, id)
  // the conditions of their own are the card's, not the fold's
  for (const id of ['weight', 'load', 'installation', 'joints', 'buildingGroup']) assert.equal(fieldWaits(id, f), false, id)
})

test('a field that is set always shows', () => {
  const set = {
    ...batten, grainDirection: 'depth', thicknessAxis: 'height', origin: 'stock', finish: { kind: 'oiled' }, front: '+x',
    compensation: { kind: 'shim', axis: 'y', plusMm: 2 }, carriesNothing: false, pieceOf: 'other', writtenMark: '3b', materialReason: 'Reste',
    edgeBanding: { thickness: 1 }
  }
  const f = facts(set, { measured: { latte: { width: 44.2 } } }, new Set(), { front: '+z' })
  for (const s of ['material', 'transform', 'edges']) assert.deepEqual(waitingFields(s, f), [], s)
  // "carries" said as no is said: the field shows (only "not said" is its default)
  assert.equal(fieldIsSet('carries', facts({ ...batten, carriesNothing: false })), true)
})

test('a field a check asks about shows as if it were set', () => {
  // a material with grain and no direction: the structural check cannot rate the part
  assert.equal(fieldWaits('grain', facts({ ...batten, materialId: 'fichte' })), false)
  assert.equal(fieldWaits('grain', facts({ ...batten, materialId: 'spanplatte' })), true)
  // a banded edge without a thickness: cut to the model size, said in the cut list
  assert.equal(fieldWaits('edgeThickness', facts({ ...batten, edgeBanding: { e1: true } })), false)
  // a key dimension names it as the part that takes up a deviation
  const dim = { id: 'k', name: 'Höhe', a: { boardId: 'latte', face: '-y' }, b: { boardId: 'brett', face: '+y' }, target: 48, compensatedBy: 'latte' }
  const brett = { ...batten, id: 'brett', position: { x: 0, y: 24, z: 0 } }
  assert.equal(fieldWaits('compensation', facts(batten, { keyDimensions: [dim], boards: [brett] })), false)
  // and it lies in that dimension's tolerance chain: the sizes measured after machining belong with it
  assert.equal(fieldWaits('measured', facts(batten, { keyDimensions: [dim], boards: [brett] })), false)
  // the main plate of a piece: another plate names it
  assert.equal(fieldWaits('pieceOf', facts(batten, { boards: [{ ...brett, pieceOf: 'latte' }] })), false)
  // a role states a finish: the role's field shows; without a role there is no such field at all
  assert.equal(fieldWaits('roleFinish', facts({ ...batten, role: 'visible' }, { roleFinishes: { visible: { kind: 'oiled' } } })), false)
  assert.equal(fieldWaits('roleFinish', facts({ ...batten, role: 'visible' })), true)
  assert.equal(fieldWaits('roleFinish', facts(batten)), false)
})

test('the findings that ask for a field, while they need attention', () => {
  const finding = (key, kind, extra = {}) => ({ key, kind, severity: 'unknown', certainty: 'decided', partIds: ['latte'], text: '', detail: { view: 'card' }, state: 'open', ...extra })
  const asked = askedFields([
    finding('statics:facing:latte', 'statics'),
    finding('sameMaterial:visible:x', 'sameMaterial', { severity: 'warning' }),
    finding('compensation:k', 'compensation', { severity: 'warning', state: 'accepted' }),
    finding('statics:facing:other', 'statics', { partIds: ['other', 'latte'] })
  ], 'latte')
  assert.deepEqual([...asked].sort(), ['carries', 'materialReason'], 'an accepted finding asks for nothing; a facing question about another part neither')
  const f = facts(batten, {}, asked)
  assert.equal(fieldWaits('carries', f), false)
  assert.equal(fieldWaits('materialReason', f), false)
  assert.deepEqual(askedFields(undefined, 'latte'), new Set(), 'before the first run of the findings, nothing asks')
})
