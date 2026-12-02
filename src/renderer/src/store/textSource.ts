import type { Lang, TextDoor } from '../types/furniture'

/**
 * Who writes a text now, and in which language a new object's texts are written (spec 13, decision 0422): what the
 * project store's text actions read, as it reads the id of something new from store/idSource.
 *
 * - The writer: a person in the window, or a script or the assistant through their door. What a person writes is read;
 *   what a door writes reads "not read by a person" until a person confirms it in the window (utils/texts writeText).
 *   The door's run (store/projectActions runActions) names its door for each action and takes it back after it; nothing
 *   else sets it, so the window is a person.
 * - The writing language: the window's language, which the window registers (main.tsx); a script's request names its
 *   own (`writtenIn`), the assistant's run none yet. An object made while it is not the project's text language says so
 *   in `translations.base`: its texts are in the writing language. Unknown: the project's text language, nothing said.
 */

/** Who writes: a person in the window, or a door */
export type TextWriterKind = 'person' | TextDoor

let writer: TextWriterKind = 'person'
let windowLanguage: () => Lang | undefined = () => undefined
/** A run's own writing language while it runs (set with its writer); undefined: the window's */
let runLanguage: { lang: Lang | undefined } | null = null

/** Who writes the texts now */
export const textWriter = (): TextWriterKind => writer

/** The language a new object's texts are written in now; undefined: not known (the project's text language) */
export const writingLanguage = (): Lang | undefined => (runLanguage ? runLanguage.lang : windowLanguage())

/** Where the window's language is read (the window registers it once, main.tsx); null: none */
export function setWindowLanguageSource(fn: (() => Lang | undefined) | null): void {
  windowLanguage = fn ?? (() => undefined)
}

/**
 * Runs `fn` with `source` as the writer and its writing language (`writtenIn`; missing: the project's text language),
 * and puts back what was before, also when `fn` throws: a door's action, or a door's marks after its run.
 */
export function withTextSource<T>(source: { writer: TextWriterKind; writtenIn?: Lang }, fn: () => T): T {
  const before = { writer, runLanguage }
  writer = source.writer
  runLanguage = { lang: source.writtenIn }
  try {
    return fn()
  } finally {
    writer = before.writer
    runLanguage = before.runLanguage
  }
}
