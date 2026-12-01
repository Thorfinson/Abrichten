// The workshop binder (utils/binder, decision 0104): one printable document with a cover, the cut list, every sheet
// of the sheet layout, the bar plan, the part drawings, the drilling list, the order list (decision 0391), the assembly
// instruction with its checks, the plan set and part labels; each section on pages of its own and printable alone; every page with the project's
// name, its number and the release mark of the project (CSS page margins, utils/releaseText); every text escaped, no scripts.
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
const { binderHtml, cssString, BINDER_SECTIONS, BINDER_SECTION_TITLE, DEFAULT_SECTIONS } = await import('../../src/renderer/src/utils/binder.ts')
const { workshopOutput } = await import('../../src/renderer/src/utils/machiningOutput.ts')
const { planSetSpecs } = await import('../../src/renderer/src/utils/planSet.ts')
const { releaseMarkOf } = await import('../../src/renderer/src/utils/releaseText.ts')
const { releaseSnapshot } = await import('../../src/renderer/src/utils/release.ts')
/** The project's release mark, as the binder panel reads it */
const releaseState = (p) => releaseMarkOf(p, t, 'de')
const { DEFAULT_BAR_SETTINGS } = await import('../../src/renderer/src/utils/barCutting.ts')

const t = (k, o) => (o ? `${k}${JSON.stringify(o)}` : k)
const board = (id, x, y, z, width, height, depth, extra = {}) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra
})
// the shelf unit "Musterregal": two sides, a bottom screwed to them, a shelf, a batten of spruce, an appliance
const boards = [
  board('left', 0, 0, 0, 18, 720, 300, { partNo: 1 }), board('right', 582, 0, 0, 18, 720, 300, { partNo: 2 }),
  board('bottom', 18, 0, 0, 564, 18, 300, { partNo: 3 }), board('shelf', 18, 300, 0, 564, 18, 300, { partNo: 4 }),
  board('batten', 18, 680, 0, 564, 40, 40, { partNo: 5, materialId: 'fichte' }),
  board('fridge', 700, 0, 0, 600, 820, 560, { partNo: 6, role: 'appliance' })
]
const screw = { id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }
const project = () => ({
  id: 'p', name: 'Regal "Muster" <1>', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: structuredClone(boards), joints: [
    { id: 'j', type: 'screw', boardA: 'bottom', boardB: 'left', position: { x: 0, y: 0, z: 0 }, fasteners: [screw] }
  ] }],
  assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['left', 'right', 'bottom'] }, { id: 's2', title: 'Fachboden', boardIds: ['shelf', 'batten', 'fridge'] }],
  keyDimensions: [{ id: 'k1', name: 'Lichte Höhe', a: { boardId: 'bottom', face: '+y' }, b: { boardId: 'shelf', face: '-y' }, target: 282, minus: 0, plus: 1, checkStepId: 's2' }]
})
const options = (p, sections = [...BINDER_SECTIONS], extra = {}) => ({
  sections, date: new Date('2026-11-29T12:00:00Z'),
  sheet: { widthMm: 2800, heightMm: 2070, kerfMm: 3 }, bars: DEFAULT_BAR_SETTINGS,
  workshop: workshopOutput(p, t, 'de'), planSheets: planSetSpecs([{ view: 'front', section: 150 }]), planRevision: 'Rev. 1 · 29.11.2026', ...extra
})
const sectionsOf = (html) => [...html.matchAll(/data-section="(\w+)"/g)].map((m) => m[1])
const count = (html, re) => (html.match(re) ?? []).length

test('every section in its order, each on pages of its own, with what it is', () => {
  const p = project()
  const html = binderHtml(p, options(p), { t, lang: 'de', release: releaseState(p) })
  assert.deepEqual(sectionsOf(html), [...BINDER_SECTIONS])
  assert.match(html, /section\.binder\{break-before:page/)
  // every section but the cover says what it is, with the project and the draft mark; by the title key of the document
  // it is, so the hub, the document's dialog and the binder say one name (decision 0269)
  assert.equal(count(html, /<div class="head"><h1>/g), BINDER_SECTIONS.length - 1)
  for (const s of BINDER_SECTIONS.filter((x) => x !== 'cover')) assert.ok(html.includes(`<div class="head"><h1>${BINDER_SECTION_TITLE[s]}</h1>`), s)
  assert.deepEqual([BINDER_SECTION_TITLE.cutList, BINDER_SECTION_TITLE.nesting, BINDER_SECTION_TITLE.bars, BINDER_SECTION_TITLE.drawings, BINDER_SECTION_TITLE.drillings, BINDER_SECTION_TITLE.orderList, BINDER_SECTION_TITLE.planSet],
    ['cutting.title', 'nesting.title', 'cutting.barPlan', 'shopDrawings.title', 'boring.title', 'order.title', 'planSet.title'])
  assert.doesNotMatch(html, /<script/i)
  assert.doesNotMatch(html, /<1>/, 'the project name is escaped')
  // the title starts with the mark while the outputs are not released (utils/releaseText withReleaseMark)
  assert.match(html, /<title>\[release\.draft\] Regal &quot;Muster&quot; &lt;1&gt; – binder\.title<\/title>/)
  // the default leaves the labels out; one section alone is printed alone
  assert.deepEqual(DEFAULT_SECTIONS, BINDER_SECTIONS.filter((s) => s !== 'labels'))
  const only = binderHtml(p, options(p, ['drillings']), { t, lang: 'de', release: releaseState(p) })
  assert.deepEqual(sectionsOf(only), ['drillings'])
  assert.doesNotMatch(only, /data-cut-list|data-nesting-sheet/)
})

test('every page: the project\'s name, its number and the draft mark, in the page margins', () => {
  const p = project()
  const html = binderHtml(p, options(p), { t, lang: 'de', release: releaseState(p) })
  assert.equal(cssString('Regal "Muster" <1>'), '"Regal \\"Muster\\" \\3C 1\\3E "')
  assert.equal(cssString('a\\b\nc'), '"a\\\\b c"')
  assert.match(html, /@top-left\{content:"Regal \\"Muster\\" \\3C 1\\3E "/)
  assert.match(html, /@top-right\{content:"release\.draft";[^}]*#b91c1c/)
  assert.match(html, /@bottom-right\{content:"binder\.page" " " counter\(page\) " " "binder\.of" " " counter\(pages\)/)
  assert.match(html, /@page landscape\{size:A4 landscape;[^}]*@top-left/, 'the plan sheets\' landscape pages carry them too')
  // the binder's own style and the release mark's page line (utils/releaseText), each closed once: nothing breaks out
  assert.equal((html.match(/<\/style>/g) ?? []).length, 2, 'two styles, nothing breaks out of them')
  assert.match(html, /<div class="release-mark-page" data-release="draft">release\.draft<\/div>/, 'the line at the foot of every printed page')
  // released (the release state of the project, utils/release): no draft mark anywhere
  const r = { ...p, release: { at: '2026-11-29T10:00:00.000Z', ...releaseSnapshot(p) } }
  const released = binderHtml(r, options(r), { t, lang: 'de', release: releaseState(r) })
  assert.doesNotMatch(released, /release\.draft/)
  assert.match(released, /@top-right\{content:"release\.released/)
})

test('the cover: project, date, part count, release state, contents', () => {
  const p = project()
  const html = binderHtml(p, options(p), { t, lang: 'de', release: releaseState(p) })
  assert.match(html, /data-part-count>binder\.partCount\{&quot;count&quot;:6,&quot;sawn&quot;:5,&quot;items&quot;:1\}/)
  assert.match(html, /29\.11\.2026/)
  assert.match(html, /<p class="draft"[^>]*data-release="draft" data-draft>release\.draft<\/p>/)
  assert.equal(count(html.slice(html.indexOf('binder.contents')), /<li>/g) >= BINDER_SECTIONS.length - 1, true)
  for (const s of BINDER_SECTIONS.filter((x) => x !== 'cover')) assert.ok(html.includes(`<li>${BINDER_SECTION_TITLE[s]}</li>`), s)
})

test('the workshop sections: cut list, sheets, bars, drawings, drillings, order list, with the same part labels', () => {
  const p = project()
  const html = binderHtml(p, options(p), { t, lang: 'de', release: releaseState(p) })
  const cut = html.slice(html.indexOf('data-section="cutList"'), html.indexOf('data-section="nesting"'))
  // the cut list as its own print holds it (decision 0391): the sawn parts, and below them what is not sawn, with its size
  assert.equal(count(cut, /<tr><td>Regal \d<\/td>/g), 6, 'the five sawn parts in the table, the appliance in the table below')
  assert.match(cut, /<h2>cutting\.items<\/h2>.*<td>Regal 6<\/td><td>fridge<\/td><td>Regal<\/td><td>600 × 820 × 560<\/td>/)
  // the fasteners stand in the order list, a section of its own after the drilling list, each with its material
  assert.doesNotMatch(cut, /joints\.f_wood_screw/)
  const order = html.slice(html.indexOf('data-section="orderList"'), html.indexOf('data-section="assembly"'))
  assert.match(order, /<tr class="g"><td colspan="7">order\.group\.fastener<\/td><\/tr><tr><td><\/td><td>joints\.f_wood_screw montage\.head_countersunk 4 × 40 cutting\.fmat_steel[^<]*<\/td><td class="r">3<\/td>/)
  assert.ok(count(html, /data-nesting-sheet/g) >= 1)
  assert.match(html, /Regal 3/, 'the sheet shows the labels')
  assert.equal(count(html, /data-bar-group/g), 1, 'the spruce batten on a bar')
  assert.match(html, /data-key-dimension/, 'the part drawings with their key dimensions')
  assert.equal(count(html, /data-drilling-part/g), 2, 'the side and the bottom are drilled')
  // the plan set: three views and the section, on landscape pages
  assert.equal(count(html, /class="plan-sheet"/g), 4)
  assert.match(html, /Rev\. 1 · 29\.11\.2026/)
  // labels to stick on: one per sawn part, with its label
  assert.equal(count(html, /data-part-label>/g), 5)
  assert.match(html, /data-part-label><b>Regal 4<\/b><span>shelf<\/span>/)
})

test('the assembly instruction: steps with parts, fixings, pictures, and the checks of each step', () => {
  const p = project()
  const png = 'data:image/png;base64,iVBORw0KGgo='
  const html = binderHtml(p, options(p, ['assembly'], { images: { overview: png, steps: [png, 'javascript:alert(1)'] } }), { t, lang: 'de', release: releaseState(p) })
  assert.equal(count(html, /data-step="/g), 2)
  assert.equal(count(html, /<img /g), 2, 'the overview and step 1; an unsafe picture is left out')
  assert.doesNotMatch(html, /javascript:/)
  const step2 = html.slice(html.indexOf('data-step="2"'))
  assert.match(step2, /data-step-checks><li>☐ K1 Lichte Höhe: 282 \+1 \/ −0/)
  assert.doesNotMatch(html.slice(0, html.indexOf('data-step="2"')), /data-step-checks/)
  assert.match(html.slice(html.indexOf('data-step="1"'), html.indexOf('data-step="2"')), /joints\.f_wood_screw/)
  // no steps planned: said
  const none = binderHtml({ ...p, assemblySteps: [] }, options(p, ['assembly']), { t, lang: 'de', release: releaseState(p) })
  assert.match(none, /binder\.noSteps/)
})

test('a size that is no number: the sheet layout and the bar plan say so instead of laying out', () => {
  const p = project()
  const html = binderHtml(p, options(p, ['nesting', 'bars'], { sheet: { widthMm: Number.NaN, heightMm: 2070, kerfMm: 3 }, bars: { ...DEFAULT_BAR_SETTINGS, stockMm: Number.NaN } }), { t, lang: 'de', release: releaseState(p) })
  assert.match(html, /nesting\.fieldEmpty/)
  assert.match(html, /binder\.fieldBad/)
  assert.doesNotMatch(html, /data-nesting-sheet|data-bar-group/)
})
