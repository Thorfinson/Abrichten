#!/usr/bin/env node
/*
 * A12 in docs/specs/ready-for-use.md: the public app holds no one's private material. What code can check, this checks
 * in every file git would publish (tracked, or new and not ignored):
 *  - a path of a real machine: a user folder (C:\Users\<name>\, /Users/<name>/, /home/<name>/) other than an invented one;
 *  - an e-mail address;
 *  - a term from a private list kept outside the repository (ABRICHTEN_PRIVATE_TERMS=<file>, one term per line, "#"
 *    for a comment): names, part names, ids, commit hashes or paths of a real project. The list itself is never
 *    published, so the repository names none of them.
 * A line that must keep such a text says why with `privacy-ok: <reason>`. What no code can check — whether a test's
 * data is invented, whether a sentence tells someone's working process — stays a review (ready-for-use A12).
 *
 * One folder is left out, and the output says so: projects/example-kitchen/, the example project published on purpose
 * (scripts/lib/example.mjs, decision 0241). Its part names and ids are what a private list names, so the list would
 * report the whole example. What it may hold is looked at where it is produced: scripts/publish-example.mjs leaves the
 * provenance out and reports what still reads as someone's working process.
 *
 *   node scripts/privacy-scan.mjs [--json]     exit code 0: nothing found; 1: findings (file:line and what)
 */
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { EXAMPLE_FOLDER, inPublishedExample } from './lib/example.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))

/** Folder names in a user path that are invented placeholders, not a person */
export const PLACEHOLDER_USERS = Object.freeze(['beispiel', 'example', 'user', 'nutzer', 'name', 'me', 'you', 'jane', 'john', 'max'])
/** Generated or third-party files: not written by anyone on the project */
const SKIP = [/^package-lock\.json$/, /^pnpm-lock\.yaml$/, /\.(png|jpe?g|gif|ico|woff2?|ttf|pdf|zip)$/i]
/** Addresses that are no one's: the examples of the RFCs and the commit trailer of the assistant */
const ALLOWED_MAIL = /@(example\.(com|org|net)|anthropic\.com)$/i

const USER_PATH = /(?:[A-Za-z]:[\\/]+(?:Users|Dokumente und Einstellungen|Documents and Settings)[\\/]+|\/Users\/|\/home\/)([^\\/\s'"`)<>]+)/g
const MAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g

/** The private terms of a list file: one per line, blank lines and "#" comments left out, at least three characters */
export function readTerms(text) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && l.length >= 3)
}

/** The findings in one file's text: [{ line, kind, text }] */
export function scanText(text, terms = []) {
  const out = []
  const lower = terms.map((t) => t.toLowerCase())
  text.split(/\r?\n/).forEach((line, i) => {
    if (line.includes('privacy-ok:')) return
    for (const m of line.matchAll(USER_PATH)) {
      if (!PLACEHOLDER_USERS.includes(m[1].toLowerCase())) out.push({ line: i + 1, kind: 'path', text: m[0] })
    }
    for (const m of line.matchAll(MAIL)) {
      if (!ALLOWED_MAIL.test(m[0])) out.push({ line: i + 1, kind: 'mail', text: m[0] })
    }
    const l = line.toLowerCase()
    lower.forEach((t, k) => { if (l.includes(t)) out.push({ line: i + 1, kind: 'term', text: terms[k] }) })
  })
  return out
}

/** The files git would publish, relative to `root` (tracked, and new ones not ignored) */
export function publishedFiles(root = ROOT) {
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root, windowsHide: true, maxBuffer: 64 * 1024 * 1024 })
  return out.toString('utf8').split('\0').filter(Boolean).filter((f) => !SKIP.some((re) => re.test(f)))
}

/**
 * Every finding in the files git would publish: [{ file, line, kind, text }]. The files of the example published on
 * purpose are not read; `notScanned` takes their names, so the caller can say that they were left out.
 */
export async function scanRepository(root = ROOT, terms = [], notScanned = []) {
  const findings = []
  for (const file of publishedFiles(root)) {
    if (inPublishedExample(file)) {
      notScanned.push(file)
      continue
    }
    let text
    try {
      text = await readFile(join(root, file), 'utf8')
    } catch {
      continue   // deleted in the working tree, or not a file
    }
    if (text.includes('\0')) continue   // binary
    for (const f of scanText(text, terms)) findings.push({ file, ...f })
  }
  return findings
}

async function main(argv) {
  const json = argv.includes('--json')
  let terms = []
  const list = process.env.ABRICHTEN_PRIVATE_TERMS
  if (list) {
    try {
      terms = readTerms(await readFile(list, 'utf8'))
    } catch (err) {
      process.stderr.write(`The private term list (ABRICHTEN_PRIVATE_TERMS) cannot be read: ${err.message}\n`)
      return 2
    }
  }
  const notScanned = []
  const findings = await scanRepository(ROOT, terms, notScanned)
  // said in every outcome: a folder the scan leaves out must not read as a folder it found nothing in
  const leftOut = `${EXAMPLE_FOLDER} is the example published on purpose and is not scanned (${notScanned.length} file${notScanned.length === 1 ? '' : 's'})`
  if (json) process.stdout.write(JSON.stringify({ terms: terms.length, findings, notScanned: { folder: EXAMPLE_FOLDER, files: notScanned } }, null, 2) + '\n')
  else if (findings.length) {
    for (const f of findings) process.stderr.write(`${f.file}:${f.line}: ${f.kind === 'path' ? 'machine path' : f.kind === 'mail' ? 'e-mail address' : 'private term'} ${f.kind === 'term' ? '(from the private list)' : f.text}\n`)
    process.stderr.write(`${findings.length} finding(s). Remove them, or mark a line that must keep its text with "privacy-ok: <reason>".\n`)
    process.stderr.write(`${leftOut}\n`)
  } else {
    process.stdout.write(`privacy scan: nothing found${terms.length ? ` (${terms.length} private terms checked)` : ' (no private term list; set ABRICHTEN_PRIVATE_TERMS to check one)'}; ${leftOut}\n`)
  }
  return findings.length ? 1 : 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2))
}
