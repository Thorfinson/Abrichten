import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useModellingStore } from '../../store/useModellingStore'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { Button, FIELD_CLASS } from '../ui/Dialog'
import { TextField } from '../ui/TextField'
import { ShownText } from '../ui/ShownText'
import { ToolDialog, usePartTitle } from './ToolDialog'
import { sameMaterialFindings, type SameMaterialFinding } from '../../utils/sameMaterial'
import { getMaterialById } from '../../data/materials'
import { STATE_CLASSES } from '../../utils/stateColors'
import { localName } from '../../utils/localName'

/**
 * Same function, same material (decision 0152): the findings of the rule — parts of one role and about one size, or
 * fronts seen together, that differ in material or thickness — each with the material most of them have, and per part
 * that differs its reason, typed here (Board.materialReason). A finding whose parts all give a reason is accepted. A
 * click on a part selects it. In the assembly workspace the reasons are only shown.
 */
export function SameMaterialDialog() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const project = useProjectStore((s) => s.project)
  const setMaterialReason = useProjectStore((s) => s.setMaterialReason)
  const close = useModellingStore((s) => s.close)
  const locked = useDesignLocked()
  const { readOnly } = useDesignHint()
  const title = usePartTitle()
  const result = useMemo(() => sameMaterialFindings(project), [project])
  const material = (id: string): string => { const m = getMaterialById(id, project.customMaterials); return m ? localName(m, lang) : id }
  const assemblyOf = (id: string): string | undefined => project.assemblies.find((a) => a.boards.some((b) => b.id === id))?.id
  // a part's reason is its text (Board.materialReason): shown and typed in the window's language, the other behind its
  // chip (spec 13)
  const boardOf = (id: string) => project.assemblies.flatMap((a) => a.boards).find((b) => b.id === id)
  const select = (id: string): void => { const a = assemblyOf(id); if (a) useUIStore.getState().selectBoard(a, id) }
  const open = result.findings.filter((f) => f.state === 'open').length

  const finding = (f: SameMaterialFinding, i: number) => (
    <li key={i} className="rounded border border-chrome-border p-2" data-testid={`same-finding-${f.state}`}>
      <div className="mb-1 text-xs font-medium">
        {t(`modelling.same.kind.${f.kind}`, { role: t(`role.${f.role}`), count: f.group.length })}
        {f.state === 'accepted' && <span className={`ml-2 ${STATE_CLASSES.ok.text}`}>{t('modelling.same.accepted')}</span>}
      </div>
      <div className="mb-1 text-[11px] text-chrome-muted">
        {f.tie ? t('modelling.same.tie') : t('modelling.same.reference', { material: material(f.reference!.materialId), t: f.reference!.thickness })}
      </div>
      <ul className="space-y-1">
        {f.differ.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-2 text-xs">
            <button type="button" className="hover:text-action" onClick={() => select(d.id)}>{title(d.id)}</button>
            <span className="text-chrome-muted">{material(d.materialId)} · {d.thickness} mm · {t(`modelling.same.what.${d.what}`)}</span>
            {(() => {
              const b = boardOf(d.id)
              if (!b) return null
              return locked ? (d.reason && <span className="text-chrome-secondary" title={readOnly}>{t('modelling.same.reason')}: <ShownText kind="board" owner={b} path="materialReason" /></span>) : (
                <TextField key={d.id} target={{ board: d.id }} owner={b} path="materialReason" onPlain={(text) => { const a = assemblyOf(d.id); if (a) setMaterialReason(a, [d.id], text) }}
                  placeholder={t('modelling.same.reasonPlaceholder')} label={`${t('modelling.same.reason')}: ${title(d.id)}`} className={`${FIELD_CLASS} w-64`} testId="same-reason" />
              )
            })()}
          </li>
        ))}
      </ul>
    </li>
  )

  return (
    <ToolDialog title={t('modelling.sameMaterial.title')} testId="modelling-same" size="lg" footer={<>
      <span className="mr-auto text-xs text-chrome-muted" data-testid="same-summary">{t('modelling.same.summary', { open, total: result.findings.length, groups: result.groups })}</span>
      <Button onClick={close}>{t('ui.close')}</Button>
    </>}>
      <p className="mb-3 text-[11px] text-chrome-muted">{t('modelling.same.hint')}</p>
      {result.findings.length === 0 ? <p className="text-xs italic text-chrome-hint" data-testid="same-none">{t('modelling.same.none')}</p> : (
        <ul className="space-y-2">{result.findings.map(finding)}</ul>
      )}
      {result.noRole > 0 && <p className={`mt-2 text-[11px] ${STATE_CLASSES.notChecked.soft}`}>{t('modelling.same.noRole', { count: result.noRole })}</p>}
      {result.layered.length > 0 && <p className={`mt-2 text-[11px] ${STATE_CLASSES.notChecked.soft}`} data-testid="same-layered">{t('modelling.same.layered', { count: result.layered.length, parts: result.layered.map(title).join(', ') })}</p>}
    </ToolDialog>
  )
}
