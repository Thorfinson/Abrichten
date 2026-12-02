import type { Board, CustomHardwareItem, Joint, KeyDimension, Lang, Project, WordStamp } from '../../types/furniture'
import { listTexts, otherLang, textOwners, TEXT_LANGS, type TextHolder, type TextOwner, type TextRow, type TextState, type Texts } from '../../utils/texts'
import { listedIn, type ConfirmItem, type TextTarget } from '../../store/textActions'
import { projectWordOf } from '../../utils/byWord'
import { partLabelsIn, partTitle } from '../../utils/partLabel'
import { keyDimName } from '../../utils/keyDims'
import { entryTextRows, type EntryHolder } from '../../design/entryTexts'
import { textWordOf, type DesignFile } from '../../design/designModel'

/*
 * The Texts panel's list (spec 13 part P4, decision 0442): every text of the project file and of its entries file, each
 * with both languages, where it stands, its state, and whether a person can confirm it here. Pure: the panel
 * (components/panels/TextsPanel.tsx) reads it, a unit test holds it. The states are the one rule's (utils/texts, read
 * through store/textActions listedIn for both languages), the word that accepted a translation utils/byWord's.
 */

/** What the panel lists: texts not translated, older in one language, written by a door and not read, accepted on a
 *  person's word and not read in the window, or all */
export const PANEL_FILTERS = ['missing', 'older', 'unread', 'byWord', 'all'] as const
export type PanelFilter = (typeof PANEL_FILTERS)[number]

/** The kinds of object a text belongs to, in the order the panel offers them */
export const PANEL_KINDS = ['project', 'assembly', 'board', 'joint', 'step', 'roomElement', 'keyDimension', 'hardware', 'material', 'entry', 'bundle'] as const
export type PanelKind = (typeof PANEL_KINDS)[number]

/** One text of the panel */
export interface PanelRow {
  /** Unique in the list: file, kind, id, path */
  key: string
  file: 'project' | 'entries'
  kind: PanelKind
  id: string | null
  path: string
  /** The one rule's row: both languages, the state, the record of the translation */
  row: TextRow
  /** The object that holds it (for a name kept as two fields, the material or the hardware item) */
  owner: TextHolder & object
  /** What the object is called in the window's language: a part's label and name, an entry's id */
  label: string
  /** The language its translation is in (the other than its field's); null where none is stated */
  recordLang: Lang | null
  /** The word that accepted its translation, where it stands so (decision 0444) */
  word: WordStamp | null
  /** A person can say here that both languages say the same: a translation a door wrote and no person read, one side
   *  older, or one a word accepted that no person read in the window */
  confirmable: boolean
}

const OLDER: readonly TextState[] = ['translationOlder', 'originalOlder', 'bothChanged']

/** Whether a person can confirm a text (TextField's and DesignTranslations' rule, with the word's) */
export function confirmable(row: TextRow, word: WordStamp | null): boolean {
  return !!row.record && !row.pair && (!!row.record.unread || OLDER.includes(row.state) || !!word)
}

/** Whether a text belongs to a filter: in either language, by the one rule (listedIn); `byWord` by the word's stamp */
export function inFilter(r: PanelRow, f: PanelFilter): boolean {
  if (f === 'byWord') return !!r.word
  return TEXT_LANGS.some((l) => listedIn(r.row, l, f))
}

/** Every text of the project file, then of the entries file, in the files' order, labelled in the window's language */
export function panelRows(project: Project, design: DesignFile | null, tx: Texts): PanelRow[] {
  const tl = tx.textLanguage
  const labels = partLabelsIn(project.assemblies, tx)
  // every object that holds texts, as the one rule lists them (utils/texts textOwners), by kind and id
  const all = textOwners(project)
  const boards = new Map(all.filter((o) => o.kind === 'board').map((o) => [o.id, o.owner as Board]))
  const boardTitle = (id: string): string => {
    const b = boards.get(id)
    return b ? partTitle(labels.get(id), tx('board', b, 'name')) : id
  }
  /** What an object is called in the window's language: a part's label and name, a joint by its two parts */
  const labelOf = (kind: TextOwner, owner: TextHolder & object): string => {
    switch (kind) {
      case 'board': return boardTitle((owner as Board).id)
      case 'joint': return `${boardTitle((owner as Joint).boardA)} – ${boardTitle((owner as Joint).boardB)}`
      case 'step': return tx('step', owner, 'title')
      case 'keyDimension': return keyDimName({ dim: owner as KeyDimension }, tx.lang, tx)
      case 'hardware': return tx.pair(owner as CustomHardwareItem).text
      default: return tx(kind, owner, 'name')
    }
  }
  const owners = new Map<string, { owner: TextHolder & object; label: () => string }>()
  const put = (kind: TextOwner | 'material', id: string | null, owner: TextHolder & object, label: () => string): void => { owners.set(`${kind}:${id ?? ''}`, { owner, label }) }
  for (const o of all) put(o.kind, o.id, o.owner, () => labelOf(o.kind, o.owner))
  for (const m of project.customMaterials ?? []) put('material', m.id, m as TextHolder & object, () => tx.pair(m).text)

  const out: PanelRow[] = []
  for (const row of listTexts(project)) {
    const at = owners.get(`${row.kind}:${row.id ?? ''}`)
    if (!at) continue
    const recordLang = row.base ? otherLang(row.base) : null
    const word = recordLang && !row.pair ? projectWordOf(project.acceptedByWord, row.kind as TextOwner, row.id, at.owner, recordLang, row.path) : null
    out.push({
      key: `p:${row.kind}:${row.id ?? ''}:${row.pair ? 'pair:' : ''}${row.path}`, file: 'project', kind: row.kind as PanelKind, id: row.id, path: row.path,
      row, owner: at.owner, label: at.label(), recordLang, word, confirmable: confirmable(row, word)
    })
  }
  if (design) {
    const holders: EntryHolder[] = [...design.entries, ...(design.bundles ?? [])]
    for (const h of holders) {
      const kind = 'statement' in h ? 'entry' : 'bundle'
      for (const row of entryTextRows(h, tl)) {
        const recordLang = row.base ? otherLang(row.base) : null
        const word = recordLang ? textWordOf(h, recordLang, row.path) : null
        out.push({ key: `e:${kind}:${h.id}:${row.path}`, file: 'entries', kind, id: h.id, path: row.path, row, owner: h, label: h.id, recordLang, word, confirmable: confirmable(row, word) })
      }
    }
  }
  return out
}

/** The rows of a filter and a kind (null: every kind) */
export const filteredRows = (rows: readonly PanelRow[], f: PanelFilter, kind: PanelKind | null): PanelRow[] =>
  rows.filter((r) => (kind === null || r.kind === kind) && inFilter(r, f))

/** How many rows each filter holds, of a kind (null: every kind) */
export function filterCounts(rows: readonly PanelRow[], kind: PanelKind | null): Record<PanelFilter, number> {
  const out = Object.fromEntries(PANEL_FILTERS.map((f) => [f, 0])) as Record<PanelFilter, number>
  for (const r of rows) {
    if (kind !== null && r.kind !== kind) continue
    for (const f of PANEL_FILTERS) if (inFilter(r, f)) out[f]++
  }
  return out
}

/** The target of a project row's object, as the store's text actions name it */
export function rowTarget(r: PanelRow): TextTarget | null {
  if (r.file !== 'project' || r.kind === 'material' || r.row.pair) return null
  return r.kind === 'project' ? { project: true } : { [r.kind]: r.id } as unknown as TextTarget
}

/** The target of an entries row, as the design module's translation actions name it: an entry's id, or { bundle } */
export const entryTarget = (r: PanelRow): string | { bundle: string } => (r.kind === 'bundle' ? { bundle: r.id as string } : r.id as string)

/** What "confirm all shown" confirms (decision 0442): of the rows given, those a person can confirm and may change here
 *  (`writable`), the project's by object, the entries' by holder and language, and how many of each */
export interface ConfirmPlan {
  project: ConfirmItem[]
  entries: { target: string | { bundle: string }; lang: Lang; paths: string[] }[]
  counts: { project: number; entries: number; notHere: number }
}

export function confirmPlan(rows: readonly PanelRow[], writable: (r: PanelRow) => boolean): ConfirmPlan {
  const project = new Map<string, { target: TextTarget; paths: string[] }>()
  const entries = new Map<string, { target: string | { bundle: string }; lang: Lang; paths: string[] }>()
  const counts = { project: 0, entries: 0, notHere: 0 }
  for (const r of rows) {
    if (!r.confirmable) continue
    if (!writable(r)) { counts.notHere++; continue }
    if (r.file === 'project') {
      const target = rowTarget(r)
      if (!target) continue
      const k = `${r.kind}:${r.id ?? ''}`
      project.set(k, { target, paths: [...(project.get(k)?.paths ?? []), r.path] })
      counts.project++
    } else if (r.recordLang) {
      const k = `${r.kind}:${r.id}:${r.recordLang}`
      entries.set(k, { target: entryTarget(r), lang: r.recordLang, paths: [...(entries.get(k)?.paths ?? []), r.path] })
      counts.entries++
    }
  }
  return { project: [...project.values()], entries: [...entries.values()], counts }
}

// ── Words ────────────────────────────────────────────────────────────────────────

type T = (key: string, options?: Record<string, string | number>) => string

/** Where a room element keeps a value (utils/texts ROOM_VALUE_PLACES), as the panel names it */
const PLACE = /^(position\.(x|y|z)|width|height|depth|keepFree\.(depth|margin)|keepFreeZones\[(\d+)\]\.(depth|margin|sides\.([^.]+)))\.(source|reason|history\[(\d+)\]\.(source|reason))$/

/** The words of a field of the project file, by its pattern (i18n texts.panel.field), with the place in a list */
const FIELD_KEYS: Readonly<Record<string, string>> = {
  'project:name': 'name', 'project:roleFinishes.<role>.note': 'roleFinishNote', 'project:materialGrades.<id>.source': 'gradeSource',
  'assembly:name': 'name', 'assembly:shortName': 'shortName',
  'board:name': 'name', 'board:materialReason': 'materialReason', 'board:finish.note': 'finishNote', 'board:compensation.note': 'compensationNote',
  'board:installation.source': 'installationSource', 'board:installation.gaps[i].note': 'gapNote', 'board:installation.connections[i].name': 'connectionName',
  'board:installation.fixings[i].note': 'fixingNote', 'board:cutouts[id].purpose': 'cutoutPurpose', 'board:wallFixings[id].note': 'wallFixingNote',
  'board:weightBasis.source': 'weightSource',
  'joint:note': 'note', 'step:title': 'title', 'step:note': 'note',
  'roomElement:name': 'name', 'roomElement:note': 'note', 'roomElement:keepFreeZones[i].name': 'zoneName',
  'keyDimension:name': 'name', 'keyDimension:source': 'source',
  'hardware:accessories[i].name': 'accessoryName', 'hardware:basis.source': 'basisSource'
}

/** The words of one text's field: "Name", "Ausschnitt c1 · Zweck", "Breite · Verlauf 2 · Grund" */
export function fieldLabel(r: Pick<PanelRow, 'kind' | 'path' | 'row'>, t: T, entryLabel: (path: string) => string): string {
  if (r.kind === 'entry' || r.kind === 'bundle') return entryLabel(r.path)
  if (r.row.pair) return t('texts.panel.field.name')
  const n = (/\[(\d+)\]/.exec(r.path)?.[1])
  const id = /\[id:([^\]]+)\]/.exec(r.path)?.[1] ?? /^(?:roleFinishes|materialGrades)\.([^.]+)\./.exec(r.path)?.[1]
  const key = FIELD_KEYS[`${r.kind}:${r.row.pattern}`]
  if (key) return t(`texts.panel.field.${key}`, { n: n === undefined ? '' : +n + 1, id: id ?? '' })
  const m = r.kind === 'roomElement' ? PLACE.exec(r.path) : null
  if (!m) return r.path
  const [, , axis, keepFree, zone, zoneWhat, side, , history, historyWhat] = m
  const place = axis ? t(`texts.panel.place.${axis}`)
    : keepFree ? t(`texts.panel.place.keepFree_${keepFree}`)
      : zone !== undefined ? t(side ? 'texts.panel.place.zoneSide' : `texts.panel.place.zone_${zoneWhat}`, { n: +zone + 1, side: side ?? '' })
        : t(`texts.panel.place.${m[1]}`)
  const what = history !== undefined ? t(`texts.panel.place.history_${historyWhat}`, { n: +history + 1 }) : t(`texts.panel.place.${m[7]}`)
  return `${place} · ${what}`
}
