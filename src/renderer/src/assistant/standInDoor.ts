/*
 * The tests' door to the stand-in provider (src/shared/assistant/standIn.ts), like __projectStore and __uiStore: a
 * test hands over a script of answers, and the assistant then talks to the stand-in, through the same transport and
 * the same host as with a real provider. No request leaves the machine. The stand-in is never listed in the
 * settings; only this door chooses it.
 *
 *   await window.__assistantStandIn([{ text: 'Verstanden' }])            // the answers to come, in order
 *   await window.__assistantStandIn(script, { model: 'stand-in/no-price' })
 *   await window.__assistantStandInLog()                                  // every request the stand-in got
 */
import type { TurnRequest } from '../../../shared/assistant/seam'
import type { StandInStep } from '../../../shared/assistant/standIn'
import { assistantTransport } from './transport'
import { useAppSettings } from './assistantSettings'
import { forgetModels } from './models'

declare global {
  interface Window {
    __assistantStandIn?: (script: StandInStep[], options?: { model?: string }) => Promise<void>
    __assistantStandInLog?: () => Promise<TurnRequest[]>
    __assistantSettings?: unknown
  }
}

export function openStandInDoor(refresh: () => Promise<unknown>): void {
  if (typeof window === 'undefined') return
  window.__assistantStandIn = async (script, options = {}) => {
    await assistantTransport().standIn(script)
    const settings = useAppSettings.getState()
    settings.setAssistant({ provider: 'stand-in' })
    settings.setModel('stand-in', options.model ?? 'stand-in/tools')
    forgetModels('stand-in')
    await refresh()
  }
  window.__assistantStandInLog = () => assistantTransport().standInLog()
  window.__assistantSettings = useAppSettings
}
