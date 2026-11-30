import type { CSSProperties } from 'react'

/**
 * Colours of the dark viewport. three.js materials need literal colours, so
 * this mirrors the canvas tokens in index.css (`--color-canvas*`).
 */
export const CANVAS = {
  background: '#222226',
  /** 50 mm grid cells */
  gridCell: '#3a3a42',
  /** 1 m grid sections */
  gridSection: '#5c5c66',
  axisX: '#f87171',
  axisY: '#4ade80',
  axisZ: '#60a5fa',
  origin: '#d4d4d8',
  gridLabel: '#8b8b94',
  /** Board dimension lines and their labels */
  dimLine: '#e4e4e7',
  dimExtension: '#71717a',
  /** Assembly / large-selection overall dimension */
  dimAssembly: '#fb923c',
  /** The measuring tools: hues no state uses (decision 0298) — they were the critical red, the unknown violet and the
   *  released green */
  measureDistance: '#f0abfc',
  measureAngle: '#93c5fd',
  measureArea: '#bef264',
  collision: '#f87171',
  /** The room's elements (spec 07): one desaturated cool tone, no state and no workspace's hue (decision 0289);
   *  mirrors --color-room in index.css */
  room: '#7fa29a',
  /** The craft accent (snapping, the grain): mirrors --color-accent in index.css (decision 0298) */
  accent: '#c8a27c',
  /** The assembly workspace's hue (its current step's parts): mirrors --color-ws-assembly in index.css */
  wsAssembly: '#f472b6',
  /** The outline of the finished piece in the step view (decision 0327): a chrome grey a little above the grid's, no
   *  state's colour and not the workspace's hue */
  finishedOutline: '#6b6b76',
  /** The arrows of the step view, the way a part comes in (decision 0350): the light chrome of the dimension lines, no
   *  state's colour and not the workspace's hue, which the step's parts glow in */
  stepArrow: '#f4f4f5'
} as const

/**
 * z-index range of every drei <Html> label: the scene layer of index.css (--z-index-scene, decision 0286). The
 * canvas overlays are the HUD layer above it (--z-index-hud), dialogs the modal layer, so scene labels never show
 * through them.
 */
export const HTML_Z_RANGE: [number, number] = [20, 0]

/** Pill behind a scene label (dimension, measurement, axis tick) */
export function sceneLabelStyle(color: string, fontSize = 10): CSSProperties {
  return {
    fontSize: `${fontSize}px`,
    lineHeight: 1.3,
    color,
    background: 'var(--color-canvas-label)',
    padding: '0 4px',
    borderRadius: '3px',
    whiteSpace: 'nowrap',
    fontVariantNumeric: 'tabular-nums',
    userSelect: 'none'
  }
}
