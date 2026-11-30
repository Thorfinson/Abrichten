import type { ReactNode } from 'react'
import { OUTSIDE_LINK, safeHref } from '../../assistant/links'

/**
 * A link out of the app (assistant/links.ts): an http or https address opens outside the page, in a context that
 * cannot reach back, and without telling the target where it came from. Anything else is shown as the text it is.
 * The desktop app hands such a link to the system's browser (src/main/index.ts).
 */
export function ExternalLink({ href, children, className = 'text-info underline hover:text-info-text' }: { href: string; children?: ReactNode; className?: string }) {
  const safe = safeHref(href)
  if (!safe) return <span className="break-all">{children ?? href}</span>
  return <a href={safe} {...OUTSIDE_LINK} className={`${className} break-all`}>{children ?? href}</a>
}
