import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { STATE_CLASSES } from '../../utils/stateColors'
import { lineWarns, type LineState, type StepLine } from '../../utils/assemblyInstructions'
import { PartRefs } from '../ui/PartRef'

/*
 * How the step panel shows a line of a step (utils/assemblyInstructions StepLine; decisions 0322, 0323): a marker in
 * its state's colour, its lead in that colour, and its sentence in the body colour with its parts as chips
 * (components/ui/PartRef). A state colours the marker and a few words of lead, never a sentence: there is no amber, red
 * or violet paragraph in the panel. Everything in the panel that says a state goes through here (StateDot, leadClass),
 * and tests/unit/step-panel-colours.test.mjs keeps it so.
 */

/** A state's marker: a dot in its colour, with the state's word for a screen reader */
export function StateDot({ state, className = '' }: { state: LineState; className?: string }) {
  const { t } = useTranslation()
  return (
    <span className={`inline-block w-1.5 h-1.5 shrink-0 rounded-full ${STATE_CLASSES[state].dot} ${className}`} role="img"
      aria-label={t(`findings.severity.${state}`)} title={t(`findings.severity.${state}`)} data-state-dot={state} />
  )
}

/** A mark of a character or two in a state's colour, with its meaning as tooltip and name: a row's "cut after a
 *  survey", a step's "!" — a marker, never words */
export function StateMark({ state, title, mark, children }: { state: LineState; title: string; mark?: string; children: string }) {
  return (
    <span className={`shrink-0 font-mono text-meta leading-4 px-1 rounded ${STATE_CLASSES[state].bg} ${STATE_CLASSES[state].soft}`}
      title={title} aria-label={title} role="img" data-mark={mark} data-state={state}>{children}</span>
  )
}

/** The class of a lead: a few words in the state's colour, or in the text's own where the line has no state */
export const leadClass = (state?: LineState): string => `font-medium ${state ? STATE_CLASSES[state].soft : 'text-chrome-text'}`

/** A line's lead and sentence, its parts as chips; a long list of parts that is information shows as its count until
 *  it is unfolded (StepLine.fold) */
export function LineBody({ line }: { line: StepLine }) {
  return (
    <>
      {line.lead && <><span className={leadClass(line.state)} data-lead>{line.lead}{line.body.length ? ':' : ''}</span>{line.body.length ? ' ' : ''}</>}
      {line.body.map((s, i) => (typeof s === 'string' ? <span key={i}>{s}</span> : <PartRefs key={i} ids={s.parts} count={line.fold} />))}
    </>
  )
}

/** One line: its marker (or the box to tick), then its lead and sentence */
export function StepLineView({ line, box = false, testId = 'step-line' }: { line: StepLine; box?: boolean; testId?: string }) {
  return (
    <li className="flex items-baseline gap-1.5 text-meta text-chrome-secondary" data-testid={testId} data-kind={line.kind} data-state={line.state} data-warn={lineWarns(line) || undefined}>
      <span className="w-2.5 shrink-0 text-center leading-4">
        {box ? <span aria-hidden="true">☐</span> : line.state ? <StateDot state={line.state} className="align-middle" /> : null}
      </span>
      <span className="min-w-0 flex-1 break-words">
        {box && line.state && <StateDot state={line.state} className="align-middle mr-1" />}
        <LineBody line={line} />
      </span>
    </li>
  )
}

/** Lines as a list; `box`: lines to tick off; `lineTestId`: the test id of each line */
export function StepLineList({ lines, box = false, testId, lineTestId, className = '' }: { lines: readonly StepLine[]; box?: boolean; testId?: string; lineTestId?: string; className?: string }) {
  if (!lines.length) return null
  return <ul className={`space-y-1 ${className}`} data-testid={testId}>{lines.map((l, i) => <StepLineView key={i} line={l} box={box} testId={lineTestId} />)}</ul>
}

/**
 * A heading of the step panel with what its check covers and what it does not, behind one disclosure, closed as it
 * starts: "What is checked" stands at the right end of the heading's row and opens the sentence under the heading —
 * said once where the check's lines stand, not as a paragraph under every section of every step. What is not checked
 * stays in the window, one click away (never a false OK). `top`: the class that sets the disclosure on the heading's
 * line where the heading has room above it.
 */
export function HeadWithMethod({ children, method, top = '-top-px', testId = 'assembly-method' }: { children: ReactNode; method?: string | false; top?: string; testId?: string }) {
  const { t } = useTranslation()
  return (
    <div className="relative">
      {children}
      {method && (
        <details className="group text-meta" data-testid={testId}>
          <summary className={`absolute right-0 ${top} list-none cursor-pointer whitespace-nowrap text-chrome-hint hover:text-chrome-text`}>
            {t('montage.method')} <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-90">›</span>
          </summary>
          <p className="mt-1 text-chrome-muted">{method}</p>
        </details>
      )}
    </div>
  )
}
