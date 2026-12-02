import * as THREE from 'three'
import i18n from '../i18n'
import { CANVAS } from '../components/canvasTheme'
import { FIT_3D_FROM, FIT_PAD_MM, ORTHO_CONFIGS } from '../components/CameraController'
import { fitBounds } from '../components/layout/layoutRules'
import { realisticStill } from '../components/views3d/RealisticLook'
import { useProjectStore } from '../store/useProjectStore'
import { useUIStore, viewHiddenIds } from '../store/useUIStore'
import type { ViewMode } from '../types/measurement'
import { assemblyCounts } from '../utils/activeParts'
import { realisticShown } from '../utils/viewLook'
import { pictureSourceFor } from './pictureSource'
import { shownProposal, useProposals } from './proposals'
import { partTitles, toldTexts } from './toldTexts'
import { words } from './window'

/*
 * A picture of the model as it is (spec 11 part 4, decision 0360): the one function that makes one, for the assistant
 * (the tool view_picture) and for the person who sends what they are looking at. It is drawn by the window's own
 * canvas, from the scene the working view shows — so with the states that view shows: the statics' colours while they
 * are on, a collision's mark, the selection, what the eye hides, a proposal's preview — with the camera the window
 * has, or with one placed for the picture: from the front, the side, the top or in 3D, framing the whole model or
 * the parts named. Nothing is drawn a second way, and the window's own picture is not disturbed: the canvas draws
 * the picture, hands it over, and draws its own view again before the browser shows anything.
 *
 * What a picture is not: a check. It says so in the line under it, and it says what it leaves out — the labels and
 * numbers the window writes over the model are text of the page, not of the scene. Where the 3D view shows the
 * realistic look, the working scene is not there: the function says so, and on request hands over the realistic
 * still instead (components/views3d/RealisticLook.tsx realisticStill), which shows no state of any check.
 *
 * Loaded when a picture is first asked for.
 */

export type PictureView = 'front' | 'side' | 'top' | '3d'
export const PICTURE_VIEWS: readonly PictureView[] = ['front', 'side', 'top', '3d']

export interface PictureRequest {
  /** A named view, with a camera placed for the picture; 'current': what the window shows now, with its own camera */
  view?: PictureView | 'current'
  /** The parts to frame, by id; missing or empty: the whole model. Not with 'current' */
  partIds?: readonly string[]
  /** 'realistic': the realistic still of the 3D view, where that look is shown; missing: the working view */
  look?: 'working' | 'realistic'
}

export interface ModelPicture {
  mediaType: 'image/png'
  /** The PNG, base64 without a data: prefix */
  dataBase64: string
  width: number
  height: number
  view: PictureView
  look: 'working' | 'realistic'
  /** With the camera the window has now (true), or one placed for the picture */
  asShown: boolean
  /** The parts it was framed on; empty: the whole model */
  framed: string[]
  /** What it shows, in the app's words, for the person: the line under the picture in the conversation */
  caption: string
  /** The same for the model, in lines: the view, the states drawn, what is left out */
  notes: string[]
}

export type PictureResult = { ok: true; picture: ModelPicture } | { ok: false; /** in the app's words */ why: string; /** for the model */ text: string }

/** The longer side of a picture, px: enough to read a model by, small enough to send */
export const PICTURE_MAX_PX = 1280
/** The realistic still's size, px (its line below included) */
const REALISTIC_SIZE = { id: 'assistant', width: 1280, height: 720 }

const t = (key: string, values?: Record<string, unknown>): string => i18n.t(key, values ?? {}) as string

const base64 = (bytes: Uint8Array): string => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

/** A camera placed for the picture: the named view, framing `bounds` in a picture of this shape */
export function pictureCamera(view: PictureView, bounds: ReturnType<typeof fitBounds>, aspect: number): THREE.Camera {
  const centre = new THREE.Vector3((bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2, (bounds.minZ + bounds.maxZ) / 2)
  const span = { x: bounds.maxX - bounds.minX, y: bounds.maxY - bounds.minY, z: bounds.maxZ - bounds.minZ }
  if (view === '3d') {
    const cam = new THREE.PerspectiveCamera(50, aspect, 1, 200000)
    const radius = Math.max(span.x, span.y, span.z) / 2 + FIT_PAD_MM
    // as far as the window's own framing goes (CameraController fit3d), farther for a picture narrower than high
    const distance = Math.max(500, radius * 2.5) * Math.max(1, 1 / aspect)
    cam.position.copy(centre).add(new THREE.Vector3(...FIT_3D_FROM).multiplyScalar(distance))
    cam.lookAt(centre)
    cam.updateMatrixWorld()
    return cam
  }
  const config = ORTHO_CONFIGS[view]
  // what the view shows across and up: front x and y, side z and y, top x and z
  const across = (view === 'side' ? span.z : span.x) + FIT_PAD_MM * 2
  const up = (view === 'top' ? span.z : span.y) + FIT_PAD_MM * 2
  const width = Math.max(across, up * aspect)
  const height = width / aspect
  const cam = new THREE.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 1, 400000)
  cam.up.set(...config.up)
  // outside the model along the view's axis, however deep the model is
  const depth = view === 'front' ? span.z : view === 'side' ? span.x : span.y
  cam.position.copy(centre).add(new THREE.Vector3(...config.position).normalize().multiplyScalar(depth / 2 + 10000))
  cam.lookAt(centre)
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld()
  return cam
}

/** The states the working view draws now, for the model and for the caption */
function shownStates(): { notes: string[]; words: string[] } {
  const ui = useUIStore.getState()
  const project = useProjectStore.getState().project
  const hidden = viewHiddenIds(project, ui).size
  const proposal = shownProposal(useProposals.getState())
  const preview = proposal?.kind === 'design' && proposal.basis === project
  const notes = [
    ui.showStaticOverlay ? `the statics' colours are on (payload ${ui.staticLoadKg} kg per shelf): a part's colour is its rating, grey is not checked` : 'the statics\' colours are off: parts have their own colours',
    ...(ui.colorByRole ? ['parts are coloured by their role'] : []),
    ...(ui.showCollisionOverlay ? ['collisions are marked'] : []),
    ...(ui.selectedBoardIds.length ? [`${ui.selectedBoardIds.length} selected ${ui.selectedBoardIds.length === 1 ? 'part glows' : 'parts glow'}, with the handles to move them`] : []),
    ...(hidden ? [`${hidden} ${hidden === 1 ? 'part is' : 'parts are'} hidden in the view and not drawn`] : []),
    ...(ui.highlightedParts.length ? [`${ui.highlightedParts.length} parts are picked out, the others drawn see-through`] : []),
    ...(project.room ? [ui.showRoom ? 'the room is drawn' : 'the room is not drawn'] : []),
    ...(preview ? [`the preview of proposal ${proposal.id} is drawn in the assistant's hue: solid outlines for what would be there, dashed for where a part was, a cross for what would go`] : []),
    ...(ui.workspace === 'assembly' ? ['the assembly workspace shows a step: parts not installed yet are outlines'] : [])
  ]
  const words = [
    ...(ui.showStaticOverlay ? [t('ai.picture.state.statics')] : []),
    ...(ui.showCollisionOverlay ? [t('ai.picture.state.collisions')] : []),
    ...(hidden ? [t('ai.picture.state.hidden', { count: hidden })] : []),
    ...(preview ? [t('ai.picture.state.proposal')] : [])
  ]
  return { notes, words }
}

/**
 * A picture of the model as it is. Refused in words where there is nothing to draw it with (no canvas shown: the
 * model put away beside an output), where the working picture is asked while the 3D view shows the realistic look,
 * and where the realistic still is asked while that look is not shown.
 */
export async function modelPicture(request: PictureRequest = {}): Promise<PictureResult> {
  const ui = useUIStore.getState()
  const project = useProjectStore.getState().project
  const realistic = realisticShown(ui)
  const current = request.view === undefined || request.view === 'current'
  const view: PictureView = current ? ui.activeView : (request.view as PictureView)
  if (!PICTURE_VIEWS.includes(view)) return { ok: false, why: t('ai.picture.noView'), text: `There is no view "${String(request.view)}". The views are: front, side, top, 3d, current.` }

  if (request.look === 'realistic') {
    if (!realistic) return { ok: false, why: t('ai.picture.realisticNotShown'), text: 'The realistic look is not shown in the window (the person chooses it in the 3D view\'s bar), so there is no realistic still. Ask for the working picture instead: it shows the states of the checks, which the realistic look never does.' }
    try {
      const bytes = await realisticStill(REALISTIC_SIZE)
      return {
        ok: true,
        picture: {
          mediaType: 'image/png', dataBase64: base64(bytes), width: REALISTIC_SIZE.width, height: REALISTIC_SIZE.height, view: '3d', look: 'realistic', asShown: true, framed: [],
          caption: t('ai.picture.captionRealistic'),
          notes: ['the realistic look of the 3D view, with the camera the window has now: the parts as they will look, with materials, light and shadow', 'a view only: it shows no state of any check, no selection and no proposal']
        }
      }
    } catch (err) {
      const why = err instanceof Error ? err.message : String(err)
      return { ok: false, why: t('ai.picture.failed', { why }), text: `The realistic still could not be made (${why}).` }
    }
  }

  // the working view: drawn by the canvas that shows it; where the 3D view shows the realistic look, it is not there
  if (realistic) return { ok: false, why: t('ai.picture.realisticShown'), text: 'The 3D view shows the realistic look, so the working view with the states of the checks is not drawn now. Either the person switches to the working look, or ask with look: "realistic" for the realistic still, which is a view only.' }
  const source = pictureSourceFor(view as ViewMode)
  const dom = source?.gl.domElement
  if (!source || !dom || dom.width < 2 || dom.height < 2) return { ok: false, why: t('ai.picture.noCanvas'), text: 'The model is not shown in the window now, so no picture of it can be made.' }

  // what is framed: the parts named that the views show, else the whole model (the parts that count)
  const boards = project.assemblies.filter(assemblyCounts).flatMap((a) => a.boards)
  const wanted = new Set(current ? [] : request.partIds ?? [])
  const chosen = boards.filter((b) => wanted.has(b.id))
  const unknown = [...wanted].filter((id) => !chosen.some((b) => b.id === id))
  if (wanted.size && !chosen.length) return { ok: false, why: t('ai.picture.noParts'), text: `None of the parts named is drawn in the views (${unknown.join(', ')}): not in the project, or in an unticked assembly.` }

  const aspect = dom.width / dom.height
  const camera = current ? source.camera : pictureCamera(view, fitBounds(chosen.length ? chosen : boards), aspect)
  const scale = Math.min(1, PICTURE_MAX_PX / Math.max(dom.width, dom.height))
  const width = Math.max(1, Math.round(dom.width * scale)), height = Math.max(1, Math.round(dom.height * scale))
  const out = document.createElement('canvas')
  out.width = width
  out.height = height
  const ctx = out.getContext('2d')
  if (!ctx) return { ok: false, why: t('ai.picture.failed', { why: '2d' }), text: 'The picture could not be made.' }
  // the canvas is see-through over the page's own background: the picture gets that background
  ctx.fillStyle = CANVAS.background
  ctx.fillRect(0, 0, width, height)
  try {
    // drawn and copied within one turn: the browser shows nothing in between, and the window's own view is drawn again
    source.gl.render(source.scene, camera)
    ctx.drawImage(dom, 0, 0, width, height)
  } finally {
    if (camera !== source.camera) source.gl.render(source.scene, source.camera)
  }
  const dataBase64 = out.toDataURL('image/png').replace(/^data:image\/png;base64,/, '')

  // the parts in the window's language, as the assistant is told them (./toldTexts)
  const title = partTitles(project.assemblies, toldTexts(project, words().lang))
  const names = chosen.map((b) => title(b.id))
  const states = shownStates()
  const framing = current ? t('ai.picture.asShown') : chosen.length ? t('ai.picture.parts', { count: chosen.length, parts: names.slice(0, 3).join(', ') + (names.length > 3 ? ' …' : '') }) : t('ai.picture.whole')
  return {
    ok: true,
    picture: {
      mediaType: 'image/png', dataBase64, width, height, view, look: 'working', asShown: current, framed: chosen.map((b) => b.id),
      caption: [`${t(`views.${view}`)}, ${framing}`, ...states.words, t('ai.picture.look')].join(' · '),
      notes: [
        `${view === '3d' ? 'the 3D view' : `the ${view} view (a drawing without perspective)`}, ${current ? 'with the camera the window has now: what the person is looking at' : chosen.length ? `framed on ${chosen.length} ${chosen.length === 1 ? 'part' : 'parts'}: ${names.join(', ')}` : 'framing the whole model'}`,
        ...(unknown.length ? [`not drawn in the views, so not framed: ${unknown.join(', ')}`] : []),
        ...states.notes,
        'left out: the labels and numbers the window writes over the model (part numbers, dimensions) are not in the picture; ask find_parts or part_details for sizes',
        'A picture is a look, never a check: what you notice in it is a question to the person or a proposed entry of the kind "finding", never a result.'
      ]
    }
  }
}
