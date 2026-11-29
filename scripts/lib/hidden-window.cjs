/*
 * Electron's main process for scripts/export-documents.mjs: work that needs a browser engine, done in windows that are
 * never shown and never take focus (show: false, not focusable, not in the task bar, no Dock icon), with a user-data
 * folder of its own. Started by the export command, never by hand:
 *
 *   electron scripts/lib/hidden-window.cjs JOB.json
 *
 * JOB.json: { "userData": "<empty folder>",
 *             "pages": [{ "html": "<file.html>", "pdf": "<file.pdf>" }],                  // print to PDF (scripts off)
 *             "pictures": { "bundle": "<file.js>", "project": "<file.json>", "out": "<file.json>" } }   // WebGL pictures
 * Every request but a local file is refused. Exit code 0 when everything asked is written; else 1 with the reason on
 * stderr.
 */
const { app, BrowserWindow, session } = require('electron')
const { readFileSync } = require('node:fs')
const { writeFile } = require('node:fs/promises')

const job = JSON.parse(readFileSync(process.argv[process.argv.length - 1], 'utf8'))
app.setPath('userData', job.userData)
// printing needs no GPU; the pictures do (WebGL), as in the window
if (!job.pictures) app.disableHardwareAcceleration()
if (process.platform === 'darwin') app.dock?.hide()
// a window closed is no reason to quit before the job is done
app.on('window-all-closed', () => {})

const fail = (why) => {
  process.stderr.write(`${why}\n`)
  app.exit(1)
}
setTimeout(() => fail('the hidden window took longer than 90 s'), 90_000).unref()

/** A window that is never shown and never takes focus */
const hidden = (javascript) => new BrowserWindow({
  show: false, focusable: false, skipTaskbar: true, width: 1200, height: 900, paintWhenInitiallyHidden: true,
  webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript, backgroundThrottling: false }
})

app.whenReady().then(async () => {
  try {
    // the documents and the pictures are ours and need nothing from outside
    session.defaultSession.webRequest.onBeforeRequest((details, done) => done({ cancel: !/^(file|data|about):/.test(details.url) }))
    for (const page of job.pages ?? []) {
      const win = hidden(false)
      await win.loadFile(page.html)
      await writeFile(page.pdf, await win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true }))
      win.destroy()
    }
    if (job.pictures) {
      const win = hidden(true)
      await win.loadURL('about:blank')
      await win.webContents.executeJavaScript(readFileSync(job.pictures.bundle, 'utf8'))
      const project = readFileSync(job.pictures.project, 'utf8')
      const images = await win.webContents.executeJavaScript(`JSON.stringify(globalThis.__abrichtenSnapshots(${project}))`)
      await writeFile(job.pictures.out, images)
      win.destroy()
    }
    app.exit(0)
  } catch (err) {
    fail(err && err.message ? err.message : String(err))
  }
}, (err) => fail(String(err)))
