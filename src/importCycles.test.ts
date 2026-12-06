import { createRequire } from 'node:module'

import { describe, expect, it } from 'vitest'

// madge ships no types; this is the slice of its API used here.
type MadgeResult = {
  obj(): Record<string, string[]>
  circular(): string[][]
}
type Madge = (path: string, config: object) => Promise<MadgeResult>
const madge: Madge = createRequire(import.meta.url)('madge')

// Runtime edges only: `import type` and `export type` vanish from the emitted
// JS, so they cannot leave a binding undefined at init. Every other edge,
// including an `import { SomeType }` that tsc would elide, counts — write type
// imports as `import type` or this test will see a cycle that is not there.
const runtimeGraph = () =>
  madge('src', {
    fileExtensions: ['ts'],
    tsConfig: 'tsconfig.json',
    excludeRegExp: [/\.test\.ts$/],
    detectiveOptions: {
      ts: { skipTypeImports: true },
      tsx: { skipTypeImports: true },
    },
  })

// The barrels the app imports. Code inside src must import the concrete
// module instead: a barrel pulls in everything it re-exports, which is how
// most of the cycles this test guards against were closed.
const BARRELS = [
  'lib/index.ts',
  'core/index.ts',
  'lib/util/index.ts',
  'lib/barTemplates/index.ts',
  'lib/barTemplates.ts',
  'commands/index.ts',
  'subscribers/index.ts',
]
// barrels may re-export barrels; myapp.ts is the dev harness entry point,
// which nothing imports, so it cannot close a cycle
const MAY_IMPORT_BARRELS = [...BARRELS, 'myapp.ts']

describe('import graph', () => {
  it('has no runtime import cycles', async () => {
    const res = await runtimeGraph()
    // guard against a vacuous pass from a graph that resolved nothing
    expect(Object.keys(res.obj()).length).toBeGreaterThan(100)
    expect(res.obj()['lib/barTemplates/fetch.ts']).toContain(
      'lib/barTemplates/propagate.ts'
    )
    expect(res.circular()).toEqual([])
  }, 60_000)

  it('imports no barrel from inside src', async () => {
    const graph = (await runtimeGraph()).obj()
    const offenders = Object.entries(graph).flatMap(([file, deps]) =>
      MAY_IMPORT_BARRELS.includes(file)
        ? []
        : deps.filter((d) => BARRELS.includes(d)).map((d) => `${file} > ${d}`)
    )
    expect(offenders).toEqual([])
  }, 60_000)
})
