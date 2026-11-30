import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type FocusEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import type { Finding, Severity } from '../../utils/findings'
import type { FindingNode, SeverityCounts } from '../../utils/findingGroups'
import { partRefs, shortPartName } from '../../utils/partRef'
import { treeStep } from '../../utils/treeKeys'
import { PartRef } from '../ui/PartRef'
import { SeverityCountsView } from './FindingMarks'
import { FindingRow, ROW_INSET } from './FindingRow'
import { showFindingPart } from './findingJump'

/*
 * Findings as a tree (decision 0334): groups with their counts — the checks in the list of findings, the outputs in the
 * manufacturing workspace's column —, under a group the parts that have several findings of it, and the findings. A
 * group and a part are folded until they are opened, and only what is unfolded is in the page: a list of 690 findings
 * that shows 15 rows builds 15.
 *
 * The keyboard has it as the parts tree and the step list have theirs (utils/treeKeys, decision 0297): one tab stop,
 * ↑ ↓ Home End move, → ← unfold and fold or move in and out, Enter opens the view of a finding's check, Space does
 * what a click on the row does. Moving onto a finding shows its part in the model, as a click does.
 */

/** A group of the tree: a check, or an output of the workshop */
export interface TreeGroup {
  /** Its id among the groups of the tree */
  id: string
  label: string
  findings: readonly Finding[]
  counts: SeverityCounts
  worst: Severity | null
  /** Still being worked out: said in its row beside what is there, never a count of 0 */
  pending: boolean
  children: readonly FindingNode[]
}

/** What the tree lets its owner do from outside its rows */
export interface FindingTreeHandle {
  /** Goes to the next (1) or the previous (-1) finding in the tree's order, unfolding what holds it */
  step: (dir: 1 | -1) => void
}

type Row =
  | { id: string; type: 'group'; level: number; group: TreeGroup; open: boolean }
  | { id: string; type: 'part'; level: number; node: Extract<FindingNode, { type: 'part' }>; open: boolean }
  | { id: string; type: 'finding'; level: number; finding: Finding }

export interface FindingTreeProps {
  /** What the tree is, for a screen reader */
  label: string
  groups?: readonly TreeGroup[]
  /** Findings (and parts with several) that stand in no group, after the groups */
  nodes?: readonly FindingNode[]
  /** Whether a group is unfolded while nobody folded or unfolded it */
  groupOpen?: (group: TreeGroup, index: number) => boolean
  /** Whether a part with several findings is unfolded while nobody folded or unfolded it */
  partsOpen?: boolean
  /** The keys of every finding the list holds now (the window's seen marks drop the others) */
  present: () => string[]
  testId: string
  groupTestId: string
  findingTestId: string
  className?: string
  /** Esc with a row focused (the list of findings closes) */
  onEscape?: () => void
}

const HEAD = 'flex items-center gap-1.5 min-h-6 pr-3 text-meta cursor-pointer outline-none hover:bg-chrome-surface/60 focus:bg-chrome-surface focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-action'

/** What Esc does for a tree, by its element (the keys are taken on the window, see onTreeKey) */
const escapes = new WeakMap<Element, () => void>()

/**
 * The keys of a tree of findings. Taken where the window's keys start, as the step list takes its own (components/
 * panels/AssemblyWorkspace): the assembly workspace's stepping keys and the global shortcuts listen on the window, and
 * would step through the plan or nudge the selected part with the arrows the list walks with. It takes a key only
 * while a row of a tree of findings has the focus, or a button inside one (then the arrows only: Enter and Space stay
 * the button's); a field in a row keeps every key.
 */
function onTreeKey(e: KeyboardEvent): void {
  if (e.altKey || e.ctrlKey || e.metaKey || !(e.target instanceof HTMLElement)) return
  const row = e.target.closest<HTMLElement>('[role="treeitem"]')
  const tree = row?.closest<HTMLElement>('[data-finding-tree]')
  if (!row || !tree) return
  const inner = e.target !== row
  if (inner && (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.key === 'Enter' || e.key === ' ')) return
  if (e.key === 'Escape') {
    const close = escapes.get(tree)
    if (!close) return
    e.preventDefault()
    e.stopImmediatePropagation()
    close()
    return
  }
  const rows = [...tree.querySelectorAll<HTMLElement>('[role="treeitem"]')]
  const expanded = (r: HTMLElement): boolean | undefined => (r.hasAttribute('aria-expanded') ? r.getAttribute('aria-expanded') === 'true' : undefined)
  const at = rows.indexOf(row)
  const step = treeStep(rows.map((r) => ({ level: +(r.getAttribute('aria-level') ?? '1') || 1, expanded: expanded(r) })), at, e.key)
  if (!step) return
  e.preventDefault()
  e.stopImmediatePropagation()
  const main = (r: HTMLElement): HTMLElement => r.querySelector<HTMLElement>('[data-row-main]') ?? r
  const to = step.focus !== undefined && step.focus !== at ? rows[step.focus] : undefined
  if (to) {
    to.focus()
    // moving onto a finding shows its part, as a click on it does
    if (to.dataset.rowType === 'finding') main(to).click()
  }
  if (step.toggle) main(row).click()
  if (step.choose) {
    // Enter on a finding opens the view of its check; Space, and both on a group, do what a click does
    const open = e.key === 'Enter' ? row.querySelector<HTMLElement>('[data-row-open]') : null
    ;(open ?? main(row)).click()
  }
}
if (typeof window !== 'undefined') window.addEventListener('keydown', onTreeKey, true)

export const FindingTree = forwardRef<FindingTreeHandle, FindingTreeProps>(function FindingTree(
  { label, groups = [], nodes = [], groupOpen, partsOpen = false, present, testId, groupTestId, findingTestId, className = '', onEscape }, ref
) {
  const { t } = useTranslation()
  const assemblies = useProjectStore((s) => s.project.assemblies)
  // what a person folded or unfolded, by row; a row not in here starts as `groupOpen` and `partsOpen` say
  const [opened, setOpened] = useState<Record<string, boolean>>({})
  // the finding the list is on: the one last clicked or walked onto, whose part the model shows
  const [picked, setPicked] = useState<string | null>(null)
  const treeRef = useRef<HTMLUListElement>(null)
  // the row that had the focus last: the tree's one tab stop
  const focused = useRef<string | null>(null)
  // a row to give the focus once it is in the page (a step to a finding inside a folded group)
  const wanted = useRef<string | null>(null)

  const rows = useMemo(() => {
    const out: Row[] = []
    const under = (owner: string, list: readonly FindingNode[], level: number): void => {
      for (const c of list) {
        if (c.type === 'finding') { out.push({ id: `f:${owner}:${c.finding.key}`, type: 'finding', level, finding: c.finding }); continue }
        const id = `p:${owner}:${c.partId}`
        const open = opened[id] ?? partsOpen
        out.push({ id, type: 'part', level, node: c, open })
        if (open) for (const f of c.findings) out.push({ id: `f:${owner}:${f.key}`, type: 'finding', level: level + 1, finding: f })
      }
    }
    groups.forEach((g, i) => {
      const id = `g:${g.id}`
      const open = g.children.length > 0 && (opened[id] ?? groupOpen?.(g, i) ?? false)
      out.push({ id, type: 'group', level: 1, group: g, open })
      if (open) under(g.id, g.children, 2)
    })
    under('', nodes, 1)
    return out
  }, [groups, nodes, opened, groupOpen, partsOpen])

  // one tab stop: the row the list is on, else the first; a button inside a row's line is reached with the pointer,
  // and by the row's own keys
  useLayoutEffect(() => {
    const tree = treeRef.current
    if (!tree) return
    const els = [...tree.querySelectorAll<HTMLElement>('[role="treeitem"]')]
    const stop = els.find((r) => r.dataset.rowId === focused.current) ?? els[0]
    for (const r of els) r.tabIndex = r === stop ? 0 : -1
    for (const b of tree.querySelectorAll<HTMLElement>('[data-row-main] button')) b.tabIndex = -1
    if (wanted.current) {
      const to = els.find((r) => r.dataset.rowId === wanted.current)
      wanted.current = null
      if (to) { to.focus({ preventScroll: true }); to.scrollIntoView({ block: 'nearest' }) }
    }
  })
  useEffect(() => {
    const tree = treeRef.current
    if (!tree || !onEscape) return
    escapes.set(tree, onEscape)
    return () => { escapes.delete(tree) }
  }, [onEscape])

  const onFocus = (e: FocusEvent): void => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[role="treeitem"]')
    if (!row || !treeRef.current?.contains(row)) return
    focused.current = row.dataset.rowId ?? null
    for (const r of treeRef.current.querySelectorAll<HTMLElement>('[role="treeitem"]')) r.tabIndex = r === row ? 0 : -1
  }
  const toggle = (row: Extract<Row, { type: 'group' | 'part' }>): void => {
    if (row.type === 'group' && row.group.children.length === 0) return
    setOpened((o) => ({ ...o, [row.id]: !row.open }))
  }
  const pick = (row: Extract<Row, { type: 'finding' }>): void => {
    setPicked(row.id)
    showFindingPart(row.finding)
  }

  useImperativeHandle(ref, () => ({
    step: (dir) => {
      // every finding in the tree's order, with the rows that must be open to show it
      const all: { id: string; finding: Finding; open: string[] }[] = []
      const under = (owner: string, list: readonly FindingNode[], open: string[]): void => {
        for (const c of list) {
          if (c.type === 'finding') all.push({ id: `f:${owner}:${c.finding.key}`, finding: c.finding, open })
          else for (const f of c.findings) all.push({ id: `f:${owner}:${f.key}`, finding: f, open: [...open, `p:${owner}:${c.partId}`] })
        }
      }
      for (const g of groups) under(g.id, g.children, [`g:${g.id}`])
      under('', nodes, [])
      if (!all.length) return
      const at = all.findIndex((x) => x.id === picked)
      const to = all[at < 0 ? (dir > 0 ? 0 : all.length - 1) : Math.max(0, Math.min(all.length - 1, at + dir))]
      setOpened((o) => ({ ...o, ...Object.fromEntries(to.open.map((id) => [id, true])) }))
      setPicked(to.id)
      wanted.current = to.id
      showFindingPart(to.finding)
    }
  }), [groups, nodes, picked])

  const refs = partRefs(assemblies)
  const fold = (open: boolean) => <span aria-hidden="true" className="w-2.5 shrink-0 text-center text-chrome-muted">{open ? '▾' : '▸'}</span>

  return (
    <ul role="tree" aria-label={label} ref={treeRef} data-finding-tree="" data-testid={testId} className={className} onFocus={onFocus}>
      {rows.map((row) => {
        if (row.type === 'finding') {
          return <FindingRow key={row.id} finding={row.finding} rowId={row.id} level={row.level} current={row.id === picked} testId={findingTestId} present={present} onPick={() => pick(row)} />
        }
        if (row.type === 'part') {
          const info = refs.get(row.node.partId)
          return (
            <li key={row.id} role="treeitem" aria-level={row.level} aria-expanded={row.open} data-row-id={row.id} data-row-type="part"
              data-testid="findings-part" data-part={row.node.partId} data-count={row.node.findings.length}
              className={`${HEAD} ${ROW_INSET[row.level] ?? 'pl-9'}`}
              onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) toggle(row) }}>
              {fold(row.open)}
              <span data-row-main className="flex min-w-0 flex-1 items-center gap-1.5">
                <PartRef id={row.node.partId} />
                {info && <span className="min-w-0 truncate text-chrome-muted" title={info.name}>{shortPartName(info.name)}</span>}
              </span>
              <SeverityCountsView counts={row.node.counts} />
            </li>
          )
        }
        const g = row.group
        const foldable = g.children.length > 0
        return (
          <li key={row.id} role="treeitem" aria-level={row.level} aria-expanded={foldable ? row.open : undefined} data-row-id={row.id} data-row-type="group"
            data-testid={groupTestId} data-group={g.id} data-count={g.findings.length} data-worst={g.worst ?? undefined} data-pending={g.pending || undefined}
            className={`${HEAD} ${ROW_INSET[row.level]}`} onClick={() => toggle(row)}>
            {foldable ? fold(row.open) : <span aria-hidden="true" className="w-2.5 shrink-0" />}
            <span className="min-w-0 flex-1 truncate font-medium text-chrome-text">{g.label}</span>
            {/* a check not worked out yet says so, beside what is there of it: never a 0 */}
            {g.pending && <span className="shrink-0 text-chrome-muted" data-testid="findings-pending">{t('findings.group.pending')}</span>}
            <SeverityCountsView counts={g.counts} />
          </li>
        )
      })}
    </ul>
  )
})
