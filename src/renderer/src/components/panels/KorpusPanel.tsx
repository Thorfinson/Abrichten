import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { materials } from '../../data/materials'
import { beginDragHistory, endDragHistory } from '../../utils/dragHistory'
import { computeJointPosition } from '../../utils/geometry'
import { cuttingDims } from '../../utils/cuttingDims'
import { Dialog, Button, FIELD_CLASS, SECTION_LABEL_CLASS, TD_CLASS, CHECK_CLASS } from '../ui/Dialog'
import type { MaterialCategory } from '../../types/furniture'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { numberFieldValue, formatValue } from '../../utils/units'
import { localName } from '../../utils/localName'
import { BACK_THICKNESS, generateKorpus, grooveDepth, korpusNames, type BackPanelType, type KorpusConfig } from '../../utils/korpus'
import { statedLanguage } from '../../store/textActions'
import { useTexts } from '../../hooks/useTexts'
import { appWords, keptAppWords, sayIn } from '../../services/appWords'

export function KorpusPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const showKorpusPanel = useUIStore((s) => s.showKorpusPanel)
  const setShowKorpusPanel = useUIStore((s) => s.setShowKorpusPanel)
  const addAssembly = useProjectStore((s) => s.addAssembly)
  const addBoardsBatch = useProjectStore((s) => s.addBoardsBatch)
  const addJoint = useProjectStore((s) => s.addJoint)
  const statedTextLanguage = useProjectStore((s) => s.project.textLanguage)
  const tx = useTexts()
  const selectBoard = useUIStore((s) => s.selectBoard)

  const [cfg, setCfg] = useState<KorpusConfig>({
    assemblyName: t('korpus.defaultName'),
    outerWidth: 600,
    outerHeight: 720,
    outerDepth: 570,
    panelThickness: 18,
    backType: 'groove',
    withTop: true,
    withBottom: true,
    shelves: 1,
    materialId: 'spanplatte'
  })

  // a tool of the design: not in the assembly workspace (store/designLock.ts)
  const locked = useDesignLocked()
  if (locked || !showKorpusPanel) return null

  const set = (patch: Partial<KorpusConfig>) => setCfg((c) => ({ ...c, ...patch }))

  // the parts' names, and the assembly's while it is the word filled in, the app's words in both languages (utils/korpus,
  // services/appWords, decision 0427): in the project's text language, the other beside it
  const names = korpusNames(sayIn)
  const textLanguage = statedLanguage({ textLanguage: statedTextLanguage })

  const handleGenerate = () => {
    const { boards, dados } = generateKorpus(cfg, names, textLanguage, tx.lang)
    // one undo step for the assembly, its boards and joints
    beginDragHistory()
    try {
      const assemblyId = addAssembly(cfg.assemblyName, undefined, keptAppWords(cfg.assemblyName, appWords('korpus.defaultName')))
      const ids = addBoardsBatch(assemblyId, boards)
      // the back sits in grooves: dado joints mark that overlap as intended. The groove is cut into
      // the host (boardA, utils/machining jointGroove): the side, bottom or top, and the back is let in
      for (const [back, other] of dados) {
        addJoint(assemblyId, {
          type: 'dado',
          boardA: ids[other],
          boardB: ids[back],
          position: computeJointPosition({ ...boards[other], id: ids[other] }, { ...boards[back], id: ids[back] }),
          fasteners: []
        })
      }
      selectBoard(assemblyId, ids[ids.length - 1] ?? null)
    } finally {
      endDragHistory()
    }
    setShowKorpusPanel(false)
  }

  const rowClass = 'flex items-center gap-2'
  const labelClass = 'w-40 shrink-0 text-xs text-chrome-secondary'

  const numInput = (
    label: string,
    value: number,
    onChange: (v: number) => void,
    min = 1
  ) => (
    <label className={rowClass}>
      <span className={labelClass}>{label}</span>
      <input
        type="number"
        value={value}
        min={min}
        onChange={(e) => { const v = numberFieldValue(e.target.value); if (v !== null && v >= min) onChange(v) }}
        className={`${FIELD_CLASS} w-24 text-right`}
      />
    </label>
  )

  const panelCategories: MaterialCategory[] = ['solid_wood', 'panel']

  // Preview: the parts with their names in the window's language, as the cutting list will show them
  const preview = generateKorpus(cfg, names, textLanguage, tx.lang).boards

  return (
    <Dialog
      title={t('korpus.title')}
      titleId="korpus-panel-title"
      onClose={() => setShowKorpusPanel(false)}
      size="md"
      footer={<>
        <Button onClick={() => setShowKorpusPanel(false)}>{t('actions.cancel')}</Button>
        <Button variant="primary" onClick={handleGenerate}>{t('korpus.generate')}</Button>
      </>}
    >
      <div className="space-y-4">
        {/* Assembly name */}
        <label className={rowClass}>
          <span className={labelClass}>{t('korpus.assemblyName')}</span>
          <input
            type="text"
            value={cfg.assemblyName}
            onChange={(e) => set({ assemblyName: e.target.value })}
            className={`${FIELD_CLASS} flex-1`}
          />
        </label>

        {/* Outer dimensions */}
        <section className="space-y-2">
          <h3 className={SECTION_LABEL_CLASS}>{t('korpus.outer')}</h3>
          {numInput(t('korpus.outerWidth'),  cfg.outerWidth,  (v) => set({ outerWidth: v }))}
          {numInput(t('korpus.outerHeight'), cfg.outerHeight, (v) => set({ outerHeight: v }))}
          {numInput(t('korpus.outerDepth'),  cfg.outerDepth,  (v) => set({ outerDepth: v }))}
          {numInput(t('korpus.panelThickness'), cfg.panelThickness, (v) => set({ panelThickness: v }), 6)}
        </section>

        <section className="space-y-2">
          <h3 className={SECTION_LABEL_CLASS}>{t('dlg.construction')}</h3>
          {/* Material */}
          <label className={rowClass}>
            <span className={labelClass}>{t('board.material')}</span>
            <select
              value={cfg.materialId}
              onChange={(e) => set({ materialId: e.target.value })}
              className={`${FIELD_CLASS} flex-1`}
            >
              {panelCategories.map((cat) => (
                <optgroup key={cat} label={t(`materials.${cat}`)}>
                  {materials.filter((m) => m.category === cat).map((mat) => (
                    <option key={mat.id} value={mat.id}>
                      {localName(mat, lang)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>

          {/* Back panel */}
          <label className={rowClass}>
            <span className={labelClass}>{t('korpus.backPanel')}</span>
            <select
              value={cfg.backType}
              onChange={(e) => set({ backType: e.target.value as BackPanelType })}
              className={`${FIELD_CLASS} flex-1`}
            >
              {/* the depth of the groove and the thickness of the back, both said: "8" alone read as the back's thickness */}
              <option value="groove">{t('korpus.backGroove', { depth: formatValue(grooveDepth(cfg.panelThickness), 'mm', i18n.language), thickness: formatValue(BACK_THICKNESS, 'mm', i18n.language) })}</option>
              <option value="face">{t('korpus.backFace', { thickness: formatValue(BACK_THICKNESS, 'mm', i18n.language) })}</option>
              <option value="none">{t('korpus.backNone')}</option>
            </select>
          </label>

          {/* Shelves */}
          <label className={rowClass}>
            <span className={labelClass}>{t('dlg.shelvesCount')}</span>
            <input
              type="number"
              min={0}
              max={10}
              value={cfg.shelves}
              onChange={(e) => { const v = numberFieldValue(e.target.value); if (v !== null && Number.isInteger(v) && v >= 0) set({ shelves: v }) }}
              className={`${FIELD_CLASS} w-16 text-right`}
            />
          </label>

          {/* Options */}
          <div className="flex gap-5 pl-[10.5rem]">
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-chrome-secondary">
              <input type="checkbox" checked={cfg.withTop} onChange={(e) => set({ withTop: e.target.checked })} className={CHECK_CLASS} />
              {t('korpus.withTop')}
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-chrome-secondary">
              <input type="checkbox" checked={cfg.withBottom} onChange={(e) => set({ withBottom: e.target.checked })} className={CHECK_CLASS} />
              {t('korpus.withBottom')}
            </label>
          </div>
        </section>

        {/* Preview */}
        <section aria-label={t('korpus.preview')}>
          <h3 className={`${SECTION_LABEL_CLASS} mb-1.5`}>
            {t('korpus.preview')}: {preview.length} {t('korpus.previewParts')}
            <span className="ml-2 font-normal normal-case tracking-normal">({t('dlg.length')} × {t('dlg.width')} × {t('dlg.thickness')})</span>
          </h3>
          <table className="w-full border-collapse text-xs">
            <tbody>
              {preview.map((b, i) => {
                const d = cuttingDims(b)
                return (
                  <tr key={i}>
                    {/* part-name-ok: a preview of parts not created yet, they have no label */}
                    <td className={TD_CLASS}>{tx('board', b, 'name')}</td>
                    <td className={`${TD_CLASS} text-right font-mono tabular-nums text-chrome-secondary`}>
                      {d.length} × {d.width} × {d.thickness}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
      </div>
    </Dialog>
  )
}
