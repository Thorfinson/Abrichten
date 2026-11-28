import { readFile, stat } from 'fs/promises'
import { basename, dirname, join } from 'path'
import { contentHash, writeProjectFile, writeTarget } from './safeWrite'
import { designFileName, type DesignObservation, type DesignWriteResult } from '../shared/designFile'

/*
 * The design module's entries file beside the project file (decision 0070). The main process finds it next to
 * the project file the window holds, reads it, and writes it through the same guarded write as the project
 * file (src/main/safeWrite.ts writeProjectFile, decision 0018): only over the version the writer read, under
 * one claim, read back. The project file itself is never read or written here. Without an entries file the
 * module is off and the app behaves as without it.
 */

/** An entries file is a list of short statements: far below the project file's cap (src/main/lastFile.ts) */
const MAX_DESIGN_BYTES = 10_000_000

const codeOf = (err: unknown): string | undefined => (err as NodeJS.ErrnoException | null)?.code

/** Where the entries file of a project file lies: in the folder of the path as chosen, named after it */
export function designPathFor(projectPath: string): string {
  return join(dirname(projectPath), designFileName(basename(projectPath)))
}

/**
 * The entries file next to `projectPath`, as read now. `knownHash`: the hash the caller has; an unchanged file
 * then answers 'same' without its content.
 */
export async function readDesignFile(projectPath: string, knownHash?: string | null): Promise<DesignObservation> {
  const path = designPathFor(projectPath)
  const name = basename(path)
  try {
    const target = await writeTarget(path)
    const info = await stat(target)
    if (!info.isFile()) return { kind: 'unavailable', name, reason: 'not a file' }
    if (info.size > MAX_DESIGN_BYTES) return { kind: 'unavailable', name, reason: 'file too large' }
    const bytes = await readFile(target)
    const hash = contentHash(bytes)
    if (knownHash && hash === knownHash) return { kind: 'same', name, hash }
    let content: string
    try {
      // a byte order mark is kept, as for the project file: JSON.parse then refuses the file
      content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    } catch {
      return { kind: 'unavailable', name, reason: 'not UTF-8' }
    }
    return { kind: 'file', name, hash, content }
  } catch (err) {
    if (codeOf(err) === 'ENOENT') return { kind: 'none', name }
    return { kind: 'unavailable', name, reason: codeOf(err) ?? String(err) }
  }
}

/**
 * Writes the entries file next to `projectPath` only over the version `expectedHash` names (null: only when
 * there is none yet), through writeProjectFile. Its refusals are those of the project file
 * (ProjectFileConflict 'changed', 'busy', 'readback'; read-only, in use, …) and say the entries file's path.
 */
export async function writeDesignFile(projectPath: string, content: string, expectedHash: string | null): Promise<DesignWriteResult> {
  const path = designPathFor(projectPath)
  const { revision } = await writeProjectFile(path, content, new Set([expectedHash]))
  return { name: basename(path), hash: revision.hash }
}
