import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

// The command defaults are published through src/commands/index.ts, so the
// form each module is typed with (`const x: Module`, `satisfies Module`)
// decides its published .d.ts type. These are the types the modules were
// published with before the peprn 1.0 conversion; the conversion keeps them.
const expectedPublishedTypeIsModule: Record<string, boolean> = {
  arrange: false,
  copy: true,
  phase: true,
  song: true,
  debug: true,
  addChord: true,
  chord: true,
  addNote: true,
  tempo: true,
}

const publishedDefaultTypes = () => {
  const root = path.resolve(__dirname, '../..')
  const configPath = path.join(root, 'tsconfig.json')
  const config = ts.readConfigFile(configPath, ts.sys.readFile)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const indexPath = path.join(root, 'src/commands/index.ts')
  const program = ts.createProgram([indexPath], {
    ...parsed.options,
    noEmit: true,
  })
  const checker = program.getTypeChecker()
  const source = program.getSourceFile(indexPath)
  if (!source) throw new Error('src/commands/index.ts not in program')
  const moduleSymbol = checker.getSymbolAtLocation(source)
  if (!moduleSymbol) throw new Error('no module symbol for index.ts')
  const types: Record<string, string> = {}
  for (const exported of checker.getExportsOfModule(moduleSymbol)) {
    const name = exported.getName()
    if (!(name in expectedPublishedTypeIsModule)) continue
    const target = checker.getAliasedSymbol(exported)
    types[name] = checker.typeToString(checker.getTypeOfSymbol(target))
  }
  return types
}

describe('published command module types', () => {
  it('keeps each default export typed as it was before the conversion', () => {
    const types = publishedDefaultTypes()
    expect(Object.keys(types).sort()).toEqual(
      Object.keys(expectedPublishedTypeIsModule).sort(),
    )
    for (const [name, isModule] of Object.entries(
      expectedPublishedTypeIsModule,
    )) {
      expect({ name, isModule: /^Module(<.*>)?$/.test(types[name]) }).toEqual({
        name,
        isModule,
      })
    }
  }, 60_000)
})
