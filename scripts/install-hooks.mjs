#!/usr/bin/env node
/*
 * An opt-in git pre-commit hook that runs the quick checks (npm run verify -- --quick: typecheck, unit tests, privacy
 * scan) before every commit (T9; the app has no CI). Nothing installs it by itself: not npm install, not a build.
 *
 *   npm run hooks:install       write .git/hooks/pre-commit (refused when another pre-commit hook is there)
 *   npm run hooks:uninstall     remove it again (only the one this script wrote)
 *   node scripts/install-hooks.mjs --status
 *
 * The folder is git's own answer (`git rev-parse --git-path hooks`), so core.hooksPath is followed; in a repository
 * with several worktrees the hooks folder is shared by all of them, and the hook runs the checks of the worktree being
 * committed. Skip it once with `git commit --no-verify`.
 */
import { execFileSync } from 'node:child_process'
import { chmod, mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))

/** The line that marks the hook as this script's: only such a hook is replaced or removed */
export const HOOK_MARK = '# abrichten-verify-hook'

export const HOOK_TEXT = [
  '#!/bin/sh',
  `${HOOK_MARK}: written by scripts/install-hooks.mjs (npm run hooks:install); remove with npm run hooks:uninstall`,
  '# The quick checks before every commit: typecheck, unit tests, privacy scan. Skip once: git commit --no-verify',
  'exec npm run --silent verify -- --quick',
  ''
].join('\n')

/** The pre-commit hook's path for the repository at `repo` */
export function hookPath(repo = ROOT) {
  const dir = execFileSync('git', ['rev-parse', '--git-path', 'hooks'], { cwd: repo, windowsHide: true }).toString('utf8').trim()
  return join(isAbsolute(dir) ? dir : resolve(repo, dir), 'pre-commit')
}

async function current(path) {
  try {
    return await readFile(path, 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
}

/** 'none', 'ours' (this script's hook) or 'other' (someone else's pre-commit hook) */
export async function hookStatus(repo = ROOT) {
  const text = await current(hookPath(repo))
  return text === null ? 'none' : text.includes(HOOK_MARK) ? 'ours' : 'other'
}

/** Writes the hook; { ok, path, message }. Another pre-commit hook is never replaced. */
export async function installHook(repo = ROOT) {
  const path = hookPath(repo)
  const status = await hookStatus(repo)
  if (status === 'other') {
    return { ok: false, path, message: `A pre-commit hook of another tool is in ${path}; it was left as it is. Add the line "npm run verify -- --quick" to it, or remove it and install again.` }
  }
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, HOOK_TEXT, 'utf8')
  await chmod(path, 0o755).catch(() => {})   // Windows keeps no such bits; git for Windows runs it all the same
  return { ok: true, path, message: `${status === 'ours' ? 'Updated' : 'Installed'} the pre-commit hook: ${path}. Each commit now runs "npm run verify -- --quick"; skip once with --no-verify.` }
}

/** Removes the hook, only when it is this script's */
export async function uninstallHook(repo = ROOT) {
  const path = hookPath(repo)
  const status = await hookStatus(repo)
  if (status === 'none') return { ok: true, path, message: 'No pre-commit hook installed.' }
  if (status === 'other') return { ok: false, path, message: `The pre-commit hook in ${path} is another tool's; it was left as it is.` }
  await unlink(path)
  return { ok: true, path, message: `Removed the pre-commit hook: ${path}.` }
}

async function main(argv) {
  const [flag] = argv
  if (flag === '--status') {
    process.stdout.write(`${await hookStatus()} ${hookPath()}\n`)
    return 0
  }
  const result = flag === '--uninstall' ? await uninstallHook() : flag === undefined ? await installHook() : null
  if (!result) {
    process.stderr.write('Usage: node scripts/install-hooks.mjs [--uninstall | --status]\n')
    return 2
  }
  ;(result.ok ? process.stdout : process.stderr).write(result.message + '\n')
  return result.ok ? 0 : 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2))
}
