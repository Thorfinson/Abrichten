import type { ReactNode } from 'react'

/**
 * The app's words around a text that is shown with its marks (components/ui/ShownText, spec 13): "Quelle: " before it,
 * "… nach Datenblatt" after it, as the words of each language place it. `t(key, { [name]: … })` is the sentence; where
 * its value `name` stands, `text` stands.
 */
export function wordsAround(t: (key: string, values?: Record<string, unknown>) => string, key: string, name: string, text: ReactNode): ReactNode {
  const MARK = '\u0001'
  const [before, after = ''] = t(key, { [name]: MARK }).split(MARK)
  return <>{before}{text}{after}</>
}
