/**
 * An invented project of the size the app is made for (performance, decision 0260): "Musterzeile", a row of thirteen base
 * cabinets on a plinth with three worktops, four wall cabinets hung above them on wall fixings, and two end panels. About
 * 160 parts, 200 joints and 60 assembly steps — the size of a fitted kitchen, with the cases that cost the structural
 * check its runs: parts that rest on others without a joint (the contacts it judges), shelves on pins, parts held by a
 * wall, loads that go round (neighbouring sides screwed together), and steps after which something needs a prop.
 * Every name and size is made up. Read by tests/e2e/200-no-long-tasks.spec.ts and tests/unit/check-results-pinned.test.mjs.
 */

type V = [number, number, number]
interface FixtureBoard {
  id: string; name: string; width: number; height: number; depth: number
  position: { x: number; y: number; z: number }; rotation: { x: number; y: number; z: number }
  materialId: string; color: string; role?: string; grainDirection?: string
  hardware?: { hardwareId: string; quantity: number }[]
  wallFixings?: { kind: string; side: string; quantity: number }[]
}
interface FixtureJoint { id: string; type: string; boardA: string; boardB: string; position: { x: number; y: number; z: number }; fasteners: unknown[] }

const SCREWS = (quantity: number) => [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity, headType: 'countersunk', material: 'steel' }]

/** The invented row: `cabinets` base cabinets (default 13) and `wall` wall cabinets (default 4); every third base cabinet's shelf lies on its sides without pins */
export function largeKitchen({ cabinets = 13, wall = 4 }: { cabinets?: number; wall?: number } = {}) {
  const boards: FixtureBoard[] = []
  const joints: FixtureJoint[] = []
  const steps: { id: string; title: string; boardIds: string[] }[] = []
  const part = (id: string, name: string, [x, y, z]: V, [w, h, d]: V, extra: Partial<FixtureBoard> = {}): string => {
    boards.push({ id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#d8c3a5', ...extra })
    return id
  }
  const join = (a: string, b: string, type = 'screw', quantity = 4): void => {
    joints.push({ id: `j-${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: type === 'screw' ? SCREWS(quantity) : [] })
  }
  const step = (title: string, ids: string[]): void => { steps.push({ id: `st-${steps.length + 1}`, title, boardIds: ids }) }

  const W = 600, D = 560, H = 720, T = 18, PLINTH = 100
  // the plinth: a front and a back bar under every cabinet, one step per three cabinets
  for (let c = 0; c < cabinets; c++) {
    const x = c * W
    part(`so-${c}-v`, `Sockel ${c + 1} vorn`, [x, 0, 40], [W, PLINTH, T], { role: 'plinth', grainDirection: 'width' })
    part(`so-${c}-h`, `Sockel ${c + 1} hinten`, [x, 0, D - 60], [W, PLINTH, T], { role: 'plinth', grainDirection: 'width' })
  }
  for (let c = 0; c < cabinets; c += 3) step(`Sockel ${c + 1}–${Math.min(cabinets, c + 3)}`, boards.filter((b) => /^so-/.test(b.id) && Number(b.id.split('-')[1]) >= c && Number(b.id.split('-')[1]) < c + 3).map((b) => b.id))

  // the base cabinets: sides, bottom, two rails, back, a shelf on pins, a door
  for (let c = 0; c < cabinets; c++) {
    const x = c * W, y = PLINTH
    const l = part(`u${c}-l`, `Unterschrank ${c + 1} Seite links`, [x, y, 0], [T, H, D], { role: 'carcass', grainDirection: 'height' })
    const r = part(`u${c}-r`, `Unterschrank ${c + 1} Seite rechts`, [x + W - T, y, 0], [T, H, D], { role: 'carcass', grainDirection: 'height' })
    const bo = part(`u${c}-b`, `Unterschrank ${c + 1} Boden`, [x + T, y, 0], [W - 2 * T, T, D], { role: 'carcass', grainDirection: 'width' })
    const tv = part(`u${c}-tv`, `Unterschrank ${c + 1} Traverse vorn`, [x + T, y + H - T, 0], [W - 2 * T, T, 100], { role: 'carcass', grainDirection: 'width' })
    const th = part(`u${c}-th`, `Unterschrank ${c + 1} Traverse hinten`, [x + T, y + H - T, D - 100], [W - 2 * T, T, 100], { role: 'carcass', grainDirection: 'width' })
    const rw = part(`u${c}-rw`, `Unterschrank ${c + 1} Rückwand`, [x + T, y + T, D - 8], [W - 2 * T, H - 3 * T, 8], { role: 'back', materialId: 'hdf', grainDirection: 'height' })
    const fb = part(`u${c}-fb`, `Unterschrank ${c + 1} Fachboden`, [x + T, y + 330, 20], [W - 2 * T, T, D - 40], { role: 'carcass', grainDirection: 'width', ...(c % 3 === 2 ? {} : { hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 4 }] }) })
    const tu = part(`u${c}-tu`, `Unterschrank ${c + 1} Tür`, [x + 2, y, -19], [W - 4, H - 4, 19], { role: 'visible', materialId: 'mdf-lackiert', hardware: [{ hardwareId: 'blum-clip-top-110', quantity: 2 }] })
    join(bo, l); join(bo, r); join(tv, l, 'screw', 2); join(tv, r, 'screw', 2); join(th, l, 'screw', 2); join(th, r, 'screw', 2)
    join(rw, l, 'screw', 6); join(rw, r, 'screw', 6); join(rw, bo, 'screw', 6)
    join(bo, `so-${c}-v`, 'screw', 2); join(bo, `so-${c}-h`, 'screw', 2)
    join(tu, l, 'screw', 4)
    // neighbouring cabinets screwed together side to side
    if (c > 0) join(l, `u${c - 1}-r`, 'screw', 4)
    step(`Unterschrank ${c + 1}: Boden an die linke Seite`, [l, bo])
    step(`Unterschrank ${c + 1}: rechte Seite`, [r])
    step(`Unterschrank ${c + 1}: Traversen und Rückwand`, [tv, th, rw])
    step(`Unterschrank ${c + 1}: Fachboden und Tür`, [fb, tu])
  }
  // two end panels, screwed to the outer sides
  const left = part('wange-l', 'Wange links', [-T, 0, 0], [T, PLINTH + H, D + 20], { role: 'visible', grainDirection: 'height' })
  const right = part('wange-r', 'Wange rechts', [cabinets * W, 0, 0], [T, PLINTH + H, D + 20], { role: 'visible', grainDirection: 'height' })
  join(left, 'u0-l', 'screw', 6); join(right, `u${cabinets - 1}-r`, 'screw', 6)
  step('Wangen', [left, right])
  // three worktops, each over a third of the row, screwed to the rails from below
  const per = Math.ceil(cabinets / 3)
  for (let k = 0; k * per < cabinets; k++) {
    const from = k * per, to = Math.min(cabinets, from + per)
    const top = part(`ap-${k}`, `Arbeitsplatte ${k + 1}`, [from * W, PLINTH + H, -30], [(to - from) * W, 38, D + 30], { role: 'worktop', materialId: 'buche', grainDirection: 'width' })
    for (let c = from; c < to; c++) { join(top, `u${c}-tv`, 'screw', 2); join(top, `u${c}-th`, 'screw', 2) }
    step(`Arbeitsplatte ${k + 1}`, [top])
  }
  // the wall cabinets, hung on the wall by their sides
  const WW = 800, WH = 700, WD = 350, WY = 1450
  for (let w = 0; w < wall; w++) {
    const x = w * (WW + 200) + 100
    const hang = { wallFixings: [{ kind: 'hanger', side: 'back', quantity: 1 }] }
    const l = part(`o${w}-l`, `Oberschrank ${w + 1} Seite links`, [x, WY, 0], [T, WH, WD], { role: 'carcass', grainDirection: 'height', ...hang })
    const r = part(`o${w}-r`, `Oberschrank ${w + 1} Seite rechts`, [x + WW - T, WY, 0], [T, WH, WD], { role: 'carcass', grainDirection: 'height', ...hang })
    const bo = part(`o${w}-b`, `Oberschrank ${w + 1} Boden`, [x + T, WY, 0], [WW - 2 * T, T, WD], { role: 'carcass', grainDirection: 'width' })
    const de = part(`o${w}-d`, `Oberschrank ${w + 1} Deckel`, [x + T, WY + WH - T, 0], [WW - 2 * T, T, WD], { role: 'carcass', grainDirection: 'width' })
    const rw = part(`o${w}-rw`, `Oberschrank ${w + 1} Rückwand`, [x + T, WY + T, WD - 8], [WW - 2 * T, WH - 2 * T, 8], { role: 'back', materialId: 'hdf', grainDirection: 'height' })
    const f1 = part(`o${w}-f1`, `Oberschrank ${w + 1} Fachboden 1`, [x + T, WY + 230, 10], [WW - 2 * T, T, WD - 30], { role: 'carcass', grainDirection: 'width', hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 4 }] })
    const f2 = part(`o${w}-f2`, `Oberschrank ${w + 1} Fachboden 2`, [x + T, WY + 460, 10], [WW - 2 * T, T, WD - 30], { role: 'carcass', grainDirection: 'width', hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 4 }] })
    join(bo, l); join(bo, r); join(de, l); join(de, r); join(rw, l, 'screw', 6); join(rw, r, 'screw', 6)
    step(`Oberschrank ${w + 1}: Korpus`, [l, r, bo, de, rw])
    step(`Oberschrank ${w + 1}: Fachböden`, [f1, f2])
  }
  return {
    id: 'musterzeile', name: 'Musterzeile', displayUnit: 'mm', language: 'de',
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    assemblies: [{ id: 'zeile', name: 'Zeile', visible: true, boards, joints }],
    assemblySteps: steps
  }
}
