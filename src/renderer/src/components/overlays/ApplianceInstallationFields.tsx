import { useTranslation } from 'react-i18next'
import { STATE_CLASSES } from '../../utils/stateColors'
import { PART_FACES, type ApplianceInstallation, type Board, type PartFace, type SizeRange } from '../../types/furniture'
import { useProjectStore } from '../../store/useProjectStore'
import { fixingJoints, installationCheck, nicheAxes, nicheDimensionId, unjoinedFixings, type InstallationCheck } from '../../utils/installation'
import { keyDimensionChecks } from '../../utils/keyDims'
import { limitsText } from '../../utils/limits'
import { partFront } from '../../utils/partFront'
import { activeAssemblies, countingJoints } from '../../utils/activeParts'
import { numberFieldValue } from '../../utils/units'
import { usePartLabels } from '../../hooks/usePartLabels'
import { partTitle } from '../../utils/partLabel'
import { cleanName } from '../../utils/validateProject'
import { CommitInput } from '../ui/CommitInput'

const OPTION_DARK = 'bg-gray-800 text-white'
const INPUT = 'min-w-0 text-meta bg-white/8 border border-white/15 text-white rounded px-1 py-0.5 outline-none'
const DIMS = ['width', 'height', 'depth'] as const
type Zone = NonNullable<ApplianceInstallation['connections']>[number]

/**
 * An appliance's installation requirements, as its manual states them (decision 0137): the niche's smallest and
 * largest size, free gaps per side, connection zones, fixing sides, and where they come from; entered per project, no
 * maker's data. Below them, what the furniture around it gives (utils/installation installationCheck).
 */
// design-lock-ok: shown only inside FloatingPropertiesCard, which the assembly workspace leaves out
export function ApplianceInstallationFields({ assemblyId, board }: { assemblyId: string; board: Board }) {
  const { t } = useTranslation()
  const project = useProjectStore((s) => s.project)
  const updateBoard = useProjectStore((s) => s.updateBoard)
  const labels = usePartLabels()
  const req = board.installation ?? {}
  const write = (next: ApplianceInstallation): void => {
    const empty = !next.source && !next.niche && !next.gaps?.length && !next.connections?.length && !next.fixings?.length
    updateBoard(assemblyId, board.id, { installation: empty ? undefined : next })
  }
  const num = (s: string): number | undefined => { const n = numberFieldValue(s); return n !== null && n >= 0 ? n : undefined }
  const setRange = (dim: (typeof DIMS)[number], key: keyof SizeRange, value: string): void => {
    const r = { ...(req.niche?.[dim] ?? {}), [key]: num(value) }
    if (r[key] === undefined) delete r[key]
    const niche = { ...(req.niche ?? {}), [dim]: Object.keys(r).length ? r : undefined }
    write({ ...req, niche: DIMS.some((d) => niche[d]) ? niche : undefined })
  }
  const others = activeAssemblies(project).flatMap((a) => a.boards)
  // the part as the outputs see it, with its assembly's front: the niche's width and depth follow it (decision 0222)
  const seen = others.find((b) => b.id === board.id) ?? board
  const check: InstallationCheck | null = installationCheck(seen, others, countingJoints(project.assemblies))
  // the joints its fixing sides ask for and the model does not have (decision 0229)
  const toJoin = check ? unjoinedFixings(check) : []
  const axes = nicheAxes(partFront(seen))
  // the niche sizes as key dimensions: their numbers, to find them in the lists and at the step
  const keys = check?.niche.length ? keyDimensionChecks(project).filter((c) => c.from?.boardId === board.id).map((c) => `K${c.n}`) : []
  const name = (id: string): string => { const b = others.find((x) => x.id === id); return b ? partTitle(labels.get(id), b.name) : id }
  const side = (f: PartFace): string => t(`install.side.${f}`)
  const sideSelect = (value: PartFace, onChange: (f: PartFace) => void, label: string) => (
    <select value={value} onChange={(e) => onChange(e.target.value as PartFace)} className={INPUT} aria-label={label}>
      {PART_FACES.map((f) => <option key={f} value={f} className={OPTION_DARK}>{side(f)}</option>)}
    </select>
  )
  const zoneKeys: (keyof Zone)[] = ['x', 'y', 'z', 'width', 'height', 'depth']

  return (
    <div data-testid="appliance-installation" className="text-meta">
      <div className="text-meta text-chrome-hint mt-1 mb-1">{t('install.hint')}</div>
      <CommitInput
        type="text" value={req.source ?? ''} placeholder={t('install.source')} aria-label={t('install.source')}
        onCommit={(v) => write({ ...req, source: cleanName(v, '') || undefined })} className={`w-full ${INPUT}`}
      />
      <div className="mt-1 grid grid-cols-[auto_1fr_1fr] gap-1 items-center">
        <span />
        <span className="text-chrome-hint">{t('install.min')}</span>
        <span className="text-chrome-hint">{t('install.max')}</span>
        {DIMS.map((dim) => (
          <div key={dim} className="contents">
            <span className="text-white/60">{t(`install.niche.${dim}`)}</span>
            {(['min', 'max'] as const).map((key) => (
              <input key={key} type="number" min={0} value={req.niche?.[dim]?.[key] ?? ''} className={INPUT}
                aria-label={t('install.limitOf', { dim: t(`install.niche.${dim}`), limit: t(`install.${key}`) })}
                onChange={(e) => setRange(dim, key, e.target.value)} />
            ))}
          </div>
        ))}
      </div>

      <div className="mt-2 text-chrome-hint">{t('install.gaps')}</div>
      {(req.gaps ?? []).map((g, i) => (
        <div key={i} className="mt-0.5 grid grid-cols-[1fr_3.5rem_1rem] gap-1">
          {sideSelect(g.side, (f) => write({ ...req, gaps: req.gaps!.map((x, k) => (k === i ? { ...x, side: f } : x)) }), t('install.gapSide', { n: i + 1 }))}
          <input type="number" min={0} value={g.mm} className={INPUT} aria-label={t('install.gapMm', { n: i + 1 })}
            onChange={(e) => write({ ...req, gaps: req.gaps!.map((x, k) => (k === i ? { ...x, mm: num(e.target.value) ?? 0 } : x)) })} />
          <button type="button" className="text-chrome-hint hover:text-danger" aria-label={t('install.remove')} onClick={() => write({ ...req, gaps: req.gaps!.filter((_, k) => k !== i) })}>×</button>
        </div>
      ))}
      <button type="button" className="mt-0.5 text-white/50 hover:text-white" data-testid="install-add-gap" onClick={() => write({ ...req, gaps: [...(req.gaps ?? []), { side: '+y', mm: 0 }] })}>+ {t('install.addGap')}</button>

      <div className="mt-2 text-chrome-hint">{t('install.connections')}</div>
      {(req.connections ?? []).map((c, i) => (
        <div key={i} className="mt-0.5 flex flex-wrap gap-1">
          <input type="text" value={c.name} className={`${INPUT} w-24`} aria-label={t('install.zoneName', { n: i + 1 })}
            onChange={(e) => write({ ...req, connections: req.connections!.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)) })} />
          {zoneKeys.map((key) => (
            <input key={key} type="number" value={c[key] as number} className={`${INPUT} w-12`} title={t(`install.zone.${key}`)} aria-label={`${t(`install.zone.${key}`)} ${i + 1}`}
              onChange={(e) => { const n = numberFieldValue(e.target.value); if (n !== null) write({ ...req, connections: req.connections!.map((x, k) => (k === i ? { ...x, [key]: n } : x)) }) }} />
          ))}
          <button type="button" className="text-chrome-hint hover:text-danger" aria-label={t('install.remove')} onClick={() => write({ ...req, connections: req.connections!.filter((_, k) => k !== i) })}>×</button>
        </div>
      ))}
      <button type="button" className="mt-0.5 text-white/50 hover:text-white" onClick={() => write({ ...req, connections: [...(req.connections ?? []), { name: t('install.zoneDefault'), x: 0, y: 0, z: 0, width: 100, height: 100, depth: 50 }] })}>+ {t('install.addZone')}</button>

      <div className="mt-2 text-chrome-hint">{t('install.fixings')}</div>
      {(req.fixings ?? []).map((f, i) => (
        <div key={i} className="mt-0.5 grid grid-cols-[1fr_1rem] gap-1">
          {sideSelect(f.side, (s) => write({ ...req, fixings: req.fixings!.map((x, k) => (k === i ? { ...x, side: s } : x)) }), t('install.fixingSide', { n: i + 1 }))}
          <button type="button" className="text-chrome-hint hover:text-danger" aria-label={t('install.remove')} onClick={() => write({ ...req, fixings: req.fixings!.filter((_, k) => k !== i) })}>×</button>
        </div>
      ))}
      <button type="button" className="mt-0.5 text-white/50 hover:text-white" onClick={() => write({ ...req, fixings: [...(req.fixings ?? []), { side: '-x' }] })}>+ {t('install.addFixing')}</button>

      {/* what the furniture around it gives */}
      {check && (
        <div className="mt-2 flex flex-col gap-0.5" data-testid="install-checks">
          {check.turned && <div className={STATE_CLASSES.unknown.soft}>{t('install.turned')}</div>}
          {check.niche.length > 0 && partFront(seen) !== '+z' && <div className="text-chrome-hint" data-testid="install-axes">{t('install.nicheAxes', { width: axes.width, depth: axes.depth })}</div>}
          {check.niche.map((n) => (
            <div key={n.dim} data-state={n.state} className={n.state === 'out' ? STATE_CLASSES.critical.soft : n.state === 'unknown' ? STATE_CLASSES.unknown.soft : 'text-white/60'}>
              {n.value === null
                ? t('install.nicheUnknown', { dim: t(`install.niche.${n.dim}`), why: t(`install.why.${n.why}`) })
                : t(n.state === 'ok' ? 'install.nicheOk' : 'install.nicheOut', { dim: t(`install.niche.${n.dim}`), mm: n.value, range: limitsText(n.range) }) + (n.fromFloor ? ` ${t('install.fromFloor')}` : '')}
            </div>
          ))}
          {check.gaps.map((g, i) => (
            <div key={`g${i}`} data-state={g.state} className={g.state === 'out' ? STATE_CLASSES.critical.soft : 'text-white/60'}>
              {g.gap === null ? t('install.gapFree', { side: side(g.side), need: g.need }) : t(g.state === 'ok' ? 'install.gapOk' : 'install.gapOut', { side: side(g.side), need: g.need, mm: g.gap, part: name(g.partId!) })}
            </div>
          ))}
          {check.connections.map((c, i) => (
            <div key={`c${i}`} data-state={c.state} className={c.state === 'out' ? STATE_CLASSES.critical.soft : 'text-white/60'}>
              {c.state === 'out' ? t('install.zoneOut', { name: c.name, parts: c.parts.map(name).join(', ') })
                : c.freedBy?.length ? t('install.zoneFreed', { name: c.name, parts: c.freedBy.map(name).join(', ') }) : t('install.zoneOk', { name: c.name })}
            </div>
          ))}
          {check.fixings.map((f, i) => (
            <div key={`f${i}`} data-state={f.state} className={f.state === 'out' ? STATE_CLASSES.critical.soft : 'text-white/60'}>
              {f.state === 'ok' ? t(f.jointId ? 'install.fixingJoined' : 'install.fixingNoJoint', { side: side(f.side), part: name(f.partId!) }) : t('install.fixingOut', { side: side(f.side) })}
            </div>
          ))}
          {toJoin.length > 0 && (
            // design-lock-ok: shown only inside FloatingPropertiesCard, which the assembly workspace leaves out; the store refuses the change there
            <button type="button" className="mt-0.5 self-start rounded border border-white/15 px-1.5 py-0.5 text-white/70 hover:text-white" data-testid="install-add-joints"
              onClick={() => useProjectStore.getState().addJoints(fixingJoints(project, board.id))}>{t('install.addJoints', { count: toJoin.length })}</button>
          )}
          {keys.length > 0 && <div className="text-chrome-hint" data-testid="install-keys" data-ids={check.niche.map((n) => nicheDimensionId(board.id, n.dim)).join(' ')}>{t('install.asKeyDims', { keys: keys.join(', ') })}</div>}
        </div>
      )}
    </div>
  )
}
