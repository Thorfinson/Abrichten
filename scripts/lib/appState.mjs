/*
 * What a running Abrichten holds, read by scripts (decision 0171): each running app writes `<userData>/app-state/<pid>.json`
 * (src/main/appState.ts) with the file its window holds, the hash of the version its saved state is, whether it has
 * unsaved changes, when it last saved, and whether the project is read only.
 *
 *   import { appStateDir, readAppStates, appHolding } from './lib/appState.mjs'
 *   const held = await appHolding('Regal.abrichten.json')   // the running app that holds this file, or null
 *
 * The folder is the app's data folder, as Electron names it for the app "abrichten" (Windows %APPDATA%\abrichten, macOS
 * ~/Library/Application Support/abrichten, Linux ~/.config/abrichten), or ABRICHTEN_APP_STATE_DIR when set (an app
 * started with --user-data-dir: <that folder>/app-state).
 */
import { readdir, readFile, realpath } from 'node:fs/promises'
import { homedir, hostname } from 'node:os'
import { join, resolve } from 'node:path'

/** The folder the running apps write their state into */
export function appStateDir({ env = process.env, platform = process.platform, home = homedir() } = {}) {
  if (env.ABRICHTEN_APP_STATE_DIR) return resolve(env.ABRICHTEN_APP_STATE_DIR)
  const userData = platform === 'win32'
    ? join(env.APPDATA ?? join(home, 'AppData', 'Roaming'), 'abrichten')
    : platform === 'darwin'
      ? join(home, 'Library', 'Application Support', 'abrichten')
      : join(env.XDG_CONFIG_HOME ?? join(home, '.config'), 'abrichten')
  return join(userData, 'app-state')
}

/** Whether a process runs on this computer */
function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return err.code === 'EPERM'
  }
}

/**
 * The state of every app that runs: [{ ...record, stateFile }]. A file whose process is gone (a crash) or that does not
 * read is left out; `stale` lists those, so a caller can say so.
 */
export async function readAppStates(dir = appStateDir(), { isAlive = alive, host = hostname() } = {}) {
  let names
  try {
    names = await readdir(dir)
  } catch (err) {
    if (err.code === 'ENOENT') return { running: [], stale: [] }
    throw err
  }
  const running = []
  const stale = []
  for (const name of names.filter((n) => /^\d+\.json$/.test(n)).sort()) {
    const stateFile = join(dir, name)
    let r
    try {
      r = JSON.parse(await readFile(stateFile, 'utf8'))
    } catch {
      stale.push({ stateFile, why: 'unreadable' })
      continue
    }
    if (r?.app !== 'abrichten' || typeof r.pid !== 'number') { stale.push({ stateFile, why: 'not a state file' }); continue }
    // another computer's app (a shared data folder): its process cannot be checked here; taken as running
    if (r.host === host && !isAlive(r.pid)) { stale.push({ stateFile, why: 'process gone' }); continue }
    running.push({ ...r, stateFile })
  }
  return { running, stale }
}

/** File names compare as the file system does on macOS and Windows: one normal form, any case */
const fold = (p) => {
  const n = p.normalize('NFC')
  return process.platform === 'linux' ? n : n.toLowerCase()
}

/** The file a path resolves to (links followed), or the path itself when it does not exist */
async function targetOf(path) {
  try { return await realpath(path) } catch { return resolve(path) }
}

/** The running app whose window holds `file` (by the file it resolves to), or null */
export async function appHolding(file, dir = appStateDir(), options = {}) {
  const target = fold(await targetOf(file))
  const { running } = await readAppStates(dir, options)
  for (const r of running) {
    if (!r.file) continue
    if (fold(r.file.target ?? '') === target || fold(await targetOf(r.file.path)) === target) return r
  }
  return null
}
