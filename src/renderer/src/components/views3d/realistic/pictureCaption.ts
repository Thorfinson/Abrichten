import type { Project } from '../../../types/furniture'
import { markFileName, releaseColor, releaseMarkOf, type Translate } from '../../../utils/releaseText'

/**
 * What a saved picture of the realistic look says about itself (spec 12, part 4; decision 0373): under the picture
 * the project's name and the line "View only, nothing checked" — the picture is a look, never a check —, and the draft
 * mark while the project is not released, in the words and the colour every workshop document uses
 * (utils/releaseText releaseMarkOf, decision 0080). The file's name says the same.
 *
 * Words and numbers only, no canvas: the unit tests hold them.
 */
export interface PictureCaption {
  /** The project's name */
  name: string
  /** "View only, nothing checked" */
  line: string
  /** The draft mark, while the project is not released; null once it is */
  draft: { text: string; color: string } | null
}

export function pictureCaption(project: Project, t: Translate, lang: string): PictureCaption {
  const mark = releaseMarkOf(project, t, lang)
  return {
    name: project.name,
    line: t('look.picture.viewOnly'),
    draft: mark.state === 'released' ? null : { text: mark.title, color: releaseColor(mark.state) }
  }
}

/** The caption in one line, for the file's own words (pngText.ts) */
export const captionText = (c: PictureCaption): string => [c.line, ...(c.draft ? [c.draft.text] : [])].join(' · ')

/** "Musterküche_Ansicht_Entwurf.png": the project's name, that it is a view, and "draft" while it is not released */
export function pictureFileName(project: Project, t: Translate, lang: string): string {
  return markFileName(`${project.name}_${t('look.picture.fileWord')}.png`, releaseMarkOf(project, t, lang), t)
}

/** The height of the line under the picture, px, for a picture this high: a part of the chosen size, never added to it */
export const captionBandPx = (height: number): number => Math.max(24, Math.min(160, Math.round(height * 0.045)))
