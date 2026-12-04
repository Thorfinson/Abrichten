import type { Board, Project } from '../types/furniture'
import { releaseState, releaseTextsNotes, translationsNow, type EntriesTexts, type ReleaseChange, type ReleaseState, type ReleaseTextsNote } from './release'
import { partLabelsIn, partTitle } from './partLabel'
import { csvCell, escapeHtml } from './textSafety'
import { STATE_COLORS } from './stateColors'
import { printTextsOf } from './textMarks'
import { recordedText, saidText } from './saidText'
import { recordedLang, UNREAD_MARK, type Texts } from './texts'
import { uiLang } from './localName'

/**
 * The words of the release gate (decision 0080), the same on every output: the screen of each workshop panel,
 * its print, its CSV, the DXF and the SVG of a sheet. Until the outputs are released every one of them says
 * "Entwurf – nicht freigegeben"; a release that no longer holds says so too and names what changed since.
 *
 * For another output (the workshop binder, a plan set): `releaseMarkOf(project, t, lang)` gives the words, and
 * `withReleaseMark(html, mark)`, `markCsv`, `markDxf`, `markSvg` put them into a document of that kind.
 *
 * In two languages (spec 13, decision 0428): the words are the output's, a part is named by its label and name in the
 * output's language (one that is gone as the release kept it, with its tag), and while a release holds it says beside it
 * what changed in the translations since and how many no person read — never that it is void.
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
  /** While a release holds: what changed in the translations since it and how many no person read (decision 0428), one
   *  line each; they leave the release in force. Missing or empty: nothing to say */
  texts?: string[]
}

/** Most changes listed one by one; the rest are counted */
export const MAX_LISTED_CHANGES = 8

/** A time of release as the reader's language writes it */
export function releaseTime(at: string, lang: string): string {
  const d = new Date(at)
  return Number.isNaN(d.getTime()) ? at : d.toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })
}

/** How a mark names the parts: a part's label by its id (a joint's parts), and a part that changed with its name */
export interface ReleaseNames {
  label(id: string): string
  part(c: Extract<ReleaseChange, { what: 'part' }>): string
}

/** The names as the release kept them, without a project to read the parts of now */
const KEPT_NAMES: ReleaseNames = { label: (id) => id, part: (c) => partTitle(c.label || undefined, c.name) }

/**
 * How a mark names the parts in a language (decision 0428): a part still there by its label and its name now, through the
 * resolver (`tx`, the language's word of the label, utils/partLabel partLabelsIn); a part that is gone by the label and the
 * name the release kept, a record in the language the texts are written in, with its tag where `tx` is in the other.
 */
export function releaseNames(project: Pick<Project, 'assemblies' | 'release'>, tx: Texts): ReleaseNames {
  const labels = partLabelsIn(project.assemblies, tx)
  const boards = new Map<string, Board>(project.assemblies.flatMap((a) => a.boards.map((b) => [b.id, b] as const)))
  const kept = project.release?.parts ?? {}
  return {
    // the language the release kept them in (E89), part by part
    label: (id) => labels.get(id) ?? (kept[id] ? recordedText(tx, kept[id].label, recordedLang(project.release?.texts?.in, id)) : id),
    part: (c) => {
      const b = boards.get(c.id)
      return b ? partTitle(labels.get(b.id), saidText(tx, 'board', b, 'name')) : recordedText(tx, partTitle(c.label || undefined, c.name), recordedLang(project.release?.texts?.in, c.id))
    }
  }
}

/** One change since the release, in words; a part by its label and name (`names`) */
export function releaseChangeText(c: ReleaseChange, t: Translate, names: ReleaseNames = KEPT_NAMES): string {
  switch (c.what) {
    case 'materials':
    case 'hardware':
    case 'keyDimensions':
    case 'workshopSettings':
      return t(`release.change.${c.what}`)
    case 'joint': {
      const key = c.kind === 'added' ? 'jointAdded' : c.kind === 'removed' ? 'jointRemoved' : 'jointChanged'
      return t(`release.change.${key}`, { a: names.label(c.a), b: names.label(c.b) })
    }
    case 'part': {
      const part = names.part(c)
      if (c.kind === 'changed') return t('release.change.changed', { part, groups: c.groups.map((g) => t(`release.group.${g}`)).join(', ') })
      return t(`release.change.${c.kind}`, { part })
    }
  }
}

/** The words of a release state. `names`: how the parts are named (releaseNames; else as the release kept them) */
export function releaseMark(state: ReleaseState, t: Translate, lang: string, names: ReleaseNames = KEPT_NAMES): ReleaseMark {
  if (state.state === 'released') {
    const title = t('release.released', { at: releaseTime(state.at, lang), fp: state.fingerprint.slice(0, 8) })
    return { state: 'released', title, changes: [], line: title }
  }
  if (state.state === 'draft') {
    const title = t('release.draft')
    return { state: 'draft', title, changes: [], line: title }
  }
  const title = `${t('release.draft')} · ${t('release.void', { at: releaseTime(state.at, lang) })}`
  const all = state.changes.map((c) => releaseChangeText(c, t, names))
  const changes = all.length > MAX_LISTED_CHANGES
    ? [...all.slice(0, MAX_LISTED_CHANGES), t('release.more', { count: all.length - MAX_LISTED_CHANGES })]
    : all
  return { state: 'void', title, changes, line: `${title} – ${t('release.changedSince', { list: changes.join('; ') })}` }
}

/** One thing a release says of the translations, in words (decision 0428) */
export function releaseTextsNoteText(n: ReleaseTextsNote, t: Translate): string {
  const key = `texts.release.${n.what}${n.file === 'entries' ? 'Entries' : ''}`
  if (n.what === 'unread') return t(key, { count: n.count, mark: UNREAD_MARK })
  if (n.what === 'changed') return t(key, { then: n.then, now: n.now })
  return t(key, { count: n.now })
}

export interface ReleaseMarkOptions {
  /** The project's texts in the mark's language, which name a part (releaseNames): the window's for the screen; else a
   *  print's in `lang` (utils/textMarks printTextsOf) */
  tx?: Texts
  /** The entries file beside the project, where the caller holds it: the release dialog says what changed in its
   *  translations too (decision 0428). Without it nothing is said of them */
  entries?: EntriesTexts | null
}

/**
 * The words for a project as it is now: the one call for an output (screen, print, export). A part is named by its label
 * and name in the mark's language, one that is gone as the release kept it (releaseNames). While the release holds, what
 * changed in the translations since and how many no person read stand beside it (`texts`) and in its one line.
 */
export function releaseMarkOf(project: Project, t: Translate, lang: string, options: ReleaseMarkOptions = {}): ReleaseMark {
  const tx = options.tx ?? printTextsOf(project, uiLang(lang))
  const state = releaseState(project)
  const mark = releaseMark(state, t, lang, releaseNames(project, tx))
  if (state.state !== 'released' || !project.release) return mark
  const texts = releaseTextsNotes(project.release, translationsNow(project, options.entries)).map((n) => releaseTextsNoteText(n, t))
  return texts.length ? { ...mark, texts, line: `${mark.title} – ${t('texts.release.line', { list: texts.join('; ') })}` } : mark
}

/** Every line of a mark: its title, what changed since a release that no longer holds, what changed in the translations */
const markLines = (m: ReleaseMark): string[] => [m.title, ...m.changes, ...(m.texts ?? [])]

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
  // what changed in the translations since a release that holds (decision 0428): beside it, in the text's colour
  const texts = m.texts?.length ? `<ul class="release-mark-texts" style="margin:4px 0 0 18px;padding:0;font-weight:normal;color:#333">${m.texts.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>` : ''
  return `<div class="release-mark" data-release="${m.state}" style="border:2px solid ${c};color:${c};padding:6px 10px;margin:0 0 10px;font:bold 13px sans-serif">${escapeHtml(m.title)}${list}${texts}</div>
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
  return [csv, '', ...markLines(m).map(csvCell)].join('\n')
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
  const lines = markLines(m)
  const comments = lines.map((l) => `999\n${dxfLine(l)}`).join('\n')
  const texts = lines.map((l, i) => ['0', 'TEXT', '8', 'TEXT', '10', '0.000', '20', (-60 - i * 30).toFixed(3), '30', '0.0', '40', i === 0 ? '25' : '18', '1', dxfLine(l)].join('\n')).join('\n')
  const at = dxf.indexOf('\n0\nSECTION\n2\nENTITIES\n')
  const withText = at < 0 ? dxf : `${dxf.slice(0, at)}\n0\nSECTION\n2\nENTITIES\n${texts}\n${dxf.slice(at + '\n0\nSECTION\n2\nENTITIES\n'.length)}`
  return `${comments}\n${withText}`
}

/** An SVG with the mark in a band below what it shows: the root grows by the band, nothing is drawn over. `below`: lines
 *  of the file's own under the mark (what it says about its texts, spec 13), in the text's colour */
export function markSvg(svg: string, m: ReleaseMark, below: readonly string[] = []): string {
  const open = svg.match(/<svg\b[^>]*>/)
  const height = open?.[0].match(/\bheight="([\d.]+)"/)
  if (!open || !height) return svg
  const h = parseFloat(height[1])
  const own = markLines(m).length
  const lines = [...markLines(m), ...below]
  const LINE_PX = 11
  const band = lines.length * LINE_PX + 6
  const viewBox = open[0].match(/\bviewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/)
  let tag = open[0].replace(height[0], `height="${(h + band).toFixed(0)}"`)
  if (viewBox) tag = tag.replace(viewBox[0], `viewBox="${viewBox[1]} ${viewBox[2]} ${viewBox[3]} ${(parseFloat(viewBox[4]) + band).toFixed(0)}"`)
  const c = COLOR[m.state]
  const texts = lines.map((l, i) =>
    i < own
      ? `<text x="2" y="${(h + 4 + (i + 0.8) * LINE_PX).toFixed(1)}" font-size="9"${i === 0 ? ' font-weight="bold"' : ''} fill="${c}" data-release="${m.state}">${escapeHtml(l)}</text>`
      : `<text x="2" y="${(h + 4 + (i + 0.8) * LINE_PX).toFixed(1)}" font-size="9" fill="#333" data-texts-line>${escapeHtml(l)}</text>`).join('\n')
  return svg.replace(open[0], tag).replace(/<\/svg>\s*$/, `${texts}\n</svg>`)
}
