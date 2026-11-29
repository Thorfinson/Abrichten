// Mouse vs. trackpad on the canvas.
//
// A mouse wheel zooms towards the cursor, in the 2D views and in 3D (CameraController).
// A trackpad sends the same `wheel` events for very different gestures, so
// they are told apart here:
//   two-finger scroll        → pan          (wheel, no modifier)
//   pinch                    → zoom         (wheel with ctrlKey — Chromium sets it for a pinch)
//   ⌘ + two-finger scroll    → zoom
//   ⌥ + two-finger scroll    → orbit in 3D  (2D: pan)
// The mouse buttons (cameraDragFor, decision 0256) are one layout for mouse and trackpad, and need no middle
// button: a right drag orbits in 3D (pans in 2D), ⇧ + right drag pans, ⌥ + left drag does the same for a
// trackpad or a one-button mouse; a right press that does not move opens the context menu (RightPress).
//
// The "auto" device decides per scroll gesture whether a mouse wheel or a
// trackpad sent it: a mouse wheel notch is a line/page delta, a delta of a
// whole notch (100 / 120 px on Windows and Linux, 53.3 on GTK) or, on macOS,
// a multiple of Chromium's 4.000244140625 px notch, always vertical only.
// A trackpad sends small pixel deltas, often with a horizontal part; its
// momentum can grow large, so a gesture keeps the kind it started with.

import type { ViewMode } from '../types/measurement'

export type InputDevice = 'auto' | 'mouse' | 'trackpad'
export const INPUT_DEVICES: readonly InputDevice[] = ['auto', 'mouse', 'trackpad']

/** macOS: modifier keys are shown as ⌥ / ⌘, elsewhere as Alt / Ctrl */
export const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
export const ALT_KEY = IS_MAC ? '⌥' : 'Alt'
export const CMD_KEY = IS_MAC ? '⌘' : 'Ctrl'

export function isInputDevice(v: unknown): v is InputDevice {
  return v === 'auto' || v === 'mouse' || v === 'trackpad'
}

/**
 * What a wheel event does to the camera.
 * - `wheel`: a mouse wheel notch — the behaviour the app always had
 * - `zoom`:  continuous zoom towards the cursor by `zoomFactor(deltaY)`
 * - `pan` / `orbit`: move the view by the scroll delta in screen pixels
 */
export type WheelIntent = 'wheel' | 'zoom' | 'pan' | 'orbit'

/** The fields of a WheelEvent the classifier reads (also lets unit tests pass plain objects). */
export interface WheelLike {
  deltaX: number
  deltaY: number
  deltaMode: number
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
  timeStamp: number
}

/** Events closer than this belong to one gesture (macOS sends momentum every ~16 ms). */
export const GESTURE_GAP_MS = 200

/** Chromium on macOS: one mouse wheel notch is 0.1 Cocoa lines × 40 px. */
const MAC_WHEEL_NOTCH = 4.000244140625
/** Smallest |deltaY| a Windows / Linux mouse notch produces (GTK: 53.3, Windows: 100+). */
const MIN_NOTCH_PX = 50

function isMacWheelNotch(dy: number): boolean {
  const n = Math.abs(dy) / MAC_WHEEL_NOTCH
  return n >= 1 && Math.abs(n - Math.round(n)) < 1e-6
}

/** Whether a single wheel event, on its own, looks like a mouse wheel notch. */
export function looksLikeMouseWheel(e: Pick<WheelLike, 'deltaX' | 'deltaY' | 'deltaMode' | 'shiftKey'>): boolean {
  if (e.deltaMode !== 0) return true // lines or pages: only wheels do that
  // Shift turns a wheel notch into a horizontal one (deltaX instead of deltaY)
  const dx = e.shiftKey && e.deltaY === 0 ? 0 : e.deltaX
  const dy = e.shiftKey && e.deltaY === 0 ? e.deltaX : e.deltaY
  if (dx !== 0) return false // a wheel scrolls one axis; two-finger scroll rarely does
  return isMacWheelNotch(dy) || Math.abs(dy) >= MIN_NOTCH_PX
}

/**
 * Classifies a stream of wheel events. Stateful: a gesture (events less than
 * GESTURE_GAP_MS apart) keeps the device and the pan / orbit choice it
 * started with, so a trackpad's growing momentum isn't taken for a mouse
 * wheel and letting go of ⌥ during the momentum doesn't turn an orbit into a
 * pan. A pinch (ctrlKey) always zooms.
 */
export class WheelClassifier {
  private lastTime = -Infinity
  private trackpad = false
  private latched: WheelIntent | null = null

  classify(e: WheelLike, device: InputDevice, view: ViewMode): WheelIntent {
    const continues = e.timeStamp - this.lastTime < GESTURE_GAP_MS
    this.lastTime = e.timeStamp

    if (device === 'mouse') return 'wheel'

    if (device === 'trackpad') this.trackpad = true
    else if (!continues || !this.trackpad) this.trackpad = !looksLikeMouseWheel(e)

    if (!this.trackpad) {
      this.latched = null
      return 'wheel'
    }

    // A pinch arrives as ctrlKey + deltaY and never has momentum
    if (e.ctrlKey) return 'zoom'

    if (continues && this.latched) return this.latched
    this.latched = e.metaKey ? 'zoom' : e.altKey && view === '3d' ? 'orbit' : 'pan'
    return this.latched
  }
}

/** Zoom step factor for continuous zoom: Chromium's pinch delta is 100·ln(scale), so this follows the fingers 1:1. */
export function zoomFactor(deltaY: number): number {
  const d = Math.max(-30, Math.min(30, deltaY))
  return Math.exp(-d / 100)
}

/** Pixel delta of a wheel event (line / page deltas scaled like OrbitControls does). */
export function wheelPixels(e: Pick<WheelLike, 'deltaX' | 'deltaY' | 'deltaMode'>): { dx: number; dy: number } {
  const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1
  return { dx: e.deltaX * k, dy: e.deltaY * k }
}

export type CameraDrag = 'orbit' | 'pan'

/** The fields of a pointer press cameraDragFor reads (also lets unit tests pass plain objects). */
export type PressLike = Pick<PointerEvent, 'button' | 'altKey' | 'shiftKey' | 'ctrlKey' | 'metaKey'>

/**
 * What a press of a mouse button does to the camera when it drags (decision 0256), the same for every input
 * device. No gesture needs the middle button.
 *
 * | Press                 | 3D view                                   | 2D views |
 * |-----------------------|-------------------------------------------|----------|
 * | right drag            | orbit, round the point under the pointer  | pan      |
 * | ⇧ + right drag        | pan                                       | pan      |
 * | ⌥ + left drag         | orbit (trackpad, one-button mouse)        | pan      |
 * | ⇧⌥ + left drag        | pan                                       | pan      |
 * | middle drag           | pan (a fallback; nothing needs it)        | pan      |
 * | left, Ctrl/⌘ + left   | null: select, marquee, gizmos, moving a part           |
 *
 * A right press that does not move is the context menu's (RightPress); ⌥ + left on a part in a 2D view stays
 * "move it without snapping" (the board takes the press before the camera does).
 */
export function cameraDragFor(e: PressLike, view: ViewMode): CameraDrag | null {
  if (e.button === 2) return view === '3d' && !e.shiftKey ? 'orbit' : 'pan'
  if (e.button === 1) return 'pan'
  if (e.button !== 0 || !e.altKey || e.ctrlKey || e.metaKey) return null
  return view === '3d' && !e.shiftKey ? 'orbit' : 'pan'
}

/** How far (px) a right press may move and still be a click that opens the context menu */
export const RIGHT_CLICK_MAX_PX = 4
/** After a right release, how long (ms) a request for the menu still belongs to that press */
export const RIGHT_CLICK_LATE_MS = 1000

/**
 * A right press is the camera's once it moves and the context menu's only when it does not (decision 0256).
 * Platforms send `contextmenu` at different times — Windows when the button is released, macOS and Linux when
 * it is pressed — so a menu asked for while the button is still down waits for the release, and none opens
 * after the pointer travelled more than RIGHT_CLICK_MAX_PX from where it was pressed (also when it came back).
 * A menu asked for without a right press of its own — the menu key, Ctrl + click on macOS, or long after the last
 * release (RIGHT_CLICK_LATE_MS) — opens at once.
 */
export class RightPress {
  private press: { x: number; y: number; travel: number; down: boolean; open: (() => void) | null; endedAt: number } | null = null

  down(x: number, y: number): void { this.press = { x, y, travel: 0, down: true, open: null, endedAt: 0 } }

  /** Another button was pressed: the right press before it is no longer the menu's */
  reset(): void { this.press = null }

  move(x: number, y: number): void {
    const p = this.press
    if (p?.down) p.travel = Math.max(p.travel, Math.hypot(x - p.x, y - p.y))
  }

  up(x: number, y: number, now = Date.now()): void {
    const p = this.press
    if (!p?.down) return
    this.move(x, y)
    p.down = false
    p.endedAt = now
    const open = p.open
    p.open = null
    if (open && p.travel <= RIGHT_CLICK_MAX_PX) open()
  }

  /** The context menu asked for: opened now, at the release, or not at all after a drag. Without a right press
   *  (the menu key, Shift+F10) it opens now. */
  whenClick(open: () => void, now = Date.now()): void {
    const p = this.press
    if (!p || (!p.down && now - p.endedAt > RIGHT_CLICK_LATE_MS)) { open(); return }
    if (p.travel > RIGHT_CLICK_MAX_PX) return
    if (p.down) p.open = open
    else open()
  }
}

/** The window's right presses, for every canvas (listened to once, in the capture phase, by installRightPress) */
export const rightPress = new RightPress()
let rightPressInstalled = false

/** Follows the right button on the whole window, so a press captured by a canvas is followed outside it too */
export function installRightPress(win: Window): void {
  if (rightPressInstalled) return
  rightPressInstalled = true
  win.addEventListener('pointerdown', (e) => { if (e.button === 2) rightPress.down(e.clientX, e.clientY); else rightPress.reset() }, true)
  win.addEventListener('pointermove', (e) => rightPress.move(e.clientX, e.clientY), true)
  win.addEventListener('pointerup', (e) => { if (e.button === 2) rightPress.up(e.clientX, e.clientY) }, true)
  win.addEventListener('pointercancel', (e) => { if (e.button === 2) rightPress.up(Infinity, Infinity) }, true)
}
