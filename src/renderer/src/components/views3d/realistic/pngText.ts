/**
 * Words inside a PNG file (its iTXt chunks, PNG specification 11.3.4.5): a saved picture carries its project's name
 * and the line that it is a view only in the file itself, where a viewer's "properties" and a script find them, not
 * only as pixels under the picture. Bytes in, bytes out; no canvas.
 */
const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]

let table: Uint32Array | null = null
function crc32(bytes: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c >>> 0
    }
  }
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

const isPng = (png: Uint8Array): boolean => png.length > 33 && SIGNATURE.every((b, i) => png[i] === b)
const be32 = (png: Uint8Array, at: number): number => ((png[at] << 24) | (png[at + 1] << 16) | (png[at + 2] << 8) | png[at + 3]) >>> 0

/** One iTXt chunk: a keyword of the PNG specification ("Title", "Description") and its text, uncompressed, UTF-8 */
function textChunk(keyword: string, text: string): Uint8Array {
  const enc = new TextEncoder()
  // a keyword is 1 to 79 Latin-1 characters; a text holds no zero byte
  const key = enc.encode(keyword.replace(/[^\x20-\x7e]/g, '').slice(0, 79) || 'Comment')
  const body = enc.encode(text.replace(/\u0000/g, ' '))
  const data = new Uint8Array(4 + key.length + 5 + body.length)
  data.set([105, 84, 88, 116], 0)   // "iTXt"
  data.set(key, 4)
  // after the keyword: a zero, no compression (flag, method), no language tag and no translated keyword (a zero each)
  data.set(body, 4 + key.length + 5)
  const chunk = new Uint8Array(8 + (data.length - 4) + 4)
  const view = new DataView(chunk.buffer)
  view.setUint32(0, data.length - 4)
  chunk.set(data, 4)
  view.setUint32(chunk.length - 4, crc32(data))
  return chunk
}

/** The PNG with these words added, right after its header chunk. Not a PNG: returned as it is. */
export function withPngText(png: Uint8Array, words: Record<string, string>): Uint8Array {
  if (!isPng(png)) return png
  const afterHeader = 8 + 8 + be32(png, 8) + 4
  const chunks = Object.entries(words).filter(([, text]) => text).map(([keyword, text]) => textChunk(keyword, text))
  const out = new Uint8Array(png.length + chunks.reduce((n, c) => n + c.length, 0))
  out.set(png.subarray(0, afterHeader), 0)
  let at = afterHeader
  for (const c of chunks) { out.set(c, at); at += c.length }
  out.set(png.subarray(afterHeader), at)
  return out
}

/** What a PNG says about itself: its size in pixels and the words of its iTXt chunks; null: not a PNG */
export function readPng(png: Uint8Array): { width: number; height: number; words: Record<string, string> } | null {
  if (!isPng(png)) return null
  const words: Record<string, string> = {}
  const dec = new TextDecoder()
  for (let at = 8; at + 12 <= png.length;) {
    const length = be32(png, at)
    const type = String.fromCharCode(png[at + 4], png[at + 5], png[at + 6], png[at + 7])
    if (type === 'iTXt') {
      const data = png.subarray(at + 8, at + 8 + length)
      const end = data.indexOf(0)
      // keyword, zero, two bytes, then the language tag and the translated keyword, each ended by a zero
      let from = end + 3
      from = data.indexOf(0, from) + 1
      from = data.indexOf(0, from) + 1
      if (end > 0) words[dec.decode(data.subarray(0, end))] = dec.decode(data.subarray(from))
    }
    at += 12 + length
  }
  return { width: be32(png, 16), height: be32(png, 20), words }
}
