// How a proposal is shown before it counts (spec 11 part 3, decision 0343): a card over the canvas and the change in
// the 3D view, mounted once each beside the other overlays; told apart by form, in the assistant's own hue; and at no
// cost to the window's start. Guards, read from the sources:
//  - the hue of the preview is the assistant's (`--color-ai`), mirrored for three.js, and is no state's colour: what a
//    proposal would add, move and remove is no result of a check (decisions 0181, 0298);
//  - the three kinds are drawn apart: a solid outline with a body, a dashed outline, a dashed outline with a cross;
//  - the card and the preview are mounted once each, in the app and in the canvas, and are no part of the list of
//    findings nor of the chat panel;
//  - what is always loaded — the card, the preview, the list of tools, the handle that runs one — imports none of
//    what a tool runs: the readers, the proposing and the impact report load when a tool is first called.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const source = (file) => readFile(join(ROOT, file), 'utf8')
const { STATE_COLORS } = await import('../../src/renderer/src/utils/stateColors.ts')
const { PROPOSAL_COLOR, PROPOSAL_GHOST_OPACITY, PROPOSAL_DASH } = await import('../../src/renderer/src/assistant/previewTheme.ts')

test('the preview is drawn in the assistant\'s hue, which is no state\'s colour', async () => {
  const css = await source('index.css')
  const ai = css.match(/--color-ai:\s*(#[0-9a-f]{6})/i)[1].toLowerCase()
  assert.equal(PROPOSAL_COLOR.toLowerCase(), ai, 'three.js needs a literal: it mirrors --color-ai')
  const states = new Map(Object.entries(STATE_COLORS).flatMap(([s, c]) => ['screen', 'soft', 'print'].map((k) => [c[k].toLowerCase(), `${s} ${k}`])))
  assert.ok(!states.has(PROPOSAL_COLOR.toLowerCase()), `the preview's hue is the colour of ${states.get(PROPOSAL_COLOR.toLowerCase())}`)
  assert.ok(PROPOSAL_GHOST_OPACITY > 0.1 && PROPOSAL_GHOST_OPACITY < 0.5, 'a ghost: seen, and seen through')
  assert.ok(PROPOSAL_DASH.dashSize > 0 && PROPOSAL_DASH.gapSize > 0)
  // and nothing else colours it: the preview writes no colour of its own
  const preview = await source('components/assistant/ProposalPreview3D.tsx')
  assert.doesNotMatch(preview.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-f]{6}\b|STATE_COLORS/i)
})

test('what would be added, where a part was, and what would go are drawn apart by their form', async () => {
  const preview = await source('components/assistant/ProposalPreview3D.tsx')
  // added: a body and a solid outline
  assert.match(preview, /what === 'added' && after\) return <><Body board=\{after\} \/><Outline board=\{after\} name=\{`proposal:added:\$\{id\}`\} \/><\/>/)
  // removed: dashed, with a cross, and no body
  assert.match(preview, /what === 'removed' && before\) return <Outline board=\{before\} name=\{`proposal:removed:\$\{id\}`\} dashed cross \/>/)
  // moved: where it was dashed, the way, and where it would be as an added part is
  assert.match(preview, /<Outline board=\{before\} name=\{`proposal:was:\$\{id\}`\} dashed \/>\s*<Way from=\{before\} to=\{after\} \/>\s*<Body board=\{after\} \/>\s*<Outline board=\{after\} name=\{`proposal:now:\$\{id\}`\} \/>/)
  // changed without moving: its outline alone
  assert.match(preview, /if \(!change\.moved\) return <Outline board=\{after\} name=\{`proposal:kept:\$\{id\}`\} \/>/)
  assert.match(preview, /LineDashedMaterial/)
  // never for another state of the model, never a pointer event
  assert.match(preview, /proposal\.kind !== 'design' \|\| project !== proposal\.basis\) return null/)
  assert.match(preview, /raycast = noRaycast/)
})

test('the card and the preview are mounted once each beside the other overlays, apart from the findings and the chat', async () => {
  const app = await source('App.tsx')
  const canvas = await source('components/UnifiedCanvas.tsx')
  assert.equal(app.match(/<ProposalCard [^>]*\/>/g)?.length, 1)
  assert.equal(canvas.match(/<ProposalPreview3D \/>/g)?.length, 1)
  assert.match(app, /<SaveToast \/>[\s\S]{0,300}<ProposalCard columnOver=\{layout\.column === 'overlay'\} \/>/)
  assert.match(canvas, /<FindingHover3D \/>\s*<ProposalPreview3D \/>/)
  for (const file of await readdir(join(ROOT, 'components/findings'))) assert.doesNotMatch(await source(`components/findings/${file}`), /assistant\//, `components/findings/${file}`)
  assert.doesNotMatch(await source('components/ai/ChatPanel.tsx'), /ProposalCard|ProposalPreview3D/)
  // the card says the two things only a person does, and that nothing has changed yet
  const card = await source('components/assistant/ProposalCard.tsx')
  assert.match(card, /data-testid="proposal-accept"/)
  assert.match(card, /data-testid="proposal-discard"/)
  assert.match(card, /disabled=\{busy \|\| stale \|\| locked\}/, 'a stale proposal, and one in a workspace that reads the design, cannot be accepted')
  assert.match(card, /proposal\.notYet/)
})

test('what is always loaded imports none of what a tool runs', async () => {
  const always = ['components/assistant/ProposalCard.tsx', 'components/assistant/ProposalPreview3D.tsx', 'assistant/run.ts', 'assistant/tools.ts', 'assistant/toolTypes.ts',
    'assistant/proposals.ts', 'assistant/window.ts', 'assistant/entries.ts', 'assistant/budget.ts', 'assistant/previewTheme.ts']
  const lazy = /from '[^']*\/(?:readings|propose|reference|impactReport|evaluation)'/
  for (const file of always) {
    const text = (await source(file)).split('\n').filter((line) => !/^import type /.test(line)).join('\n')
    assert.doesNotMatch(text, lazy, `${file} loads a tool's reader with the window`)
  }
  // and nothing else in the window loads them with itself: what a tool runs is imported by the three files of it alone
  // (the folder holds the conversation's files too: its loop takes the list of tools, never a reader)
  // (spec 11 parts 5 and 7 add two files of tools, loaded like the others when a tool of theirs is first called, and one
  // that says what a proposal's card notes: it is part of making a proposal; a finding explained reads the list
  // through the readers' own function: a tool's runner like them, loaded when asked)
  const runs = ['assistant/propose.ts', 'assistant/readings.ts', 'assistant/reference.ts', 'assistant/research.ts', 'assistant/build.ts', 'assistant/explain.ts']
  const importers = []
  const walk = async (dir) => {
    for (const entry of await readdir(join(ROOT, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${entry.name}` : entry.name
      if (entry.isDirectory()) await walk(rel)
      else if (/\.(ts|tsx)$/.test(entry.name)) {
        const text = (await source(rel)).split('\n').filter((line) => !/^import type /.test(line)).join('\n')
        if (/from '[^']*assistant\/(?:readings|propose|reference)'|from '\.\/(?:readings|propose|reference)'/.test(text) && rel.startsWith('assistant/') || /from '[^']*\/assistant\/(?:readings|propose|reference)'/.test(text)) importers.push(rel)
      }
    }
  }
  await walk('')
  assert.deepEqual(importers.filter((f) => !runs.includes(f)), [], 'these load a tool\'s reader with themselves')
  for (const f of [...always, ...runs]) assert.ok((await source(f)).length > 0, f)
  const tools = await source('assistant/tools.ts')
  assert.match(tools, /const readings = \(\): Promise<typeof import\('\.\/readings'\)> => import\('\.\/readings'\)/)
  assert.match(tools, /const propose = \(\): Promise<typeof import\('\.\/propose'\)> => import\('\.\/propose'\)/)
  assert.match(tools, /const research = \(\): Promise<typeof import\('\.\/research'\)> => import\('\.\/research'\)/)
  assert.match(tools, /const build = \(\): Promise<typeof import\('\.\/build'\)> => import\('\.\/build'\)/)
  assert.ok(relative(ROOT, join(ROOT, 'assistant/tools.ts')).endsWith('assistant/tools.ts'))
})
