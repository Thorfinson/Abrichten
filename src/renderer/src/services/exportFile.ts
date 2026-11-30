import i18n from '../i18n'
import { useUIStore } from '../store/useUIStore'
import { ipcErrorReason, isExportOverProject, refusalOf, safeFileName } from '../utils/changedFile'

/**
 * Hand an export (CSV, DXF, SVG as text; a picture as bytes) to the native save dialog in Electron, or to the browser as a download.
 * Every export goes through here, so a refused or failed write is said in the status bar instead of
 * vanishing as an unhandled error, in a window of its own. The suggested name comes from the
 * project name and is made safe for a file name first. True when the file was written or downloaded.
 * `content`: text, or the bytes of a file that is none (an attachment handed back as the file it is).
 */
export async function exportFile(content: string | Uint8Array, fileName: string, type: string): Promise<boolean> {
  const name = safeFileName(fileName)
  try {
    if (window.electronAPI?.fileExport) return (await window.electronAPI.fileExport(content, name)) !== null
    const url = URL.createObjectURL(new Blob([content as BlobPart], { type }))
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
    return true
  } catch (err) {
    console.error('Export failed:', err)
    const refused = refusalOf(err)
    const message = refused
      ? [i18n.t(refused.key, { name: refused.name, folder: refused.folder }),
          refused.leftBehind ? i18n.t('func.tempLeftBehind', { name: refused.leftBehind }) : ''].filter(Boolean).join(' ')
      : isExportOverProject(err)
        ? i18n.t('func.exportOverProject')
        : i18n.t('func.exportFailed', { reason: ipcErrorReason(err) })
    // exports start from an open dialog, which covers the status bar:
    // the failure is said in its own window, and stays in the status bar for after
    window.alert(message)
    useUIStore.getState().setExportStatus(message)
    return false
  }
}
