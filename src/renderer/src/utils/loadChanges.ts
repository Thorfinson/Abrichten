import { FIELD_KINDS, KNOWN_FIELDS, MAP_KINDS, type FileObjectKind } from './validateProject'
import { FORMAT_VERSION, formatState } from '../../../shared/projectFile'
import { endCutShape } from './endCuts'
import { keptTexts } from './texts'
import type { Project } from '../types/furniture'
import wordsDe from '../i18n/de.json' with { type: 'json' }
import wordsEn from '../i18n/en.json' with { type: 'json' }

/**
 * What loading changed in a project file, found by comparing the file as read with the validated project
 * (utils/validateProject). Without it the validator dropped a placed load,
 * a joint, a fastener or a parameter, trimmed names, and nobody was told; the cleaned state then counted as
 * saved. One generic comparison instead of a note in every branch: a new rule in the validator is reported
 * without anyone remembering to. Fields the validator only adds (defaults, part numbers) change nothing
 * that was in the file and are not reported; nor is a value that is null in the file (it counts as absent).
 * A field this version does not know (utils/validateProject KNOWN_FIELDS) is kept as it is and listed as
 * 'unknown': it changes nothing, so on its own it does not make the project unsaved (isLoadChange).
 * The same holds for what an earlier version wrote and this one keeps but no longer applies ('retired'): the notes on
 * findings (Project.findingNotes, decision 0234).
 */
export interface LoadChange {
  /** added: only for a part without an id (it gets one, which the file should keep: joints, steps and
   *  scripts name parts by it); every other value the check only adds is not reported.
   *  format: the file is of a newer or an unreadable format (decision 0170): read only, nothing changed
   *  retired: the file holds what an earlier version wrote and this one no longer applies; kept as it is, nothing
   *  changed (`before`: what it holds, in numbers) */
  kind: 'removed' | 'changed' | 'duplicate' | 'added' | 'unknown' | 'format' | 'retired'
  /** The part, assembly or "Projekt" the change belongs to, by its name in the file */
  where: string
  /** Path of the field inside it, e.g. "loads[0]" or "cutouts[1].depth" */
  field: string
  before: unknown
  after?: unknown
  /** A size that follows its formula: the formula, so the line can say why the size changed */
  formula?: string
  /** Of an 'unknown' translation kept as it is and not read (utils/texts keptTexts, decision 0418): its text is gone
   *  ('gone'), its path is no text this build knows ('path'), or the project states no language for its texts
   *  ('unstated', `before` the number of objects that hold translations) */
  why?: 'gone' | 'path' | 'unstated'
}

/** Fields the app itself retired on purpose: dropping them is no change to report. */
const RETIRED = new Set(['highlight'])

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
/** The id of a list entry; an empty one is no id (the check gives such an entry a new one) */
const idOf = (v: unknown): string | null => (isRecord(v) && typeof v.id === 'string' && v.id !== '' ? v.id : null)
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

/** A change to what the file says, which makes the loaded project unsaved: anything but an unknown field kept as it is,
 *  the note on a file's newer format (it changes nothing; the project is read only) and the note on what an earlier
 *  version wrote and this one keeps without applying it. */
export const isLoadChange = (c: LoadChange): boolean => c.kind !== 'unknown' && c.kind !== 'format' && c.kind !== 'retired'
/** A line that is said once per project and not on every opening: it changes nothing, and the file keeps saying it */
export const isStandingNote = (c: LoadChange): boolean => c.kind === 'unknown' || c.kind === 'retired'
const isPlain = (v: unknown): boolean => v === null || typeof v !== 'object'
/** Two lists of plain values that hold the same values in another order (a range [13, 12.5] put as [12.5, 13]). */
const reordered = (r: unknown[], c: unknown[]): boolean =>
  r.length === c.length && r.every(isPlain) && c.every(isPlain) && !same(r, c) && same([...r].sort(), [...c].sort())

export function describeLoadChanges(raw: unknown, cleaned: unknown): LoadChange[] {
  return describe(raw, cleaned, true)
}

/**
 * What differs between two versions of a project that both loaded, in the load report's kinds and words:
 * the app's state and a file changed outside (utils/changedFile compareProjects), a project before and
 * after a script's edit (scripts/edit-project.mjs). Unlike loading, either version may add, remove or
 * reorder entries, so entries pair up by id, never by place (a part deleted and another added is not one
 * part with a new id and name); a field the app does not know is a value like any other (both versions
 * keep it, so it is a difference only when it differs), and there is no report about the file's ids.
 */
export function describeDifferences(before: unknown, after: unknown): LoadChange[] {
  return describe(before, after, false)
}

/**
 * What an edit did, from the project before and after it: what it changed and removed (describeDifferences), and what
 * it added — an entry, or a field that was not there before (a grade, a compensation, a limit set for the first time).
 * An edit's report reads this, never describeDifferences alone, which sees only what `before` holds: a field set for
 * the first time would be no change (scripts/edit-project.mjs, utils/impactReport).
 */
export function describeEdit(before: unknown, after: unknown): LoadChange[] {
  const added = describe(after, before, false).filter((c) => c.kind === 'removed')
    .map((c): LoadChange => ({ kind: 'added', where: c.where, field: c.field, before: undefined, after: c.before }))
  return [...describe(before, after, false), ...added]
}

/** `load`: `cleaned` is `raw` as the check on loading made it (which never adds or reorders entries). */
function describe(raw: unknown, cleaned: unknown, load: boolean): LoadChange[] {
  const out: LoadChange[] = []
  // `each`: `r` is a map by id (validateProject MAP_KINDS); what its keys hold is of that kind
  const walk = (r: unknown, c: unknown, where: string, path: string, kind?: FileObjectKind, each?: FileObjectKind): void => {
    if (Array.isArray(r)) {
      if (!Array.isArray(c)) { out.push({ kind: 'changed', where, field: path, before: r, after: c }); return }
      // only put in order: one changed value, not a removed entry and a changed one
      if (reordered(r, c)) { out.push({ kind: 'changed', where, field: path, before: r, after: c }); return }
      const at = (i: number) => `${path}[${i}]`
      const inner = (x: unknown, i: number): [string, string] => (named(x) ? [label(x, where), ''] : [where, at(i)])
      // two entries with the same id: said, and then compared in order (an id lookup would mix them up)
      const ids = r.map(idOf)
      const dup = new Set(ids.filter((id, i) => id !== null && ids.indexOf(id) !== i))
      for (const id of dup) out.push({ kind: 'duplicate', where, field: path, before: id })
      // as long as nothing is gone, the entries are the same ones in the same order (the check never adds
      // or reorders entries): pair them so, also when the check gave one a new id (a repeated or empty one)
      if (load && r.length === c.length) {
        r.forEach((x, i) => walk(x, c[i], ...inner(x, i), kind))
        return
      }
      if (ids.every((id) => id !== null) && !dup.size && c.every((x) => idOf(x) !== null)) {
        const index = new Map(c.map((x) => [idOf(x) as string, x]))
        r.forEach((x, i) => {
          const twin = index.get(idOf(x) as string)
          if (twin === undefined) out.push({ kind: 'removed', where: label(x, where), field: at(i), before: x })
          else walk(x, twin, ...inner(x, i), kind)
        })
        return
      }
      // no ids: the validator only removes entries and never reorders them, so align in order
      // (longest common run of equal entries); what is left pairs up as changed, or was removed
      const pairs = align(r, c)
      r.forEach((x, i) => {
        const j = pairs.get(i)
        if (j === undefined) out.push({ kind: 'removed', where: named(x) ? label(x, where) : where, field: at(i), before: x })
        else walk(x, c[j], ...inner(x, i), kind)
      })
      return
    }
    if (isRecord(r)) {
      if (!isRecord(c)) { out.push({ kind: 'changed', where, field: path, before: r, after: c }); return }
      for (const [k, v] of Object.entries(r)) {
        const p = path ? `${path}.${k}` : k
        if (v === undefined || v === null || RETIRED.has(k)) continue
        // how the file is written, not what it holds: the app writes its own format (decision 0170, said below)
        if (load && kind === 'project' && k === 'formatVersion') continue
        const formula = c[`${k}Formula`]
        const known = !load || !kind || KNOWN_FIELDS[kind].has(k)
        if (!(k in c) || c[k] === undefined) out.push({ kind: 'removed', where, field: p, before: v })
        else if (!known) out.push({ kind: 'unknown', where, field: p, before: v })
        else if (typeof formula === 'string' && typeof v === 'number' && v !== c[k]) out.push({ kind: 'changed', where, field: p, before: v, after: c[k], formula })
        else walk(v, c[k], where, p, each ?? (kind && FIELD_KINDS[kind][k]), kind && MAP_KINDS[kind]?.[k])
      }
      return
    }
    if (r !== c && !(typeof r === 'number' && typeof c === 'number' && Number.isNaN(r) && Number.isNaN(c)))
      out.push({ kind: 'changed', where, field: path, before: r, after: c })
  }
  walk(raw, cleaned, 'Projekt', '', 'project')
  if (load) partIds(raw, cleaned, out)
  if (load) roomIds(raw, cleaned, out)
  if (load) retiredNotes(cleaned, out)
  if (load) keptTranslations(cleaned, out)
  // a file of a newer or an unreadable format: said first, it is why the project is read only
  if (load && isRecord(raw)) {
    const f = formatState(raw.formatVersion)
    if (f.kind === 'newer' || f.kind === 'unknown') out.unshift({ kind: 'format', where: 'Projekt', field: 'formatVersion', before: raw.formatVersion, after: FORMAT_VERSION })
  }
  return out
}

/**
 * The format of a file as read, in one line, for the head of the load report (decision 0170): "Dateiformat 1 (ohne
 * Angabe) · diese App liest und schreibt Format 2". The report names it whenever it is shown.
 */
export function fileFormatLine(raw: unknown, lang: string): string {
  const de = lang === 'de'
  const f = formatState(isRecord(raw) ? raw.formatVersion : undefined)
  const given = isRecord(raw) && raw.formatVersion !== undefined && raw.formatVersion !== null
  const file = f.kind === 'unknown'
    ? (de ? `Dateiformat nicht lesbar (${valueWords(f.value)})` : `file format not readable (${valueWords(f.value)})`)
    : `${de ? 'Dateiformat' : 'file format'} ${f.version}${given ? '' : de ? ' (ohne Angabe)' : ' (not stated)'}`
  const app = de ? `diese App liest und schreibt Format ${FORMAT_VERSION}` : `this app reads and writes format ${FORMAT_VERSION}`
  const ro = f.kind === 'newer' || f.kind === 'unknown' ? (de ? ': nur lesen, Speichern gesperrt' : ': read only, saving refused') : ''
  return `${file[0].toUpperCase()}${file.slice(1)} · ${app}${ro}`
}

/**
 * The notes on findings an earlier version kept in the project file (Project.findingNotes, decision 0211). The app
 * no longer applies them — an accepted finding is an entry of the design module, seen a mark of the window (decision
 * 0233) — and it does not drop them: they stay in the file as they are, and loading says that they are there, how
 * many of each, and where the person deals with them (decision 0234).
 */
function retiredNotes(cleaned: unknown, out: LoadChange[]): void {
  const notes = isRecord(cleaned) && Array.isArray(cleaned.findingNotes) ? cleaned.findingNotes.filter(isRecord) : []
  if (!notes.length) return
  const accepted = notes.filter((n) => n.state === 'accepted').length
  out.push({ kind: 'retired', where: 'Projekt', field: 'findingNotes', before: { accepted, seen: notes.length - accepted } })
}

/**
 * The translations loading keeps as they are and does not read (decision 0418, utils/texts keptTexts): one whose text is
 * gone (a cut-out that is no longer on the part), one whose path is no text this build knows, and translations in a
 * project that states no language for its texts. Named once, as an unknown field is (decision 0017): they change
 * nothing. A language this build does not know is an unknown field of the translations and named by the walk itself.
 */
function keptTranslations(cleaned: unknown, out: LoadChange[]): void {
  if (!isRecord(cleaned) || !Array.isArray(cleaned.assemblies)) return
  const project = cleaned as unknown as Project
  const { owners, unstated } = keptTexts(project)
  for (const { at, kept } of owners) {
    const owner = at.owner as { name?: unknown }
    // where the walk would say it: a named object by its name, a joint in its assembly, a step in the project
    const assembly = at.kind === 'joint' ? project.assemblies[Number(/^assemblies\[(\d+)\]/.exec(at.at)?.[1])] : undefined
    const where = at.kind === 'project' ? 'Projekt' : named(owner) ? (owner.name as string) : assembly ? label(assembly, 'Projekt') : 'Projekt'
    const prefix = at.kind === 'project' || named(owner) ? '' : assembly ? `${at.at.replace(/^assemblies\[\d+\]\./, '')}.` : `${at.at}.`
    for (const k of kept) {
      const record = (at.owner.translations as Record<string, Record<string, unknown>> | undefined)?.[k.lang]?.[k.path]
      const field = `${prefix}translations.${k.lang}.${k.path}`
      // the walk read what it holds as a translation's record: what it did not know of it is said by this line already
      for (let i = out.length - 1; i >= 0; i--) if (out[i].kind === 'unknown' && out[i].where === where && out[i].field.startsWith(`${field}.`)) out.splice(i, 1)
      out.push({ kind: 'unknown', where, field, before: isRecord(record) && typeof record.text === 'string' ? record.text : record, why: k.why })
    }
  }
  if (unstated) out.push({ kind: 'unknown', where: 'Projekt', field: 'textLanguage', before: unstated, why: 'unstated' })
}

/**
 * A room element without an id gets one on loading (a cutout names the element it frees by it, spec 07):
 * said, as for a part, so the file keeps it. The check drops only entries that are not objects and never
 * reorders them, so the file's elements and the checked ones pair up by place.
 */
function roomIds(raw: unknown, cleaned: unknown, out: LoadChange[]): void {
  if (!isRecord(raw) || !isRecord(cleaned) || !isRecord(raw.room) || !Array.isArray(raw.room.elements)) return
  const after = isRecord(cleaned.room) && Array.isArray(cleaned.room.elements) ? cleaned.room.elements : []
  raw.room.elements.filter(isRecord).forEach((e, i) => {
    if (e.id !== undefined && e.id !== null) return
    out.push({ kind: 'added', where: label(e, 'Raum'), field: 'id', before: undefined, after: (after[i] as { id?: unknown } | undefined)?.id })
  })
}

/**
 * What the comparison cannot see about part and joint ids: the same id in two assemblies (the lookups
 * across the project could hit either one; the check gives the later one a new id, which the comparison
 * reports as changed), and a part with no id at all, which gets one. Parts are never removed and never
 * reordered, so the file's parts and the checked ones pair up by place.
 */
function partIds(raw: unknown, cleaned: unknown, out: LoadChange[]): void {
  if (!isRecord(raw) || !isRecord(cleaned) || !Array.isArray(raw.assemblies) || !Array.isArray(cleaned.assemblies)) return
  const rawAssemblies = raw.assemblies.filter(isRecord), cleanAssemblies = cleaned.assemblies
  for (const list of ['boards', 'joints'] as const) {
    const firstIn = new Map<string, number>(), told = new Set<string>()
    rawAssemblies.forEach((a, ai) => {
      if (!Array.isArray(a[list])) return
      for (const x of a[list] as unknown[]) {
        const id = idOf(x)
        if (id === null) continue
        const first = firstIn.get(id)
        if (first === undefined) firstIn.set(id, ai)
        else if (first !== ai && !told.has(id)) { told.add(id); out.push({ kind: 'duplicate', where: 'Projekt', field: list, before: id }) }
      }
    })
  }
  raw.assemblies.forEach((a, ai) => {
    if (!isRecord(a) || !Array.isArray(a.boards)) return
    a.boards.forEach((b, bi) => {
      if (!isRecord(b) || (b.id !== undefined && b.id !== null)) return
      const after = (cleanAssemblies[ai] as { boards?: { id?: unknown }[] } | undefined)?.boards?.[bi]?.id
      out.push({ kind: 'added', where: label(b, isRecord(a) ? label(a, 'Projekt') : 'Projekt'), field: 'id', before: undefined, after })
    })
  })
}

/**
 * Raw index → cleaned index. Equal entries are matched in order first (longest common subsequence);
 * an unmatched raw entry then takes the next unmatched cleaned one between its matched neighbours
 * (it was changed, not removed), as long as there is one.
 */
function align(r: unknown[], c: unknown[]): Map<number, number> {
  const n = r.length, m = c.length
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = same(r[i], c[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  const match = new Map<number, number>()
  for (let i = 0, j = 0; i < n && j < m;) {
    if (same(r[i], c[j])) { match.set(i, j); i++; j++ }
    else if (L[i + 1][j] >= L[i][j + 1]) i++
    else j++
  }
  // gaps between matched pairs: pair up in order, the surplus of raw entries was removed
  const out = new Map(match)
  let lastI = -1, lastJ = -1
  const anchors = [...match.entries(), [n, m] as [number, number]]
  for (const [ai, aj] of anchors) {
    const freeI: number[] = [], freeJ: number[] = []
    for (let i = lastI + 1; i < ai; i++) freeI.push(i)
    for (let j = lastJ + 1; j < aj; j++) freeJ.push(j)
    // entries without an id but with the same name pair up first (an accessory dropped before a kept one is
    // not the kept one renamed); the rest pairs from the start
    const nameOf = (x: unknown): string | undefined => (isRecord(x) && typeof x.name === 'string' ? x.name : undefined)
    for (const j of [...freeJ]) {
      const k = freeI.findIndex((i) => nameOf(r[i]) !== undefined && nameOf(r[i]) === nameOf(c[j]))
      if (k < 0) continue
      out.set(freeI[k], j)
      freeI.splice(k, 1)
      freeJ.splice(freeJ.indexOf(j), 1)
    }
    // the surplus is removed at the end of the gap only when the kept ones look alike; pair from the start
    for (let k = 0; k < Math.min(freeI.length, freeJ.length); k++) out.set(freeI[k], freeJ[k])
    lastI = ai; lastJ = aj
  }
  return out
}

const named = (x: unknown): boolean => isRecord(x) && typeof x.name === 'string' && x.name.trim() !== ''
/** The name an element is known by in the file, or the context it is in. */
function label(x: unknown, fallback: string): string {
  return named(x) ? (x as { name: string }).name : fallback
}

const WORDS_DE: Record<string, string> = {
  // the file's format (decision 0170)
  formatVersion: 'Dateiformat',
  // workshop documents: fastener places stated per joint
  positions: 'Lage entlang der Verbindung', positionsFrom: 'Lage gemessen von', positionsAcross: 'Lage quer zur Verbindung', intoA: 'davon in Teil A',
  // where a bracket or plate sits at its joint (decision 0376)
  seat: 'Sitz des Winkels oder der Platte',
  // an end of a part sawn at an angle (decision 0379)
  endCuts: 'Schrägschnitt', end: 'Ende', across: 'Schnitt über', cuts: 'Schnitt', angle: 'Winkel', long: 'Seite der langen Spitze', ridge: 'First',
  // workshop documents: key dimensions (utils/keyDims)
  keyDimensions: 'Schlüsselmaß', a: 'Fläche A', b: 'Fläche B', boardId: 'Teil', target: 'Sollmaß', minus: 'Grenze unten', plus: 'Grenze oben',
  compensatedBy: 'Ausgleich durch', checkStepId: 'Prüfschritt', mark: 'anzeichnen',
  // a key dimension's limit on one side only (decision 0225)
  limit: 'einseitige Grenze',
  // the workshop's tolerances and the measured sizes (decision 0226)
  tolerances: 'Toleranzen der Werkstatt', cutMm: 'Zuschnitt', thicknessMm: 'Dicke', positionMm: 'Lage', measured: 'gemessene Maße',
  // the workshop's settings of the sheet layout and the bar plan (decision 0265)
  assemblyOrderState: 'Stand der Montagereihenfolge',
  workshopSettings: 'Werkstatt-Einstellungen', sheetWidthMm: 'Plattenbreite', sheetHeightMm: 'Plattenhöhe', sheetKerfMm: 'Schnittfuge der Platten',
  allowRotation: '90° drehen erlaubt', sheetGrain: 'Faser der Platte', barStockMm: 'Stangenlänge', barKerfMm: 'Schnittfuge der Stangen', barTrimMm: 'Kappzugabe je Stangenende',
  // workshop documents: the change list of the plan sets (utils/planSetLog)
  planSets: 'Plansätze', revisions: 'Plansatz-Revision', changes: 'Änderung', jointsHash: 'Fingerabdruck der Verbindungen', roomHash: 'Fingerabdruck des Raums',
  // the language of a record's labels and names (E89)
  textsIn: 'Sprache der festgehaltenen Namen', lang: 'Sprache',
  // a note on a finding of the checks, of an earlier version (decisions 0211, 0234)
  findingNotes: 'Vermerk zu einem Befund', state: 'Stand', severity: 'Schwere', basis: 'Grundlage', text: 'Wortlaut',
  loads: 'Last', joints: 'Verbindung', fasteners: 'Verbindungsmittel', cutouts: 'Ausschnitt', boards: 'Teil',
  assemblies: 'Baugruppe', hardware: 'Beschlag', parameters: 'Parameter', name: 'Name', shortName: 'Kurzwort',
  color: 'Farbe', position: 'Lage', rotation: 'Drehung', width: 'Breite', height: 'Höhe', depth: 'Tiefe',
  kg: 'Gewicht', quantity: 'Anzahl', steps: 'Montageschritt', boardIds: 'Teil im Schritt', headType: 'Kopfform',
  materialId: 'Werkstoff', customMaterials: 'eigener Werkstoff', customHardware: 'eigener Beschlag',
  bridgesMm: 'überbrückter Spalt', hardwareBridges: 'überbrückter Spalt eines Katalogbeschlags', id: 'Kennung',
  thicknessAxis: 'Plattendicke', edgeBanding: 'Kantenband', thickness: 'Dicke', edge: 'Kante', lastPartNo: 'zuletzt vergebene Teilenummer',
  eModulAcross: 'E-Modul quer zur Faser', bendingStrengthAcross: 'Biegefestigkeit quer zur Faser', look: 'Aussehen in der realistischen Ansicht',
  room: 'Raum', elements: 'Raumelement', value: 'Wert', status: 'Stand', source: 'Quelle', kind: 'Art', facing: 'Seite zum Raum',
  tolerance: 'Toleranz', keepFree: 'Freiraum', margin: 'Rand', purpose: 'Zweck', roomElementId: 'Raumelement des Ausschnitts',
  articleNo: 'Artikelnummer', nominalLengthMm: 'Nennlänge', loadCapacityKg: 'Tragkraft', accessories: 'Zubehör', unitPrice: 'Stückpreis',
  // where a value comes from and how it is known (decision 0364); status: 'Stand', source: 'Quelle' and basis: 'Grundlage' above
  weightBasis: 'Grundlage des Gewichts',
  drawerBox: 'Kastenregeln', sideDeductionMm: 'Abzug je Seite', lengthDeductionMm: 'Abzug an der Länge', heightDeductionMm: 'Abzug an der Höhe',
  bottomRaiseMm: 'Boden hochgesetzt', sideThicknessMm: 'Seitendicke', pushGapMm: 'Spalt für Push-to-open',
  // kind: 'Art' above, for a room element and a machining step alike
  machining: 'Bearbeitung', face: 'Seite', offset: 'Abstand von der Kante', size: 'Maß', length: 'Länge', start: 'Beginn',
  startFrom: 'Beginn gemessen von', fastenFrom: 'Verbindungsmittel eingedreht von',
  // modelling (decisions 0131–0137)
  front: 'Vorderseite zeigt nach', toleranceSides: 'Toleranz je Seite', keepFreeZones: 'weiterer Freiraum', sides: 'Reichweite je Seite',
  // the statics' deflection limit of a part (decision 0163)
  deflectionLimit: 'Durchbiegungsgrenze (Statik)',
  materialStock: 'Bezugsform des Werkstoffs', origin: 'Herkunft', lengthMm: 'Länge', widthMm: 'Breite', supplier: 'Lieferant', allowanceMm: 'Hobelzugabe', lengthAllowanceMm: 'Längenzugabe je Stück',
  oneOff: 'nicht nachkaufbar',
  finish: 'Oberfläche', sealedEdges: 'Kanten versiegelt', faces: 'Oberfläche je Fläche', roleFinishes: 'Oberfläche der Bauteilart',
  installation: 'Einbauvorgaben', niche: 'Nische', gaps: 'Abstand', connections: 'Anschlussbereich', fixings: 'Befestigung', mm: 'Maß',
  min: 'mindestens', max: 'höchstens',
  // modelling tools (decisions 0152–0155)
  compensation: 'Ausgleich', axis: 'Achse', minusMm: 'Ausgleich nach unten', plusMm: 'Ausgleich nach oben', materialReason: 'Grund für den abweichenden Werkstoff',
  // what was written on the cut piece (decision 0467)
  writtenMark: 'Aufschrift am Teil',
  // a part that carries nothing but itself (decision 0220)
  carriesNothing: 'trägt nichts (Blende, Verkleidung)',
  // a leg of a piece of several plates (decision 0223)
  pieceOf: 'ein Stück mit (Profil aus mehreren Platten)',
  materialGrades: 'Sortierklasse des Werkstoffs', strengthClass: 'Festigkeitsklasse', consumables: 'Verbrauchsmaterial', glueKgPerSqm: 'Leim je m²',
  finishLPerSqm: 'Oberflächenmittel je m² und Schicht', finishCoats: 'Schichten', beadMlPerM: 'Fugenraupe je m', piecesPerBox: 'Stück je Paket',
  // stock on hand as quantities (decision 0203)
  stockOnHand: 'Lagerbestand', qty: 'Menge',
  // the release for cutting (decision 0080)
  // fingerprint: of the release, and of the model in a plan set revision; the path names which
  // the small fields of a release and of a printed plan set (its number, date, what changed)
  at: 'Zeitpunkt', n: 'Nummer', date: 'Datum', label: 'Bezeichnung', what: 'was sich änderte',
  release: 'Freigabe zum Zuschnitt', fingerprint: 'Fingerabdruck', parts: 'Teil der Freigabe', groups: 'Feldgruppe', hash: 'Prüfwert', data: 'Projektdaten',
  wallFixings: 'Wandbefestigung', side: 'Seite zur Wand', wallId: 'Wand der Wandbefestigung', capacityKg: 'Tragkraft je Stück',
  heightMm: 'Höhe über der Unterkante', note: 'Notiz',
  // a step's own picture view (decision 0184)
  assemblySteps: 'Montageschritt', bench: 'auf der Werkbank vorgebaut', view: 'Bildansicht', from: 'Blickrichtung', frame: 'Bildausschnitt',
  // every text in German and English (decision 0418); text: 'Wortlaut' above
  textLanguage: 'Sprache der Texte', translations: 'Übersetzung', base: 'Sprache der eigenen Texte', de: 'Deutsch', en: 'Englisch',
  of: 'Prüfwert des Texts, zu dem sie passt', ahead: 'danach geändert', same: 'in beiden Sprachen gleich', unread: 'von keiner Person gelesen',
  // the translations at a release (decision 0428)
  texts: 'Übersetzungen bei der Freigabe', project: 'Projektdatei', entries: 'Einträge', count: 'Anzahl'
}
const WORDS_EN: Record<string, string> = {
  // the file's format (decision 0170)
  formatVersion: 'file format',
  // workshop documents: fastener places stated per joint
  positions: 'place along the joint', positionsFrom: 'places measured from', positionsAcross: 'place across the joint', intoA: 'pieces into part A',
  seat: 'where the angle or plate sits',
  // an end of a part sawn at an angle (decision 0379)
  endCuts: 'end cut', end: 'end', across: 'cut across', cuts: 'cut', angle: 'angle', long: 'side of the long point', ridge: 'ridge',

  // workshop documents: key dimensions (utils/keyDims)
  keyDimensions: 'key dimension', a: 'face A', b: 'face B', boardId: 'part', target: 'target', minus: 'lower limit', plus: 'upper limit',
  compensatedBy: 'taken up by', checkStepId: 'check step', mark: 'to mark',
  limit: 'limit on one side',
  tolerances: 'workshop tolerances', cutMm: 'cut size', thicknessMm: 'thickness', positionMm: 'position', measured: 'measured sizes',
  // the workshop's settings of the sheet layout and the bar plan (decision 0265)
  assemblyOrderState: 'state of the assembly order',
  workshopSettings: 'workshop settings', sheetWidthMm: 'sheet width', sheetHeightMm: 'sheet height', sheetKerfMm: 'kerf of the sheets',
  allowRotation: '90° rotation allowed', sheetGrain: 'grain of the sheet', barStockMm: 'bar length', barKerfMm: 'kerf of the bars', barTrimMm: 'trim per bar end',
  // workshop documents: the change list of the plan sets (utils/planSetLog)
  planSets: 'plan sets', revisions: 'plan set revision', changes: 'change', jointsHash: 'fingerprint of the joints', roomHash: 'fingerprint of the room',
  // the language of a record's labels and names (E89)
  textsIn: 'language of the names kept', lang: 'language',
  // a note on a finding of the checks, of an earlier version (decisions 0211, 0234)
  findingNotes: 'note on a finding', state: 'state', severity: 'severity', basis: 'basis', text: 'wording',
  loads: 'load', joints: 'joint', fasteners: 'fastener', cutouts: 'cutout', boards: 'part', assemblies: 'assembly',
  hardware: 'hardware', parameters: 'parameter', name: 'name', shortName: 'short word', color: 'colour',
  position: 'position', rotation: 'rotation', width: 'width', height: 'height', depth: 'depth', kg: 'weight',
  quantity: 'quantity', steps: 'assembly step', boardIds: 'part in step', headType: 'head type', materialId: 'material',
  customMaterials: 'custom material', customHardware: 'custom hardware',
  bridgesMm: 'bridged gap', hardwareBridges: 'bridged gap of a catalogue item', id: 'id',
  thicknessAxis: 'sheet thickness', edgeBanding: 'edge banding', thickness: 'thickness', edge: 'edge', lastPartNo: 'last part number given',
  eModulAcross: 'E-modulus across the grain', bendingStrengthAcross: 'bending strength across the grain', look: 'look in the realistic view',
  room: 'room', elements: 'room element', value: 'value', status: 'status', source: 'source', kind: 'kind', facing: 'side facing the room',
  tolerance: 'tolerance', keepFree: 'keep-free zone', margin: 'margin', purpose: 'purpose', roomElementId: 'room element of the cutout',
  articleNo: 'article number', nominalLengthMm: 'nominal length', loadCapacityKg: 'load capacity', accessories: 'accessory', unitPrice: 'unit price',
  weightBasis: 'basis of the weight',
  drawerBox: 'box rules', sideDeductionMm: 'deduction per side', lengthDeductionMm: 'length deduction', heightDeductionMm: 'height deduction',
  bottomRaiseMm: 'bottom raised by', sideThicknessMm: 'side thickness', pushGapMm: 'push-to-open gap',
  // kind: 'kind' above, for a room element and a machining step alike
  machining: 'machining step', face: 'face', offset: 'distance from the edge', size: 'size', length: 'length', start: 'start',
  startFrom: 'start measured from', fastenFrom: 'fasteners driven from',
  // modelling (decisions 0131–0137)
  front: 'front faces', toleranceSides: 'tolerance per side', keepFreeZones: 'further keep-free zone', sides: 'reach per side',
  // the statics' deflection limit of a part (decision 0163)
  deflectionLimit: 'deflection limit (statics)',
  materialStock: 'stock form of the material', origin: 'comes from', lengthMm: 'length', widthMm: 'width', supplier: 'supplier', allowanceMm: 'planing allowance', lengthAllowanceMm: 'allowance in length per piece',
  oneOff: 'cannot be bought again',
  finish: 'surface finish', sealedEdges: 'edges sealed', faces: 'finish per face', roleFinishes: 'surface finish of the role',
  installation: 'installation requirements', niche: 'niche', gaps: 'gap', connections: 'connection zone', fixings: 'fixing', mm: 'size',
  min: 'at least', max: 'at most',
  // modelling tools (decisions 0152–0155)
  compensation: 'compensation', axis: 'axis', minusMm: 'compensation down', plusMm: 'compensation up', materialReason: 'reason for the other material',
  writtenMark: 'what is written on the part',
  carriesNothing: 'carries nothing (facing, cladding)',
  pieceOf: 'one piece with (a profile of several plates)',
  materialGrades: 'grade of the material', strengthClass: 'strength class', consumables: 'consumables', glueKgPerSqm: 'glue per m²',
  finishLPerSqm: 'finish per m² and coat', finishCoats: 'coats', beadMlPerM: 'bead per m', piecesPerBox: 'pieces per box',
  // stock on hand as quantities (decision 0203)
  stockOnHand: 'stock on hand', qty: 'quantity',
  // the release for cutting (decision 0080)
  // fingerprint: of the release, and of the model in a plan set revision; the path names which
  // the small fields of a release and of a printed plan set (its number, date, what changed)
  at: 'time', n: 'number', date: 'date', label: 'label', what: 'what changed',
  release: 'release for cutting', fingerprint: 'fingerprint', parts: 'released part', groups: 'field group', hash: 'check value', data: 'project data',
  wallFixings: 'wall fixing', side: 'side toward the wall', wallId: 'wall of the wall fixing', capacityKg: 'capacity per piece',
  heightMm: 'height above the bottom edge', note: 'note',
  // a step's own picture view (decision 0184)
  assemblySteps: 'assembly step', bench: 'built on the bench', view: 'picture view', from: 'direction of view', frame: 'framing',
  // every text in German and English (decision 0418); text: 'wording' above
  textLanguage: 'language of the texts', translations: 'translation', base: 'language of its own texts', de: 'German', en: 'English',
  of: 'check value of the text it matches', ahead: 'changed after', same: 'the same in both languages', unread: 'read by no person',
  // the translations at a release (decision 0428)
  texts: 'translations at the release', project: 'project file', entries: 'entries', count: 'count'
}

/** "cutouts[1].depth" → "Ausschnitt 2, Tiefe"; unknown fields stay as they are. */
function fieldWords(path: string, lang: string): string {
  const words = lang === 'de' ? WORDS_DE : WORDS_EN
  return path.split('.').map((seg) => {
    const m = seg.match(/^([^[]+)(?:\[(\d+)\])?$/)
    if (!m) return seg
    const w = words[m[1]] ?? m[1]
    return m[2] !== undefined ? `${w} ${Number(m[2]) + 1}` : w
  }).join(', ')
}

/** An end cut (decision 0379) in the file's own words: "max · width · 50° max + 40° min · 20" */
const isEndCut = (x: Record<string, unknown>): boolean => (x.end === 'min' || x.end === 'max' || typeof x.across === 'string') && Array.isArray(x.cuts)
function endCutWords(x: Record<string, unknown>): string {
  const cuts = (x.cuts as unknown[]).map((c) => (isRecord(c) ? `${String(c.angle)}° ${String(c.long)}` : String(c))).join(' + ')
  return [x.end, x.across, cuts, ...(x.ridge === undefined || x.ridge === null ? [] : [x.ridge])].map(String).join(' · ')
}

/** Why an end cut that loading removed does not read, in the words the store's door says it with (the app's texts,
 *  endCut.problem); '' for one that reads by itself (a second statement for its end, or one a person took away) */
function endCutWhy(x: unknown, lang: string): string {
  if (!isRecord(x) || !isEndCut(x)) return ''
  const why = endCutShape(x)
  return why ? ` – ${(lang === 'de' ? wordsDe : wordsEn).endCut.problem[why]}` : ''
}

/** A value in words: a load by its weight, a joint by its kind, a text in quotes, else short JSON. */
function valueWords(x: unknown): string {
  if (typeof x === 'string') return `„${x}“`
  if (isRecord(x)) {
    if (isEndCut(x)) return endCutWords(x)
    if (typeof x.kg === 'number') return `${x.kg} kg`
    if (typeof x.name === 'string') return `„${x.name}“`
    if (typeof x.type === 'string') return String(x.type)
    if (typeof x.kind === 'string' && typeof x.edge === 'string') return `${x.kind} ${x.edge.toUpperCase()}`
    if (typeof x.hardwareId === 'string') return `${x.hardwareId}${typeof x.quantity === 'number' ? ` × ${x.quantity}` : ''}`
    // a room value: its number and how it is known, an open one by its status alone (spec 07)
    if (typeof x.status === 'string') return typeof x.value === 'number' ? `${x.value} (${x.status})` : String(x.status)
  }
  const s = JSON.stringify(x) ?? String(x)
  return s.length > 40 ? s.slice(0, 39) + '…' : s
}

/** One line per change, in words, for the list after opening a file. */
export function formatLoadChange(c: LoadChange, lang: string): string {
  const de = lang === 'de'
  const field = c.field ? fieldWords(c.field, lang) : (de ? 'Eintrag' : 'entry')
  if (c.kind === 'duplicate') return de ? `${c.where}: zwei Einträge in „${field}“ haben dieselbe Kennung ${valueWords(c.before)}` : `${c.where}: two entries in "${field}" share the id ${valueWords(c.before)}`
  if (c.kind === 'removed') return `${c.where}: ${field} ${de ? 'entfernt' : 'removed'} (${valueWords(c.before)}${endCutWhy(c.before, lang)})`
  if (c.kind === 'unknown' && c.why) {
    // a translation kept as it is and not read (decision 0418); the words are the app's texts, texts.load
    const words = (de ? wordsDe : wordsEn).texts.load
    if (c.why === 'unstated') return `${c.where}: ${(c.before === 1 ? words.unstated_one : words.unstated_other).replace('{{count}}', String(c.before))}`
    return `${c.where}: ${field} – ${words[c.why]} (${valueWords(c.before)})`
  }
  if (c.kind === 'unknown') return `${c.where}: ${field} – ${de ? 'unbekanntes Feld, bleibt unverändert erhalten' : 'unknown field, kept as it is'} (${valueWords(c.before)})`
  if (c.kind === 'added') return `${c.where}: ${field} ${de ? 'ergänzt' : 'added'} (${valueWords(c.after)})`
  if (c.kind === 'retired') {
    const n = isRecord(c.before) ? c.before : {}
    return de
      ? `${c.where}: ${n.accepted ?? 0} × „angenommen“ und ${n.seen ?? 0} × „gesehen“ als Vermerke zu Befunden aus einer früheren Version – sie bleiben unverändert in der Datei und gelten nicht mehr: Jeder dieser Befunde ist offen. Ein angenommener Befund ist jetzt ein Eintrag in der Eintragsdatei; die Befundliste zeigt die Vermerke unter „Frühere Vermerke“ und übernimmt einen angenommenen als Eintrag`
      : `${c.where}: ${n.accepted ?? 0} × "accepted" and ${n.seen ?? 0} × "seen" as notes on findings from an earlier version – they stay in the file as they are and no longer apply: each of these findings is open. An accepted finding is an entry in the entries file now; the list of findings shows the notes under "Earlier notes" and turns an accepted one into an entry`
  }
  if (c.kind === 'format') {
    const f = formatState(c.before)
    const file = f.kind === 'newer' ? (de ? `Dateiformat ${f.version} ist neuer als diese App (Format ${FORMAT_VERSION})` : `file format ${f.version} is newer than this app (format ${FORMAT_VERSION})`)
      : (de ? `Dateiformat nicht lesbar (${valueWords(c.before)})` : `file format not readable (${valueWords(c.before)})`)
    return de ? `${c.where}: ${file} – nur lesen: Speichern ist gesperrt, sonst ginge verloren, was diese App nicht kennt`
      : `${c.where}: ${file} – read only: saving is refused, it would lose what this app does not know`
  }
  const why = c.formula === undefined ? '' : de ? ` (Formel „${c.formula}“)` : ` (formula "${c.formula}")`
  return `${c.where}: ${field} ${valueWords(c.before)} → ${valueWords(c.after)}${why}`
}
