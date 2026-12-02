import i18n from '../../../i18n'
import { useProjectStore } from '../../../store/useProjectStore'
import { exportFile } from '../../../services/exportFile'
import type { PictureSize } from '../../../utils/viewLook'
import { captionBandPx, captionText, pictureCaption, pictureFileName, type PictureCaption } from './pictureCaption'
import { withPngText } from './pngText'
import { scene } from './status'

/**
 * "Save picture" (spec 12, part 4; decision 0373): a PNG of the realistic look as the camera sees it now, exactly the
 * chosen size, with the line under the picture that says what it is. The scene draws the picture area once in full
 * quality (RealisticScene.tsx); this lays it on a canvas, writes the line into the band below it, and hands the file
 * over the way every export goes (services/exportFile.ts): the desktop app saves a file, the web page downloads it.
 */

/** The picture and its line on one canvas: the picture above, the band below, together `size` */
function compose(pixels: Uint8ClampedArray, size: PictureSize, band: number, caption: PictureCaption): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2d')
  const area = size.height - band
  ctx.putImageData(new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, size.width, area), 0, 0)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, area, size.width, band)
  const pad = Math.round(band * 0.45)
  const px = Math.round(band * 0.42)
  const mid = area + band / 2
  ctx.textBaseline = 'middle'
  // the draft mark at the right, in the colour every draft is marked with
  let right = size.width - pad
  if (caption.draft) {
    ctx.font = `bold ${px}px system-ui, "Segoe UI", Helvetica, Arial, sans-serif`
    ctx.textAlign = 'right'
    ctx.fillStyle = caption.draft.color
    ctx.fillText(caption.draft.text, right, mid, size.width * 0.5)
    right -= Math.min(size.width * 0.5, ctx.measureText(caption.draft.text).width) + pad
  }
  // the project's name, then the line that it is a view only
  ctx.textAlign = 'left'
  ctx.font = `bold ${px}px system-ui, "Segoe UI", Helvetica, Arial, sans-serif`
  ctx.fillStyle = '#1f1f23'
  const room = Math.max(0, right - pad)
  const nameWidth = Math.min(ctx.measureText(caption.name).width, room * 0.5)
  ctx.fillText(caption.name, pad, mid, room * 0.5)
  ctx.font = `${px}px system-ui, "Segoe UI", Helvetica, Arial, sans-serif`
  ctx.fillStyle = '#45454d'
  ctx.fillText(caption.line, pad + nameWidth + pad, mid, Math.max(0, room - nameWidth - pad))
  return canvas
}

const pngBytes = (canvas: HTMLCanvasElement): Promise<Uint8Array> => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => {
    if (!blob) { reject(new Error('png')); return }
    blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject)
  }, 'image/png')
})

/** The picture as a PNG file's bytes and its name; throws when the scene is not there or the size is beyond the machine */
export async function makePicture(size: PictureSize): Promise<{ bytes: Uint8Array; fileName: string; caption: PictureCaption }> {
  if (!scene.snapshot) throw new Error('scene')
  const project = useProjectStore.getState().project
  const t = (key: string, params?: Record<string, unknown>): string => i18n.t(key, params ?? {})
  const caption = pictureCaption(project, t, i18n.language)
  const band = captionBandPx(size.height)
  const pixels = scene.snapshot(size.width, size.height - band)
  const png = await pngBytes(compose(pixels, size, band, caption))
  // the file's own title is the name under the picture, in the picture's language (pictureCaption)
  const bytes = withPngText(png, { Title: caption.name, Description: captionText(caption), Software: 'Abrichten' })
  return { bytes, fileName: pictureFileName(project, t, i18n.language), caption }
}

/** Make the picture and hand it over; true when it was written or downloaded (a refused write is said by exportFile) */
export async function savePicture(size: PictureSize): Promise<{ saved: boolean; fileName: string }> {
  const { bytes, fileName } = await makePicture(size)
  return { saved: await exportFile(bytes, fileName, 'image/png'), fileName }
}
