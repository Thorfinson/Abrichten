// Source paths for the guard tests, the same on every OS. URL.pathname gives '/C:/…' on
// Windows (no such path), and path.relative gives back-slashes there, which the allow-lists
// in the tests ('utils/geometry.ts') do not use.
import { relative as osRelative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The directory or file a URL relative to a test file points at, as a path the file system takes. */
export const srcPath = (rel, base) => fileURLToPath(new URL(rel, base))

/** path.relative, with forward slashes on every OS. */
export const relative = (from, to) => osRelative(from, to).split(sep).join('/')
