// Where the assistant's proposal card sits over the canvas (components/assistant/proposalCardPlace.ts): the top right
// corner, clear of the canvas' other cards. Known answers, in px:
//  - in a wide canvas it is 320 wide, 12 off the top and the right edge, and ends above the bar along the bottom;
//  - in a model area 360 px wide — the least the model keeps beside a docked output — it fits, and still leaves the
//    tool strip's column at the left free;
//  - where the right column lies over the canvas' edge it stands left of it; where that leaves no room it does not
//    move for it;
//  - it never lies on the floating properties card: above it while there is room, beside it otherwise.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { app } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const { proposalCardPlace, PROPOSAL_CARD_PX } = await app('renderer/src/components/assistant/proposalCardPlace.ts')
const { RIGHT_COLUMN_PX, CARD_FLOAT_PX } = await app('renderer/src/components/layout/layoutRules.ts')
const { MIN_MODEL_PX } = await app('renderer/src/components/manufacturing/outputLayout.ts')

/** The card's box in the canvas area, and the boxes it must keep clear of */
const boxOf = (area, p, height = p.maxHeight) => ({ x0: area.width - p.right - p.width, x1: area.width - p.right, y0: p.top, y1: p.top + height })
const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
/** The tool strip: top left, 12 px off the edges, about 40 px wide */
const STRIP = { x0: 12, x1: 52, y0: 12, y1: 400 }
/** The floating properties card: 16 px off the bottom right corner */
const floatingBox = (area, f) => ({ x0: area.width - 16 - f.width, x1: area.width - 16, y0: area.height - 16 - f.height, y1: area.height - 16 })

test('a wide canvas: its own width in the top right corner, above the bar along the bottom', () => {
  const area = { width: 1200, height: 800 }
  const p = proposalCardPlace(area)
  assert.deepEqual(p, { right: 12, top: 12, width: PROPOSAL_CARD_PX, maxHeight: 800 - 12 - 56 })
  assert.equal(PROPOSAL_CARD_PX, 320)
  const box = boxOf(area, p)
  assert.ok(!overlaps(box, STRIP))
  // the top left, where the view starts and the four views and the realistic look have their labels, stays free
  assert.ok(box.x0 > area.width / 2)
})

test('a model area 360 px wide: the card fits and leaves the tool strip free', () => {
  assert.equal(MIN_MODEL_PX, 360)
  for (const width of [360, 400, 480, 560]) {
    const area = { width, height: 500 }
    const p = proposalCardPlace(area)
    const box = boxOf(area, p)
    assert.ok(box.x0 >= STRIP.x1, `${width}: the card starts at ${box.x0}, in the tool strip's column`)
    assert.ok(box.x1 <= width && p.width <= width - 24, `${width}: wider than the area`)
    assert.ok(p.width >= 220, `${width}: ${p.width} px is too narrow to read`)
    assert.ok(p.top + p.maxHeight <= area.height - 56, `${width}: over the bottom bar`)
  }
  assert.equal(proposalCardPlace({ width: 360, height: 500 }).width, 280)
  // narrower than anything the layout gives: still inside the area
  const tiny = proposalCardPlace({ width: 200, height: 300 })
  assert.ok(tiny.width <= 200 - 24 && tiny.right >= 12)
})

test('the right column over the canvas: the card stands left of it, while that leaves room', () => {
  const area = { width: 800, height: 700 }
  const p = proposalCardPlace(area, RIGHT_COLUMN_PX)
  assert.equal(p.right, RIGHT_COLUMN_PX + 12)
  assert.ok(boxOf(area, p).x1 <= area.width - RIGHT_COLUMN_PX)
  assert.ok(boxOf(area, p).x0 >= STRIP.x1)
  // no room beside the column: the card stays where it is (the column covers it until it is closed)
  assert.equal(proposalCardPlace({ width: 500, height: 700 }, RIGHT_COLUMN_PX).right, 12)
})

test('never on the floating properties card: above it while there is room, beside it otherwise', () => {
  for (const [area, floating] of [
    [{ width: 1200, height: 800 }, { width: 240, height: 320 }],
    [{ width: 1200, height: 800 }, { width: 240, height: 700 }],
    [{ width: 900, height: 480 }, { width: 240, height: 400 }],
    [{ width: 1200, height: 800 }, { width: 208, height: 90 }]
  ]) {
    const p = proposalCardPlace(area, 0, floating)
    assert.ok(!overlaps(boxOf(area, p), floatingBox(area, floating)), `${JSON.stringify([area, floating])}: the card lies on the properties card (${JSON.stringify(p)})`)
    assert.ok(boxOf(area, p).x0 >= STRIP.x1)
    assert.ok(p.maxHeight >= 120)
  }
  // above: room enough over a card of usual height
  assert.deepEqual(proposalCardPlace({ width: 1200, height: 800 }, 0, { width: 240, height: 320 }), { right: 12, top: 12, width: 320, maxHeight: 800 - 320 - 16 - 24 })
  // beside: a properties card that takes the canvas' height
  assert.equal(proposalCardPlace({ width: 1200, height: 800 }, 0, { width: 240, height: 700 }).right, 12 + 240 + 16)
  assert.equal(CARD_FLOAT_PX, 240 + 16)
})

test('the card is placed by this rule and is one of the cards framing keeps clear of', async () => {
  const card = (await readFile(srcPath('../../src/renderer/src/components/assistant/ProposalCard.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  assert.match(card, /proposalCardPlace\(\{ width: area\.clientWidth, height: area\.clientHeight \}, columnOver \? RIGHT_COLUMN_PX : 0, floating \? \{ width: floating\.offsetWidth, height: floating\.offsetHeight \} : null\)/)
  assert.match(card, /style=\{place \? \{ top: place\.top, right: place\.right, width: place\.width, maxHeight: place\.maxHeight \}/)
  assert.match(card, /data-canvas-inset=""/)
  assert.doesNotMatch(card, /left-16|top-3 /, 'no longer at the top left')
})
