/*
 * What the assistant is told before the conversation (spec 11, parts 2 and 10): the one place the conversation loop
 * takes it from. `stable` is the same for every request while the language and the materials stay; `changing`
 * follows the project. A provider that prices an unchanged start lower reuses the first.
 *
 * Today `changing` is the whole project as text, as before spec 11: the parts with their statics
 * (services/chat.ts), the list of findings the window shows (decision 0236) and the decisions in force with the
 * entries around the selection (decision 0193). Spec 11 part 2 replaces the whole project by an outline, with tools
 * for the rest: that change is made here and in services/chat.ts, and nowhere else. The two budgets of the decisions
 * and the findings stay as they are.
 */
import type { Project } from '../types/furniture'
import type { OutsideLoad } from '../utils/stability'
import { assistantRules, projectStateContext } from '../services/chat'

export interface ContextInput {
  project: Project
  language: 'de' | 'en'
  /** The payload per shelf and the outside load of the statics, as the window has them */
  payloadKg: number
  outsideLoad?: OutsideLoad
  /** The list of findings as the window shows it, as text (components/findings/useFindingsContext) */
  findings: string
  /** The decisions in force and the entries around the selection, as text (design/designAi.ts; '' without entries) */
  entries: string
}

export function assistantContext(input: ContextInput): { stable: string; changing: string } {
  const { project, language } = input
  return {
    stable: assistantRules(project, language),
    changing: projectStateContext(project, language, input.payloadKg, input.outsideLoad) +
      `\n${input.findings}\n` +
      input.entries
  }
}
