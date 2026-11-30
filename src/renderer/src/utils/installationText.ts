import type { InstallationCheck } from './installation'
import { limitsText } from './limits'

/**
 * An appliance's installation check in words (utils/installation installationCheck, decision 0137): one line per niche
 * size, free gap, connection zone and fixing side, each with its state — met, not met, or not known. The same lines in
 * the properties card (components/overlays/ApplianceInstallationFields) and in what the assistant is told
 * (assistant/readings.ts), so both say one thing. `name`: a part as the app names it.
 */
export interface InstallationLine {
  /** stable within one check: the niche size, or the place in its list */
  key: string
  state: 'ok' | 'out' | 'unknown'
  text: string
}

type T = (key: string, values?: Record<string, unknown>) => string

export function installationCheckLines(check: InstallationCheck, t: T, name: (id: string) => string): InstallationLine[] {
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
    ...check.connections.map((c, i): InstallationLine => ({
      key: `c${i}`, state: c.state,
      text: c.state === 'out' ? t('install.zoneOut', { name: c.name, parts: c.parts.map(name).join(', ') })
        : c.freedBy?.length ? t('install.zoneFreed', { name: c.name, parts: c.freedBy.map(name).join(', ') }) : t('install.zoneOk', { name: c.name })
    })),
    ...check.fixings.map((f, i): InstallationLine => ({
      key: `f${i}`, state: f.state,
      text: f.state === 'ok' ? t(f.jointId ? 'install.fixingJoined' : 'install.fixingNoJoint', { side: side(f.side), part: name(f.partId!) }) : t('install.fixingOut', { side: side(f.side) })
    }))
  ]
}
