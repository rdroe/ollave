import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

/**
 * Every subpath in the package's exports map, each loaded from source by
 * vite-node in a fresh node process with none of test/setup.ts, so no
 * `window`, no IndexedDB and no CustomEvent. This is not the built output:
 * public/js keeps extensionless relative imports, which only a bundler
 * resolves. importHygiene.test.ts runs under that setup and so cannot see a
 * module that touches `window` at import time; this file can.
 *
 * A module passes when its import resolves, `window` is still undefined
 * afterwards, and the process then exits on its own. The last part is the
 * hang this guards against: an import that leaves a timer or handle open
 * passes every check and never returns.
 *
 * The subpaths come from package.json, so a new export is covered without
 * being listed here. None is excluded. Most of them reach `user-tables`, which
 * has to be 0.0.21 or later: 0.0.20 read `window` at module scope.
 */
const ROOT = resolve(__dirname, '../..')

type ExportTarget = string | { default: string }
const exportsMap: Record<string, ExportTarget> = JSON.parse(
  readFileSync(join(ROOT, 'package.json'), 'utf8')
).exports

// './lib/schemas' is built to './public/js/lib/schemas.js', from src/lib/schemas
const SUBPATHS = Object.entries(exportsMap)
  .filter(([specifier]) => specifier !== './package.json')
  .map(([, target]) =>
    (typeof target === 'string' ? target : target.default)
      .replace(/^\.\/public\/js\//, '')
      .replace(/\.js$/, '')
  )

const EXIT_WITHIN_MS = 20_000
const MARKER = 'IMPORT_HYGIENE_OK '

let viteNode = ''
let dir = ''
let probe = ''

beforeAll(() => {
  const require = createRequire(join(ROOT, 'package.json'))
  const pkgJson = require.resolve('vite-node/package.json')
  viteNode = join(dirname(pkgJson), require(pkgJson).bin['vite-node'])
  dir = mkdtempSync(join(tmpdir(), 'ollave-import-hygiene-'))
  probe = join(dir, 'probe.mts')
  writeFileSync(
    probe,
    [
      'await import(process.env.IMPORT_HYGIENE_MODULE)',
      `console.log(${JSON.stringify(MARKER)} + typeof globalThis.window)`,
    ].join('\n')
  )
})

afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true })
})

const importInPlainNode = (modulePath: string) =>
  new Promise<{ code: number | null; hung: boolean; output: string }>(
    (done) => {
      let output = ''
      let hung = false
      const args = [viteNode, '--root', ROOT, probe]
      const child = spawn(process.execPath, args, {
        cwd: ROOT,
        env: { ...process.env, IMPORT_HYGIENE_MODULE: modulePath },
      })
      const timer = setTimeout(() => {
        hung = true
        child.kill('SIGKILL')
      }, EXIT_WITHIN_MS)
      child.stdout.on('data', (d) => (output += d))
      child.stderr.on('data', (d) => (output += d))
      child.on('close', (code) => {
        clearTimeout(timer)
        done({ code, hung, output })
      })
    }
  )

describe('exported subpaths import without browser globals', () => {
  it.concurrent.each(SUBPATHS)(
    'imports %s without window and exits',
    async (subpath) => {
      const { code, hung, output } = await importInPlainNode(
        join(ROOT, 'src', subpath)
      )
      expect(hung, `${subpath} did not exit:\n${output}`).toBe(false)
      expect(code, output).toBe(0)
      expect(output).toContain(`${MARKER}undefined`)
    },
    EXIT_WITHIN_MS + 10_000
  )
})
