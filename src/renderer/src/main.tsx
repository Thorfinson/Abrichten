// first of all: on the web page nothing is kept, and this must hold before any module reads the browser's storage
// (services/webPage.ts; guarded by tests/unit/web-page.test.mjs)
import { webPage } from './services/webPage'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import './index.css'
import i18n from './i18n'
import { installWebFiles } from './services/webFiles'
import { setWindowLanguageSource } from './store/textSource'
import { uiLang } from './utils/localName'

// the web page: what a browser can do about files, in the place of the desktop app's bridge (services/webFiles.ts)
if (webPage) installWebFiles(window, webPage, (key, values) => i18n.t(key, values))
// a person writes texts in the window's language: an object made in the other language than the project's says so
// (store/textSource, decision 0422)
setWindowLanguageSource(() => uiLang(i18n.language))

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
)
