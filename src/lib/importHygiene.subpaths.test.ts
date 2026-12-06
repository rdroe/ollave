import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

/**
 * The ollave subpaths the app imports, each loaded from source by vite-node
 * in a fresh node process with none of test/setup.ts, so no `window`, no
 * IndexedDB and no CustomEvent. This is not the built output: public/js
 * keeps extensionless relative imports, which only a bundler resolves. importHygiene.test.ts runs under that setup and so cannot see a
 * module that touches `window` at import time; this file can.
 *
 * A module passes when its import resolves, `window` is still undefined
 * afterwards, and the process then exits on its own. The last part is the
 * hang this guards against: an import that leaves a timer or handle open
 * passes every check and never returns.
 *
 * Not listed, because they still reach a browser global at import time and
 * cannot stop without a redesign: anything that reaches `user-tables` (its
 * browser entry reads `window` at module scope), `lib/music` (Tone.js), or
 * `core/observables/masterTicksObservable` (publishes and reads its tick state
 * on `window`). That covers the lib, core, commands, subscribers and
 * barTemplates barrels.
 */
const SUBPATHS = [
  'lib/schemas',
  'lib/barTemplates/schemas',
  'lib/mapSongToTicks',
  'lib/util/graphUtil',
  'lib/util/chordContextUtil',
  'lib/util/constantsUtil',
  'lib/util/common',
  'lib/trackResolve',
  'lib/partWriting',
  'lib/harmonicFunction',
  'lib/cadence',
  'lib/spans',
  'lib/sequences',
  'lib/scaleList',
  'lib/instrumentSamples',
  'lib/graphh',
  'lib/graphData/types',
  'lib/gmPrograms',
  'lib/chordSuggestion',
  'lib/shared/phaseSchedule',
]

const ROOT = resolve(__dirname, '../..')
// vite-node is not a declared dependency; vitest depends on it, so resolve it
// from vitest's own location rather than trusting a hoisted .bin link
const resolveViteNode = () => {
  const fromVitest = createRequire(
    createRequire(join(ROOT, 'package.json')).resolve('vitest/package.json')
  )
  try {
    const pkgJson = fromVitest.resolve('vite-node/package.json')
    const bin: unknown = fromVitest(pkgJson).bin
    const rel =
      typeof bin === 'string'
        ? bin
        : bin && typeof bin === 'object' && 'vite-node' in bin
          ? bin['vite-node']
          : undefined
    if (typeof rel !== 'string') throw new Error('vite-node has no bin')
    return join(dirname(pkgJson), rel)
  } catch (e) {
    throw new Error(
      `importHygiene.subpaths needs vite-node, which vitest brings in; ` +
        `could not find it from vitest's location: ${e}`
    )
  }
}
let VITE_NODE = ''
const EXIT_WITHIN_MS = 20_000
const MARKER = 'IMPORT_HYGIENE_OK '

let dir = ''
let probe = ''

beforeAll(() => {
  VITE_NODE = resolveViteNode()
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
      const args = [VITE_NODE, '--root', ROOT, probe]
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

describe('app subpaths import without browser globals', () => {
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
