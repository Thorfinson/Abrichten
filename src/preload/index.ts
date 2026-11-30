import { contextBridge, ipcRenderer } from 'electron'
import type { ElectronAPI, MenuCommand } from '../shared/projectFile'
import { bundleApi } from './bundle'
import type { HostEvent } from '../shared/assistant/host'

export type { ElectronAPI } from '../shared/projectFile'

// The channels are those of src/main/index.ts; what each does: src/shared/projectFile.ts ElectronAPI
const api: ElectronAPI = {
  fileSave: (data, defaultName) => ipcRenderer.invoke('file:save', data, defaultName),
  fileOpen: () => ipcRenderer.invoke('file:open'),
  fileExport: (content, defaultName) => ipcRenderer.invoke('file:export', content, defaultName),
  restoreFile: () => ipcRenderer.invoke('file:restore'),
  startFile: () => ipcRenderer.invoke('file:start'),
  onStartFile: (handler) => {
    const listener = (): void => handler()
    ipcRenderer.on('file:start', listener)
    return () => { ipcRenderer.removeListener('file:start', listener) }
  },
  acceptFile: (token, baseline) => ipcRenderer.invoke('file:accept', token, baseline),
  withdrawFile: (token) => ipcRenderer.invoke('file:withdraw', token),
  keepFile: (token) => ipcRenderer.invoke('file:keep', token),
  detachFile: () => ipcRenderer.invoke('file:detach'),
  checkFile: () => ipcRenderer.invoke('file:check'),
  // what the window holds, for outside tools (src/main/appState.ts)
  reportState: (state) => ipcRenderer.invoke('app:state', state),
  // the design module's entries file beside the held project file (src/shared/designFile.ts DesignAPI)
  designRead: (projectTarget, knownHash) => ipcRenderer.invoke('design:read', projectTarget, knownHash),
  designWrite: (projectTarget, content, expectedHash) => ipcRenderer.invoke('design:write', projectTarget, content, expectedHash),
  // the project as one bundle, and the attachments beside the held project file (./bundle.ts)
  ...bundleApi,
  // the assistant: the main process holds the key and asks the provider (src/main/assistant.ts)
  assistantCall: (call) => ipcRenderer.invoke('assistant:call', call),
  onAssistantEvent: (handler) => {
    const listener = (_e: Electron.IpcRendererEvent, event: HostEvent): void => handler(event)
    ipcRenderer.on('assistant:event', listener)
    return () => { ipcRenderer.removeListener('assistant:event', listener) }
  },
  onFileNotice: (handler) => {
    const listener = (): void => handler()
    ipcRenderer.on('file:notice', listener)
    return () => { ipcRenderer.removeListener('file:notice', listener) }
  },
  onMenuCommand: (handler) => {
    const listener = (_e: Electron.IpcRendererEvent, command: MenuCommand): void => handler(command)
    ipcRenderer.on('menu:command', listener)
    return () => { ipcRenderer.removeListener('menu:command', listener) }
  }
}

contextBridge.exposeInMainWorld('electronAPI', api)
