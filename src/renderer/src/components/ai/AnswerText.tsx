import { useMemo, type ReactNode } from 'react'
import { parseAnswer, type Align, type Block, type Inline } from '../../assistant/answerText'
import { ExternalLink } from './ExternalLink'

/*
 * An answer of the assistant, drawn as formatted text (decision 0375): headings, paragraphs, strong and emphasis,
 * code, lists, tables, quotes, a rule and links. assistant/answerText.ts reads the answer into pieces of a fixed set
 * of kinds; this file draws each kind as the element it names here. The answer chooses no element and no attribute:
 * it is never put into the page as markup, so a tag or a script written into it is shown as its characters. A link
 * goes through ExternalLink (http and https only, opened outside, no referrer); a picture is drawn as its link and
 * never loaded.
 *
 * Sizes are the window's type scale: the answer's own size for text and headings (a heading differs by weight), the
 * body step for code and tables. Colours are the chrome's. A table or a block of code wider than the conversation
 * scrolls sideways in its own box.
 *
 * Loaded when an answer is first shown (components/ai/Answer.tsx), not with the window.
 */

/** The element of a heading by its level: below the panel's own title, never chosen by the answer */
const HEADING = ['h3', 'h4', 'h5', 'h6', 'h6', 'h6'] as const
const HEADING_CLASS = [
  'pt-1 font-bold border-b border-chrome-border pb-0.5',
  'pt-1 font-bold',
  'pt-0.5 font-semibold text-chrome-secondary'
] as const
const ALIGN: Record<Exclude<Align, null>, string> = { left: 'text-left', center: 'text-center', right: 'text-right' }

function inline(nodes: readonly Inline[]): ReactNode[] {
  return nodes.map((node, i) => {
    switch (node.kind) {
      case 'text': return node.text
      case 'strong': return <strong key={i} className="font-semibold">{inline(node.children)}</strong>
      case 'em': return <em key={i} className="italic">{inline(node.children)}</em>
      case 'code': return <code key={i} className="rounded bg-chrome-surface/70 px-1 py-px font-mono text-xs">{node.text}</code>
      case 'link': return <ExternalLink key={i} href={node.href}>{inline(node.children)}</ExternalLink>
    }
  })
}

function blocks(list: readonly Block[]): ReactNode[] {
  return list.map((block, i) => {
    switch (block.kind) {
      case 'heading': {
        const Tag = HEADING[block.level - 1]
        return <Tag key={i} className={HEADING_CLASS[Math.min(block.level, 3) - 1]}>{inline(block.children)}</Tag>
      }
      case 'paragraph': return <p key={i} className="whitespace-pre-wrap">{inline(block.children)}</p>
      // not finished markup, while the answer is being written: the characters it is
      case 'raw': return <p key={i} className="whitespace-pre-wrap">{block.text}</p>
      case 'code': return (
        <pre key={i} className="overflow-x-auto rounded border border-chrome-border bg-chrome-bg px-2 py-1.5 font-mono text-xs leading-relaxed">
          <code>{block.text}</code>
        </pre>
      )
      case 'list': {
        const items = block.items.map((item, n) => <li key={n} className="space-y-1 pl-0.5">{blocks(item)}</li>)
        return block.ordered
          ? <ol key={i} start={block.start} className="list-decimal space-y-0.5 pl-5 marker:text-chrome-muted">{items}</ol>
          : <ul key={i} className="list-disc space-y-0.5 pl-5 marker:text-chrome-muted">{items}</ul>
      }
      case 'table': {
        const side = (c: number): string => ALIGN[block.align[c] ?? 'left']
        return (
          // wider than the conversation: the table scrolls in this box, the panel does not
          <div key={i} className="overflow-x-auto" data-testid="chat-table">
            <table className="border-collapse text-xs">
              <thead>
                <tr>{block.head.map((cell, c) => <th key={c} scope="col" className={`whitespace-nowrap border-b border-chrome-divider px-2 py-1 font-semibold text-chrome-secondary ${side(c)}`}>{inline(cell)}</th>)}</tr>
              </thead>
              <tbody>
                {block.rows.map((row, r) => (
                  <tr key={r}>{row.map((cell, c) => <td key={c} className={`border-b border-chrome-border px-2 py-1 align-top ${side(c)}`}>{inline(cell)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }
      case 'quote': return <blockquote key={i} className="space-y-2 border-l-2 border-chrome-divider pl-2 text-chrome-secondary">{blocks(block.children)}</blockquote>
      case 'rule': return <hr key={i} className="border-chrome-border" />
    }
  })
}

/**
 * The answer's pieces, for the element that holds the answer. `live`: the answer is still being written, and only
 * its finished markup is drawn; the rest is shown as the text it is until it is finished.
 */
export default function AnswerText({ text, live = false }: { text: string; live?: boolean }) {
  const read = useMemo(() => {
    // an answer never takes the conversation down: one that cannot be read is shown as the text it is
    try { return parseAnswer(text, { live }) } catch { return null }
  }, [text, live])
  return read ? <>{blocks(read)}</> : <p className="whitespace-pre-wrap">{text}</p>
}
