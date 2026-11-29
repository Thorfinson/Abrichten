// Labels in the plan set do not overprint each other (utils/planSet placeLabel). Before, the name of a room element was
// always written just above its outline's corner, and a wall's name just above its line, whatever stood there: two
// connections at the same spot printed their names into one smear, and a room element's name ran over a part's label.
// Known answers on an invented shelf unit "Musterregal" 600 × 720 × 300 against a back wall, with sockets and
// connections stacked at the same place behind it:
//  - placeLabel takes the first free place of those it is given, and stacks above with a leader line where none is free;
//  - on a sheet, no two names of room elements, walls and parts overlap, every name is there, and a name moved away
//    from its outline is joined to it by a leader line;
//  - a lone element keeps its name where it was, just above its corner.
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
const { planSheetSvg, roomSheetWords, placeLabel, labelWidth } = await import('../../src/renderer/src/utils/planSet.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const deWords = (await import('../../src/renderer/src/i18n/de.json', { with: { type: 'json' } })).default

const m = (value, status = 'measured') => ({ value, status })
const board = (id, x, y, z, width, height, depth, partNo) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', partNo
})
const boards = () => [board('left', 400, 0, 20, 18, 720, 300, 1), board('right', 982, 0, 20, 18, 720, 300, 2), board('bottom', 418, 0, 20, 564, 18, 300, 3), board('top', 418, 702, 20, 564, 18, 300, 4)]
const el = (id, kind, name, pos, size, extra = {}) => ({ id, kind, name, position: { x: m(pos[0]), y: m(pos[1]), z: m(pos[2]) }, width: m(size[0]), height: m(size[1]), depth: m(size[2]), ...extra })
const walls = [
  el('wl', 'wall', 'Wand links', [-100, 0, -100], [100, 2500, 3000], { facing: '+x' }),
  el('wb', 'wall', 'Rückwand', [-100, 0, -100], [4000, 2500, 100], { facing: '+z' }),
  el('fl', 'floor', 'Boden', [-100, -100, -100], [4000, 100, 3000])
]
const project = (elements) => ({ id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: boards(), joints: [] }], room: { elements: [...walls, ...elements] } })
const words = () => ({ title: 'Ansicht', revision: 'Rev. 1', release: { state: 'draft', title: 'Entwurf', changes: [], line: 'Entwurf' }, projectName: 'Musterregal',
  scale: (n) => `M 1:${n}`, chainNames: { overall: 'Gesamt', bays: 'Fächer', parts: 'Teile' }, empty: 'leer', lang: 'de', room: roomSheetWords(translateFrom(deWords)) })

/** The boxes of the texts that are not turned: shape names, the unturned wall names and part labels */
function textBoxes(svg) {
  const out = []
  for (const g of svg.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)) {
    const attrs = g[1]
    if (/rotate\(/.test(attrs) || !/data-(shape-label|face-label|plan-label)/.test(attrs)) continue
    const num = (k) => Number(attrs.match(new RegExp(`\\b${k}="([-\\d.]+)"`))[1])
    const size = num('font-size'), w = labelWidth(g[2].replace(/&amp;/g, '&'), size)
    const anchor = attrs.match(/text-anchor="(\w+)"/)?.[1] ?? 'start'
    const x0 = anchor === 'middle' ? num('x') - w / 2 : anchor === 'end' ? num('x') - w : num('x')
    out.push({ text: g[2], x0, x1: x0 + w, y0: num('y') - size, y1: num('y') + size * 0.25 })
  }
  return out
}
const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1

test('placeLabel takes the first free place, and stacks with a leader where none is free', () => {
  const taken = [{ x0: 0, y0: 0, x1: 50, y1: 10 }]
  // the first wish is taken, the second free
  const a = placeLabel(taken, 40, 8, [{ x: 10, y: 10 }, { x: 10, y: 40 }], { x: 10, y: 10 })
  assert.deepEqual([a.x, a.y, a.leader], [10, 40, undefined])
  // every wish taken: stacked above the first, with a line back to the anchor
  const b = placeLabel(taken, 40, 8, [{ x: 10, y: 8 }], { x: 10, y: 8 })
  assert.ok(b.leader, 'a leader line to where it belongs')
  assert.ok(b.y < 8)
  assert.equal(taken.length, 3, 'every placed label is taken for the next')
  assert.ok(!overlap(taken[1], taken[2]) && !overlap(taken[0], taken[2]))
})

test('names of elements at one spot, walls and parts do not overprint each other', () => {
  // five connections behind the shelf, all at the same place on the back wall
  const stacked = ['Herdanschluss', 'Anschlussdose', 'Steckdose Arbeitsplatte', 'Wasser kalt', 'Abfluss'].map((name, i) =>
    el(`c${i}`, 'socket', name, [700, 300, 0], [80, 80, 10], { facing: '+z' }))
  const svg = planSheetSvg(project(stacked), { view: 'front' }, words())
  const boxes = textBoxes(svg)
  for (const name of ['Herdanschluss', 'Anschlussdose', 'Steckdose Arbeitsplatte', 'Wasser kalt', 'Abfluss']) assert.ok(boxes.some((b) => b.text === name), `${name} is on the sheet`)
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    assert.ok(!overlap(boxes[i], boxes[j]), `"${boxes[i].text}" and "${boxes[j].text}" overprint each other`)
  }
  // a name moved away from its outline is joined to it
  assert.ok((svg.match(/data-leader/g) ?? []).length >= 1, 'a leader line for a name moved away')
})

test('a lone element keeps its name just above its corner', () => {
  const svg = planSheetSvg(project([el('so', 'socket', 'Steckdose', [700, 300, 0], [80, 80, 10], { facing: '+z' })]), { view: 'front' }, words())
  const g = svg.match(/<g data-room-shape="so">(.*?)<\/g>/s)[1]
  const rect = g.match(/<rect x="([-\d.]+)" y="([-\d.]+)"/)
  const text = g.match(/<text x="([-\d.]+)" y="([-\d.]+)"[^>]*>Steckdose<\/text>/)
  assert.ok(text, g)
  assert.equal(Number(text[1]), Number(rect[1]))
  assert.ok(Math.abs(Number(text[2]) - (Number(rect[2]) - 2)) < 0.01)
  assert.doesNotMatch(g, /data-leader/)
})
