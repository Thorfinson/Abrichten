/*
 * What the main process, the preload and the renderer share about the project file. Both tsconfigs
 * include this folder, so nothing here may use Node or the DOM.
 */

/** A save went through, but could not keep everything the old file had (src/main/safeWrite.ts notesOf) */
export type SaveNote =
  /** macOS: tags, ACL and flags were lost ('bits': the permission bits were kept, 'none': not even those) */
  | { kind: 'attributes'; kept: 'bits' | 'none' }
  /** The old file had other names (hard links); they keep the old content */
  | { kind: 'hardLinks'; others: number }
