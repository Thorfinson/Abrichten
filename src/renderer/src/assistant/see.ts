import { modelPicture, type PictureRequest } from './picture'
import type { AssistantToolResult } from './toolTypes'

/*
 * The tool view_picture (spec 11 part 4, decision 0360): the assistant asks for a picture of the model and is handed
 * what the one function makes (./picture.ts), with what the picture shows in words. The picture goes to the model as
 * the tool's answer; the conversation shows it to the person with its line (the caption), so no picture leaves unseen.
 */

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export async function viewPicture(input: unknown): Promise<AssistantToolResult> {
  const q = isObj(input) ? input : {}
  const partIds = Array.isArray(q.part_ids) ? q.part_ids.filter((id): id is string => typeof id === 'string') : []
  const view = typeof q.view === 'string' ? (q.view as PictureRequest['view']) : partIds.length ? '3d' : 'current'
  const made = await modelPicture({ view, partIds, look: q.look === 'realistic' ? 'realistic' : 'working' })
  if (!made.ok) return { ok: false, text: made.text }
  const p = made.picture
  return {
    ok: true,
    text: [`picture: ${p.width} × ${p.height} px, shown to the person in the conversation as "${p.caption}"`, ...p.notes.map((n) => `- ${n}`)].join('\n'),
    images: [{ mediaType: p.mediaType, dataBase64: p.dataBase64, caption: p.caption }]
  }
}
