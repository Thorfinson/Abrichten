import { useEffect, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { useProjectStore } from '../../store/useProjectStore'
import { Dialog, Button } from '../ui/Dialog'
import sampleProject from '../../assets/sample-project.json'
import type { Project } from '../../types/furniture'
import { keyCombo } from '../../utils/shortcutKeys'
import { ALT_KEY } from '../../utils/canvasInput'
import { IS_WEB_PAGE, webPage } from '../../services/webPage'
import { openExample } from '../../services/projectFile'

/** 24 × 24 line icon, drawn with the current text colour (on the buttons only: what has an icon can be pressed) */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.75}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

/** The four questions the app answers about one model (docs/intent.md), as plain text: nothing here is a button */
const QUESTIONS = ['Fit', 'Hold', 'Build', 'Why'] as const

export function WelcomeDialog() {
  const hasSeenWelcome = useUIStore((s) => s.hasSeenWelcome)
  const setHasSeenWelcome = useUIStore((s) => s.setHasSeenWelcome)
  const setShowShortcutsOverlay = useUIStore((s) => s.setShowShortcutsOverlay)
  const loadProject = useProjectStore((s) => s.loadProject)
  const { t } = useTranslation()

  // the web page opened with a published example in its address shows the example, not the welcome over it
  // (decision 0240), and shows it in 3D, as the README pictures it: the front view of a kitchen in an L is a poor
  // first picture (decision 0278); the load frames it. The welcome then counts as seen, so no key waits for a
  // dialog that is not there
  const startsWithExample = !!webPage?.startExample && webPage.examples.includes(webPage.startExample)
  useEffect(() => {
    if (!startsWithExample) return
    setHasSeenWelcome()
    useUIStore.getState().setActiveView('3d')
  }, [startsWithExample, setHasSeenWelcome])

  if (hasSeenWelcome || startsWithExample) return null

  // the example published beside the web page; none in the desktop app
  const example = webPage?.examples[0]

  // Every way out marks the welcome as seen: it shows once, on the first start
  const dismiss = () => setHasSeenWelcome()

  const handleSample = () => {
    loadProject(sampleProject as unknown as Project)
    useUIStore.getState().setActiveView('3d')   // the cabinet reads best in 3D; App fits the view on load
    dismiss()
  }

  const handleExample = () => {
    if (!example) return
    dismiss()
    void openExample(example).then((loaded) => { if (loaded) useUIStore.getState().setActiveView('3d') })
  }

  const handleShortcuts = () => {
    dismiss()
    setShowShortcutsOverlay(true)
  }

  return (
    <Dialog
      title={t('dlg.welcomeTitle')}
      titleId="welcome-title"
      onClose={dismiss}
      closeOnBackdrop={false}
      className="w-[600px]"
      footer={<>
        <span className="mr-auto text-xs text-chrome-hint">{t('dlg.welcomePaletteHint', { shortcut: keyCombo('K', ['cmd']) })}</span>
        <Button variant="ghost" size="sm" onClick={handleShortcuts}>
          {t('dlg.welcomeShortcuts')}
          <kbd className="rounded border border-chrome-border bg-chrome-deep px-1 font-mono text-[10px] text-chrome-muted">?</kbd>
        </Button>
      </>}
    >
      <div className="space-y-4">
        <p className="text-sm text-chrome-secondary">{t('dlg.welcomeTagline')}</p>

        {/* what the app answers (docs/intent.md "One model, four questions"): text, no borders, no icons */}
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs" aria-label={t('dlg.welcomeQuestions')} data-testid="welcome-questions">
          {QUESTIONS.map((q) => (
            <div key={q} className="contents">
              <dt className="font-semibold text-chrome-text">{t(`dlg.welcome${q}`)}</dt>
              <dd className="leading-relaxed text-chrome-muted">{t(`dlg.welcome${q}Desc`)}</dd>
            </div>
          ))}
        </dl>

        {/* the assistant is the desktop app's: the web page has none (decision 0240), so it does not offer it */}
        {!IS_WEB_PAGE && <p className="text-xs leading-relaxed text-chrome-muted" data-testid="welcome-assistant">{t('dlg.welcomeAssistant')}</p>}

        {/* how the views move: the one mouse layout (decision 0256), in the words of the shortcut overview */}
        <p className="text-xs leading-relaxed text-chrome-muted" data-testid="welcome-navigation">{t('dlg.welcomeNavigation', { alt: ALT_KEY })}</p>

        {/* Actions: the kitchen example (web page only) and the small sample, named apart */}
        <div className="grid grid-cols-[1fr_auto] gap-2 pt-1">
          {/* the web page's example, opened as a file is (services/projectFile.ts openExample): the one main action there */}
          {example && (
            <Button variant="primary" onClick={handleExample} data-testid="welcome-example" className="col-span-2 justify-start gap-3 px-4 py-2.5 text-left">
              <Icon><path d="M4 20V9l8-5 8 5v11M9 20v-6h6v6" /></Icon>
              <span>
                <span className="block font-semibold">{t('dlg.welcomeKitchenExample')}</span>
                <span className="block text-xs font-normal text-action-text/75">{t('dlg.welcomeKitchenExampleDesc')}</span>
              </span>
            </Button>
          )}
          <Button variant={example ? 'secondary' : 'primary'} onClick={handleSample} data-testid="welcome-sample" className="justify-start gap-3 px-4 py-2.5 text-left">
            <Icon><rect x="5" y="3" width="14" height="18" rx="1.5" /><path d="M12 3v18M9.5 11v2M14.5 11v2" /></Icon>
            <span className="font-semibold">{t('dlg.welcomeSample')}</span>
          </Button>
          <Button onClick={dismiss} className="px-4">
            {t('dlg.welcomeEmpty')}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
