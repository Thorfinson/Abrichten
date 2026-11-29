import type { AttachedHardware, Board, CustomHardwareItem, DrawerBoxRules, HardwareAccessory } from '../types/furniture'

export type HardwareCategory = 'hinges' | 'slides' | 'shelfPins' | 'handles' | 'camLocks'
/** The categories the app knows, in the order of the catalogue's tabs */
export const HARDWARE_CATEGORIES: readonly HardwareCategory[] = ['hinges', 'slides', 'shelfPins', 'handles', 'camLocks']
/** A project item's category the app does not know (any text loads): kept as it is, shown as "other" */
export const isKnownCategory = (c: string): c is HardwareCategory => (HARDWARE_CATEGORIES as readonly string[]).includes(c)

export interface HardwareItem {
  id: string
  category: HardwareCategory
  name: string
  nameEn: string
  manufacturer: string
  /** Diameter of cup/mounting hole in mm */
  drillingDiameter?: number
  /** Cup depth for hinges (mm) */
  cupDepth?: number
  /** Opening angle for hinges (degrees) */
  openingAngle?: number
  /** Total length in mm */
  length?: number
  /** Width in mm */
  width?: number
  /** Centre distance of a handle's two screw holes (mm) */
  holeSpacingMm?: number
  /** Load capacity in kg */
  loadCapacityKg?: number
  /** Extension type: full / partial */
  extensionType?: 'full' | 'partial'
  /** Typical unit price EUR */
  unitPrice: number
  /** The gap it bridges between its board and the neighbour, from–to mm (see CustomHardwareItem.bridgesMm) */
  bridgesMm?: [number, number]
  /** The maker's article number. The built-in items carry none: they name no exact variant (extension,
   *  soft close, side height), and article numbers change; the project's own items carry it (decision 0050). */
  articleNo?: string
  /** Nominal length in mm (a runner's NL, the length class in its name) */
  nominalLengthMm?: number
  /** What is bought with it (see CustomHardwareItem.accessories) */
  accessories?: HardwareAccessory[]
  /** A runner's rules for the drawer box (see CustomHardwareItem.drawerBox). None of the built-in runners
   *  has them: they name no exact variant, so the values could not be taken from a maker's table. */
  drawerBox?: DrawerBoxRules
}

export const hardwareItems: HardwareItem[] = [
  // Topfscharniere
  {
    id: 'blum-clip-top-107',
    category: 'hinges',
    name: 'Blum CLIP top 107°',
    nameEn: 'Blum CLIP top 107°',
    manufacturer: 'Blum',
    drillingDiameter: 35,
    cupDepth: 12.5,
    openingAngle: 107,
    unitPrice: 3.20
  },
  {
    id: 'blum-clip-top-110',
    category: 'hinges',
    name: 'Blum CLIP top 110°',
    nameEn: 'Blum CLIP top 110°',
    manufacturer: 'Blum',
    drillingDiameter: 35,
    cupDepth: 12.5,
    openingAngle: 110,
    unitPrice: 3.50
  },
  {
    id: 'hettich-sensys-110',
    category: 'hinges',
    name: 'Hettich Sensys 110°',
    nameEn: 'Hettich Sensys 110°',
    manufacturer: 'Hettich',
    drillingDiameter: 35,
    cupDepth: 11,
    openingAngle: 110,
    unitPrice: 4.80
  },
  {
    id: 'grass-tiomos-110',
    category: 'hinges',
    name: 'Grass Tiomos 110°',
    nameEn: 'Grass Tiomos 110°',
    manufacturer: 'Grass',
    drillingDiameter: 35,
    cupDepth: 11.5,
    openingAngle: 110,
    unitPrice: 4.20
  },
  // Schubladensysteme
  {
    id: 'blum-tandem-450',
    category: 'slides',
    name: 'Blum TANDEM 450mm',
    nameEn: 'Blum TANDEM 450mm',
    manufacturer: 'Blum',
    length: 450,
    nominalLengthMm: 450,
    loadCapacityKg: 30,
    extensionType: 'full',
    unitPrice: 18.50
  },
  {
    id: 'blum-tandem-500',
    category: 'slides',
    name: 'Blum TANDEM 500mm',
    nameEn: 'Blum TANDEM 500mm',
    manufacturer: 'Blum',
    length: 500,
    nominalLengthMm: 500,
    loadCapacityKg: 30,
    extensionType: 'full',
    unitPrice: 19.80
  },
  {
    id: 'grass-nova-pro-500',
    category: 'slides',
    name: 'Grass Nova Pro 500mm',
    nameEn: 'Grass Nova Pro 500mm',
    manufacturer: 'Grass',
    length: 500,
    nominalLengthMm: 500,
    loadCapacityKg: 40,
    extensionType: 'full',
    unitPrice: 22.00
  },
  {
    id: 'hettich-arcitech-500',
    category: 'slides',
    name: 'Hettich ArciTech 500mm',
    nameEn: 'Hettich ArciTech 500mm',
    manufacturer: 'Hettich',
    length: 500,
    nominalLengthMm: 500,
    loadCapacityKg: 50,
    extensionType: 'full',
    unitPrice: 25.00
  },
  // Regalbodenträger
  {
    id: 'shelf-pin-5mm',
    category: 'shelfPins',
    name: 'Regalbodenträger 5mm',
    nameEn: 'Shelf Pin 5mm',
    manufacturer: 'Generic',
    drillingDiameter: 5,
    loadCapacityKg: 20,
    unitPrice: 0.15
  },
  {
    id: 'shelf-pin-5mm-chrome',
    category: 'shelfPins',
    name: 'Regalbodenträger 5mm verchromt',
    nameEn: 'Shelf Pin 5mm Chrome',
    manufacturer: 'Generic',
    drillingDiameter: 5,
    loadCapacityKg: 25,
    unitPrice: 0.25
  },
  // Griffe
  {
    id: 'griff-bar-128',
    category: 'handles',
    name: 'Bügelgriff 128mm Lochab.',
    nameEn: 'Bar Handle 128mm CC',
    manufacturer: 'Generic',
    length: 160,
    holeSpacingMm: 128,
    width: 12,
    drillingDiameter: 4,
    unitPrice: 2.80
  },
  {
    id: 'griff-bar-160',
    category: 'handles',
    name: 'Bügelgriff 160mm Lochab.',
    nameEn: 'Bar Handle 160mm CC',
    manufacturer: 'Generic',
    length: 192,
    holeSpacingMm: 160,
    width: 12,
    drillingDiameter: 4,
    unitPrice: 3.20
  },
  {
    id: 'griff-blende',
    category: 'handles',
    name: 'Griffblende 450mm',
    nameEn: 'Recessed Handle 450mm',
    manufacturer: 'Generic',
    length: 450,
    width: 30,
    unitPrice: 6.50
  },
  // Exzenterverbinder (Cam locks)
  {
    id: 'rafix-20',
    category: 'camLocks',
    name: 'Rafix 20 Exzenterverbinder',
    nameEn: 'Rafix 20 Cam Lock',
    manufacturer: 'Häfele',
    drillingDiameter: 20,
    unitPrice: 1.20
  },
  {
    id: 'minifix-15',
    category: 'camLocks',
    name: 'Minifix 15 Exzenterverbinder',
    nameEn: 'Minifix 15 Cam Lock',
    manufacturer: 'Häfele',
    drillingDiameter: 15,
    unitPrice: 0.95
  }
]

/** True when the board carries shelf pins (Bodenträger) — the one test, for the statics (a
 *  shelf resting on pins) and the boring list (32 mm rows only where pins are planned). */
export function hasShelfPins(board: Pick<Board, 'hardware'>, customHardware?: CustomHardwareItem[]): boolean {
  return carriesHardware(board, 'shelfPins', customHardware)
}

/** True for hardware that is not drilled into its own part but into the 32 mm rows of the side
 *  panels next to it (shelf pins on a shelf). */
export const drilledInRows = (category: string): boolean => category === 'shelfPins'

/**
 * The hardware item an id names: the project's own item first, then the catalogue, the same order as
 * for materials (data/materials getMaterialById). The one lookup for the cost list, the gap rule and
 * the category tests, so an id that is in both gives one item everywhere.
 */
export function hardwareById(id: string, customHardware?: CustomHardwareItem[]): HardwareItem | CustomHardwareItem | undefined {
  return customHardware?.find((i) => i.id === id) ?? hardwareItems.find((i) => i.id === id)
}

/**
 * The price of one piece of a hardware item, or undefined when none is given (decision 0272). A price of 0 counts as
 * none given: the project file cannot tell the two apart (loading turns a missing price into 0, the form saves an
 * empty field as 0), and a total must not read complete because a price was never typed.
 */
export function hardwarePrice(item: Pick<HardwareItem | CustomHardwareItem, 'unitPrice'> | undefined): number | undefined {
  return item && Number.isFinite(item.unitPrice) && item.unitPrice > 0 ? item.unitPrice : undefined
}

/**
 * The shelf pins on a board: how many in all, and the smallest load one carries (kg, the catalogue's
 * loadCapacityKg; the project's own pins have none). Read by the statics (services/static-sim), next to hasShelfPins.
 * Items are found as everywhere else (hardwareById: the project's own first).
 */
export function shelfPinCount(board: Pick<Board, 'hardware'>, customHardware?: CustomHardwareItem[]): { count: number; capacityKg?: number } {
  let count = 0, capacityKg: number | undefined
  for (const h of board.hardware ?? []) {
    if (!(h.quantity > 0)) continue
    const item = hardwareById(h.hardwareId, customHardware)
    if (item?.category !== 'shelfPins') continue
    count += h.quantity
    // only a catalogue item says what one pin carries
    const capacity = hardwareItems.includes(item as HardwareItem) ? (item as HardwareItem).loadCapacityKg : undefined
    if (capacity !== undefined) capacityKg = Math.min(capacityKg ?? Infinity, capacity)
  }
  return { count, ...(capacityKg !== undefined ? { capacityKg } : {}) }
}

/**
 * Whether the statics reads a fitting of this category as what holds a part: shelf pins (a shelf rests on them), slides
 * (a runner pair carries its drawer, decision 0121), handles (they hold nothing, so they are no missing connection).
 * Any other fitting on a part nothing holds (a hinge, a cam connector, a push-on fitting of the project's own) is
 * named as one the statics reads no connection from (services/static-sim BoardStatic.fittingsNotRead).
 */
export function readByStatics(category: string | undefined): boolean {
  return category === 'shelfPins' || category === 'slides' || category === 'handles'
}

/** True when the board carries hardware of this category (the project's own or the catalogue's, hardwareById). */
export function carriesHardware(board: Pick<Board, 'hardware'>, category: HardwareCategory, customHardware?: CustomHardwareItem[]): boolean {
  return (board.hardware ?? []).some((h) => h.quantity > 0 && hardwareById(h.hardwareId, customHardware)?.category === category)
}

/** Largest gap a hardware item may claim to bridge (mm). */
export const MAX_BRIDGES_MM = 100

/** A from–to range in mm as stored (both finite, 0 ≤ from ≤ to ≤ MAX_BRIDGES_MM, sorted), or undefined. */
export function cleanBridgesMm(v: unknown): [number, number] | undefined {
  if (!Array.isArray(v) || v.length !== 2) return undefined
  const [a, b] = v
  if (typeof a !== 'number' || typeof b !== 'number' || !Number.isFinite(a) || !Number.isFinite(b)) return undefined
  const lo = Math.min(a, b), hi = Math.max(a, b)
  return lo >= 0 && hi <= MAX_BRIDGES_MM ? [lo, hi] : undefined
}

/** Where the gap ranges come from: the project's own hardware, and the project's ranges for catalogue items. */
export interface BridgeRanges {
  customHardware?: CustomHardwareItem[]
  /** Project.hardwareBridges: the gap a catalogue item bridges in this project */
  hardwareBridges?: Record<string, [number, number]>
}

/** The gap a hardware item bridges, from–to mm: its own field (project hardware, which comes first as in
 *  hardwareById), else the project's range for a catalogue item, else the catalogue's. */
export function bridgesOf(hardwareId: string, ranges: BridgeRanges): [number, number] | undefined {
  const own = ranges.customHardware?.find((i) => i.id === hardwareId)
  if (own) return own.bridgesMm
  return ranges.hardwareBridges?.[hardwareId] ?? hardwareItems.find((i) => i.id === hardwareId)?.bridgesMm
}

/**
 * The hardware on this board that bridges a gap of `gapMm` (its range holds it), or
 * undefined: the one test whether hardware explains air between two boards (services/static-sim).
 */
export function bridgingHardware(board: Pick<Board, 'hardware'>, gapMm: number, ranges: BridgeRanges): string | undefined {
  const EPS = 1e-6
  return (board.hardware ?? []).find((h) => {
    if (!(h.quantity > 0)) return false
    const range = bridgesOf(h.hardwareId, ranges)
    return !!range && gapMm >= range[0] - EPS && gapMm <= range[1] + EPS
  })?.hardwareId
}

export function getHardwareByCategory(cat: HardwareCategory): HardwareItem[] {
  return hardwareItems.filter((h) => h.category === cat)
}

/** A hardware item as the drawer rules, the order list and the assembly steps read it: catalogue or project */
export type AnyHardwareItem = HardwareItem | CustomHardwareItem

/** The drawer runners there are: the project's own first, then the catalogue's (an id in both is the project's,
 *  as in hardwareById) */
export function runnerItems(customHardware?: CustomHardwareItem[]): AnyHardwareItem[] {
  const own = (customHardware ?? []).filter((h) => h.category === 'slides')
  return [...own, ...hardwareItems.filter((h) => h.category === 'slides' && !own.some((o) => o.id === h.id))]
}

/** The runner on these boards (the first attached item of the category slides), with the board it is on */
export function runnerOn(boards: Pick<Board, 'id' | 'hardware'>[], customHardware?: CustomHardwareItem[]): { item: AnyHardwareItem; boardId: string } | undefined {
  for (const b of boards) {
    for (const h of b.hardware ?? []) {
      const item = h.quantity > 0 ? hardwareById(h.hardwareId, customHardware) : undefined
      if (item?.category === 'slides') return { item, boardId: b.id }
    }
  }
  return undefined
}

/**
 * A catalogue item as the project's own, to give it what the catalogue leaves out (article number, accessories,
 * box rules): its names, maker, category, price, bore, nominal length and capacity, and the gap it bridges in this
 * project. Nothing is added that the catalogue does not hold.
 */
export function ownCopyOf(item: HardwareItem, hardwareBridges?: Record<string, [number, number]>): Omit<CustomHardwareItem, 'id'> {
  const bridgesMm = hardwareBridges?.[item.id] ?? item.bridgesMm
  return {
    name: item.name, nameEn: item.nameEn, category: item.category, manufacturer: item.manufacturer, unitPrice: item.unitPrice,
    ...(item.drillingDiameter !== undefined ? { drillingDiameter: item.drillingDiameter } : {}),
    ...(item.nominalLengthMm !== undefined ? { nominalLengthMm: item.nominalLengthMm } : {}),
    ...(item.loadCapacityKg !== undefined ? { loadCapacityKg: item.loadCapacityKg } : {}),
    ...(bridgesMm ? { bridgesMm } : {})
  }
}

/** The name of an item in the language */
export const hardwareName = (item: Pick<AnyHardwareItem, 'name' | 'nameEn'>, lang: string): string => (lang === 'de' ? item.name : item.nameEn)

// ── Hinge layout (shared by the hinge calculator and the boring list) ──────

/** Cup centre from the door edge: the Ø35 cup's radius 17.5 mm plus the boring distance
 *  (cup rim to door edge, 3–6 mm) gives 20.5–23.5 mm; 22 mm is the usual default
 *  (Blum, Hettich, Grass), a boring distance of 4.5 mm. */
export const HINGE_CUP_EDGE_MM = 22
/** More hinges than this on one door is a data error, not a layout. */
export const MAX_HINGES_PER_DOOR = 10

/** Cup centre distance from the door's top and bottom edge. */
export function hingeEdgeMarginMm(doorHeightMm: number): number {
  return Math.min(doorHeightMm / 2, Math.max(50, Math.min(100, doorHeightMm * 0.15)))
}

/** Cup centre positions along the door height (mm from one end), evenly spread
 *  between the two edge margins; the count is clamped to 0…MAX_HINGES_PER_DOOR. */
export function hingePositionsMm(doorHeightMm: number, count: number): number[] {
  const n = Number.isFinite(count) ? Math.max(0, Math.min(MAX_HINGES_PER_DOOR, Math.floor(count))) : 0
  if (n === 0 || !(doorHeightMm > 0)) return []
  if (n === 1) return [Math.round(doorHeightMm / 2)]
  const margin = hingeEdgeMarginMm(doorHeightMm)
  const step = (doorHeightMm - 2 * margin) / (n - 1)
  return Array.from({ length: n }, (_, i) => Math.round(margin + i * step))
}

/** The board's hardware with every hinge replaced by `quantity` × `hardwareId` on the hinge
 *  side `edge` (AttachedHardware.edge): one hinge type per door, so switching systems in the
 *  calculator never doubles the cups. */
export function withHinges(list: AttachedHardware[] | undefined, hardwareId: string, quantity: number, edge?: AttachedHardware['edge']): AttachedHardware[] {
  const hinge = (id: string): boolean => hardwareItems.some((h) => h.id === id && h.category === 'hinges')
  const n = Number.isFinite(quantity) ? Math.max(1, Math.min(MAX_HINGES_PER_DOOR, Math.round(quantity))) : 1
  return [...(list ?? []).filter((h) => !hinge(h.hardwareId)), { hardwareId, quantity: n, ...(edge ? { edge } : {}) }]
}

/** The hinge side a door has (the edge of its first hinge that gives one), or undefined. */
export function hingeEdgeOf(board: Pick<Board, 'hardware'>, customHardware?: CustomHardwareItem[]): AttachedHardware['edge'] {
  const isHinge = (id: string): boolean => hardwareById(id, customHardware)?.category === 'hinges'
  return (board.hardware ?? []).find((h) => h.edge && isHinge(h.hardwareId))?.edge
}
