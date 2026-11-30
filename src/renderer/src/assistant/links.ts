/*
 * An address that came from outside — a source of research, a provider's page — as a link out of the app (spec 11,
 * part 1). Only an http or https address becomes a link; anything else (a script's address, a data address, text
 * that is no address) stays the text it is. The link opens outside the page and tells its target nothing of where it
 * came from (components/ai/ExternalLink.tsx sets the attributes this file names).
 */

/** The address as a link may carry it; null: no link */
export function safeHref(url: unknown): string | null {
  if (typeof url !== 'string') return null
  try {
    const parsed = new URL(url.trim())
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null
  } catch {
    return null
  }
}

/** What every link out of the app carries: a new context that cannot reach back, and no referrer */
export const OUTSIDE_LINK = Object.freeze({ target: '_blank', rel: 'noopener noreferrer', referrerPolicy: 'no-referrer' } as const)
