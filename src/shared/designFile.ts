/*
 * The design module's entries file (docs/specs/06-design-decisions.md, 09-design-module.md): what the main
 * process, the preload, the renderer and scripts/edit-design.mjs share about it. The entries live beside the
 * project file, never in it (decision 0070): a file next to it whose name follows from the project file's
 * name, that points into the model by id and copies no values. Nothing here may use Node or the DOM.
 * The format: docs/dev/design-module-format.md.
 */

/** The value of the file's `format` field: what tells an entries file from a project file */
export const DESIGN_FORMAT = 'abrichten-entwurf'
/** The format version this build reads and writes; a file with a higher one is shown, never written */
export const DESIGN_VERSION = 1

/**
 * The entries file's name for a project file's name: its final ".json" (any case) replaced by
 * ".entwurf.json", or ".entwurf.json" appended when it has none. "Musterregal.abrichten.json" →
 * "Musterregal.abrichten.entwurf.json". Only the name: the folder is the project file's.
 */
export function designFileName(projectFileName: string): string {
  return `${projectFileName.replace(/\.json$/i, '')}.entwurf.json`
}

/**
 * The name of a project's decisions log as a page to read (decisions 0190, 0191): generated from the entries file,
 * never kept by hand beside it. The same name from the window and from scripts/export-documents.mjs.
 */
export const DECISIONS_LOG_FILE = 'decisions-log.md'

/** The file content of an entries file: the one serialisation, used by the window and by the script */
export function designFileContent(design: object): string {
  return JSON.stringify(design, null, 2)
}

/**
 * What the main process found next to the held project file:
 *  - noProject: the window holds no project file (or another one than the renderer named): no entries file;
 *  - none: no entries file next to it (the module is off for this project);
 *  - same: the entries file still has the hash the renderer knows;
 *  - file: its content and hash;
 *  - unavailable: it is there but cannot be read (not a file, too large, not UTF-8, …).
 * `name` is the entries file's name, for display; the renderer never names a path.
 */
export type DesignObservation =
  | { kind: 'noProject' }
  | { kind: 'none'; name: string }
  | { kind: 'same'; name: string; hash: string }
  | { kind: 'file'; name: string; hash: string; content: string }
  | { kind: 'unavailable'; name: string; reason: string }

export interface DesignWriteResult {
  name: string
  /** sha256 (hex) of what was written */
  hash: string
}

/**
 * The two calls the preload adds for the entries file (src/main/index.ts `design:read`, `design:write`).
 * `projectTarget` is the resolved path of the project file the window holds (FileRevision.target): the main
 * process answers only for the file it holds itself, so the renderer confirms which one it means but never
 * chooses a file.
 */
export interface DesignAPI {
  /** The entries file next to the held project file; `knownHash`: answer 'same' while it is unchanged */
  designRead: (projectTarget: string, knownHash?: string | null) => Promise<DesignObservation>
  /**
   * Writes the entries file next to the held project file through the guarded write of the project file
   * (src/main/safeWrite.ts writeProjectFile): only over the version `expectedHash` names (null: there must be
   * none yet), under one claim, read back. Refused: 'abrichten:project-file-changed' and the others.
   */
  designWrite: (projectTarget: string, content: string, expectedHash: string | null) => Promise<DesignWriteResult>
}
