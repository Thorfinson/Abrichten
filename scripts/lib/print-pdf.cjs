/*
 * Electron's main process for scripts/export-documents.mjs --pdf: prints HTML files to PDF in a window that is never
 * shown and never takes focus (show: false, not focusable, not in the task bar, no Dock icon), with scripts off, no
 * GPU and a user-data folder of its own. Started by the export command, never by hand:
 *
 *   electron scripts/lib/print-pdf.cjs JOB.json
 *
 * JOB.json: { "userData": "<empty folder>", "pages": [{ "html": "<file.html>", "pdf": "<file.pdf>" }] }
 * Exit code 0 when every PDF is written; else 1 with the reason on stderr.
 */
const { app, BrowserWindow } = require('electron')
const { readFileSync } = require('node:fs')
const { writeFile } = require('node:fs/promises')

const job = JSON.parse(readFileSync(process.argv[process.argv.length - 1], 'utf8'))
app.setPath('userData', job.userData)
app.disableHardwareAcceleration()
if (process.platform === 'darwin') app.dock?.hide()
// a window closed is no reason to quit before the job is done
app.on('window-all-closed', () => {})

const fail = (why) => {
  process.stderr.write(`${why}\n`)
  app.exit(1)
}
setTimeout(() => fail('printing to PDF took longer than 60 s'), 60_000).unref()

app.whenReady().then(async () => {
  try {
    for (const page of job.pages) {
      const win = new BrowserWindow({
        show: false, focusable: false, skipTaskbar: true, width: 1200, height: 900, paintWhenInitiallyHidden: true,
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false, backgroundThrottling: false }
      })
      // the document is ours and needs nothing from outside: every request but the file itself is refused
      win.webContents.session.webRequest.onBeforeRequest((details, done) => done({ cancel: !details.url.startsWith('file:') && !details.url.startsWith('data:') }))
      await win.loadFile(page.html)
      const pdf = await win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true })
      await writeFile(page.pdf, pdf)
      win.destroy()
    }
    app.exit(0)
  } catch (err) {
    fail(err && err.message ? err.message : String(err))
  }
}, (err) => fail(String(err)))
