import i18n from '../i18n'
import { bytesText } from '../utils/bytesText'
import { bundleRefusalOf, type BundleOpened } from '../../../shared/bundle'

/*
 * The bundle in the window's words (decision 0354): why one is not read or not written, and what opening one has to
 * say. The codes are those of src/shared/bundle.ts BundleRefusal; the words are in the i18n files (bundle.*).
 */

/** Why a bundle was refused, in a sentence; null when the error is no refusal of a bundle */
export function bundleRefusalText(err: unknown): string | null {
  const refused = bundleRefusalOf(err)
  if (!refused) return null
  // a size is said as a person reads one
  const detail = refused.code === 'tooLarge' ? bytesText(Number(refused.detail) || 0, i18n.language) : refused.detail
  return i18n.t(`bundle.refused.${refused.code}`, { detail })
}

/**
 * What a person learns when a bundle was opened: where it was unpacked (the desktop app), what the zip held besides a
 * project (named, not read), and that generated documents were not kept (the web page). Empty: nothing to say.
 */
export function bundleOpenedText(opened: BundleOpened): string {
  const names = (list: string[]): string => (list.length > 5 ? `${list.slice(0, 5).join(', ')} … (${list.length})` : list.join(', '))
  return [
    opened.folder ? i18n.t('bundle.opened.unpacked', { folder: opened.folder }) : '',
    opened.leftOut.length ? i18n.t('bundle.opened.leftOut', { names: names(opened.leftOut) }) : '',
    opened.documentsNotKept ? i18n.t('bundle.opened.documentsNotKept', { count: opened.documentsNotKept }) : ''
  ].filter(Boolean).join(' ')
}
