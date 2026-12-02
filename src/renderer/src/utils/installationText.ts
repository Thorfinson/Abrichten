import type { Board } from '../types/furniture'
import type { InstallationCheck } from './installation'
import { limitsText } from './limits'
import { saidText } from './saidText'
import type { Texts } from './texts'

/**
 * An appliance's installation check in words (utils/installation installationCheck, decision 0137): one line per niche
 * size, free gap, connection zone and fixing side, each with its state — met, not met, or not known. The same lines in
 * the properties card (components/overlays/ApplianceInstallationFields) and in what the assistant is told
 * (assistant/readings.ts), so both say one thing. `name`: a part as the app names it.
 *
 * The source of the requirements and the names of the connection zones are texts of the appliance's part, in German
 * and English (spec 13): given the resolver and the part (`from`), a line says them in the resolver's language
 * (utils/saidText); without, as the file holds them — for a caller whose area of spec 13 is not converted yet.
 */
export interface InstallationLine {
  /** stable within one check: the niche size, or the place in its list */
  key: string
  state: 'ok' | 'out' | 'unknown'
  text: string
}

type T = (key: string, values?: Record<string, unknown>) => string

/** Where the texts of an installation check are read in a language: the resolver, and the appliance's part that holds them */
export interface InstallationTexts {
  tx: Texts
  board: Board
}

/** Where the requirements come from, as a sentence says it; '' where they say nothing */
export function installationSource(check: Pick<InstallationCheck, 'source'>, from?: InstallationTexts): string {
  // text-ok: without the part and a resolver, the source as the file holds it (a caller not converted yet)
  return from ? saidText(from.tx, 'board', from.board, 'installation.source') : check.source ?? ''
}

/** A connection zone's name, by its place in the check (the check keeps the requirements' order), as a sentence says it */
export function zoneName(check: Pick<InstallationCheck, 'connections'>, i: number, from?: InstallationTexts): string {
  // text-ok: without the part and a resolver, the name as the file holds it (a caller not converted yet)
  return from ? saidText(from.tx, 'board', from.board, `installation.connections[${i}].name`) || check.connections[i].name : check.connections[i].name
}

/**
 * What a check that reads estimated requirements says with every result (decision 0364): the requirements were filled
 * in by the assistant and no person has compared them with their source, so "met" is met against values that are not
 * known yet. Null where the requirements are as a person entered or confirmed them.
 */
export function installationEstimatedText(check: Pick<InstallationCheck, 'estimated' | 'source'>, t: T, from?: InstallationTexts): string | null {
  if (!check.estimated) return null
  const source = installationSource(check, from)
  return source ? t('install.estimated', { source }) : t('install.estimatedNoSource')
}

export function installationCheckLines(check: InstallationCheck, t: T, name: (id: string) => string, from?: InstallationTexts): InstallationLine[] {
  const side = (f: string): string => t(`install.side.${f}`)
  return [
    ...check.niche.map((n): InstallationLine => ({
      key: n.dim, state: n.state,
      text: n.value === null
        ? t('install.nicheUnknown', { dim: t(`install.niche.${n.dim}`), why: t(`install.why.${n.why}`) })
        : t(n.state === 'ok' ? 'install.nicheOk' : 'install.nicheOut', { dim: t(`install.niche.${n.dim}`), mm: n.value, range: limitsText(n.range) }) + (n.fromFloor ? ` ${t('install.fromFloor')}` : '')
    })),
    ...check.gaps.map((g, i): InstallationLine => ({
      key: `g${i}`, state: g.state,
      text: g.gap === null ? t('install.gapFree', { side: side(g.side), need: g.need }) : t(g.state === 'ok' ? 'install.gapOk' : 'install.gapOut', { side: side(g.side), need: g.need, mm: g.gap, part: name(g.partId!) })
    })),
    ...check.connections.map((c, i): InstallationLine => {
      const zone = zoneName(check, i, from)
      return {
        key: `c${i}`, state: c.state,
        text: c.state === 'out' ? t('install.zoneOut', { name: zone, parts: c.parts.map(name).join(', ') })
          : c.freedBy?.length ? t('install.zoneFreed', { name: zone, parts: c.freedBy.map(name).join(', ') }) : t('install.zoneOk', { name: zone })
      }
    }),
    ...check.fixings.map((f, i): InstallationLine => ({
      key: `f${i}`, state: f.state,
      text: f.state === 'ok' ? t(f.jointId ? 'install.fixingJoined' : 'install.fixingNoJoint', { side: side(f.side), part: name(f.partId!) }) : t('install.fixingOut', { side: side(f.side) })
    }))
  ]
}
