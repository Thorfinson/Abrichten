import { useTranslation } from 'react-i18next'
import { STATE_CLASSES, knownClass } from '../../utils/stateColors'
import { PART_FACES, type ApplianceInstallation, type Board, type PartFace, type SizeRange } from '../../types/furniture'
import { useProjectStore } from '../../store/useProjectStore'
import { fixingJoints, installationCheck, nicheAxes, nicheDimensionId, unjoinedFixings, type InstallationCheck } from '../../utils/installation'
import { keyDimensionChecks } from '../../utils/keyDims'
import { installationCheckLines, installationEstimatedText } from '../../utils/installationText'
import { partFront } from '../../utils/partFront'
import { activeAssemblies, countingJoints } from '../../utils/activeParts'
import { numberFieldValue } from '../../utils/units'
import { usePartTitle } from '../../hooks/usePartTitle'
import { useTexts } from '../../hooks/useTexts'
import { plainShown } from '../../utils/textMarks'
import { TEXT_LANGS, baseOf, translationOf, withAppText } from '../../utils/texts'
import { appWords } from '../../services/appWords'
import { cleanName } from '../../utils/validateProject'
import { CommitInput } from '../ui/CommitInput'
import { TextField } from '../ui/TextField'
import { FIELD_SM_CLASS } from '../ui/Dialog'

const OPTION_DARK = 'bg-gray-800 text-white'
const INPUT = `${FIELD_SM_CLASS} min-w-0`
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
  const tx = useTexts()
  const req = board.installation ?? {}
  const write = (given: ApplianceInstallation): void => {
    const none = !given.niche && !given.gaps?.length && !given.connections?.length && !given.fixings?.length
    // "estimated" says how requirements are known: with the last of them gone it says nothing, and goes too (decision 0364)
    const { status: _status, ...bare } = given
    const next = none ? bare : given
    // text-ok: whether the requirements still say where they come from — a source in either language keeps them
    const sourced = !!next.source || TEXT_LANGS.some((l) => !!translationOf(board, 'installation.source', l))
    updateBoard(assemblyId, board.id, { installation: none && !sourced ? undefined : next })
  }
  // a new connection zone, named in the app's words in both languages at once (services/appWords, decision 0427): its
  // name in the part's language, the other beside it in the part's translations, in one change
  const addZone = (): void => {
    const at = req.connections?.length ?? 0
    const zone: Zone = { name: '', x: 0, y: 0, z: 0, width: 100, height: 100, depth: 50 }
    const placed = { ...board, installation: { ...req, connections: [...(req.connections ?? []), zone] } }
    const named = withAppText('board', placed, `installation.connections[${at}].name`, appWords('install.zoneDefault'), tx.textLanguage, tx.lang)
    updateBoard(assemblyId, board.id, { installation: named.installation, ...(named.translations ? { translations: named.translations } : {}) })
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
  const name = usePartTitle()
  // where the requirements come from, in the window's language (spec 13): a text of the part. Written there once the
  // part has requirements to hold it; before, the first one written creates them, in the language of the part's fields
  // (a source only in the other language would have nothing to stand in)
  const sourceShown = tx.shown('board', board, 'installation.source')
  const held = !!board.installation
  const base = tx.textLanguage ? baseOf(board, tx.textLanguage) : undefined
  const startable = held || !base || base === tx.lang
  const side = (f: PartFace): string => t(`install.side.${f}`)
  const sideSelect = (value: PartFace, onChange: (f: PartFace) => void, label: string) => (
    <select value={value} onChange={(e) => onChange(e.target.value as PartFace)} className={INPUT} aria-label={label}>
      {PART_FACES.map((f) => <option key={f} value={f} className={OPTION_DARK}>{side(f)}</option>)}
    </select>
  )
  const zoneKeys: (keyof Zone)[] = ['x', 'y', 'z', 'width', 'height', 'depth']

  return (
    <div data-testid="appliance-installation" className="text-meta" data-known={req.status === 'estimated' ? 'estimated' : 'known'}>
      <div className="text-meta text-chrome-hint mt-1 mb-1">{t('install.hint')}</div>
      {/* filled in by the assistant, confirmed by no person yet: estimated, in the one key for how a value is known
          (decisions 0218, 0364). Only a person confirms: the mark goes, the source line stays */}
      {req.status === 'estimated' && (
        <div className={`mb-1 ${knownClass('estimated')}`} data-testid="install-estimated">
          <div>{installationEstimatedText({ estimated: true, source: plainShown(sourceShown) || undefined }, (key, values) => t(key, values ?? {}))}</div>
          {/* design-lock-ok: shown only inside FloatingPropertiesCard, which the assembly workspace leaves out; the store refuses the change there */}
          <button type="button" className="mt-0.5 rounded border border-white/15 px-1.5 py-0.5 text-white/80 hover:text-white" data-testid="install-confirm"
            title={t('estimated.confirmTitle')} onClick={() => useProjectStore.getState().confirmEstimated('installation', board.id)}>{t('estimated.confirm')}</button>
        </div>
      )}
      {held
        ? <TextField target={{ board: board.id }} owner={board} path="installation.source" testId="install-source"
            placeholder={t('install.source')} label={t('install.source')} className={`w-full ${INPUT}`}
            onPlain={(v) => write({ ...req, source: cleanName(v, '') || undefined })} />
        : <CommitInput
            type="text" value="" placeholder={t('install.source')} aria-label={t('install.source')} disabled={!startable} data-testid="install-source-first"
            title={startable ? undefined : t('texts.model.installSourceFirst', { language: t(`texts.print.in_${base}`) })}
            onCommit={(v) => write({ ...req, source: cleanName(v, '') || undefined })} className={`w-full ${INPUT} disabled:opacity-50`}
          />}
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
          {/* the zone's name in the window's language, the other behind its chip (spec 13) */}
          <div className="w-28 min-w-0">
            <TextField target={{ board: board.id }} owner={board} path={`installation.connections[${i}].name`} testId={`install-zone-name-${i}`}
              label={t('install.zoneName', { n: i + 1 })} className={`${INPUT} w-full`}
              onPlain={(text) => write({ ...req, connections: req.connections!.map((x, k) => (k === i ? { ...x, name: text } : x)) })} />
          </div>
          {zoneKeys.map((key) => (
            <input key={key} type="number" value={c[key] as number} className={`${INPUT} w-12`} title={t(`install.zone.${key}`)} aria-label={`${t(`install.zone.${key}`)} ${i + 1}`}
              onChange={(e) => { const n = numberFieldValue(e.target.value); if (n !== null) write({ ...req, connections: req.connections!.map((x, k) => (k === i ? { ...x, [key]: n } : x)) }) }} />
          ))}
          <button type="button" className="text-chrome-hint hover:text-danger" aria-label={t('install.remove')} onClick={() => write({ ...req, connections: req.connections!.filter((_, k) => k !== i) })}>×</button>
        </div>
      ))}
      <button type="button" className="mt-0.5 text-white/50 hover:text-white" onClick={addZone}>+ {t('install.addZone')}</button>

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
          {/* one line per niche size, gap, zone and fixing side, in the words the assistant is told too (utils/installationText) */}
          {installationCheckLines(check, (key, values) => t(key, values ?? {}), name, { tx, board }).map((line) => (
            <div key={line.key} data-state={line.state} className={line.state === 'out' ? STATE_CLASSES.critical.soft : line.state === 'unknown' ? STATE_CLASSES.unknown.soft : 'text-white/60'}>
              {line.text}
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
