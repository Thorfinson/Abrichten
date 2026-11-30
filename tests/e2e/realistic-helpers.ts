import { expect, type Page } from '@playwright/test'
import { inflateSync } from 'node:zlib'
import { readFile } from 'node:fs/promises'
import './helpers'

/**
 * Helpers of the realistic look's specs (306–309, spec 12). They judge what is drawn, never how fast: a headless
 * browser draws with its software renderer, where the look lowers its own quality — a saved picture is drawn in full
 * there too, it only takes longer.
 */

/** Load a project as a file's content would be loaded, in the 3D view, framed */
export async function openIn3d(page: Page, project: unknown): Promise<void> {
  await page.evaluate((p) => {
    window.__projectStore.getState().loadProject(p)
    window.__uiStore.getState().setActiveView('3d')
    window.__uiStore.getState().triggerFitView()
  }, project)
  await page.waitForFunction(() => !!window.__r3f && (window.__r3f.camera as any).isPerspectiveCamera)
}

/** Choose the realistic look with the switch of the view bar and wait until its first frame is drawn */
export async function chooseRealistic(page: Page): Promise<void> {
  await page.getByTestId('look-realistic').click()
  await expect(page.getByTestId('realistic-controls')).toHaveAttribute('data-ready', 'true', { timeout: 120_000 })
}

/** Wait until the 3D camera rests: a framing asked for by a load or a switch of the layout lands a few frames later
 *  (components/CameraController.tsx), and would move a camera set before it */
export async function cameraAtRest(page: Page): Promise<void> {
  const read = () => page.evaluate(() => {
    const r = window.__r3f as any
    return r?.controls ? JSON.stringify([r.camera.position.toArray(), r.controls.target.toArray(), r.camera.uuid]) : null
  })
  let before = await read(), same = 0
  for (let i = 0; i < 60 && same < 3; i++) {
    await page.waitForTimeout(120)
    const now = await read()
    same = now !== null && now === before ? same + 1 : 0
    before = now
  }
}

/** Put the 3D camera at a place looking at a target, as a person's orbit would */
export async function lookFrom(page: Page, eye: [number, number, number], target: [number, number, number]): Promise<void> {
  await cameraAtRest(page)
  await page.evaluate(({ eye, target }) => {
    const r = window.__r3f as any
    r.camera.position.set(...eye)
    r.controls.target.set(...target)
    r.controls.update()
  }, { eye, target })
  await cameraAtRest(page)
  const at = await page.evaluate(() => (window.__r3f as any).camera.position.toArray())
  for (let k = 0; k < 3; k++) expect(at[k], 'the camera stays where it was put').toBeCloseTo(eye[k], 3)
}

/** The 3D camera as numbers: where it stands, how it is turned, its opening angle, and the orbit's centre */
export const cameraOf = (page: Page) => page.evaluate(() => {
  const r = window.__r3f as any
  return { position: r.camera.position.toArray(), quaternion: r.camera.quaternion.toArray(), fov: r.camera.fov, target: r.controls.target.toArray() }
})

export interface Picture { width: number; height: number; words: Record<string, string>; rgba: Uint8Array }

const paeth = (a: number, b: number, c: number): number => {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
}

/** A PNG file as pixels (8 bit, RGB or RGBA, not interlaced: what a canvas writes) and the words it carries (iTXt) */
export function decodePng(png: Uint8Array): Picture {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
  const words: Record<string, string> = {}
  const data: Uint8Array[] = []
  let width = 0, height = 0, colour = 6
  for (let at = 8; at + 12 <= png.length;) {
    const length = view.getUint32(at)
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8))
    const body = png.subarray(at + 8, at + 8 + length)
    if (type === 'IHDR') { width = view.getUint32(at + 8); height = view.getUint32(at + 12); colour = body[9] }
    if (type === 'IDAT') data.push(body)
    if (type === 'iTXt') {
      const end = body.indexOf(0)
      let from = body.indexOf(0, end + 3) + 1
      from = body.indexOf(0, from) + 1
      words[new TextDecoder().decode(body.subarray(0, end))] = new TextDecoder().decode(body.subarray(from))
    }
    at += 12 + length
  }
  const channels = colour === 6 ? 4 : 3
  const raw = inflateSync(Buffer.concat(data))
  const stride = width * channels
  const rgba = new Uint8Array(width * height * 4)
  const line = new Uint8Array(stride), before = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x]
      const a = x >= channels ? line[x - channels] : 0, b = before[x], c = x >= channels ? before[x - channels] : 0
      line[x] = (v + (filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : filter === 4 ? paeth(a, b, c) : 0)) & 255
    }
    for (let x = 0; x < width; x++) {
      rgba[(y * width + x) * 4] = line[x * channels]
      rgba[(y * width + x) * 4 + 1] = line[x * channels + 1]
      rgba[(y * width + x) * 4 + 2] = line[x * channels + 2]
      rgba[(y * width + x) * 4 + 3] = channels === 4 ? line[x * channels + 3] : 255
    }
    before.set(line)
  }
  return { width, height, words, rgba }
}

/** "Save picture" in the chosen size, as the web page hands it over: the downloaded file's name and its pixels */
export async function savePicture(page: Page, sizeId: string, keepAs?: string): Promise<Picture & { fileName: string }> {
  await page.getByTestId('picture-size').selectOption(sizeId)
  const download = page.waitForEvent('download', { timeout: 240_000 })
  await page.getByTestId('save-picture').click()
  const file = await download
  const path = keepAs ?? await file.path()
  if (keepAs) await file.saveAs(keepAs)
  return { fileName: file.suggestedFilename(), ...decodePng(new Uint8Array(await readFile(path))) }
}

/** The mean colour of a rectangle of a picture, and how much its brightness varies (standard deviation) */
export function region(p: Picture, x0: number, y0: number, x1: number, y1: number): { r: number; g: number; b: number; light: number; spread: number } {
  let r = 0, g = 0, b = 0, n = 0, sum = 0, squares = 0
  for (let y = Math.max(0, Math.round(y0)); y < Math.min(p.height, Math.round(y1)); y++) {
    for (let x = Math.max(0, Math.round(x0)); x < Math.min(p.width, Math.round(x1)); x++) {
      const k = (y * p.width + x) * 4
      r += p.rgba[k]; g += p.rgba[k + 1]; b += p.rgba[k + 2]
      const l = 0.2126 * p.rgba[k] + 0.7152 * p.rgba[k + 1] + 0.0722 * p.rgba[k + 2]
      sum += l; squares += l * l; n++
    }
  }
  const light = sum / Math.max(1, n)
  return { r: r / Math.max(1, n), g: g / Math.max(1, n), b: b / Math.max(1, n), light, spread: Math.sqrt(Math.max(0, squares / Math.max(1, n) - light * light)) }
}

/** Where a point of the room lies in a saved picture: px from its top left (the picture area is the size without its
 *  line below; the camera's opening angle is kept, its width follows the picture's) */
export async function inPicture(page: Page, world: [number, number, number], width: number, areaHeight: number): Promise<{ x: number; y: number }> {
  return page.evaluate(({ world, width, areaHeight }) => {
    const r = window.__r3f as any
    const cam = r.camera.clone()
    cam.aspect = width / areaHeight
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    const v = new r.THREE.Vector3(...world).project(cam)
    return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * areaHeight }
  }, { world, width, areaHeight })
}
