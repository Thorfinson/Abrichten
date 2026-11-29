// One release state for every workshop document (decisions 0080, 0104, 0085): the binder, the plan set and the shop
// drawings read the project's release (utils/release releaseState) in the words of utils/releaseText, as the cut list,
// the sheet layout, the drilling list and the order list do. Known answers on an invented shelf unit "Musterregal":
//  - not released: "Entwurf – nicht freigegeben" on the binder's cover, in its page margin, in every section head, at
//    the foot of every printed page, in every part drawing's and plan sheet's title block, and on the shop drawings
//    and the plan set the same way;
//  - released: the release with its time and fingerprint in the same places, no draft mark anywhere, also after the
//    binder records its plan set;
//  - void: a draft again, with what changed since;
//  - one wording: no second "draft" text in the language files, no module of its own any more.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { binderHtml, BINDER_SECTIONS } = await import('../../src/renderer/src/utils/binder.ts')
const { shopDrawingsHtml } = await import('../../src/renderer/src/utils/binderDrawings.ts')
const { planSetHtml, planSetSpecs } = await import('../../src/renderer/src/utils/planSet.ts')
const { withPrintedSet } = await import('../../src/renderer/src/utils/planSetLog.ts')
const { workshopOutput } = await import('../../src/renderer/src/utils/machiningOutput.ts')
const { releaseSnapshot } = await import('../../src/renderer/src/utils/release.ts')
const { releaseMarkOf } = await import('../../src/renderer/src/utils/releaseText.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const { DEFAULT_BAR_SETTINGS } = await import('../../src/renderer/src/utils/barCutting.ts')

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const deJson = JSON.parse(await readFile(join(ROOT, 'i18n/de.json'), 'utf8'))
const enJson = JSON.parse(await readFile(join(ROOT, 'i18n/en.json'), 'utf8'))
const de = translateFrom(deJson)
const DRAFT = 'Entwurf – nicht freigegeben'

const board = (id, name, x, y, z, width, height, depth, extra = {}) => ({
  id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra
})
const project = () => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: [
    board('links', 'Seite links', 0, 0, 0, 18, 720, 300), board('rechts', 'Seite rechts', 582, 0, 0, 18, 720, 300),
    board('boden', 'Boden', 18, 0, 0, 564, 18, 300)
  ], joints: [{ id: 'j', type: 'screw', boardA: 'boden', boardB: 'links', position: { x: 0, y: 0, z: 0 },
    fasteners: [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] }] }],
  assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['links', 'rechts', 'boden'] }]
})
const released = (p) => ({ ...p, release: { at: '2026-11-29T10:00:00.000Z', ...releaseSnapshot(p) } })
const options = (p) => ({
  sections: [...BINDER_SECTIONS], date: new Date('2026-11-29T12:00:00Z'),
  sheet: { widthMm: 2800, heightMm: 2070, kerfMm: 3 }, bars: DEFAULT_BAR_SETTINGS,
  workshop: workshopOutput(p, de, 'de'), planSheets: planSetSpecs([]), planRevision: 'Rev. 1'
})
const binder = (p) => binderHtml(p, options(p), { t: de, lang: 'de', release: releaseMarkOf(p, de, 'de') })
const count = (html, re) => (html.match(re) ?? []).length
const parts = 3

test('not released: the binder says so on the cover, in its margin, every head and title block, and at every page foot', () => {
  const html = binder(project())
  assert.match(html, new RegExp(`@top-right\\{content:"${DRAFT}"`))
  assert.match(html, new RegExp(`<title>\\[${DRAFT}\\] Musterregal`))
  assert.match(html, new RegExp(`<div class="release-mark-page" data-release="draft">${DRAFT}</div>`), 'the line at the foot of every printed page')
  const cover = html.slice(html.indexOf('data-section="cover"'), html.indexOf('data-section="cutList"'))
  assert.match(cover, new RegExp(`data-release="draft" data-draft>${DRAFT}</p>`))
  assert.equal(count(html, new RegExp(`<span class="draft" data-release="draft">${DRAFT}</span>`, 'g')), BINDER_SECTIONS.length - 1, 'every section head')
  const drawings = html.slice(html.indexOf('data-section="drawings"'), html.indexOf('data-section="drillings"'))
  assert.equal(count(drawings, /<text [^>]*data-release="draft" data-draft>/g), parts, 'every part drawing\'s title block')
  const sheets = html.slice(html.indexOf('data-section="planSet"'))
  assert.equal(count(sheets, /<text [^>]*data-release="draft" data-draft>/g), 3, 'every plan sheet\'s title block')
})

test('released: the release with its time and fingerprint in the same places, no draft mark; printing a plan set keeps it', () => {
  const p = released(project())
  const fp = p.release.fingerprint.slice(0, 8)
  for (const html of [binder(p), binder({ ...p, planSets: withPrintedSet(p, '2026-11-29T11:00:00.000Z') })]) {
    assert.doesNotMatch(html, new RegExp(DRAFT))
    assert.doesNotMatch(html, /data-draft/)
    assert.match(html, new RegExp(`@top-right\\{content:"Freigegeben zum Zuschnitt am [^"]+ · Stand ${fp}";[^}]*#15803d`))
    assert.match(html, new RegExp(`<div class="release-mark-page" data-release="released">Freigegeben zum Zuschnitt am .+ · Stand ${fp}</div>`))
    assert.equal(count(html, /<text [^>]*data-release="released">Freigegeben/g), parts + 3, 'the part drawings\' and plan sheets\' title blocks')
  }
})

test('void: a draft again, with what changed, on the binder, the shop drawings and the plan set alike', () => {
  const p = released(project())
  p.assemblies[0].boards[2].width = 560
  const mark = releaseMarkOf(p, de, 'de')
  assert.equal(mark.state, 'void')
  const docs = {
    binder: binder(p),
    shop: shopDrawingsHtml(p, { lang: 'de', t: de, workshop: workshopOutput(p, de, 'de'), release: mark }),
    plan: planSetHtml(p, planSetSpecs([]), { t: de, lang: 'de', release: mark, revision: 'Rev. 1' })
  }
  for (const [name, html] of Object.entries(docs)) {
    assert.match(html, /<div class="release-mark" data-release="void"[^>]*>Entwurf – nicht freigegeben · Freigabe vom .+ gilt nicht mehr<ul[^>]*><li>Boden \(Maße\)<\/li>/, `${name}: the mark on top names the change`)
    assert.match(html, /<div class="release-mark-page" data-release="void">/, `${name}: at the foot of every page`)
    assert.ok(count(html, /<text [^>]*data-release="void" data-draft>/g) >= 1, `${name}: in the title blocks`)
  }
})

test('one wording: the release words are the only draft words, and the workshop documents have no release module of their own', async () => {
  const values = (o, path = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? values(v, `${path}${k}.`) : [[`${path}${k}`, v]]))
  assert.deepEqual(values(deJson).filter(([, v]) => v === DRAFT).map(([k]) => k), ['release.draft'])
  assert.deepEqual(values(enJson).filter(([, v]) => v === 'Draft – not released').map(([k]) => k), ['release.draft'])
  for (const key of ['draft', 'released', 'release']) assert.equal(deJson.binder[key], undefined, `binder.${key} is gone`)
  const offenders = []
  const walk = async (dir) => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) await walk(p)
      else if (/\.(ts|tsx)$/.test(e.name) && /binderRelease|binder\.draft|binder\.released/.test(await readFile(p, 'utf8'))) offenders.push(relative(ROOT, p))
    }
  }
  await walk(ROOT)
  assert.deepEqual(offenders, [])
})
