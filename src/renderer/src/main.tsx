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

// the web page: what a browser can do about files, in the place of the desktop app's bridge (services/webFiles.ts)
if (webPage) installWebFiles(window, webPage, (key, values) => i18n.t(key, values))

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
)
