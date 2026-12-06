import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Guards the package.json "exports" map. Every subpath is listed explicitly
// (the app pins dozens of them), each entry carries a "types" and a "default"
// condition with "types" first, and every target is the tsc output of a real
// source module: public/js/x.js and public/js/x.d.ts come from src/x.ts.
const root = fileURLToPath(new URL('..', import.meta.url))
const pkg: unknown = JSON.parse(readFileSync(`${root}package.json`, 'utf8'))

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const exportsMap = (): Record<string, unknown> => {
  if (!isRecord(pkg) || !isRecord(pkg.exports)) {
    throw new Error('package.json has no exports object')
  }
  return pkg.exports
}

const conditionalEntries = (): [string, Record<string, unknown>][] =>
  Object.entries(exportsMap())
    .filter(([subpath]) => subpath !== './package.json')
    .map(([subpath, target]) => {
      if (!isRecord(target)) {
        throw new Error(`exports["${subpath}"] is not a conditions object`)
      }
      return [subpath, target]
    })

describe('package.json exports', () => {
  it('has entries', () => {
    expect(conditionalEntries().length).toBeGreaterThan(0)
  })

  it('has no wildcard entry', () => {
    for (const [subpath, target] of Object.entries(exportsMap())) {
      expect(subpath, subpath).not.toContain('*')
      expect(JSON.stringify(target), subpath).not.toContain('*')
    }
  })

  it('exports ./package.json as itself', () => {
    expect(exportsMap()['./package.json']).toBe('./package.json')
  })

  it('lists "types" before "default" in every entry', () => {
    for (const [subpath, target] of conditionalEntries()) {
      const keys = Object.keys(target)
      expect(keys, subpath).toContain('types')
      expect(keys, subpath).toContain('default')
      expect(keys.indexOf('types'), subpath).toBeLessThan(keys.indexOf('default'))
    }
  })

  it('exports every subpath the app imports', () => {
    // the specifiers imported by the app (my-redwood-project web/src and its
    // unmerged worktrees) when ollave 1.0.0 was cut
    const appSubpaths = [
      'commands', 'core', 'lib', 'subscribers',
      'lib/addChord', 'lib/addTempoSlider', 'lib/barTemplates',
      'lib/barTemplates/applyTemplate', 'lib/barTemplates/compile',
      'lib/barTemplates/fetch', 'lib/barTemplates/propagate',
      'lib/barTemplates/schemas', 'lib/cadence', 'lib/chordSuggestion',
      'lib/composeProgression', 'lib/fetch', 'lib/gmPrograms',
      'lib/graphData/types', 'lib/graphh', 'lib/harmonicFunction', 'lib/helpers',
      'lib/instrumentSamples', 'lib/mapSongToTicks', 'lib/music', 'lib/nextChord',
      'lib/partWriting', 'lib/peprnApp', 'lib/scaleList', 'lib/schemas',
      'lib/sequences', 'lib/shared/phaseSchedule', 'lib/songApi', 'lib/spans',
      'lib/trackInstruments', 'lib/trackMute', 'lib/trackResolve',
      'lib/util/barsUtil', 'lib/util/chordContextUtil', 'lib/util/common',
      'lib/util/constantsUtil', 'lib/util/graphUtil', 'lib/util/index',
      'lib/util/notesUtil', 'lib/util/schemaUtil', 'lib/util/songUtil',
    ]
    expect(appSubpaths).toHaveLength(45)
    const keys = Object.keys(exportsMap())
    for (const subpath of appSubpaths) {
      expect(keys, `ollave/${subpath}`).toContain(`./${subpath}`)
    }
  })

  it('maps every target to a real source module', () => {
    for (const [subpath, target] of conditionalEntries()) {
      const def = target.default
      const types = target.types
      expect(typeof def, subpath).toBe('string')
      expect(typeof types, subpath).toBe('string')
      const match = /^\.\/public\/js\/(.+)\.js$/.exec(String(def))
      expect(match, `${subpath} default ${String(def)}`).not.toBeNull()
      const modulePath = match ? match[1] : ''
      expect(types, subpath).toBe(`./public/js/${modulePath}.d.ts`)
      expect(existsSync(`${root}src/${modulePath}.ts`), `${subpath} -> src/${modulePath}.ts`).toBe(true)
    }
  })
})
