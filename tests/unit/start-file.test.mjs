// The project file the app is started with (src/main/startFile.ts, decision 0221). Before: the main process read no
// argument, so a start script or a double click on a file could only start the app with what it held last.
// Known answers, with an invented file "Musterregal.abrichten.json":
//  - `electron . FILE`, a packaged `app FILE` and the test driver's switches before and after: FILE, absolute;
//  - a relative path is taken from the folder the app was started in;
//  - the app's own path, a switch that holds a .json path, and a start without a file: none;
//  - only the first file counts: one window, one file.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { app } from '../../scripts/lib/app.mjs'

const { startFileFrom } = await app('main/startFile.ts')
const cwd = join(tmpdir(), 'start')
const file = join(tmpdir(), 'projekte', 'Musterregal.abrichten.json')

test('the file named on the command line, however the app is started', () => {
  assert.equal(startFileFrom(['electron', '.', file], cwd), file)
  assert.equal(startFileFrom(['Abrichten.exe', file], cwd), file)
  assert.equal(startFileFrom(['electron', '--inspect=0', '.', '--user-data-dir=profil', '--lang=de', file], cwd), file)
  assert.equal(startFileFrom(['electron', '.', file, '--lang=de'], cwd), file)
  assert.equal(startFileFrom(['electron', '.', 'Musterregal.JSON'], cwd), resolve(cwd, 'Musterregal.JSON'))
})

test('a relative path is taken from the folder the app was started in', () => {
  assert.equal(startFileFrom(['electron', '.', join('projekte', 'Musterregal.abrichten.json')], cwd), resolve(cwd, 'projekte', 'Musterregal.abrichten.json'))
})

test('no file: the app\'s own path, a switch with a .json value, nothing at all', () => {
  assert.equal(startFileFrom(['electron', '.'], cwd), null)
  assert.equal(startFileFrom(['electron', join('out', 'main', 'index.js')], cwd), null)
  assert.equal(startFileFrom(['electron', '.', '--config=einstellungen.json'], cwd), null)
  assert.equal(startFileFrom(['Musterregal.abrichten.json'], cwd), null, 'the first entry is the program')
  assert.equal(startFileFrom([], cwd), null)
})

test('only the first file counts', () => {
  assert.equal(startFileFrom(['electron', '.', file, join(tmpdir(), 'Zweites.abrichten.json')], cwd), file)
})
