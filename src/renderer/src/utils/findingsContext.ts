import type { Finding, T } from './findings'
import { needsAttention, type StatedList } from './findingStates'

/**
 * The list of findings as the AI assistant gets it (decision 0236): the one list the window shows (utils/findings),
 * with where the person stands with each finding (utils/findingStates), as text for the system prompt. It adds nothing
 * of its own and runs no check: every sentence is the check's, a finding the person accepted is named as accepted with
 * its entry and reason and never among the open ones, and a check that was not worked out is said, never read as
 * "nothing found".
 *
 * Two things keep it short, and both are said in the text: a finding another section of the context says already (the
 * caller's rule, `said`: the statics notes of services/chat) is not repeated but counted; and the findings' lines may
 * take a stated number of characters — what does not fit is counted, by open and accepted, never cut silently.
 */

/** How much the findings' lines may take, in characters; said in the text */
export const FINDINGS_CONTEXT_BUDGET = 6000

export interface FindingsContextOptions {
  /** A finding another section of the same context says already: counted here, not repeated — unless it is accepted,
   *  because that section does not say so */
  said?: (f: Finding) => boolean
  /** The budget of the findings' lines, in characters; missing: FINDINGS_CONTEXT_BUDGET */
  budget?: number
}

const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim()

/** The findings as text for the assistant. `list`: the window's list, with its states; null while no check is worked out */
export function findingsContextText(list: StatedList | null, t: T, o: FindingsContextOptions = {}): string {
  const budget = o.budget ?? FINDINGS_CONTEXT_BUDGET
  const lines = [t('findings.ai.head', { budget })]
  // nothing worked out yet is not "nothing found"
  if (!list) return [...lines, t('findings.ai.notWorkedOut')].join('\n')
  const said = o.said ?? (() => false)
  const asking = list.findings.filter(needsAttention)
  const open = asking.filter((f) => !said(f))
  const elsewhere = asking.length - open.length
  const accepted = list.findings.filter((f) => f.state === 'accepted' && f.acceptance)
  const info = list.findings.filter((f) => f.severity === 'info' && f.state !== 'accepted').length

  // severity and check, and beside them what the list says beside them: the step, "unsure", "seen"
  const tag = (f: Finding): string => [
    t(`findings.severity.${f.severity}`), t(`findings.kind.${f.kind}`),
    ...(f.step !== undefined ? [t('findings.step', { n: f.step + 1 })] : []),
    ...(f.certainty === 'unsure' ? [t('findings.certainty.unsure')] : []),
    ...(f.state === 'seen' ? [t('findings.state.seen')] : [])
  ].join(' · ')
  // the lines in the list's order (worst first) while they fit; one that does not fit is passed over and counted
  let used = 0
  const cut = { open: 0, accepted: 0 }
  const take = (group: keyof typeof cut, line: string): string[] => {
    if (used + line.length + 1 > budget) { cut[group]++; return [] }
    used += line.length + 1
    return [line]
  }
  const openLines = open.flatMap((f) => take('open', `- [${tag(f)}] ${oneLine(f.text)}${f.changed ? ` (${t('findings.accept.changed', { entry: f.changed.entryId })})` : ''}`))
  const acceptedLines = accepted.flatMap((f) => take('accepted', `- [${tag(f)}] ${oneLine(f.text)} – ${t('findings.accept.by', { entry: f.acceptance!.entryId })}: ${oneLine(f.acceptance!.reason)}`))

  lines.push(open.length ? t('findings.ai.open', { count: open.length }) : t('findings.ai.openNone'))
  lines.push(...openLines)
  if (accepted.length) lines.push(t('findings.ai.accepted', { count: accepted.length }), ...acceptedLines)
  if (cut.open || cut.accepted) lines.push(t('findings.ai.cut', { open: cut.open, accepted: cut.accepted }))
  if (elsewhere) lines.push(t('findings.ai.said', { count: elsewhere }))
  if (info) lines.push(t('findings.ai.info', { count: info }))
  if (list.pending.length) lines.push(t('findings.pending', { kinds: list.pending.map((k) => t(`findings.kind.${k}`)).join(', ') }))
  if (list.absent.length) lines.push(t('findings.absent', { kinds: list.absent.map((k) => t(`findings.kind.${k}`)).join(', ') }))
  if (list.waiting.length) lines.push(t('findings.accept.waiting', { count: list.waiting.length }))
  lines.push(t('findings.limits'))
  return lines.join('\n')
}
