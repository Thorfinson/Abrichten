// The documents of a bundle (spec 11 part 9; decision 0357): "Save as bundle" in the desktop app generates them, when
// the person ticks them, by the one builder of every workshop document — the set the export command writes. Known
// answer, on an invented shelf unit "Musterregal" with entries beside it: what the window generates for a bundle is,
// file for file and byte for byte, what scripts/export-documents.mjs writes for the same project, language and
// settings (the panels' start values, line pictures), without the command's manifest. So documents/ in a bundle is no
// second way to make a document.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { exportDocuments, MANIFEST } = await import('../../scripts/export-documents.mjs')
const { editDesign } = await import('../../scripts/edit-design.mjs')
const { projectFileContent } = await import('../../src/shared/projectFile.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { default: i18n } = await import('../../src/renderer/src/i18n/index.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { useDesignStore, OFF } = await import('../../src/renderer/src/design/useDesignStore.ts')
const { readDesignText } = await import('../../src/renderer/src/design/designModel.ts')
const { bundleDocuments } = await import('../../src/renderer/src/components/bundle/bundleDocuments.ts')

const sha = (b) => createHash('sha256').update(b).digest('hex')
const board = (id, name, [x, y, z], [w, h, d], partNo) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: 'carcass', partNo
})
const musterregal = () => ({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('sl', 'Seite links', [0, 0, 0], [18, 700, 300], 1),
    board('sr', 'Seite rechts', [582, 0, 0], [18, 700, 300], 2),
    board('fb', 'Fachboden', [18, 350, 0], [564, 19, 280], 3)
  ] }]
})

for (const withEntries of [true, false]) {
  test(`the documents generated for a bundle are the export command's, byte for byte (${withEntries ? 'with entries beside the project' : 'without entries'})`, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'abrichten-bundle-docs-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    const file = join(dir, 'Musterregal.abrichten.json')
    await writeFile(file, projectFileContent(validateProject(musterregal())))
    const entries = join(dir, 'Musterregal.abrichten.entwurf.json')
    if (withEntries) {
      const r = await editDesign(file, { expectedSha256: null, agent: 'person', at: '2026-03-02', actions: [
        { action: 'addEntry', args: [{ kind: 'requirement', status: 'decided', statement: 'Seiten mindestens 18 mm', check: { kind: 'dimension', field: 'thickness', min: 18 }, links: [{ kind: 'part', id: 'sl' }, { kind: 'part', id: 'sr' }] }] }
      ] })
      assert.equal(r.ok, true, JSON.stringify(r.error))
    }
    for (const lang of ['de', 'en']) {
      // the command, with the pictures it can always draw
      const out = join(dir, `export-${lang}`)
      const exported = await exportDocuments(file, out, { lang, settings: { pictures: 'lines' } })
      assert.equal(exported.ok, true, JSON.stringify(exported.error))
      const written = Object.fromEntries(await Promise.all((await readdir(out)).filter((f) => f !== MANIFEST).sort().map(async (f) => [f, sha(await readFile(join(out, f)))])))
      // the window: the project as opened, the entries as read beside it, the window's language
      await i18n.changeLanguage(lang)
      useProjectStore.getState().loadProject(JSON.parse(await readFile(file, 'utf8')))
      const reading = withEntries ? readDesignText(await readFile(entries, 'utf8')) : null
      useDesignStore.setState(reading
        ? { ...OFF, status: 'loaded', name: 'Musterregal.abrichten.entwurf.json', hash: 'e', projectTarget: file, design: reading.design }
        : { ...OFF, status: 'none', name: 'Musterregal.abrichten.entwurf.json', projectTarget: file })
      const generated = Object.fromEntries(bundleDocuments().map((d) => [d.name, sha(Buffer.from(d.content, 'utf8'))]))
      assert.deepEqual(Object.keys(generated).sort(), Object.keys(written), `${lang}: the same files`)
      assert.deepEqual(generated, written, `${lang}: the same bytes`)
      // with entries the set holds the decisions log, and the cut list its check lists; without, neither
      assert.equal('decisions-log.md' in generated, withEntries)
    }
    useDesignStore.setState({ ...OFF })
  })
}
