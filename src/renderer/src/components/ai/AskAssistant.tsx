import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { askAssistant, canAskAssistant } from '../../assistant/ask'
import { useTexts } from '../../hooks/useTexts'
import type { Finding } from '../../utils/findings'
import { partRefs } from '../../utils/partRef'

/*
 * "Ask the assistant" (spec 11 part 6, decision 0361): the entry point that needs no typing, at a finding and at a
 * part. One click opens the assistant's conversation and sends, as the person's message, the request to explain that
 * finding — why the check says so, with its numbers and parts, and what would clear it — or what the checks say about
 * that part. The message names the finding by its key and the part by its id, which is what the assistant's tool
 * explain_finding takes; the conversation shows the message like one that was typed.
 *
 * Mounted with one line wherever a finding's actions or a part's menu are: give it `finding` or `partId`. `menuItem`
 * makes it an item of a menu (role and focus as the menu's other items); `className` is the look of its neighbours.
 * Outside the design workspace the conversation is not shown, so the button is there and says why it cannot be used.
 */
export function AskAssistant({ finding, partId, className = '', menuItem = false, onAsked }: {
  /** The finding to explain: its key, and its sentence as the list shows it */
  finding?: Pick<Finding, 'key' | 'text'>
  /** Or the part to ask about, by id */
  partId?: string
  className?: string
  /** An item of a menu: role "menuitem", reached by the menu's arrow keys */
  menuItem?: boolean
  /** After the request is handed over (a menu closes) */
  onAsked?: () => void
}) {
  const { t } = useTranslation()
  const tx = useTexts()
  const can = useUIStore((s) => canAskAssistant(s.workspace))
  const ask = (): void => {
    if (finding) {
      askAssistant(t('ai.ask.finding', { text: finding.text.replace(/\s+/g, ' ').trim(), key: finding.key }))
    } else if (partId) {
      // the part as the window names it: label and name in the window's language, with its tag where it has one
      const project = useProjectStore.getState().project
      askAssistant(t('ai.ask.part', { part: partRefs(project.assemblies, tx).get(partId)?.title ?? partId, id: partId }))
    }
    onAsked?.()
  }
  return (
    <button type="button" role={menuItem ? 'menuitem' : undefined} tabIndex={menuItem ? -1 : undefined} disabled={!can || (!finding && !partId)}
      onClick={ask} title={can ? t('ai.ask.title') : t('ai.ask.designOnly')} data-testid="ask-assistant" className={`${className} disabled:opacity-40`}>
      <span>{t('ai.ask.label')}</span>
    </button>
  )
}
