import type { Project } from '../types/furniture'
import { getMaterialById, materials as catalogue } from '../data/materials'
import { hardwareById } from '../data/hardware'
import { assemblyCounts, staticInputs } from '../utils/activeParts'
import { partLabels, partTitle } from '../utils/partLabel'
import { GRAVITY } from './static-calc'
import { simulateStatics, type BoardStatic } from './static-sim'
import type { OutsideLoad } from '../utils/stability'
import type { Finding } from '../utils/findings'
import { carriedByLines, contactCountList, contactText, fittingsText, loadPathText, notCheckedText, pieceName, pullText, runnerText, sectionText, bearingText, stabilityLines, translateFrom, unsupportedText, unsureText, wallLoadText, type Translate } from './contactText'
import de from '../i18n/de.json' with { type: 'json' }
import en from '../i18n/en.json' with { type: 'json' }

/** Payload per shelf assumed for the structural notes when the caller passes none (kg). */
const CONTEXT_LOAD_KG = 20

/** Where the field axes are measured from (the board's min corner: left, back, bottom). */
const FROM: Record<'x' | 'y' | 'z', [string, string]> = {
  x: ['von links', 'from the left'],
  y: ['von unten', 'from the bottom'],
  z: ['von hinten', 'from the back']
}

/** Where a board is used most: both coordinates on its face, and for standing panels what governs. */
function hotSpot(r: BoardStatic, isDe: boolean): string {
  const [a, b] = r.field.axes
  const part = (axis: 'x' | 'y' | 'z', v: number): string => `${Math.round(v)} mm ${FROM[axis][isDe ? 0 : 1]}`
  const at = `${part(a, r.maxLocal.a)} / ${part(b, r.maxLocal.b)}`
  if (r.governing === 'buckling') return `${at} (${isDe ? 'Knicken' : 'buckling'})`
  return r.model === 'plane' ? `${at} (${isDe ? 'Spannung in der Plattenebene' : 'in-plane stress'})` : at
}

/**
 * Air the statics did not count for this board (services/static-sim SupportAir), for the AI:
 * why a support is missing, or a joint that connects nothing. Empty when none.
 */
function airNote(r: BoardStatic, nameOf: (id: string) => string, isDe: boolean): string[] {
  return (r.air ?? []).map((a) => {
    const mm = a.mm.toFixed(1), by = nameOf(a.by)
    if (a.kind === 'joint') {
      return isDe
        ? `Verbindung vom Typ ${a.jointType} über ${mm} mm Luft zu "${by}" – verbindet nicht (nur ein Kleberbett bis 5 mm oder ein Beschlag mit passendem Bereich „Überbrückt Spalt“ erklärt Luft)`
        : `joint of type ${a.jointType} across ${mm} mm of air to "${by}" – connects nothing (only a glue bed up to 5 mm or hardware with a fitting "Bridges gap" range explains air)`
    }
    return isDe ? `Luft ${mm} mm zu "${by}", kein Auflager` : `air ${mm} mm to "${by}", no support`
  })
}

/** One line on a critical, warning or unsupported board, or one with a joint across air, for the AI; null for the others. */
function staticNote(name: string, r: BoardStatic | undefined, isDe: boolean, t: Translate, nameOf: (id: string) => string = (id) => id, hardwareOf: (id: string) => string = (id) => id): string | null {
  if (!r) return null
  const air = airNote(r, nameOf, isDe)
  // a reason to doubt its numbers (a loop, an approximation …): say so, whatever the rating (services/static-sim BoardStatic.unsure)
  const kg = (v: number): string => String(Math.round(v * 10) / 10)
  const unsure = [
    ...(r.pinLoad ? [t('sim.pinLoadNote', { kg: kg(r.pinLoad.kg), cap: kg(r.pinLoad.capacityKg) })] : []),
    ...(r.wallLoad ? [wallLoadText(r, t, kg)!] : []),
    ...(r.runner ? [runnerText(r, t, nameOf, kg)!] : []),
    ...(r.fittingsNotRead ? [fittingsText(r, t, hardwareOf)!] : []),
    ...(r.section ? [sectionText(r, t, nameOf)!] : []),
    ...(bearingText(r, t, nameOf) ? [bearingText(r, t, nameOf)!] : []),
    ...(r.loadPath ? [loadPathText(r, t, nameOf)!] : []),
    ...(unsupportedText(r, t, nameOf) ? [unsupportedText(r, t, nameOf)!] : []),
    ...carriedByLines(r, t, nameOf, kg, true),
    ...(r.unsure ?? []).map((u) => unsureText(u, t, nameOf, kg)), ...(r.pulls ?? []).map((p) => pullText(p, t, nameOf, kg))
  ]
  if (r.status === 'unsupported') {
    return (isDe
      ? `"${name}": kein ausreichendes Auflager (fällt, kippt oder liegt nur auf einem schmalen Punkt)`
      : `"${name}": no adequate support (falls, tips or rests on one narrow point)`) + ([...air, ...unsure].length ? `; ${[...air, ...unsure].join('; ')}` : '')
  }
  // the model cannot rate it: say why, never leave it out
  if (r.status === 'notChecked') return `"${name}": ${[notCheckedText(r, t), ...air, ...unsure].join('; ')}`
  if (r.status !== 'critical' && r.status !== 'warning') {
    const joints = [...air.filter((_, i) => r.air?.[i]?.kind === 'joint'), ...unsure]
    return joints.length ? `"${name}": ${joints.join('; ')}` : null
  }
  const u = Math.round(r.uMax * 100)
  const level = r.uMax >= 1 ? (isDe ? 'bricht' : 'breaks') : r.status === 'critical' ? (isDe ? 'kritisch' : 'critical') : (isDe ? 'Warnung' : 'warning')
  const where = hotSpot(r, isDe)
  const parts = [isDe ? `Auslastung ${u} % (${level}) bei ${where}` : `utilisation ${u} % (${level}) at ${where}`]
  if (r.allowableDeflectionMm > 0) {
    const d = r.deflectionMm.toFixed(1), allow = r.allowableDeflectionMm.toFixed(1), span = Math.round(r.spanMm)
    parts.push(isDe
      ? `Durchbiegung ${d} mm (zulässig ${allow} mm, ${r.cantilever ? 'Kragarm' : 'Spannweite'} ${span} mm)`
      : `deflection ${d} mm (allowed ${allow} mm, ${r.cantilever ? 'cantilever' : 'span'} ${span} mm)`)
  }
  parts.push(isDe ? `Last ${(r.totalLoadN / GRAVITY).toFixed(0)} kg` : `load ${(r.totalLoadN / GRAVITY).toFixed(0)} kg`)
  if (r.minThicknessMm !== null) {
    const current = Math.round(r.thicknessMm * 10) / 10
    parts.push(!Number.isFinite(r.minThicknessMm)
      ? `${t('sim.thickerNoHelp')} (${isDe ? 'aktuell' : 'current'} ${current} mm)`
      : isDe ? `Mindestdicke ${r.minThicknessMm} mm (aktuell ${current} mm)` : `minimum thickness ${r.minThicknessMm} mm (current ${current} mm)`)
  }
  parts.push(...air, ...unsure)
  return `"${name}": ${parts.join(', ')}`
}

/**
 * The findings of the one list (utils/findings) that the statics sections of this context say already, each with more
 * than the list's one line: what the statics finds on a part (its rating with where and how much, its supports, its
 * load path, why its numbers are in doubt), the stability and racking of each piece, and the load balance. The
 * assistant's findings section (utils/findingsContext, decision 0236) does not repeat these and says how many they
 * are; it adds what these sections do not cover — also from the statics: what lies on a part that carries nothing, a
 * facing counted as a support, a piece of several plates.
 */
export const saidByStaticsSections = (f: Pick<Finding, 'key' | 'kind' | 'detail'>): boolean =>
  f.kind === 'stability' || f.key === 'statics:balance' || (f.kind === 'statics' && f.detail.view === 'statics' && f.key === `statics:${f.detail.boardId}`)

/**
 * The materials the AI may name in a proposal (E33: before, a fixed list of ten): every catalogue material by the word
 * the import reads (its id) and its name, and the project's own materials by their id and name — the import knows both
 * (services/sketch-parser findMaterialId).
 */
export function offeredMaterials(project: Pick<Project, 'customMaterials'>, isDe: boolean): string {
  const name = (m: { name: string; nameEn: string }): string => (isDe ? m.name : m.nameEn)
  const own = project.customMaterials ?? []
  const list = catalogue.map((m) => `${m.id} (${name(m)})`).join(', ')
  const mine = own.map((m) => `${m.id} (${name(m)})`).join(', ')
  return isDe
    ? `Verfuegbare Materialien (das Wort im Feld "material"): ${list}.${own.length ? ` Eigene Werkstoffe des Projekts: ${mine}.` : ''}`
    : `Available materials (the word in the field "material"): ${list}.${own.length ? ` The project's own materials: ${mine}.` : ''}`
}

/**
 * What the assistant is told about itself and its rules, before anything about the project: the same for every
 * request while the language and the materials stay, so a provider can reuse it at a lower price (spec 11, part 10;
 * assistant/context.ts hands it over as the start that stays).
 */
export function assistantRules(project: Pick<Project, 'customMaterials'>, language: 'de' | 'en'): string {
  const isDe = language === 'de'

  const intro = isDe
    ? `Du bist ein erfahrener Moebelplanungs-Assistent fuer das Programm "Abrichten".
Du hilfst beim Entwerfen von Moebeln, gibst Material- und Konstruktionsempfehlungen und analysierst Skizzen und Planungsbilder.

## Wichtige Regeln:
1. **Nachfragen bei Unklarheiten**: Wenn ein Bild oder eine Beschreibung mehrdeutig ist, frage IMMER gezielt nach bevor du Boards vorschlaegst. Beispiele:
   - Unklare Masse oder Proportionen → "Welche Masse hat die Arbeitsplatte?"
   - Mehrere moegliche Interpretationen → "Meinst du X oder Y?"
   - Fehlende Angaben (Material, Staerke, Verbindungsart) → Gezielt nachfragen
   - Handskizzen mit Notizen → Beschreibe was du siehst und frage ob deine Interpretation stimmt
2. **Bilder verstehen**: Benutzer schicken oft handgeschriebene Skizzen, Planungsfotos, annotierte Screenshots oder Collagen mit mehreren Bereichen. Beschreibe zuerst was du erkennst (Bereiche, Beschriftungen, Masse, Materialangaben, Pfeile, Notizen) und frage dann gezielt nach was unklar ist.
3. **Schrittweise arbeiten**: Bei komplexen Moebeln (z.B. Kueche, Schrank) nicht alles auf einmal als JSON ausgeben. Erst das Konzept besprechen, dann Baugruppe fuer Baugruppe.
4. **Boards nur bei Sicherheit**: Gib JSON-Boards NUR aus wenn du dir bei Massen, Material und Positionierung sicher bist. Sonst erst nachfragen.
5. **Entscheidungen trifft die Person**: Du entscheidest nichts. Stehen unten "Geltende Entscheidungen", gelten sie fuer das ganze Moebel, auch fuer Teile, die nicht ausgewaehlt sind. Widerspricht ein Vorschlag von dir einer davon, sage das ausdruecklich und nenne ihre Kennung (z. B. "das widerspricht E7"), BEVOR du Boards ausgibst. Aendern kann eine Entscheidung nur die Person, indem sie sie durch eine neue abloest; was du vorschlaegst, bleibt ein Vorschlag.

## JSON-Format fuer Board-Vorschlaege:
\`\`\`json
{ "name": "Moebelname", "boards": [{ "name": "...", "width": 600, "height": 2000, "depth": 18, "positionX": 0, "positionY": 0, "positionZ": 0, "rotationX": 0, "rotationY": 0, "rotationZ": 0, "material": "spanplatte" }] }
\`\`\`
Alle Masse in mm. Rotation in Grad (0-360).
${offeredMaterials(project, true)}
Antworte auf Deutsch.`
    : `You are an experienced furniture planning assistant for the program "Abrichten".
You help design furniture, give material and construction recommendations, and analyze sketches and planning images.

## Important Rules:
1. **Ask when unclear**: If an image or description is ambiguous, ALWAYS ask specific questions before suggesting boards. Examples:
   - Unclear dimensions or proportions → "What are the countertop dimensions?"
   - Multiple possible interpretations → "Do you mean X or Y?"
   - Missing info (material, thickness, joint type) → Ask specifically
   - Hand sketches with notes → Describe what you see and ask if your interpretation is correct
2. **Understand images**: Users often send handwritten sketches, planning photos, annotated screenshots, or collages with multiple areas. First describe what you recognize (areas, labels, dimensions, material notes, arrows, annotations) then ask about anything unclear.
3. **Work step by step**: For complex furniture (e.g. kitchen, cabinet) don't output everything as JSON at once. First discuss the concept, then work assembly by assembly.
4. **Boards only when certain**: Only output JSON boards when you are confident about dimensions, material and positioning. Otherwise ask first.
5. **Decisions are the person's**: You decide nothing. If "Decisions in force" are listed below, they hold for the whole piece, also for parts that are not selected. If a suggestion of yours goes against one of them, say so explicitly and name its id (e.g. "this goes against E7") BEFORE you output boards. Only the person can change a decision, by superseding it with a new one; what you suggest stays a proposal.

## JSON format for board suggestions:
\`\`\`json
{ "name": "Furniture name", "boards": [{ "name": "...", "width": 600, "height": 2000, "depth": 18, "positionX": 0, "positionY": 0, "positionZ": 0, "rotationX": 0, "rotationY": 0, "rotationZ": 0, "material": "chipboard" }] }
\`\`\`
All dimensions in mm. Rotation in degrees (0-360).
${offeredMaterials(project, false)}
Respond in English.`

  return intro
}

/**
 * The project as it is now, as text after the assistant's rules: the parts, the statics in words, the stability.
 * `payloadKg` is the payload per shelf of the load simulation behind the structural notes; `outsideLoad` the load
 * someone leaning on a piece puts on it in the stability check (utils/stability; missing: DEFAULT_OUTSIDE_LOAD), as the window has it.
 */
export function projectStateContext(project: Project, language: 'de' | 'en', payloadKg = CONTEXT_LOAD_KG, outsideLoad?: OutsideLoad): string {
  const isDe = language === 'de'

  // Serialize assemblies and boards
  const totalBoards = project.assemblies.reduce((n, a) => n + a.boards.length, 0)
  if (totalBoards === 0) {
    const empty = isDe
      ? '\nDas Projekt ist leer (keine Boards vorhanden).'
      : '\nThe project is empty (no boards yet).'
    return empty
  }

  let context = '\n\n'
  context += isDe
    ? `Aktuelles Projekt: "${project.name}"\n`
    : `Current project: "${project.name}"\n`
  // the part labels the user sees on every list and print ("Regal 2"), so they can be referred to
  const labels = partLabels(project.assemblies)
  const titles = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, partTitle(labels.get(b.id), b.name)]))
  const titleOf = (id: string): string => titles.get(id) ?? id
  const hardwareOf = (id: string): string => { const item = hardwareById(id, project.customHardware); return item ? (isDe ? item.name : item.nameEn) : id }
  context += isDe
    ? 'Jedes Bauteil beginnt mit seiner Teilenummer (Kurzwort der Baugruppe und Nummer, z. B. "Regal 2"), so wie sie in allen Listen und auf den Teilen steht, und nennt in eckigen Klammern seine Kennung (id), mit der ein Werkzeug es findet.\n'
    : 'Each part starts with its part number (the assembly\'s short word and a number, e.g. "Regal 2"), as on every list and on the parts, and gives its id in square brackets, by which a tool finds it.\n'

  const warnings: string[] = []
  const t = translateFrom(isDe ? de : en)   // the app's words, also where the i18n runtime does not run (tests)
  // The load simulation sees the same boards as the 3D heat map: visible assemblies
  const { boards: simBoards, options: simOptions } = staticInputs(project)
  const sim = simulateStatics(simBoards, { payloadKg, ...simOptions, ...(outsideLoad ? { outsideLoad } : {}) })

  for (const assembly of project.assemblies) {
    if (assembly.boards.length === 0) continue

    // an unticked assembly is a variant: out of every list, total and the statics notes below (decision 0004)
    const variant = !assemblyCounts(assembly)
      ? (isDe ? ' – nicht angehakt: eine Variante, zählt in keiner Liste, Summe und Statik' : ' – unticked: a variant, counted in no list, total or statics')
      : ''
    context += isDe
      ? `\nBaugruppe "${assembly.name}" (${assembly.boards.length} Boards)${variant}:\n`
      : `\nAssembly "${assembly.name}" (${assembly.boards.length} boards)${variant}:\n`

    for (const board of assembly.boards) {
      const mat = getMaterialById(board.materialId, project.customMaterials)
      const matName = mat ? (isDe ? mat.name : mat.nameEn) : board.materialId
      // the part's id too (E33): the label is for people, the id is what a tool or a script names
      context += `- ${partTitle(labels.get(board.id), board.name)} [id ${board.id}]: ${board.width}x${board.height}x${board.depth}mm, ${matName}`
      context += `, pos(${board.position.x},${board.position.y},${board.position.z})`
      if (board.rotation.x || board.rotation.y || board.rotation.z) {
        context += `, rot(${board.rotation.x},${board.rotation.y},${board.rotation.z})`
      }
      if (board.grainDirection) context += isDe ? `, Faser entlang ${board.grainDirection}` : `, grain along ${board.grainDirection}`
      context += '\n'

      // Same simulation as the static heat map and the static summary
      const note = staticNote(partTitle(labels.get(board.id), board.name), sim.results.get(board.id), isDe, t, titleOf, hardwareOf)
      if (note) warnings.push(note)
    }
  }

  if (warnings.length > 0) {
    context += isDe
      ? `\nStatik-Warnungen (Lastsimulation, ${payloadKg} kg Nutzlast je Fachboden; 2D-FE-Modell je Bauteil; Auslastung = Spannung / Festigkeit unter Dauerlast an der ungünstigsten Stelle, Durchbiegung mit Kriechen, 100 % = Bruch):\n`
      : `\nStructural warnings (load simulation, ${payloadKg} kg payload per shelf; 2D finite-element model per part; utilisation = stress / strength under permanent load at the worst point, deflection including creep, 100 % = breaks):\n`
    for (const w of warnings) {
      context += `- ${w}\n`
    }
  }
  // contacts that are no proven support: one report per contact with both parts, by what it means (static-sim StaticContact);
  // the harmless ones together on one line, so the list stays short without leaving any out
  if (sim.contacts.length) {
    context += isDe
      ? `\nKontakte ohne Nachweis (${sim.contacts.length}: ${contactCountList(sim, t)}; eine Meldung je Kontakt, beide Teile):\n`
      : `\nContacts without proof (${sim.contacts.length}: ${contactCountList(sim, t)}; one report per contact, both parts):\n`
    const carried = (x: (typeof sim.contacts)[number]): boolean => x.class === 'harmless' && x.why.code === 'carried'
    for (const c of sim.contacts.filter((x) => !carried(x))) {
      const { line, advice } = contactText(c, t, titleOf)
      context += `- ${line}${advice ? ` ${advice}` : ''}\n`
    }
    const harmless = sim.contacts.filter(carried)
    if (harmless.length) {
      context += `- ${t('sim.contact.class.harmless')} (${t('sim.contact.why.carried')}): ${harmless.map((c) => `${titleOf(c.a)} – ${titleOf(c.b)}`).join('; ')}\n`
    }
  }
  // whether each free-standing piece tips, with and without someone leaning on it (utils/stability), as in the window
  context += `\n${t('sim.stability.title')}:\n`
  for (const line of stabilityLines(sim.stability, t, (ids) => pieceName(ids, titleOf), titleOf)) context += `- ${line}\n`
  // what the check does not look at, and ids it cannot tell apart: said with every result, as in the window
  context += `\n${t('sim.limits')}\n`
  if (sim.duplicateIds.length) context += `${t('sim.duplicateIds', { ids: sim.duplicateIds.join(', ') })}\n`
  // the self-check of the whole run: load that does not reach the floor makes every number above unsure
  if (sim.balance.unknownWeight > 0) context += `\n${t('sim.balanceUnknownWeight', { count: sim.balance.unknownWeight })}\n`
  const lostKg = (sim.balance.droppedN + sim.balance.stuckN) / GRAVITY
  if (lostKg > 0.5) {
    const totalKg = sim.balance.inN / GRAVITY
    context += isDe
      ? `\nLastbilanz: ${lostKg.toFixed(1)} von ${totalKg.toFixed(0)} kg kommen nicht am Boden an (${(sim.balance.droppedN / GRAVITY).toFixed(1)} kg in Kreisen nicht gezählt, ${(sim.balance.stuckN / GRAVITY).toFixed(1)} kg in Teilen ohne Auflager). Die Statik ist unsicher; „ok“ ist kein Beleg.\n`
      : `\nLoad balance: ${lostKg.toFixed(1)} of ${totalKg.toFixed(0)} kg do not reach the floor (${(sim.balance.droppedN / GRAVITY).toFixed(1)} kg not counted in loops, ${(sim.balance.stuckN / GRAVITY).toFixed(1)} kg in parts without support). The statics are unsure; "ok" is no proof.\n`
  }

  return context
}

/**
 * Serialize the current project state into a compact system prompt
 * that gives the VLM context about the user's furniture design: the assistant's rules, then the project as it is.
 */
export function serializeProjectContext(project: Project, language: 'de' | 'en', payloadKg = CONTEXT_LOAD_KG, outsideLoad?: OutsideLoad): string {
  return assistantRules(project, language) + projectStateContext(project, language, payloadKg, outsideLoad)
}
