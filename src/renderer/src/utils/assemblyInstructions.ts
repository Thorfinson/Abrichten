import type { Board, Project } from '../types/furniture'
import { getMaterialById } from '../data/materials'
import { fastenerLines, hardwareLines, partLines, type AssemblyPlan, type FastenerLine, type HardwareLine, type PartLine } from './assemblySteps'
import { roleKey } from './boardRole'
import { joinLabels, partLabels, partTitle } from './partLabel'
import { escapeHtml } from './textSafety'
import { STATE_COLORS } from './stateColors'
import { formatNumber } from './units'
import { TOOL_DIAMETER_MM, TOOL_REACH_MM, type ReachProblem } from './drillingReach'
import { TWO_PERSON_KG, TWO_PERSON_LENGTH_MM, buildStates, stepChecks, type BuildState, type StepChecks } from './buildStates'
import { keyDimensionChecks, keyDimensionLine, keyDimensionsAtStep, type KeyDimCheck } from './keyDims'
import { INSERT_WAYS, insertionPaths, wayIn, type InsertWay, type PartInsertion } from './insertionPaths'

/**
 * The printable assembly instruction (IKEA style): a cover page with the whole
 * model, all parts (with their labels, "Regal 2", utils/partLabel) and all fixings,
 * then one page per step with its picture, its parts and the fixings it needs. Every
 * text is escaped; pictures are accepted only as PNG/JPEG data URLs, so the
 * document needs nothing from outside (utils/printHtml). What asks for attention is printed in the warning colour of
 * the one palette (utils/stateColors, decision 0181); a step's own note is a grey box, not a state.
 */

export type Translate = (key: string, options?: Record<string, unknown>) => string

export interface InstructionImages {
  /** The finished model */
  overview?: string
  /** One per step: the state after the step, its parts highlighted */
  steps: (string | undefined)[]
  /** Set when the pictures are the line pictures the app draws from the model's geometry (utils/assemblyLinePictures,
   *  SVG data URLs, accepted only then): the words that say so, written under each picture */
  lines?: string
}

const SAFE_IMAGE = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+=*$/
const LINE_IMAGE = /^data:image\/svg\+xml;base64,[A-Za-z0-9+/]+=*$/

/** A picture of the instruction or the binder: a PNG or JPEG data URL, or one of the app's own line pictures where the
 *  images say they are those (with the words that say so below it); anything else is left out. */
export function instructionPicture(src: string | undefined, alt: string, images?: Pick<InstructionImages, 'lines'>): string {
  if (!src) return ''
  if (SAFE_IMAGE.test(src)) return `<img src="${src}" alt="${escapeHtml(alt)}">`
  if (images?.lines && LINE_IMAGE.test(src)) return `<img src="${src}" alt="${escapeHtml(alt)}" data-picture="lines"><p class="muted" data-picture-note>${escapeHtml(images.lines)}</p>`
  return ''
}
const SCREW_TYPES = new Set(['wood_screw', 'confirmat', 'pocket_screw'])

/** "Holzschraube Senkkopf 4 × 40", "Holzdübel 8 × 35", "Verleimt" — without count and note. */
export function fastenerLabel(l: FastenerLine, t: Translate, lang: 'de' | 'en'): string {
  if (l.kind === 'joint') return t(`joints.${l.jointType}`)
  const n = (v: number): string => v.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: 1, useGrouping: false })
  const head = SCREW_TYPES.has(l.type) ? ` ${t(`montage.head_${l.headType}`)}` : ''
  return `${t(`joints.f_${l.type}`)}${head} ${n(l.diameter)} × ${n(l.length)}`
}

/** "Musterschiene 450 (Art.-Nr. MS-450)", "griff-x (fehlt)" — without count and accessories. */
export function hardwareLabel(l: HardwareLine, t: Translate, lang: 'de' | 'en'): string {
  const name = lang === 'de' ? l.name : l.nameEn
  return `${name}${l.articleNo ? ` (${t('montage.articleNo', { no: l.articleNo })})` : ''}${l.missing ? ` (${t('montage.hardwareMissing')})` : ''}`
}

/** One line of a step's build state or check list: its words, and whether it asks for attention */
export interface StepLine { text: string; warn: boolean }

/** A step's build state (utils/buildStates) in words, the same in the window and the print. */
export function buildStateLines(s: BuildState, t: Translate, nameOf: (id: string) => string): StepLine[] {
  const names = (ids: string[]): string => ids.map(nameOf).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(', ')
  const out: StepLine[] = []
  for (const n of s.needSupport) out.push({ warn: true, text: t('montage.state.needSupport', { parts: nameOf(n.id) }) + (n.until !== undefined ? t('montage.state.until', { step: n.until + 1 }) : '') })
  if (s.pathBroken.length) out.push({ warn: true, text: t('montage.state.pathBroken', { parts: names(s.pathBroken) }) })
  for (const x of s.tips) out.push({ warn: true, text: t('montage.state.tips', { parts: names(x.ids), dirs: x.dirs.map((d) => t(`sim.stability.dir.${d}`)).join(', ') }) })
  for (const ids of s.held) out.push({ warn: true, text: t('montage.state.held', { parts: names(ids) }) })
  if (s.notChecked.length) out.push({ warn: true, text: t('montage.state.notChecked', { parts: names(s.notChecked) }) })
  if (!out.length) out.push({ warn: false, text: t('montage.state.stands') })
  return out
}

/** A step's check list and crew (utils/buildStates stepChecks) in words, the same in the window and the print. */
export function checkLines(c: StepChecks, t: Translate, nameOf: (id: string) => string, lang: 'de' | 'en'): StepLine[] {
  const names = (ids: string[]): string => ids.map(nameOf).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(', ')
  const n = (v: number): string => v.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: 1 })
  const out: StepLine[] = []
  if (c.twoPeople) {
    out.push({ warn: true, text: c.twoPeople.reason === 'weight'
      ? t('montage.twoPeople', { part: nameOf(c.twoPeople.id), kg: n(c.twoPeople.kg), max: TWO_PERSON_KG })
      : t('montage.twoPeopleSize', { part: nameOf(c.twoPeople.id), mm: n(c.twoPeople.mm), max: TWO_PERSON_LENGTH_MM }) })
  } else if (c.heaviestKg > 0) out.push({ warn: false, text: t('montage.onePerson', { kg: n(c.heaviestKg) }) })
  if (c.weightUnknown.length) out.push({ warn: true, text: t('montage.weightUnknown', { parts: names(c.weightUnknown) }) })
  for (const i of c.items) {
    switch (i.kind) {
      case 'joints': out.push({ warn: false, text: t('montage.check.joints', { joints: i.joints, fasteners: i.fasteners }) }); break
      case 'glue': out.push({ warn: true, text: t('montage.check.glue', { joints: i.joints }) }); break
      case 'plumb': out.push({ warn: false, text: t('montage.check.plumb', { parts: names(i.ids) }) }); break
      case 'level': out.push({ warn: false, text: t('montage.check.level', { parts: names(i.ids) }) }); break
      case 'square': out.push({ warn: false, text: t('montage.check.square', { w: n(i.widthMm), h: n(i.heightMm), d: n(i.diagonalMm) }) }); break
      case 'wall': out.push({ warn: i.unknownCapacity > 0, text: t('montage.check.wall', { pieces: i.pieces }) + (i.unknownCapacity ? t('montage.check.wallUnknown', { count: i.unknownCapacity }) : '') }); break
      case 'support': out.push({ warn: true, text: t(i.tips ? 'montage.check.supportTips' : 'montage.check.support', { parts: names(i.ids) }) + (i.until !== undefined ? t('montage.state.until', { step: i.until + 1 }) : '') }); break
      case 'noLoad': out.push({ warn: true, text: t('montage.check.noLoad', { parts: names(i.ids) }) + (i.until !== undefined ? t('montage.check.noLoadUntil', { step: i.until + 1 }) : t('montage.check.noLoadEnd')) }); break
      case 'later': out.push({ warn: false, text: t('montage.check.later', { steps: i.steps.map((s) => s + 1).join(', ') }) }); break
      case 'earlier': out.push({ warn: false, text: t('montage.check.earlier', { steps: i.steps.map((s) => s + 1).join(', ') }) }); break
      case 'placed': out.push({ warn: true, text: t('montage.check.placed', { parts: names(i.ids), step: i.at + 1 }) }); break
      case 'propFree': out.push({ warn: false, text: t('montage.check.propFree', { parts: names(i.ids) }) }); break
    }
  }
  return out
}

/** The wall fixings made with these parts, one line per fixing: "2 × Schrankaufhänger (hinten), hält je 40 kg" */
export function wallFixingLines(boards: Board[], t: Translate, nameOf: (id: string) => string, lang: 'de' | 'en'): string[] {
  return boards.flatMap((b) => (b.wallFixings ?? []).map((f) => `${nameOf(b.id)}: ${t('montage.wallFixingLine', {
    count: f.quantity, kind: t(`wallFixing.kinds.${f.kind}`), side: t(`wallFixing.sides.${f.side ?? 'back'}`),
    cap: f.capacityKg !== undefined ? t('montage.wallCap', { kg: f.capacityKg.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US') }) : t('montage.wallCapUnknown')
  })}${f.note ? `, ${f.note}` : ''}`))
}

/**
 * What a step's page says besides its parts and fasteners, per step by index: its build state and check list
 * (utils/buildStates, decision 0093), the project's key dimensions, of which each step lists those checked at it
 * (utils/keyDims, decision 0102), and how its parts can be put in (utils/insertionPaths, decision 0141). The step
 * panel's print and the workshop binder take the same (instructionChecks), so both say the same. `design`: what the
 * optional design module says at each step (by index), already in words; only the step panel's print has it.
 */
export interface InstructionChecks {
  states?: BuildState[]
  lists?: StepChecks[]
  keyDims?: KeyDimCheck[]
  insertion?: PartInsertion[]
  design?: StepLine[][]
}

/** The checks of every step of the plan, as the step panel shows them: the one computation for every printed page. */
export function instructionChecks(project: Project, plan: AssemblyPlan): Required<Omit<InstructionChecks, 'design'>> {
  const states = buildStates(project)
  return {
    states,
    lists: plan.steps.map((_, i) => stepChecks(project, plan, i, states.find((x) => x.step === i), states.find((x) => x.step === i - 1))),
    keyDims: keyDimensionChecks(project),
    insertion: insertionPaths(project)
  }
}

/**
 * How the parts of step `step` can be put in (utils/insertionPaths), in words, the same in the window and the print:
 * a part that cannot any more, with the step before which it must go in; one whose way may be blocked by a part
 * turned at an angle (not known); and one whose way passes a part of its own step (the order within the step).
 */
export function insertionLines(list: PartInsertion[], step: number, t: Translate, nameOf: (id: string) => string): StepLine[] {
  const names = (ids: string[]): string => [...new Set(ids)].map(nameOf).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(', ')
  return list.filter((p) => p.step === step).flatMap((p): StepLine[] => {
    if (p.state === 'blocked') return [{ warn: true, text: t('montage.insert.blocked', { part: nameOf(p.id), step: (p.closedAt ?? p.step) + 1, by: names(p.closedBy ?? []) }) }]
    if (p.state === 'unknown') return [{ warn: true, text: t('montage.insert.unknown', { part: nameOf(p.id), by: names(INSERT_WAYS.flatMap((w) => p.ways[w].state === 'unknown' ? p.ways[w].by.map((b) => b.id) : [])) }) }]
    if (p.orderInStep) return [{ warn: false, text: t('montage.insert.orderInStep', { part: nameOf(p.id), by: names(INSERT_WAYS.flatMap((w) => p.ways[w].state === 'free' ? p.ways[w].sameStep : [])) }) }]
    return []
  })
}

/**
 * The way each part of step `step` comes in (utils/insertionPaths wayIn: a free way that passes no part of its own
 * step where there is one), in words, the same in the window and the print: the parts that share a way in one line,
 * in the order of the ways ("from above: Regal 3 Boden, Regal 4 Deckel"). Parts without a free way are not named
 * here: insertionLines says what is wrong with them.
 */
export function insertionWayLines(list: PartInsertion[], step: number, t: Translate, nameOf: (id: string) => string): StepLine[] {
  const by = new Map<InsertWay, string[]>()
  for (const p of list) {
    const way = p.step === step ? wayIn(p) : undefined
    if (way) by.set(way, [...(by.get(way) ?? []), p.id])
  }
  return INSERT_WAYS.filter((w) => by.has(w)).map((w) => ({
    warn: false,
    text: t('montage.insert.way', { way: t(`montage.insert.from.${w}`), parts: by.get(w)!.map(nameOf).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(', ') })
  }))
}

/** The key dimensions to check at a step (its id), in words, the same in the window and the print; not ok asks for attention. */
export function keyDimensionStepLines(checks: KeyDimCheck[], stepId: string, t: Translate, lang: 'de' | 'en', nameOf: (id: string) => string): StepLine[] {
  return keyDimensionsAtStep(checks, stepId).map((c) => ({ warn: c.state !== 'ok', text: keyDimensionLine(c, t, lang, nameOf) }))
}

/**
 * A step's build state, check list, key dimensions to check and wall fixings as HTML (classes h3, ul.fx, .warn): the one
 * block the printed instruction and the workshop binder put on a step's page. Every text escaped.
 */
export function stepChecksHtml(
  project: Project, plan: AssemblyPlan, i: number, checks: InstructionChecks, t: Translate, lang: 'de' | 'en', nameOf: (id: string) => string
): string {
  const e = (v: string | number): string => escapeHtml(String(v))
  const step = plan.steps[i]
  if (!step) return ''
  const lineList = (lines: StepLine[], box = false): string =>
    `<ul class="fx"${box ? ' data-step-checks' : ''}>${lines.map((l) => `<li${l.warn ? ' class="warn"' : ''}>${box ? '☐ ' : ''}${e(l.text)}</li>`).join('')}</ul>`
  const state = checks.states?.find((x) => x.step === i)
  const list = checks.lists?.[i]
  const keys = checks.keyDims ? keyDimensionStepLines(checks.keyDims, step.step.id, t, lang, nameOf) : []
  const fixings = wallFixingLines(step.boards.map((p) => p.board), t, nameOf, lang)
  // how the parts come in: what is wrong first, then the way of each part that has one
  const insert = checks.insertion ? [...insertionLines(checks.insertion, i, t, nameOf), ...insertionWayLines(checks.insertion, i, t, nameOf)] : []
  const design = checks.design?.[i] ?? []
  return [
    state ? `<h3>${e(t('montage.state.title'))}</h3>${lineList(buildStateLines(state, t, nameOf))}` : '',
    insert.length ? `<h3${insert.some((l) => l.warn) ? ' class="warn"' : ''}>${e(t('montage.insert.title'))}</h3>${lineList(insert)}` : '',
    list ? `<h3>${e(t('montage.check.title'))}</h3>${lineList(checkLines(list, t, nameOf, lang))}` : '',
    keys.length ? `<h3>${e(t('keyDims.stepChecks'))}</h3>${lineList(keys, true)}` : '',
    fixings.length ? `<h3>${e(t('montage.wallFixings'))}</h3><ul class="fx">${fixings.map((x) => `<li>${e(x)}</li>`).join('')}</ul>` : '',
    design.length ? `<h3>${e(t('design.step.title'))}</h3>${lineList(design)}` : ''
  ].join('')
}

/** Builds the whole HTML document for printHtml. `reach`: fasteners a part installed before is in the way of
 *  (utils/drillingReach), said on the page of their step. */
export function assemblyInstructionHtml(
  project: Project,
  plan: AssemblyPlan,
  images: InstructionImages,
  t: Translate,
  lang: 'de' | 'en',
  reach: ReachProblem[] = [],
  /** Per step (by index): its build state, its check list and the key dimensions to check (instructionChecks), printed on its page when given */
  checks: InstructionChecks = {}
): string {
  const unit = project.displayUnit
  const e = (v: string | number): string => escapeHtml(String(v))
  const dims = (p: PartLine): string => `${formatNumber(p.length, unit, lang)} × ${formatNumber(p.width, unit, lang)} × ${formatNumber(p.thickness, unit, lang)}`
  const material = (id: string): string => {
    const m = getMaterialById(id, project.customMaterials)
    return m ? (lang === 'de' ? m.name : m.nameEn) : id
  }
  const picture = (src: string | undefined, alt: string): string => instructionPicture(src, alt, images)

  // Part labels ("Regal 2", utils/partLabel): the same as in the cutting list and on the parts
  const boardsOf = (list: { board: Board }[]): Board[] => list.map((p) => p.board)
  const allParts = partLines([...plan.steps.flatMap((s) => boardsOf(s.boards)), ...boardsOf(plan.unplanned)])
  const labels = partLabels(project.assemblies)
  const labelOf = (p: PartLine): string => joinLabels(p.boardIds.map((id) => labels.get(id) ?? ''))

  const dimHeader = `${t('dlg.length')} × ${t('dlg.width')} × ${t('dlg.thickness')} (${unit})`
  const partsTable = (lines: PartLine[], full: boolean): string => `<table><thead><tr>
<th>${e(t('montage.nr'))}</th><th class="r">${e(t('cutting.qty'))}</th><th>${e(t('board.name'))}</th><th>${e(dimHeader)}</th>${full ? `<th>${e(t('board.material'))}</th><th>${e(t('role.label'))}</th>` : ''}
</tr></thead><tbody>${lines.map((p) => `<tr><td class="nr">${e(labelOf(p))}</td><td class="r"><b>${p.qty} ×</b></td><td>${e(p.name)}</td><td>${e(dims(p))}</td>${
    full ? `<td>${e(material(p.materialId))}</td><td>${p.role ? e(t(roleKey(p.role))) : ''}</td>` : ''}</tr>`).join('')}</tbody></table>`
  const fastenerList = (lines: FastenerLine[], empty: string): string => lines.length === 0
    ? `<p class="muted">${e(empty)}</p>`
    : `<ul class="fx">${lines.map((l) => `<li><b>${l.qty} ×</b> ${e(fastenerLabel(l, t, lang))}${l.note ? `<span class="note">, ${e(l.note)}</span>` : ''}</li>`).join('')}</ul>`

  // the hardware on the parts, with what is bought with it (utils/assemblySteps hardwareLines)
  const hardwareList = (lines: HardwareLine[], empty: string): string => lines.length === 0
    ? (empty ? `<p class="muted">${e(empty)}</p>` : '')
    : `<ul class="fx">${lines.map((l) => `<li><b>${l.qty} ×</b> ${e(hardwareLabel(l, t, lang))}${l.accessories.map((a) =>
      `<br><span class="note">+ ${e(a.qty.toLocaleString(lang))} × ${e(a.name)}${a.articleNo ? ` (${e(t('montage.articleNo', { no: a.articleNo }))})` : ''}</span>`).join('')}</li>`).join('')}</ul>`

  const total = plan.steps.length
  const partWord = (id: string): string => {
    const b = project.assemblies.flatMap((a) => a.boards).find((x) => x.id === id)
    return b ? partTitle(labels.get(id), b.name) : id
  }
  const reachList = (i: number): string => {
    const list = reach.filter((r) => r.step === i)
    if (!list.length) return ''
    return `<h3 class="warn">${e(t('montage.reachTitle'))}</h3><ul class="fx">${list.map((r) => `<li class="warn">${e(t(r.sameStep ? 'montage.reachSameStep' : 'montage.reachBlocked', {
      fastener: t(`joints.f_${r.fastenerType}`), part: partWord(r.throughId), blocker: partWord(r.blockerId), step: r.blockerStep + 1, count: r.count
    }))}</li>`).join('')}</ul><p class="muted">${e(t('montage.reachLimits', { reach: TOOL_REACH_MM, diameter: TOOL_DIAMETER_MM }))}</p>`
  }
  // the build state, the check list, the key dimensions and the wall fixings of a step: the block the binder prints too
  const stateOf = (i: number): string => stepChecksHtml(project, plan, i, checks, t, lang, partWord)
  const cover = `<section class="cover">
<h1>${e(project.name)}</h1>
<h2>${e(t('montage.instruction'))}</h2>
${picture(images.overview, project.name)}
<h3>${e(t('montage.partsAll'))}</h3>
${partsTable(allParts, true)}
<h3>${e(t('montage.fastenersAll'))}</h3>
${fastenerList(fastenerLines([...plan.steps.flatMap((s) => s.joints), ...plan.unplannedJoints], false), t('montage.noFasteners'))}
<h3>${e(t('montage.hardwareAll'))}</h3>
${hardwareList(hardwareLines([...plan.steps.flatMap((s) => boardsOf(s.boards)), ...boardsOf(plan.unplanned)], project.customHardware), t('montage.noHardwareAll'))}
${plan.unplanned.length ? `<p class="warn">${e(t('montage.unplannedCount', { count: plan.unplanned.length }))}</p>` : ''}
</section>`

  const steps = plan.steps.map((s, i) => `<section class="step">
<h2><span class="n">${i + 1}</span>${e(s.step.title)}<small>${e(t('montage.stepOf', { n: i + 1, total }))}</small></h2>
${s.step.note ? `<p class="note">${e(s.step.note)}</p>` : ''}
${picture(images.steps[i], s.step.title)}
<div class="cols">
<div><h3>${e(t('montage.parts'))}</h3>${s.boards.length ? partsTable(partLines(boardsOf(s.boards)), false) : `<p class="muted">${e(t('montage.noParts'))}</p>`}</div>
<div><h3>${e(t('montage.fasteners'))}</h3>${fastenerList(fastenerLines(s.joints), t('montage.noFasteners'))}${reachList(i)}
<h3>${e(t('montage.hardware'))}</h3>${hardwareList(hardwareLines(boardsOf(s.boards), project.customHardware), t('montage.noHardware'))}</div>
</div>
${stateOf(i)}
</section>`)

  const unplanned = plan.unplanned.length ? `<section class="step">
<h2>${e(t('montage.unplanned'))}</h2>
${partsTable(partLines(boardsOf(plan.unplanned)), false)}
${plan.unplannedJoints.length ? `<h3>${e(t('montage.unplannedJoints', { count: plan.unplannedJoints.length }))}</h3>${fastenerList(fastenerLines(plan.unplannedJoints), '')}` : ''}
</section>` : ''

  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${e(project.name)} - ${e(t('montage.instruction'))}</title>
<style>
@page{size:A4;margin:12mm}
body{font:11px/1.4 sans-serif;color:#111;margin:0}
section{break-after:page;page-break-after:always}
section:last-child{break-after:auto;page-break-after:auto}
h1{font-size:22px;margin:0}
h2{font-size:16px;margin:0 0 8px;display:flex;align-items:center;gap:8px}
h2 small{margin-left:auto;font-size:10px;font-weight:normal;color:#666}
h3{font-size:10px;margin:12px 0 4px;text-transform:uppercase;letter-spacing:.06em;color:#555}
.n{display:inline-block;min-width:30px;height:30px;border-radius:50%;background:#111;color:#fff;text-align:center;line-height:30px;font-size:15px}
img{display:block;width:100%;max-height:125mm;object-fit:contain;border:1px solid #ddd;margin:6px 0}
table{border-collapse:collapse;width:100%}
th,td{border:1px solid #ccc;padding:3px 5px;text-align:left;vertical-align:top}
th{background:#f0f0f0}
.r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.nr{white-space:nowrap;font-weight:bold}
.cols{display:grid;grid-template-columns:3fr 2fr;gap:12px}
ul.fx{list-style:none;padding:0;margin:0}
ul.fx li{padding:3px 0;border-bottom:1px solid #eee}
.note{color:#555}
p.note{background:#f3f4f6;border-left:3px solid #6b7280;padding:4px 8px;color:#111;white-space:pre-line}
.muted{color:#888;font-style:italic}
.warn{color:${STATE_COLORS.warning.print};font-weight:bold}
</style></head>
<body>${cover}${steps.join('')}${unplanned}</body></html>`
}
