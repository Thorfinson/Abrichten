#!/usr/bin/env node
/*
 * What the running Abrichten holds (decision 0171), for outside tools and for a person at the command line: the file its
 * window holds, the hash of the version its saved state is, whether it has unsaved changes, when it last saved, and
 * whether the project is read only. Read from the state file each running app writes (src/main/appState.ts).
 *
 *   node scripts/app-state.mjs              every running app, as JSON
 *   node scripts/app-state.mjs FILE         the app that holds FILE, or null; exit code 0: none holds it or it holds it
 *                                           saved, 1: it holds unsaved changes (or has not said yet), 2: wrong use
 *   --app-state DIR                         another state folder (an app started with --user-data-dir: DIR/app-state)
 */
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { appHolding, appStateDir, readAppStates } from './lib/appState.mjs'

async function main(argv) {
  let dir = appStateDir()
  const rest = []
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--app-state' && argv[i + 1]) dir = resolve(argv[++i])
    else if (argv[i].startsWith('--')) { process.stderr.write(`unknown option ${argv[i]}\nUsage: node scripts/app-state.mjs [--app-state DIR] [FILE]\n`); return 2 }
    else rest.push(argv[i])
  }
  if (rest.length > 1) { process.stderr.write('Usage: node scripts/app-state.mjs [--app-state DIR] [FILE]\n'); return 2 }
  if (rest.length === 0) {
    const states = await readAppStates(dir)
    process.stdout.write(JSON.stringify({ dir, ...states }, null, 2) + '\n')
    return 0
  }
  const held = await appHolding(rest[0], dir)
  process.stdout.write(JSON.stringify({ file: resolve(rest[0]), heldBy: held }, null, 2) + '\n')
  return held && held.unsaved !== false ? 1 : 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2))
}
