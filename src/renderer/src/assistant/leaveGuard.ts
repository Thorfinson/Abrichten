import { useEffect } from 'react'
import { useUIStore } from '../store/useUIStore'
import { IS_WEB_PAGE } from '../services/webPage'
import { useEntriesHeld } from './entries'
import { outcomeCount, unsavedOutcomes, useConversationOutcomes } from './outcomes'
import { useProposals } from './proposals'

/**
 * On the web page a conversation ends with the tab (spec 11 part 8, decision 0362): while the assistant's outcomes
 * are not saved — a proposal that waits, a source no entry names (./outcomes.ts) — the browser asks before the tab is
 * left, and when the person stays, the conversation opens and names them. The desktop app keeps the conversation
 * between starts, and its close question is the project's own. Called by what the web page always shows
 * (components/web/WebPageNotice).
 */
export function useLeaveGuard(): void {
  const pending = useProposals((s) => s.pending)
  const sources = useConversationOutcomes((s) => s.sources)
  const entries = useEntriesHeld()
  const unsaved = outcomeCount(unsavedOutcomes(sources, pending, entries))
  useEffect(() => {
    if (!IS_WEB_PAGE || unsaved === 0) return
    const guard = (e: BeforeUnloadEvent): void => {
      e.preventDefault()
      e.returnValue = true   // legacy browsers need a value as well
      // runs only when the person stays: the page is gone otherwise
      setTimeout(() => {
        useConversationOutcomes.getState().setEnding('leave')
        useUIStore.getState().setShowChatPanel(true)
      }, 0)
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [unsaved])
}
