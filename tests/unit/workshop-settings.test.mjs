// One set of workshop settings, kept in the project (decision 0265, utils/workshopSettings). Before: the sheet size, the
// kerf and the bar length were separate fields of the sheet layout, the order list and the workshop binder, and the bar
// plan of the cut list had its own; none was saved, so the printed binder could show another sheet layout than the one
// tuned on screen. Known answers on an invented shelf unit "Musterregal" (two sides, a bottom, two battens):
//  - a file without the field loads as before, with nothing to report, and every output takes the start values;
//  - a file with them keeps them; a value out of its bounds or of the wrong kind is dropped and reported; unknown
//    fields stay;
//  - the store keeps only what differs from the start values (absent is the start value) and takes null as "start";
//  - the order list, the binder and a script's documents read them: one sheet size for all;
//  - a release holds them: a release made at the start values still holds when nothing changes, a change voids it and
//    is named, setting them back makes it hold again; a release of a file made before the field still holds.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
globalThis.performance ??= { now: () => Date.now() }
const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const ws = await import('../../src/renderer/src/utils/workshopSettings.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, isLoadChange, formatLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { releaseState, releaseSnapshot } = await import('../../src/renderer/src/utils/release.ts')
const { releaseMarkOf } = await import('../../src/renderer/src/utils/releaseText.ts')
const { orderList, orderSettingsOf } = await import('../../src/renderer/src/utils/orderList.ts')
const { defaultDocumentSettings, readDocumentSettings, documentSet } = await import('../../src/renderer/src/utils/documentSet.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')

const de = translateFrom(JSON.parse(await readFile(new URL('../../src/renderer/src/i18n/de.json', import.meta.url), 'utf8')))
const store = () => useProjectStore.getState()

const board = (id, name, [x, y, z], [w, h, d], extra = {}) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra
})
const musterregal = (extra = {}) => ({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
    board('links', 'Seite links', [0, 0, 0], [18, 700, 300]),
    board('rechts', 'Seite rechts', [582, 0, 0], [18, 700, 300]),
    board('boden', 'Boden', [18, 0, 0], [564, 18, 300]),
    board('latte1', 'Latte vorn', [18, 18, 0], [1500, 45, 45], { materialId: 'fichte' }),
    board('latte2', 'Latte hinten', [18, 18, 255], [1500, 45, 45], { materialId: 'fichte' })
  ], joints: [] }],
  ...extra
})

test('a file without the field loads as before and every output takes the start values', () => {
  const raw = musterregal()
  const p = validateProject(structuredClone(raw))
  assert.equal(p.workshopSettings, undefined)
  assert.equal('workshopSettings' in JSON.parse(JSON.stringify(p)), false, 'and the file written again has none')
  assert.deepEqual(describeLoadChanges(raw, p).filter(isLoadChange), [])
  assert.deepEqual(ws.workshopOf(p), {
    sheet: { widthMm: 2800, heightMm: 2070, kerfMm: 3, allowRotation: false, grain: 'width' },
    bars: { stockMm: 4000, kerfMm: 5, trimMm: 10 }
  })
  assert.equal(ws.workshopDiffers(p.workshopSettings), false)
})

test('a file keeps its settings; a value out of bounds or of the wrong kind is dropped and said; unknown fields stay', () => {
  const kept = validateProject(structuredClone(musterregal({ workshopSettings: { sheetWidthMm: 2500, sheetHeightMm: 1250, barStockMm: 3000, allowRotation: true, sheetGrain: 'height' } })))
  assert.deepEqual(kept.workshopSettings, { sheetWidthMm: 2500, sheetHeightMm: 1250, barStockMm: 3000, allowRotation: true, sheetGrain: 'height' })
  const written = JSON.parse(JSON.stringify(kept))
  assert.deepEqual(describeLoadChanges(written, validateProject(structuredClone(written))).filter(isLoadChange), [], 'opens again with nothing to report')

  const raw = musterregal({ workshopSettings: { sheetWidthMm: 0, sheetKerfMm: 30, barTrimMm: -1, sheetGrain: 'diagonal', allowRotation: 'ja', farbe: 'blau', barStockMm: 3000 } })
  const p = validateProject(structuredClone(raw))
  assert.deepEqual(p.workshopSettings, { farbe: 'blau', barStockMm: 3000 })
  const said = describeLoadChanges(raw, p).filter(isLoadChange)
  assert.deepEqual(said.map((c) => c.field).sort(), ['workshopSettings.allowRotation', 'workshopSettings.barTrimMm', 'workshopSettings.sheetGrain', 'workshopSettings.sheetKerfMm', 'workshopSettings.sheetWidthMm'])
  // in the load report's words, not as field names
  const line = formatLoadChange(said.find((c) => c.field === 'workshopSettings.sheetKerfMm'), 'de')
  assert.match(line, /Werkstatt-Einstellungen, Schnittfuge der Platten/)
  assert.equal(validateProject(structuredClone(musterregal({ workshopSettings: 'Standard' }))).workshopSettings, undefined, 'not an object: dropped')
  assert.equal(ws.cleanWorkshopSettings({ sheetWidthMm: 'x' }), undefined, 'none left: dropped')
})

test('the store keeps what differs from the start values, in one undo step; null is the start values', () => {
  store().loadProject(musterregal())
  store().setWorkshopSettings({ sheetWidthMm: 2500, sheetHeightMm: 2070, sheetKerfMm: 4, barStockMm: 99999 })
  assert.deepEqual(store().project.workshopSettings, { sheetWidthMm: 2500, sheetKerfMm: 4 }, 'the start height left out, a bar out of bounds not taken')
  const before = store().project
  store().setWorkshopSettings({ sheetKerfMm: 4, sheetWidthMm: 2500 })
  assert.equal(store().project, before, 'the same settings in another order change nothing')
  useProjectStore.temporal.getState().undo()
  assert.equal(store().project.workshopSettings, undefined)
  store().setWorkshopSettings({ barStockMm: 3000 })
  store().setWorkshopSettings(null)
  assert.equal(store().project.workshopSettings, undefined)
  store().setWorkshopSettings({ sheetWidthMm: 2800, barStockMm: 4000 })
  assert.equal(store().project.workshopSettings, undefined, 'the start values are no settings of their own')
})

test('the order list, the binder and a script read the one set', () => {
  const p = validateProject(structuredClone(musterregal({ workshopSettings: { sheetWidthMm: 1250, sheetHeightMm: 2500, sheetKerfMm: 4, barStockMm: 2000 } })))
  const settings = orderSettingsOf(p)
  assert.deepEqual([settings.sheetWidthMm, settings.sheetHeightMm, settings.kerfMm, settings.bars.stockMm], [1250, 2500, 4, 2000])
  const sheets = orderList(p, settings, 'de').lines.find((l) => l.group === 'sheet')
  assert.deepEqual([sheets.unit.widthMm, sheets.unit.heightMm], [1250, 2500], 'the order list orders the sheets of the layout')
  const bars = orderList(p, settings, 'de').lines.find((l) => l.group === 'bar')
  assert.equal(bars.unit.lengthMm, 2000, 'and the bars of the bar plan')
  // a script's documents start at the project's settings, and a script may still name others
  const doc = defaultDocumentSettings(p)
  assert.deepEqual(doc.sheet, { widthMm: 1250, heightMm: 2500, kerfMm: 4, allowRotation: false, grain: 'width' })
  assert.equal(doc.bars.stockMm, 2000)
  assert.equal(readDocumentSettings({ sheet: { widthMm: 2800 } }, p).settings.sheet.widthMm, 2800)
  const set = documentSet(p, doc, { t: de, lang: 'de' }, ['binder', 'orderList'])
  const binder = set.files.find((f) => f.document === 'binder').content
  assert.match(binder, /Platte 1250 × 2500 mm, Schnittfuge 4 mm/, 'the binder lays out the same sheet')
  assert.match(binder, /Stangenlänge 2000 mm/)
  const order = set.files.find((f) => f.document === 'orderList' && f.format === 'csv').content
  assert.match(order, /Platten 1250 × 2500 mm, Schnittfuge 4 mm; Stangen 2000 mm/)
})

test('a release holds the settings once they differ from the start values', () => {
  const released = (extra = {}) => {
    const p = validateProject(structuredClone(musterregal(extra)))
    return { ...p, release: { at: '2026-01-02T00:00:00.000Z', ...releaseSnapshot(p) } }
  }
  // released at the start values: an old release (no hash for them) holds, and so does setting the start values
  const p = released()
  assert.equal(p.release.data.workshop, undefined, 'nothing kept for the start values')
  assert.equal(releaseState(p).state, 'released')
  assert.equal(releaseState({ ...p, workshopSettings: { sheetWidthMm: 2800 } }).state, 'released', 'the start value written out is the start value')
  // a change voids it and names it
  const changed = { ...p, workshopSettings: { sheetWidthMm: 2500 } }
  const state = releaseState(changed)
  assert.equal(state.state, 'void')
  assert.deepEqual(state.changes, [{ what: 'workshopSettings', kind: 'changed' }])
  assert.match(releaseMarkOf(changed, de, 'de').changes.join(' '), /Werkstatt-Einstellungen/)
  // released with own settings: holds while they stay, voids when they go back to the start values
  const own = released({ workshopSettings: { barStockMm: 3000 } })
  assert.equal(releaseState(own).state, 'released')
  assert.equal(releaseState({ ...own, workshopSettings: undefined }).state, 'void')
  assert.equal(releaseState({ ...own, workshopSettings: { barStockMm: 3000, farbe: 'blau' } }).state, 'released', 'a field no output reads does not void it')
})
