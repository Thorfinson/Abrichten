import { ATTENTION, type Finding, type FindingKind } from '../../utils/findings'

/*
 * Which findings concern the workshop (decision 0182): the kinds the manufacturing workspace's column lists and counts
 * per output. Pure, so a unit test can import it (tests/unit/workshop-findings.test.mjs).
 */

/** The kinds of findings the workshop acts on */
export const WORKSHOP_KINDS: readonly FindingKind[] = ['collision', 'drilling', 'machining', 'cutout', 'glue', 'keyDimension', 'installation', 'release', 'crossCheck']

/** Of the findings of every check, those the workshop acts on and has to look at, in the order the list gives them (worst first) */
export function workshopFindings(findings: readonly Finding[] | undefined): Finding[] {
  return (findings ?? []).filter((f) => WORKSHOP_KINDS.includes(f.kind) && ATTENTION.includes(f.severity))
}
