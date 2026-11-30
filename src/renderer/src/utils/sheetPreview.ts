/*
 * A printed sheet shown on the screen at a size one can read (decision 0333). The shop drawings' part sheet is the
 * paper's own page — a drawing up to 620 px across with texts of 4 to 11 px, right for A4 and too small to read in a
 * window. The preview enlarges that page for the screen only: a style that applies on a screen and not in print is
 * added to the page shown, and nothing else. What is printed, exported or written by a script is the page without it.
 * Pure, so a unit test can import it (tests/unit/sheet-preview.test.mjs).
 */

/** The width of a part sheet's page in px: the drawing with its margins (utils/binderDrawings SHEET_BOARD_PX + 60)
 *  and the page's own margins of 20 px each side */
export const SHEET_PAGE_PX = 720

export const ZOOM_MIN = 0.75
export const ZOOM_MAX = 3
export const ZOOM_STEP = 0.25
/** The largest size "as wide as the preview" takes: beyond it a small part's drawing would only get coarser */
export const ZOOM_FIT_MAX = 2.5

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

/** The size at which a sheet is as wide as its preview (`frameWidthPx`, less a scroll bar), in steps of 5 %: never
 *  smaller than the paper, and 1 while the preview is not measured yet */
export function fitZoom(frameWidthPx: number): number {
  if (!(frameWidthPx > 0)) return 1
  return clamp(Math.floor(((frameWidthPx - 20) / SHEET_PAGE_PX) * 20) / 20, 1, ZOOM_FIT_MAX)
}

/** One step larger (`dir` 1) or smaller (-1), on the quarter steps */
export function nextZoom(zoom: number, dir: 1 | -1): number {
  const at = dir > 0 ? Math.floor(zoom / ZOOM_STEP + 1e-9) + 1 : Math.ceil(zoom / ZOOM_STEP - 1e-9) - 1
  return clamp(at * ZOOM_STEP, ZOOM_MIN, ZOOM_MAX)
}

/**
 * The page as the preview shows it: the page itself at the size 1, else the same page with one style that enlarges it
 * on a screen. The style is added before `</head>`; a page without a head is returned as it is.
 */
export function previewHtml(html: string, zoom: number): string {
  if (zoom === 1 || !Number.isFinite(zoom) || zoom <= 0) return html
  const at = html.indexOf('</head>')
  if (at < 0) return html
  return `${html.slice(0, at)}<style data-preview>@media screen{html{zoom:${Math.round(zoom * 100) / 100}}}</style>${html.slice(at)}`
}
