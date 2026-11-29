import { isAbsolute, resolve } from 'path'

/**
 * The project file the app is started with (decision 0221): the first argument of the command line that names a
 * `.json` file — `electron . Musterregal.abrichten.json`, a start script, a double click on a file the system opens with
 * the app. Switches (`--user-data-dir=…`) and the app's own path are no file. A relative path is taken from the folder
 * the app was started in. Only the path is found here; the file is read, offered and taken as the open dialog's choice
 * is (lastFile.ts observe, the window's guarded open).
 */
export function startFileFrom(argv: readonly string[], cwd: string): string | null {
  const named = argv.slice(1).find((a) => !a.startsWith('-') && /\.json$/i.test(a))
  if (!named) return null
  return isAbsolute(named) ? named : resolve(cwd, named)
}
