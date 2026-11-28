import { useEffect } from 'react'
import { DesignPanel } from './DesignPanel'
import { startDesignSync } from './designSync'

/**
 * The design module in the window (specs 06 and 09): reads the entries file beside the held project file
 * (designSync.ts) and hosts the entries panel. The app mounts it once; without an entries file it shows nothing,
 * and nothing in the app's core depends on it.
 */
export function DesignModule() {
  useEffect(() => startDesignSync(), [])
  return <DesignPanel />
}
