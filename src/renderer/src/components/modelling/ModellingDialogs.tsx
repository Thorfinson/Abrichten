import { useTranslation } from 'react-i18next'
import { useModellingStore, type ModellingTool } from '../../store/useModellingStore'
import { useUIStore } from '../../store/useUIStore'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { Button } from '../ui/Dialog'
import { ToolDialog } from './ToolDialog'
import { PlaneEditDialog } from './PlaneEditDialog'
import { SplitPartDialog } from './SplitPartDialog'
import { NotchAroundDialog } from './NotchAroundDialog'
import { ContactJointsDialog } from './ContactJointsDialog'
import { SameMaterialDialog } from './SameMaterialDialog'
import { VariantsDialog } from './VariantsDialog'
import { ReplaceItemDialog } from './ReplaceItemDialog'

/** The tools of the hub, in order, and what they need selected */
const TOOLS: { tool: Exclude<ModellingTool, 'hub' | 'replace'>; needs?: 1 | 2; design: boolean }[] = [
  { tool: 'plane', design: true },
  { tool: 'split', needs: 1, design: true },
  { tool: 'notch', needs: 2, design: true },
  { tool: 'contacts', design: true },
  { tool: 'sameMaterial', design: false },
  { tool: 'variants', design: false }
]

/**
 * The modelling tools' dialogs (decisions 0150–0158), mounted once (App.tsx): the hub that lists them, and whichever
 * tool is open. The tools that change the design are left out in the assembly workspace (store/designLock.ts); the
 * check of same function, same material and the comparison of variants only read.
 */
export function ModellingDialogs() {
  const tool = useModellingStore((s) => s.tool)
  const locked = useDesignLocked()
  if (!tool) return null
  if (tool === 'hub') return <ModellingHub />
  // the design changes wait for the design workspace; the reading tools stay
  if (locked && tool !== 'sameMaterial' && tool !== 'variants') return null
  switch (tool) {
    case 'plane': return <PlaneEditDialog />
    case 'split': return <SplitPartDialog />
    case 'notch': return <NotchAroundDialog />
    case 'contacts': return <ContactJointsDialog />
    case 'sameMaterial': return <SameMaterialDialog />
    case 'variants': return <VariantsDialog />
    case 'replace': return <ReplaceItemDialog />
  }
}

/** The list of the modelling tools, each with what it does; one that needs a selection says so */
function ModellingHub() {
  const { t } = useTranslation()
  const open = useModellingStore((s) => s.open)
  const close = useModellingStore((s) => s.close)
  const selected = useUIStore((s) => s.selectedBoardIds.length)
  const locked = useDesignLocked()
  const { inDesign } = useDesignHint()
  return (
    <ToolDialog title={t('modelling.hub.title')} testId="modelling-hub" className="w-[520px]" footer={<Button onClick={close}>{t('ui.close')}</Button>}>
      <ul className="space-y-1">
        {TOOLS.map(({ tool, needs, design }) => {
          const missing = needs !== undefined && (needs === 1 ? selected !== 1 : selected !== 2)
          const off = (design && locked) || missing
          return (
            <li key={tool}>
              <button type="button" disabled={off} onClick={() => open(tool)} data-testid={`modelling-open-${tool}`}
                className="w-full rounded px-2 py-1.5 text-left hover:bg-chrome-surface disabled:opacity-40 disabled:hover:bg-transparent">
                <div className="text-xs font-medium text-chrome-text">{t(`modelling.${tool}.title`)}</div>
                <div className="text-[11px] text-chrome-muted">
                  {design && locked ? inDesign : missing ? t(needs === 1 ? 'modelling.hub.needsOne' : 'modelling.hub.needsTwo') : t(`modelling.${tool}.desc`)}
                </div>
              </button>
            </li>
          )
        })}
      </ul>
    </ToolDialog>
  )
}
