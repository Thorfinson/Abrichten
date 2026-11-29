import type { Project } from '../types/furniture'
import { releaseState, type ReleaseChange, type ReleaseState } from './release'
import { partLabels, partTitle } from './partLabel'
import { csvCell, escapeHtml } from './textSafety'
import { STATE_COLORS } from './stateColors'

/**
 * The words of the release gate (decision 0080), the same on every output: the screen of each workshop panel,
 * its print, its CSV, the DXF and the SVG of a sheet. Until the outputs are released every one of them says
 * "Entwurf – nicht freigegeben"; a release that no longer holds says so too and names what changed since.
 *
 * For another output (the workshop binder, a plan set): `releaseMarkOf(project, t, lang)` gives the words, and
 * `withReleaseMark(html, mark)`, `markCsv`, `markDxf`, `markSvg` put them into a document of that kind.
 */
export type Translate = (key: string, params?: Record<string, unknown>) => string

export interface ReleaseMark {
  state: ReleaseState['state']
  /** The line every output carries on top: "Entwurf – nicht freigegeben", or the release with its time and fingerprint */
  title: string
  /** A release that no longer holds: what changed since, one line each (the first few, then how many more) */
  changes: string[]
  /** Title and changes in one line, for an output with room for one line only */
  line: string
}

/** Most changes listed one by one; the rest are counted */
export const MAX_LISTED_CHANGES = 8

/** A time of release as the reader's language writes it */
export function releaseTime(at: string, lang: string): string {
  const d = new Date(at)
  return Number.isNaN(d.getTime()) ? at : d.toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })
}

/** One change since the release, in words; a part with its label (utils/partLabel) */
export function releaseChangeText(c: ReleaseChange, t: Translate, labelOf: (id: string) => string): string {
  switch (c.what) {
    case 'materials':
    case 'hardware':
    case 'keyDimensions':
    case 'workshopSettings':
      return t(`release.change.${c.what}`)
    case 'joint': {
      const key = c.kind === 'added' ? 'jointAdded' : c.kind === 'removed' ? 'jointRemoved' : 'jointChanged'
      return t(`release.change.${key}`, { a: labelOf(c.a), b: labelOf(c.b) })
    }
    case 'part': {
      const part = partTitle(c.label || undefined, c.name)
      if (c.kind === 'changed') return t('release.change.changed', { part, groups: c.groups.map((g) => t(`release.group.${g}`)).join(', ') })
      return t(`release.change.${c.kind}`, { part })
    }
  }
}

/** The words of a release state. `labelOf`: a part's label by its id, for the joints (else the id) */
export function releaseMark(state: ReleaseState, t: Translate, lang: string, labelOf: (id: string) => string = (id) => id): ReleaseMark {
  if (state.state === 'released') {
    const title = t('release.released', { at: releaseTime(state.at, lang), fp: state.fingerprint.slice(0, 8) })
    return { state: 'released', title, changes: [], line: title }
  }
  if (state.state === 'draft') {
    const title = t('release.draft')
    return { state: 'draft', title, changes: [], line: title }
  }
  const title = `${t('release.draft')} · ${t('release.void', { at: releaseTime(state.at, lang) })}`
  const all = state.changes.map((c) => releaseChangeText(c, t, labelOf))
  const changes = all.length > MAX_LISTED_CHANGES
    ? [...all.slice(0, MAX_LISTED_CHANGES), t('release.more', { count: all.length - MAX_LISTED_CHANGES })]
    : all
  return { state: 'void', title, changes, line: `${title} – ${t('release.changedSince', { list: changes.join('; ') })}` }
}

/**
 * The words for a project as it is now: the one call for an output (screen, print, export). A joint's parts are
 * named by their label now, else by the label the release kept.
 */
export function releaseMarkOf(project: Project, t: Translate, lang: string): ReleaseMark {
  const labels = partLabels(project.assemblies)
  const kept = project.release?.parts ?? {}
  return releaseMark(releaseState(project), t, lang, (id) => labels.get(id) ?? kept[id]?.label ?? id)
}

// the print colours of the states draft and released, from the one palette (utils/stateColors, decision 0181);
// a release that no longer holds is a draft again
const COLOR: Record<ReleaseMark['state'], string> = { draft: STATE_COLORS.draft.print, void: STATE_COLORS.draft.print, released: STATE_COLORS.released.print }

/** The colour of the mark: red while not released, green once released (a title block of a drawing uses it too) */
export const releaseColor = (state: ReleaseMark['state']): string => COLOR[state]

/**
 * The mark in an SVG drawing's title block (a part drawing, a plan sheet), at x/y with this font size: the title, in its
 * colour; `data-release` says the state (and `data-draft` while it is not released). `fit` shortens the text to the block.
 */
export function markSvgText(m: ReleaseMark, x: number, y: number, size: number, fit: (text: string) => string = (s) => s): string {
  if (!m.title) return ''
  return `<text x="${x}" y="${y}" font-size="${size}" font-weight="bold" fill="${COLOR[m.state]}" data-release="${m.state}"${m.state === 'released' ? '' : ' data-draft'}>${escapeHtml(fit(m.title))}</text>`
}

/** The mark as a block of HTML for the top of a printed document, with a line at the foot of every printed page */
export function releaseMarkHtml(m: ReleaseMark): string {
  const c = COLOR[m.state]
  const list = m.changes.length ? `<ul style="margin:4px 0 0 18px;padding:0;font-weight:normal">${m.changes.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>` : ''
  return `<div class="release-mark" data-release="${m.state}" style="border:2px solid ${c};color:${c};padding:6px 10px;margin:0 0 10px;font:bold 13px sans-serif">${escapeHtml(m.title)}${list}</div>
<div class="release-mark-page" data-release="${m.state}">${escapeHtml(m.line)}</div>`
}

/** The CSS for the line at the foot of every printed page (shown only in print) */
const PAGE_CSS = `<style>.release-mark-page{display:none}@media print{.release-mark-page{display:block;position:fixed;left:0;right:0;bottom:0;font:9px sans-serif;color:#555;border-top:1px solid #999;padding-top:2px;background:#fff}}</style>`

/**
 * An HTML document with the mark: right after the opening body tag, the title prefixed with it when the outputs
 * are not released ("[Entwurf – nicht freigegeben] …"). A document without a body gets it in front.
 */
export function withReleaseMark(html: string, m: ReleaseMark): string {
  const block = releaseMarkHtml(m)
  let out = html.replace(/<\/head>/i, `${PAGE_CSS}</head>`)
  if (m.state !== 'released') out = out.replace(/<title>/i, `<title>[${escapeHtml(m.title)}] `)
  const body = out.match(/<body\b[^>]*>/i)
  return body ? out.replace(body[0], `${body[0]}\n${block}`) : `${PAGE_CSS}${block}\n${out}`
}

/**
 * A CSV with the mark below the table, after an empty line, one cell a line, as the exports put their other notes:
 * the first line stays the header a spreadsheet or a script reads. The file name says it too (markFileName).
 */
export function markCsv(csv: string, m: ReleaseMark): string {
  return [csv, '', csvCell(m.title), ...m.changes.map(csvCell)].join('\n')
}

/** A file name that says "Entwurf" before its extension while the outputs are not released ("Regal_Entwurf.csv") */
export function markFileName(fileName: string, m: ReleaseMark, t: Translate): string {
  if (m.state === 'released') return fileName
  const dot = fileName.lastIndexOf('.')
  const word = t('release.fileWord')
  return dot > 0 ? `${fileName.slice(0, dot)}_${word}${fileName.slice(dot)}` : `${fileName}_${word}`
}

/** A DXF value is one line: control characters would start new groups (utils/dxf dxfText) */
const dxfLine = (s: string): string => s.replace(/[\u0000-\u001f\u007f]/g, ' ')

/**
 * A DXF with the mark: as comments in front (group 999), and as text on the TEXT layer below the parts (which lie
 * from y = 0 upwards, utils/dxf), so it is seen in the drawing too.
 */
export function markDxf(dxf: string, m: ReleaseMark): string {
  const lines = [m.title, ...m.changes]
  const comments = lines.map((l) => `999\n${dxfLine(l)}`).join('\n')
  const texts = lines.map((l, i) => ['0', 'TEXT', '8', 'TEXT', '10', '0.000', '20', (-60 - i * 30).toFixed(3), '30', '0.0', '40', i === 0 ? '25' : '18', '1', dxfLine(l)].join('\n')).join('\n')
  const at = dxf.indexOf('\n0\nSECTION\n2\nENTITIES\n')
  const withText = at < 0 ? dxf : `${dxf.slice(0, at)}\n0\nSECTION\n2\nENTITIES\n${texts}\n${dxf.slice(at + '\n0\nSECTION\n2\nENTITIES\n'.length)}`
  return `${comments}\n${withText}`
}

/** An SVG with the mark in a band below what it shows: the root grows by the band, nothing is drawn over */
export function markSvg(svg: string, m: ReleaseMark): string {
  const open = svg.match(/<svg\b[^>]*>/)
  const height = open?.[0].match(/\bheight="([\d.]+)"/)
  if (!open || !height) return svg
  const h = parseFloat(height[1])
  const lines = [m.title, ...m.changes]
  const LINE_PX = 11
  const band = lines.length * LINE_PX + 6
  const viewBox = open[0].match(/\bviewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/)
  let tag = open[0].replace(height[0], `height="${(h + band).toFixed(0)}"`)
  if (viewBox) tag = tag.replace(viewBox[0], `viewBox="${viewBox[1]} ${viewBox[2]} ${viewBox[3]} ${(parseFloat(viewBox[4]) + band).toFixed(0)}"`)
  const c = COLOR[m.state]
  const texts = lines.map((l, i) =>
    `<text x="2" y="${(h + 4 + (i + 0.8) * LINE_PX).toFixed(1)}" font-size="9"${i === 0 ? ' font-weight="bold"' : ''} fill="${c}" data-release="${m.state}">${escapeHtml(l)}</text>`).join('\n')
  return svg.replace(open[0], tag).replace(/<\/svg>\s*$/, `${texts}\n</svg>`)
}
