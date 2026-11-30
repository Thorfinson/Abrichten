import { ipcRenderer } from 'electron'
import type { BundleAPI } from '../shared/bundle'

// The bundle and the attachments beside the held project file: the channels of src/main/bundleIpc.ts; what each does:
// src/shared/bundle.ts BundleAPI
export const bundleApi: Required<BundleAPI> = {
  attachmentList: (projectTarget) => ipcRenderer.invoke('attachment:list', projectTarget),
  attachmentAdd: (projectTarget, name, bytes) => ipcRenderer.invoke('attachment:add', projectTarget, name, bytes),
  attachmentRead: (projectTarget, file) => ipcRenderer.invoke('attachment:read', projectTarget, file),
  attachmentOpen: (projectTarget, file) => ipcRenderer.invoke('attachment:open', projectTarget, file),
  attachmentRemove: (projectTarget, file) => ipcRenderer.invoke('attachment:remove', projectTarget, file),
  bundleSave: (projectTarget, documents) => ipcRenderer.invoke('bundle:save', projectTarget, documents),
  documentSave: (projectTarget, name, text) => ipcRenderer.invoke('document:save', projectTarget, name, text)
}
