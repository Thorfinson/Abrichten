import { getMaterialById } from '../data/materials'
import type { Board, Lang } from '../types/furniture'
import { appText, appWordIn, withAppText, type AppText } from './texts'

/*
 * The carcass tool's parts (components/panels/KorpusPanel): a carcass of sides, bottom, top, back and shelves from its
 * outer sizes, each part named in the app's words in both languages at once (spec 13 part P6, decision 0427).
 */

export type BackPanelType = 'none' | 'groove' | 'face'

export interface KorpusConfig {
  assemblyName: string
  outerWidth: number
  outerHeight: number
  outerDepth: number
  panelThickness: number
  backType: BackPanelType
  withTop: boolean
  withBottom: boolean
  shelves: number
  materialId: string
}

export const BACK_THICKNESS = 6   // mm — standard back panel thickness
const GROOVE_DEPTH   = 8   // mm — groove depth cut into panel
const GROOVE_INSET   = 6   // mm — groove inset from back edge
/** The groove's depth for a panel thickness: never more than half the panel (generateKorpus) */
export const grooveDepth = (panelThickness: number): number => Math.min(GROOVE_DEPTH, panelThickness / 2)

/** The app's words for the carcass's parts, in each language */
export interface KorpusNames {
  sideLeft: AppText; sideRight: AppText; bottom: AppText; top: AppText; back: AppText; shelf: AppText
}

/** The words of the carcass's parts from the app's word list of each language (`say(lang)`) */
export function korpusNames(say: (lang: Lang) => (key: string) => string): KorpusNames {
  const words = (key: string): AppText => appText((l) => say(l)(key))
  return {
    sideLeft: words('korpus.sideLeft'),
    sideRight: words('korpus.sideRight'),
    bottom: words('korpus.bottom'),
    top: words('korpus.top'),
    back: words('korpus.back'),
    // korpus.shelf says "Boden", the same as the bottom
    shelf: words('dlg.shelf')
  }
}

export interface KorpusParts {
  boards: Omit<Board, 'id'>[]
  /** [back, other] board indices: the back sits in a groove of the other part */
  dados: [number, number][]
}

/**
 * Carcass parts in world axes. The parts are laid out from z = 0 as the front and
 * then mirrored, so the result stands like every project: back at z = 0 (wall side),
 * front towards +z, where the front view and the 3D camera look from. Back types:
 *  - face:   back B × H screwed onto the back edges; the carcass is T − back deep
 *  - groove: back reaches GROOVE_DEPTH into grooves of sides, top and bottom
 *            (all full depth), GROOVE_INSET from the back edge; shelves stop in front
 * Each part is named in the app's words in both languages (utils/texts withAppText): in the project's text language
 * `textLanguage`, the other beside it; where the project states none, in `writing` (the window's language) only.
 */
export function generateKorpus(cfg: KorpusConfig, names: KorpusNames, textLanguage: Lang | undefined, writing: Lang): KorpusParts {
  const { outerWidth: B, outerHeight: H, outerDepth: T, panelThickness: D } = cfg
  const mat = getMaterialById(cfg.materialId)
  const color = mat?.color ?? '#D4A574'
  const grooved = cfg.backType === 'groove'
  // a groove never takes more than half the panel
  const groove = grooveDepth(D)
  const backZ = grooved ? T - GROOVE_INSET - BACK_THICKNESS : T - BACK_THICKNESS

  // Carcass depth: a face-mounted back adds its thickness behind the carcass
  const carcassDepth = cfg.backType === 'face' ? T - BACK_THICKNESS : T
  // Shelves stop 2 mm short of the back (or the back edge)
  const shelfDepth = (cfg.backType === 'none' ? T : backZ) - 2

  const boards: Omit<Board, 'id'>[] = []
  const dados: [number, number][] = []
  const named = (board: Omit<Board, 'id'>, words: AppText): Omit<Board, 'id'> =>
    withAppText('board', { ...board, name: '' }, 'name', words, textLanguage, writing)
  const part = (words: AppText, width: number, height: number, depth: number, x: number, y: number, z: number) => {
    boards.push(named({ name: '', width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: cfg.materialId, color }, words))
    return boards.length - 1
  }

  const grooveParts = [
    part(names.sideLeft,  D, H, carcassDepth, 0, 0, 0),
    part(names.sideRight, D, H, carcassDepth, B - D, 0, 0)
  ]
  if (cfg.withBottom) grooveParts.push(part(names.bottom, B - 2 * D, D, carcassDepth, D, 0, 0))
  if (cfg.withTop)    grooveParts.push(part(names.top,    B - 2 * D, D, carcassDepth, D, H - D, 0))

  // Back panel
  if (grooved) {
    const bpY = cfg.withBottom ? D - groove : 0
    const bpTop = cfg.withTop ? H - D + groove : H
    boards.push(named({
      name: '',
      width: B - 2 * D + 2 * groove, height: bpTop - bpY, depth: BACK_THICKNESS,
      position: { x: D - groove, y: bpY, z: backZ },
      rotation: { x: 0, y: 0, z: 0 },
      materialId: 'mdf',
      color: '#E8E8E8'
    }, names.back))
    const back = boards.length - 1
    for (const other of grooveParts) dados.push([back, other])
  } else if (cfg.backType === 'face') {
    boards.push(named({
      name: '',
      width: B, height: H, depth: BACK_THICKNESS,
      position: { x: 0, y: 0, z: backZ },
      rotation: { x: 0, y: 0, z: 0 },
      materialId: 'mdf',
      color: '#E8E8E8'
    }, names.back))
  }
  // Fixed shelves (evenly distributed), counted: "Einlegeboden 1" / "Shelf 1"
  if (cfg.shelves > 0) {
    const topY  = cfg.withTop    ? H - D : H
    const botY  = cfg.withBottom ? D     : 0
    const space = topY - botY - D
    const step  = space / (cfg.shelves + 1)
    for (let i = 0; i < cfg.shelves; i++) {
      part(appText((l) => `${appWordIn(names.shelf, l)} ${i + 1}`), B - 2 * D, D, shelfDepth, D, botY + step * (i + 1), 0)
    }
  }

  // front towards +z: mirror the depth axis
  const facingFront = boards.map((b) => ({ ...b, position: { ...b.position, z: T - b.position.z - b.depth } }))
  return { boards: facingFront, dados }
}
