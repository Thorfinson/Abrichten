import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useModellingStore } from '../../store/useModellingStore'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { Button, CHECK_CLASS, IconButton, LABEL_CLASS, TD_CLASS, TH_CLASS } from '../ui/Dialog'
import { ToolDialog } from './ToolDialog'
import { compareVariants, countingIds, summarizeVariant, withCounting, type VariantComparison, type VariantPart, type VariantSummary } from '../../utils/variants'
import { validateProject } from '../../utils/validateProject'
import { partTitle } from '../../utils/partLabel'
import { ShownText } from '../ui/ShownText'
import type { Project } from '../../types/furniture'
import { formatMoney, formatQuantity } from '../../utils/units'

/**
 * Design variants side by side (decision 0157): variant A is the project with the assemblies ticked here, variant B the
 * project with other assemblies ticked, or another project file read for the comparison only (never opened). "Compare"
 * sums both up as the outputs count them — parts, materials, cost, weight, the statics, collisions, key dimensions and
 * the same-material check — and lists the parts only in one of them and those that differ. "Use B" ticks exactly B's
 * assemblies (one change); a file is only compared.
 */
export function VariantsDialog() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const project = useProjectStore((s) => s.project)
  const setCountingAssemblies = useProjectStore((s) => s.setCountingAssemblies)
  const payloadKg = useUIStore((s) => s.staticLoadKg)
  const close = useModellingStore((s) => s.close)
  const locked = useDesignLocked()
  const now = countingIds(project)
  const [a, setA] = useState<string[]>(now)
  const [b, setB] = useState<string[]>(project.assemblies.filter((x) => !now.includes(x.id)).map((x) => x.id))
  const [file, setFile] = useState<{ name: string; project: Project } | null>(null)
  const [fileError, setFileError] = useState('')
  const [result, setResult] = useState<VariantComparison | null>(null)

  const toggle = (list: string[], set: (l: string[]) => void, id: string): void => { set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]); setResult(null) }
  const readFile = (f: File | undefined): void => {
    if (!f) return
    f.text().then((text) => {
      try { setFile({ name: f.name, project: validateProject(JSON.parse(text)) }); setFileError(''); setResult(null) } catch (err) { setFileError(t('modelling.variants.fileError', { reason: (err as Error).message })) }
    }, () => setFileError(t('modelling.variants.fileError', { reason: f.name })))
  }
  const compare = (): void => {
    const A = summarizeVariant(withCounting(project, a), payloadKg, lang)
    const B = summarizeVariant(file ? file.project : withCounting(project, b), payloadKg, lang)
    setResult(compareVariants(A, B))
  }
  const useB = (): void => { if (!locked && !file) { setCountingAssemblies(b); close() } }

  const ticks = (list: string[], set: (l: string[]) => void, which: 'a' | 'b') => (
    <ul className="space-y-0.5">
      {project.assemblies.map((x) => (
        <li key={x.id}><label className="flex items-center gap-1.5 text-xs">
          <input type="checkbox" className={CHECK_CLASS} checked={list.includes(x.id)} onChange={() => toggle(list, set, x.id)} data-testid={`variant-${which}-${x.id}`} />
          <ShownText kind="assembly" owner={x} path="name" />
        </label></li>
      ))}
    </ul>
  )
  const money = (v: number): string => formatMoney(v, lang)
  const rows = (s: VariantSummary): string[] => [
    String(s.parts.length),
    s.materials.map((m) => `${m.name} ${m.thickness} mm: ${formatQuantity(m.areaSqm, 'm²', lang, { digits: 2 })}`).join('; '),
    `${money(s.cost.total)}${s.cost.noPrice || s.cost.missingHardware ? ` (${t('modelling.variants.tooLow')})` : ''}`,
    `${formatQuantity(s.weightKg, 'kg', lang)}${s.unknownWeight ? ` (${t('modelling.variants.unknownWeight', { count: s.unknownWeight })})` : ''}`,
    t('modelling.variants.statics', s.statics),
    String(s.collisions),
    t('modelling.variants.keyDims', s.keyDims),
    String(s.sameMaterial)
  ]
  const labels = ['parts', 'materials', 'cost', 'weight', 'statics', 'collisions', 'keyDims', 'sameMaterial']
  const name = (p: VariantPart): string => partTitle(p.label, p.shown)

  return (
    <ToolDialog title={t('modelling.variants.title')} testId="modelling-variants" size="lg" footer={<>
      <span className="mr-auto text-xs text-chrome-muted">{t('modelling.variants.readOnly')}</span>
      <Button onClick={close}>{t('ui.close')}</Button>
      <Button onClick={useB} disabled={locked || !!file || b.length === 0} data-testid="variants-use-b">{t('modelling.variants.useB')}</Button>
      <Button variant="primary" onClick={compare} disabled={a.length === 0 || (!file && b.length === 0)} data-testid="variants-compare">{t('modelling.variants.compare')}</Button>
    </>}>
      <p className="mb-3 text-[11px] text-chrome-muted">{t('modelling.variants.hint')}</p>
      <div className="mb-3 grid grid-cols-2 gap-4">
        <section><h3 className={LABEL_CLASS}>{t('modelling.variants.a')}</h3>{ticks(a, setA, 'a')}</section>
        <section>
          <h3 className={LABEL_CLASS}>{t('modelling.variants.b')}</h3>
          {file ? (
            <p className="text-xs">{t('modelling.variants.fromFile', { name: file.name })} <IconButton label={t('modelling.variants.dropFile')} onClick={() => { setFile(null); setResult(null) }}>×</IconButton></p>
          ) : ticks(b, setB, 'b')}
          <label className="mt-2 block text-[11px] text-chrome-muted">{t('modelling.variants.file')}
            <input type="file" accept=".json,application/json" className="mt-1 block text-[11px]" onChange={(e) => readFile(e.target.files?.[0])} data-testid="variants-file" />
          </label>
          {fileError && <p role="alert" className="text-[11px] text-danger-text">{fileError}</p>}
        </section>
      </div>
      {result && (
        <>
          <table className="w-full border-collapse text-xs" data-testid="variants-table">
            <thead><tr><th className={TH_CLASS}></th><th className={TH_CLASS}>A</th><th className={TH_CLASS}>B</th></tr></thead>
            <tbody>
              {(() => { const ra = rows(result.a), rb = rows(result.b); return labels.map((l, i) => (
                <tr key={l} data-testid={`variants-row-${l}`}><td className={`${TD_CLASS} text-chrome-muted`}>{t(`modelling.variants.row.${l}`)}</td>
                  <td className={TD_CLASS}>{ra[i]}</td><td className={`${TD_CLASS} ${ra[i] !== rb[i] ? 'text-accent-text' : ''}`}>{rb[i]}</td></tr>
              )) })()}
            </tbody>
          </table>
          <div className="mt-2 space-y-1 text-[11px]" data-testid="variants-parts">
            {result.onlyA.length > 0 && <p>{t('modelling.variants.onlyA')}: {result.onlyA.map(name).join(', ')}</p>}
            {result.onlyB.length > 0 && <p>{t('modelling.variants.onlyB')}: {result.onlyB.map(name).join(', ')}</p>}
            {result.changed.map((c) => <p key={c.a.id}>{t('modelling.variants.changed', { part: name(c.a), what: c.what.map((w) => t(`modelling.variants.what.${w}`)).join(', ') })}</p>)}
          </div>
        </>
      )}
    </ToolDialog>
  )
}
