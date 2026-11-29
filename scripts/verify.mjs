#!/usr/bin/env node
/*
 * Run the checks before a commit (T9 in docs/known-defects.md; the app is a local tool and has no CI): one command
 * for what docs/dev/testing.md asks of every change, in its order, stopping at the first that fails.
 *
 *   npm run verify                  typecheck, unit tests, privacy scan, build, end-to-end tests, the real app
 *   npm run verify -- --quick       typecheck, unit tests and privacy scan only (what the pre-commit hook runs)
 *   npm run verify -- --port 4483   the end-to-end tests on this port (default: PORT, else 4173)
 *   npm run verify -- --list        say what would run, run nothing
 *
 * Opt-in: nothing runs it by itself. `npm run hooks:install` puts the quick run into a git pre-commit hook
 * (scripts/install-hooks.mjs); nothing installs that either. Every child runs without a window of its own; the
 * end-to-end tests are headless and the real app's window is never shown (tests/integration).
 */
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))

/** The steps, in order: a name, the command, and the environment it needs */
export function verifySteps({ quick = false, port } = {}) {
  const p = String(port ?? process.env.PORT ?? 4173)
  const steps = [
    { name: 'typecheck', command: 'npm run typecheck' },
    { name: 'unit', command: 'npm run test:unit' },
    { name: 'privacy', command: 'node scripts/privacy-scan.mjs' }
  ]
  if (quick) return steps
  return [
    ...steps,
    { name: 'build', command: 'npm run build' },
    { name: 'e2e', command: 'npx playwright test', env: { PORT: p } },
    { name: 'electron', command: 'npm run test:electron' }
  ]
}

/** Run one step as a child process (output passed through, no window); resolves to its exit code */
function runChild(step) {
  return new Promise((done) => {
    const child = spawn(step.command, {
      cwd: ROOT, shell: true, stdio: 'inherit', windowsHide: true,
      env: { ...process.env, ...(step.env ?? {}) }
    })
    child.on('error', () => done(127))
    child.on('exit', (code, signal) => done(code ?? (signal ? 1 : 0)))
  })
}

/**
 * The steps one after the other, stopping at the first that fails: [{ name, code, seconds }], one per step run.
 * `run`: how a step is run (a child process; a test passes its own).
 */
export async function runSteps(steps, run = runChild, now = () => Date.now()) {
  const results = []
  for (const step of steps) {
    const start = now()
    const code = await run(step)
    results.push({ name: step.name, code, seconds: Math.round((now() - start) / 100) / 10 })
    if (code !== 0) break
  }
  return results
}

/** The results as lines: each step with ok or its exit code, and the steps left out after a failure */
export function summary(steps, results) {
  const lines = results.map((r) => `${r.code === 0 ? 'ok  ' : 'FAIL'} ${r.name.padEnd(10)} ${r.seconds}s${r.code === 0 ? '' : ` (exit code ${r.code})`}`)
  for (const s of steps.slice(results.length)) lines.push(`--   ${s.name.padEnd(10)} not run`)
  return lines
}

function parse(argv) {
  const o = { quick: false, list: false, port: undefined }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--quick') o.quick = true
    else if (argv[i] === '--list') o.list = true
    else if (argv[i] === '--port' && /^\d+$/.test(argv[i + 1] ?? '')) o.port = Number(argv[++i])
    else return { error: `unknown option ${argv[i]}` }
  }
  return o
}

async function main(argv) {
  const o = parse(argv)
  if (o.error) {
    process.stderr.write(`${o.error}\nUsage: node scripts/verify.mjs [--quick] [--port N] [--list]\n`)
    return 2
  }
  const steps = verifySteps(o)
  if (o.list) {
    for (const s of steps) process.stdout.write(`${s.name.padEnd(10)} ${s.env ? Object.entries(s.env).map(([k, v]) => `${k}=${v} `).join('') : ''}${s.command}\n`)
    return 0
  }
  process.stdout.write(`verify${o.quick ? ' (quick)' : ''}: ${steps.map((s) => s.name).join(', ')}\n`)
  const results = await runSteps(steps)
  process.stdout.write(`\n${summary(steps, results).join('\n')}\n`)
  const failed = results.find((r) => r.code !== 0)
  return failed ? 1 : 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2))
}
