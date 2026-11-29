// A12: the public app holds no one's private material. What code can check, scripts/privacy-scan.mjs checks in every
// file git would publish: a real machine's user folder, an e-mail address, and the terms of a private list kept outside
// the repository. Known answers on invented text:
//  - C:\Users\<someone>\, /Users/<someone>/ and /home/<someone>/ are found; an invented placeholder user is not;
//  - an e-mail address is found, the RFC example domains are not;
//  - a term of the private list is found in any case; a line marked privacy-ok is left alone;
//  - the repository as it is has no finding (the same check `npm run verify` runs).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readTerms, scanRepository, scanText } from '../../scripts/privacy-scan.mjs'

test('a real machine path is found, an invented placeholder is not', () => {
  // the user "kmeier" is invented for this test
  const found = scanText([
    'const a = "C:\\\\Users\\\\kmeier\\\\Desktop\\\\k.json"', // privacy-ok: invented test input
    'see /Users/kmeier/Library/x', // privacy-ok: invented test input
    'and /home/kmeier/proj', // privacy-ok: invented test input
    'ok /Users/beispiel/Library/CloudStorage/Cloud/Projekte/Musterregal.abrichten.json',
    'ok C:\\Users\\example\\x'
  ].join('\n'))
  assert.deepEqual(found.map((f) => [f.line, f.kind]), [[1, 'path'], [2, 'path'], [3, 'path']])
})

test('an e-mail address is found, an example domain is not', () => {
  const found = scanText('write to k.meier@mail-beispiel.de\nor someone@example.com\n@types/node') // privacy-ok: invented test input
  assert.deepEqual(found.map((f) => [f.line, f.kind, f.text]), [[1, 'mail', 'k.meier@mail-beispiel.de']]) // privacy-ok: invented
})

test('a private term is found in any case; a line marked privacy-ok is left alone', () => {
  const terms = readTerms('# private list\n\nKüche Süd\nab\nseitenwange-17\n')
  assert.deepEqual(terms, ['Küche Süd', 'seitenwange-17'])
  const found = scanText('Part SEITENWANGE-17 of küche süd\nseitenwange-17 // privacy-ok: invented in this test', terms) // the terms are invented
  assert.deepEqual(found.map((f) => [f.line, f.text]), [[1, 'Küche Süd'], [1, 'seitenwange-17']])
})

test('the repository has no finding', async () => {
  const findings = await scanRepository()
  assert.deepEqual(findings, [])
})
