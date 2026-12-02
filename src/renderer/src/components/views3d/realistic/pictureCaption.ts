import type { Project } from '../../../types/furniture'
import { markFileName, releaseColor, releaseMarkOf, type Translate } from '../../../utils/releaseText'
import { uiLang } from '../../../utils/localName'
import { textsOf } from '../../../utils/texts'

/**
 * What a saved picture of the realistic look says about itself (spec 12, part 4; decision 0373): under the picture
 * the project's name and the line "View only, nothing checked" — the picture is a look, never a check —, and the draft
 * mark while the project is not released, in the words and the colour every workshop document uses
 * (utils/releaseText releaseMarkOf, decision 0080). The file's name says the same.
 *
 * Words and numbers only, no canvas: the unit tests hold them.
 */
export interface PictureCaption {
  /** The project's name, in the picture's language as a print says it (spec 13): with its tag where it has none there,
   *  and "†" where no person read it */
  name: string
  /** "View only, nothing checked" */
  line: string
  /** The draft mark, while the project is not released; null once it is */
  draft: { text: string; color: string } | null
}

/** The picture's words are the window's (`lang`): the project's name too, by the print rule (utils/texts printText) */
export function pictureCaption(project: Project, t: Translate, lang: string): PictureCaption {
  const mark = releaseMarkOf(project, t, lang)
  return {
    name: textsOf(project, uiLang(lang)).print('project', project, 'name'),
    line: t('look.picture.viewOnly'),
    draft: mark.state === 'released' ? null : { text: mark.title, color: releaseColor(mark.state) }
  }
}

/** The caption in one line, for the file's own words (pngText.ts) */
export const captionText = (c: PictureCaption): string => [c.line, ...(c.draft ? [c.draft.text] : [])].join(' · ')

/** "Musterküche_Ansicht_Entwurf.png": the project's name, that it is a view, and "draft" while it is not released — the
 *  name as it stands in the language of the file's words (no tag in a file's name) */
export function pictureFileName(project: Project, t: Translate, lang: string): string {
  return markFileName(`${textsOf(project, uiLang(lang))('project', project, 'name')}_${t('look.picture.fileWord')}.png`, releaseMarkOf(project, t, lang), t)
}

/** The height of the line under the picture, px, for a picture this high: a part of the chosen size, never added to it */
export const captionBandPx = (height: number): number => Math.max(24, Math.min(160, Math.round(height * 0.045)))
