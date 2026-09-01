# peprn 0.4.12 → 1.0.0

Working branch: `peprn-1`, cut from `master` at `543af8e` (`chore: 0.9.1`).

Every number below is measured, not estimated. Re-measure rather than trust
this file if it has gone stale: `yarn ts-build` for the error count,
`yarn test` for the suite.

## Why this is a major for ollave too

peprn's types reach into **16 of ollave's published `.d.ts` files**, including
`lib/index.d.ts`, `lib/util/notesUtil.d.ts` and `lib/util/common.d.ts`. The app
imports `ollave/lib` 14 times and `ollave/lib/util/notesUtil` 5 times, so
peprn's `Module`/`ParsedCli` are part of ollave's public surface. Changing peprn
changes ollave's API whether or not we intend it.

Ending that leak is a goal of this migration, not a side effect. `legacyCli.ts`
is the first step; phase 5 finishes it.

## What changed upstream

| 0.4.12 | 1.0.0 |
|---|---|
| `peprn/util` (13 imports) | gone — types live at the `peprn` root |
| `peprn/fakeCli` (2 imports) | gone — `AppHandle.run(text, opts)` |
| `ParsedCli` | `Args` |
| `isNumber` | gone |
| `fn: (args, childCalls, appId, apps) => Promise<R>` | `fn: (ctx: Invocation) => R \| Promise<R>` |
| `yargs: {...}` | `options: {...}` (`OptionSpec`) |
| `validate?` | gone (ollave never used it) |
| `submodules: { [k]: Module<any, any> }` | `submodules?: Modules` (`Module<unknown>`) |

### The arg shape, which is the whole job

0.4.12's `ParsedCli` was a flat bag with `[optName: string]: ParsedArg`, so
options sat at the TOP LEVEL beside positionals and `$`. 1.0.0's `Args` is
structured:

```ts
interface Args {
  commands: string[]
  modulePath: string[]
  wildcards: string[]      // was the '$' key
  positional: unknown[]    // was positionalNonCommands, was (string|number)[]
  options: Record<string, unknown>   // were top-level keys
  raw: string
}
```

The conversion recipe, applied per `fn`:

| old | new |
|---|---|
| `fn: async (args) => ...` | `fn: async ({ args }) => ...` |
| `args.positionalNonCommands` | `args.positional` |
| `args['$']`, `{ $: $ }` | `args.wildcards` |
| `args.someOption` | `args.options.someOption` |
| `fn: async (args, familialCalls)` | `fn: async ({ args, children })` |
| `familialCalls['phase $']` | `children['phase $']` |
| `yargs: {...}` | `options: {...}` |

`positional` being `unknown[]` is the one that costs: each read needs a guard,
a cast, or a zod parse. Where a guard already exists (`tempo.ts`'s
`typeof speed !== 'number'`) it is free.

## Why 44 errors appeared in code that compiled clean

`master` compiles with **zero** errors. These are not pre-existing debt.

0.4.12 typed submodules as `Module<any, any>`. The `any` erased contextual
typing, so every NESTED command `fn` was `(args: any, ...) => Promise<any>` —
unchecked for its whole life. 1.0.0 defaults to `unknown`, so typing now flows
all the way down. Error counts track nesting depth exactly:

| file | nested `submodules` | errors |
|---|---|---|
| `phase.ts` | 2 | 15 |
| `song.ts` | 3 | 5 |
| `addChord.ts` | 0 | 7 |
| `copy.ts` | 1 | 1 |
| `tempo.ts` | 0 | 0 |

`tempo.ts` was flat and genuinely checked, which is why it converted in six
lines with no surprises — and why it is the LEAST representative sample of the
work remaining.

Treat the 44 as a compiler-generated worklist for a boundary that never had
one. The functions stay checked afterwards, which is worth having independently
of peprn.

## Phase 1 — resolution, imports, bridge — DONE (`29faed6`)

- `moduleResolution: node → bundler`. Required: 1.0.0 exposes subpaths only via
  an `exports` map, which `node` resolution cannot read. `nodenext` is NOT an
  option — ollave's relative imports are extensionless. Cost: one TS2742 on
  `listTracks`, annotated.
- `@types/node` restored as a devDependency. It was transitive through 0.4.12;
  swapping versions removed 61 packages and took the `NodeJS` namespace with it.
- 15 broken import paths rewritten.
- `src/lib/util/legacyCli.ts` — ollave's own statement of the OLD arg shape.
  This is the seam. `grep LegacyParsedCli` counts what phase 2 still owes.
- `src/lib/peprnApp.ts` — the app registry peprn used to own, plus `fakeCli`
  over `app.run`. Registered in `myapp.ts` and `chord.test.ts`.
- `tempo.ts` converted as the proof.

Result: test files failing 37→1, tests running 248→1041, passing 1039/1041.
Compile errors 47→44 (every missing-module error gone).

**Restoring the suite first was the load-bearing decision.** Converting
signatures first would have meant rewriting 63 functions with three quarters of
the oracle switched off.

## Phase 2 — convert the command modules

Ten files, 63 `fn` signatures. Remaining work, measured:

- 115 `positionalNonCommands` (37 of them in tests — phase 3)
- 14 `LegacyParsedCli` references
- 7 `yargs:` blocks
- 4 `familialCalls`

Order — cheapest first, to bank confidence before the hard one:

1. `list.ts`, `copy.ts`, `lengthenBar.ts` (1, 1, 2 errors)
2. `addNote.ts`, `addChord.ts` (5, 7) — flat, top-level option access
3. `song.ts` (5) — three nesting levels; leave `song track init` alone, it is
   phase 4
4. `rangeUtilTests.ts` (5) — carries a `'peprn:ancestralDepth'` option, which
   is peprn-namespaced and needs checking against 1.0's option handling
5. `myapp.ts` (2) — NOT arg shape. `AppOptions.init` is now
   `(app: AppHandle) => void | Promise<void>`; ollave passes `() => Promise<null>`
6. `phase.ts` (15) — most nested, a third of the total. Do it last.

**Expect the count to rise before it falls.** The compiler currently sees the
boundary; typing a `fn` as `Invocation` moves errors inward to accesses that
were `any`. That is the compiler reaching code it could not previously see, not
new breakage. This is the one number in this document with no measurement
behind it — `tempo.ts` showed no inward wave, but `tempo.ts` was already
checked. Converting one nested `fn` in `phase.ts` collapses the uncertainty and
is the cheapest way to firm up this phase.

Run `yarn test` after each file. 1041 tests are the oracle.

## Phase 3 — `chord.ts` and `chord.test.ts`

Separate because it is disproportionate and because it owns both currently
failing tests:

```
× chord progressions > makes getTriadByRomanNumeral work
× chord progressions > getTriadByRomanNumeral still throws for an absent roman numeral
```

Probed, not assumed: the task ERRORS inside the chord command —
`Cannot read properties of undefined (reading 'map')`, because
`positionalNonCommands` is now undefined. Not a bridge fault. `peprnApp.fakeCli`
rethrows task errors deliberately, which is why it surfaced with a usable stack.

14 arg sites in the command, 37 in the test. This is the only phase where the
test file is rewritten alongside the code it verifies, so the oracle is briefly
down. Convert the command first, run, then the test.

## Phase 4 — re-entrancy and `fakeCli` semantics

Small in lines, unpredictable in outcome, and the only phase that does not
scale with typing speed.

`song.ts` carries comments about the old evaluator not being re-entrant —
"fakeCli from inside a running command" — and about `fakeCli` collapsing
newlines. 1.0's scheduler is `as`/`@`-based and genuinely concurrent, so those
workarounds are either obsolete or newly wrong. Only reading the new engine
settles which.

Gaps deliberately left in `peprnApp.ts`, all documented there:

- `TaskReport.result` is `Record<string, unknown> | null`; callers such as
  `graphh.getTriadByRomanNumeral` expect `{ formatted }`. Runtime shape is
  preserved, typing is looser than it was.
- Only the FIRST task is returned. Faithful for all 5 current call sites, wrong
  the moment one submits two lines.
- The re-entrancy comments have NOT been re-examined.

This phase wants the peprn author's judgement, not a mechanical pass.

## Phase 5 — modernization this major permits

Independent of peprn, but breaking, so it belongs in this release:

- **Import-time side effects.** `ollave/lib/schemas` reaches `ui/elements` and
  therefore `window` at import time. It does not fail, it HANGS node — the
  checks pass and the process never exits. `src/lib/importHygiene.test.ts`
  already exists and already fails on six modules. This is why the app carries
  a "subpath imports only" rule.
- **The barrel / circular-chunk bug.** Barrel-imported bindings come back
  undefined at init under production chunking; the app works around it with
  vite `manualChunks`.
- **A real `exports` map** with explicit subpaths. The app pins 12+, currently
  served by a `./lib/*` glob.
- **Finish the type leak removal.** Delete `legacyCli.ts` when the last
  `LegacyParsedCli` goes, and stop re-exporting peprn types from ollave's
  public surface, so the next peprn major is not automatically an ollave major.

## Phase 6 — release

1. `master` merge, version → `1.0.0`
2. `yarn ts-build && yarn js-build && yarn test`
3. `npm publish` (OTP)
4. App: `web/package.json` → `^1.0.0`, `yarn install`,
   `rm -rf web/node_modules/.vite`, type-check, checks, build
5. Deploy per the app's `DEPLOYMENT.md` — push first, verify `0 0`, then the
   server steps, then verify the deployed SHA and grep the live bundle

## Standing rules

- **Behaviour-preserving unless stated.** Phase 1 kept peprn's strict
  `isNumber` regex in `helpers.ts` rather than reusing `util/common.ts`'s
  looser `!isNaN(Number(arg))`, which accepts `'1e5'`, `'0x10'` and
  `'Infinity'`. The difference is reachable: `randId` builds ids from hex
  characters, and `addNote`/`addChord` push bar indexes through it. Revisit
  deliberately, never as a drive-by.
- Run `yarn test` after every file. The oracle is the point.
- One file per commit where practical, so a bisect means something.
