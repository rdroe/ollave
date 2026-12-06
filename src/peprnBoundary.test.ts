import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

import { describe, expect, it } from 'vitest'

// peprn types may only be published from src/commands and lib/peprnApp.ts, so
// that a new peprn major does not automatically make a new ollave major.
const ROOTS = ['src/lib', 'src/core', 'src/subscribers']
const ALLOWED = ['src/lib/peprnApp.ts']

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return sourceFiles(p)
    return e.name.endsWith('.ts') && !e.name.endsWith('.test.ts') ? [p] : []
  })

const files = ROOTS.flatMap(sourceFiles).map((f) => relative('.', f))

// `from 'peprn'`, `from 'peprn/browser'`, `import('peprn')`, `import 'peprn'`
const PEPRN_SPECIFIER = /(?:from\s+|import\s*\(\s*|import\s+)['"]peprn(?:\/[^'"]*)?['"]/
// `export ... from '../commands/...'` would publish a command module's peprn
// types through a lib, core or subscribers path
const COMMANDS_REEXPORT = /export\s[^;]*?from\s+['"](?:\.\.?\/)+(?:[^'"]*\/)?commands\//

describe('peprn boundary', () => {
  it('finds the source files it checks', () => {
    expect(files.length).toBeGreaterThan(100)
    expect(files).toContain('src/lib/peprnApp.ts')
    expect(PEPRN_SPECIFIER.test(readFileSync('src/lib/peprnApp.ts', 'utf8'))).toBe(true)
  })

  it('imports peprn only from the allowed files outside src/commands', () => {
    const offenders = files.filter(
      (f) => !ALLOWED.includes(f) && PEPRN_SPECIFIER.test(readFileSync(f, 'utf8'))
    )
    expect(offenders).toEqual([])
  })

  it('re-exports no command module from lib, core or subscribers', () => {
    const offenders = files.filter((f) => COMMANDS_REEXPORT.test(readFileSync(f, 'utf8')))
    expect(offenders).toEqual([])
  })
})
