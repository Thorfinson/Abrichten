import { useEffect, useState, type ComponentType } from 'react'

/**
 * The text of an answer in the conversation (decision 0375): drawn as formatted text — headings, lists, tables,
 * emphasis, code, links — by the app, from a fixed set of elements (components/ai/AnswerText.tsx). Nothing of an
 * answer is put into the page as markup.
 *
 * This is the one place that asks for the code that reads and draws an answer: when an answer is first shown, never
 * at the window's start. Until it is there, and if that part of the build cannot be loaded, the answer is shown as
 * the text it is. `live`: the answer is still being written; only its finished markup is drawn.
 *
 * What is drawn is a view: the conversation that is kept, saved and sent back to the provider holds the answer's
 * own text.
 */
type Drawn = ComponentType<{ text: string; live?: boolean }>

let drawn: Drawn | null = null
let loading: Promise<Drawn> | null = null

function load(): Promise<Drawn> {
  loading ??= import('./AnswerText').then((part) => (drawn = part.default), (err: unknown) => {
    loading = null
    throw err
  })
  return loading
}

export function Answer({ text, live = false }: { text: string; live?: boolean }) {
  const [, setLoaded] = useState(0)
  useEffect(() => {
    if (drawn) return
    let alive = true
    load().then(() => { if (alive) setLoaded((n) => n + 1) }, () => undefined)
    return () => { alive = false }
  }, [])
  const Formatted = drawn
  return (
    // selectable and copyable, as every text of the conversation
    <div className={`break-words cursor-text ${Formatted ? 'space-y-2' : 'whitespace-pre-wrap'}`} data-testid="chat-text">
      {Formatted ? <Formatted text={text} live={live} /> : text}
    </div>
  )
}
