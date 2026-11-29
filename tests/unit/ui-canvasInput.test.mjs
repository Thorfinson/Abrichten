// Guards mouse-vs-trackpad handling of the canvas (utils/canvasInput.ts): a mouse
// wheel keeps zooming, two-finger scroll pans, a pinch zooms, ⌥ orbits in 3D,
// and a gesture keeps what it started as through its momentum. The mouse buttons are one layout for every device
// and need no middle button (decision 0256); a right press opens the context menu only when it did not move.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  WheelClassifier, looksLikeMouseWheel, zoomFactor, wheelPixels, cameraDragFor, GESTURE_GAP_MS, RightPress, RIGHT_CLICK_MAX_PX, RIGHT_CLICK_LATE_MS
} from '../../src/renderer/src/utils/canvasInput.ts'

const wheel = (over = {}) => ({
  deltaX: 0, deltaY: 0, deltaMode: 0,
  ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
  timeStamp: 0, ...over
})

test('mouse wheel notches are recognised on every platform', () => {
  assert.ok(looksLikeMouseWheel(wheel({ deltaY: 100 })), 'Windows notch')
  assert.ok(looksLikeMouseWheel(wheel({ deltaY: -120 })), 'e2e / Windows hi-dpi notch')
  assert.ok(looksLikeMouseWheel(wheel({ deltaY: 53.333 })), 'GTK notch')
  assert.ok(looksLikeMouseWheel(wheel({ deltaY: 4.000244140625 })), 'macOS Chromium notch')
  assert.ok(looksLikeMouseWheel(wheel({ deltaY: -12.000732421875 })), 'accelerated macOS notch')
  assert.ok(looksLikeMouseWheel(wheel({ deltaY: 3, deltaMode: 1 })), 'line mode')
  assert.ok(looksLikeMouseWheel(wheel({ deltaX: 4.000244140625, shiftKey: true })), 'shift turns a notch horizontal')
})

test('two-finger scroll deltas are not taken for a wheel', () => {
  assert.ok(!looksLikeMouseWheel(wheel({ deltaY: 3 })))
  assert.ok(!looksLikeMouseWheel(wheel({ deltaY: 4 })), 'an even 4 px is not the macOS notch')
  assert.ok(!looksLikeMouseWheel(wheel({ deltaY: 1.5, deltaX: -0.5 })))
  assert.ok(!looksLikeMouseWheel(wheel({ deltaX: 120, deltaY: 120 })), 'a wheel scrolls one axis')
})

test('auto: wheel zooms as before, trackpad pans, pinch zooms, ⌥ orbits in 3D only', () => {
  const c = new WheelClassifier()
  assert.equal(c.classify(wheel({ deltaY: 120, timeStamp: 0 }), 'auto', 'front'), 'wheel')
  assert.equal(c.classify(wheel({ deltaY: 6, timeStamp: 1000 }), 'auto', 'front'), 'pan')
  assert.equal(c.classify(wheel({ deltaY: -3, ctrlKey: true, timeStamp: 2000 }), 'auto', 'front'), 'zoom')
  assert.equal(c.classify(wheel({ deltaY: 100, ctrlKey: true, timeStamp: 3000 }), 'auto', 'front'), 'wheel', 'Ctrl + wheel notch')
  assert.equal(c.classify(wheel({ deltaX: 5, altKey: true, timeStamp: 4000 }), 'auto', '3d'), 'orbit')
  assert.equal(c.classify(wheel({ deltaX: 5, altKey: true, timeStamp: 5000 }), 'auto', 'top'), 'pan')
  assert.equal(c.classify(wheel({ deltaY: 5, metaKey: true, timeStamp: 6000 }), 'auto', '3d'), 'zoom')
})

test('a trackpad gesture keeps its kind through momentum and a released ⌥', () => {
  const c = new WheelClassifier()
  let t = 0
  assert.equal(c.classify(wheel({ deltaY: 4, altKey: true, timeStamp: t }), 'auto', '3d'), 'orbit')
  // momentum grows past a wheel notch, ⌥ already let go — still the same orbit
  for (const dy of [30, 80, 120, 60, 10]) {
    t += 16
    assert.equal(c.classify(wheel({ deltaY: dy, timeStamp: t }), 'auto', '3d'), 'orbit')
  }
  // a pinch in between always zooms
  assert.equal(c.classify(wheel({ deltaY: 2, ctrlKey: true, timeStamp: t + 16 }), 'auto', '3d'), 'zoom')
  // after a pause a new gesture starts fresh
  t += GESTURE_GAP_MS + 50
  assert.equal(c.classify(wheel({ deltaY: 120, timeStamp: t }), 'auto', '3d'), 'wheel')
})

test('the device setting overrides detection', () => {
  const c = new WheelClassifier()
  assert.equal(c.classify(wheel({ deltaY: 2, timeStamp: 0 }), 'mouse', 'front'), 'wheel')
  assert.equal(c.classify(wheel({ deltaY: 2, ctrlKey: true, timeStamp: 1000 }), 'mouse', '3d'), 'wheel')
  assert.equal(c.classify(wheel({ deltaY: 120, timeStamp: 2000 }), 'trackpad', 'front'), 'pan')
  assert.equal(c.classify(wheel({ deltaY: 100, ctrlKey: true, timeStamp: 3000 }), 'trackpad', 'front'), 'zoom')
})

test('continuous zoom follows the pinch and is bounded per event', () => {
  assert.ok(Math.abs(zoomFactor(-100 * Math.log(1.05)) - 1.05) < 1e-9, 'pinch delta is 100·ln(scale)')
  assert.ok(zoomFactor(10) < 1 && zoomFactor(-10) > 1)
  assert.equal(zoomFactor(1000), zoomFactor(30))
  assert.deepEqual(wheelPixels({ deltaX: 1, deltaY: 2, deltaMode: 1 }), { dx: 16, dy: 32 })
})

// Changed with decision 0256: ⌥-drag used to be a marquee with the "mouse" device and the middle button orbited
// in 3D; now the layout is the same for every device and needs no middle button.
const press = (over = {}) => ({ button: 0, altKey: false, shiftKey: false, ctrlKey: false, metaKey: false, ...over })

test('a right drag orbits in 3D and pans a 2D view; ⇧ + right drag pans', () => {
  assert.equal(cameraDragFor(press({ button: 2 }), '3d'), 'orbit')
  assert.equal(cameraDragFor(press({ button: 2, shiftKey: true }), '3d'), 'pan')
  for (const view of ['front', 'side', 'top']) {
    assert.equal(cameraDragFor(press({ button: 2 }), view), 'pan', view)
    assert.equal(cameraDragFor(press({ button: 2, shiftKey: true }), view), 'pan', view)
  }
})

test('⌥ + left drag orbits in 3D and pans, with ⇧ or in 2D, for every device; other modifiers stay with the tools', () => {
  assert.equal(cameraDragFor(press({ altKey: true }), '3d'), 'orbit')
  assert.equal(cameraDragFor(press({ altKey: true, shiftKey: true }), '3d'), 'pan')
  assert.equal(cameraDragFor(press({ altKey: true }), 'front'), 'pan')
  assert.equal(cameraDragFor(press(), '3d'), null, 'a plain left press selects')
  assert.equal(cameraDragFor(press({ shiftKey: true }), '3d'), null, 'Shift alone is not a camera drag')
  assert.equal(cameraDragFor(press({ altKey: true, ctrlKey: true }), '3d'), null)
  assert.equal(cameraDragFor(press({ altKey: true, metaKey: true }), 'top'), null)
  assert.equal(cameraDragFor(press({ ctrlKey: true }), 'front'), null, 'Ctrl + left adds to the selection')
})

test('the middle button is needed for nothing: it pans, in every view, as a fallback', () => {
  for (const view of ['3d', 'front', 'side', 'top']) {
    assert.equal(cameraDragFor(press({ button: 1 }), view), 'pan', view)
    assert.equal(cameraDragFor(press({ button: 1, shiftKey: true }), view), 'pan', view)
  }
  assert.equal(cameraDragFor(press({ button: 3 }), '3d'), null)
})

test('a right press opens the context menu only when it did not move, whenever the platform asks for it', () => {
  let opened = 0
  const open = () => { opened++ }
  // Windows: the menu is asked for after the release
  const r = new RightPress()
  r.down(100, 100); r.move(102, 101); r.up(102, 101); r.whenClick(open)
  assert.equal(opened, 1, 'a click with a shaking hand')
  r.down(100, 100); r.move(140, 120); r.up(140, 120); r.whenClick(open)
  assert.equal(opened, 1, 'after an orbit: no menu')
  // macOS, Linux: asked for on the press; it waits for the release
  r.down(100, 100); r.whenClick(open)
  assert.equal(opened, 1, 'not while the button is down')
  r.up(100, 100)
  assert.equal(opened, 2)
  r.down(100, 100); r.whenClick(open); r.move(100 + RIGHT_CLICK_MAX_PX + 1, 100); r.move(100, 100); r.up(100, 100)
  assert.equal(opened, 2, 'a drag that came back to where it started is still a drag')
  // the menu key: no right press at all
  new RightPress().whenClick(open)
  assert.equal(opened, 3)
  // after a drag, a menu asked for by another press (Ctrl + click on macOS) or long after (the menu key) opens
  const late = new RightPress()
  late.down(0, 0); late.move(50, 0); late.up(50, 0, 1000)
  late.whenClick(open, 1000 + 50)
  assert.equal(opened, 3, 'just after the drag: its own contextmenu, no menu')
  late.whenClick(open, 1000 + RIGHT_CLICK_LATE_MS + 1)
  assert.equal(opened, 4)
  late.down(0, 0); late.move(50, 0); late.up(50, 0); late.reset(); late.whenClick(open)
  assert.equal(opened, 5, 'a left press since')
})
