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

Ending that leak is a goal of this migration, not a side effect. It is done:
after phase 5 only `public/js/commands/**` and `lib/peprnApp.d.ts` import
peprn, pinned by `src/peprnBoundary.test.ts`.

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
| `fn: async (args, familialCalls)` | `fn: async ({ args, children })` — but a child can no longer see its parent's result: `children` holds the results of DEEPER modules, keyed by the command path as typed, and children run before their parent |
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
- `src/lib/util/legacyCli.ts` — ollave's own statement of the OLD arg shape,
  the seam for phase 2. Deleted in `7b44378` once the last `LegacyParsedCli`
  went.
- `src/lib/peprnApp.ts` — the app registry peprn used to own, plus `fakeCli`
  over `app.run`. Registered in `myapp.ts` and `chord.test.ts`.
- `tempo.ts` converted as the proof.

Result: test files failing 37→1, tests running 248→1041, passing 1039/1041.
Compile errors 47→44 (every missing-module error gone).

**Restoring the suite first was the load-bearing decision.** Converting
signatures first would have meant rewriting 63 functions with three quarters of
the oracle switched off.

## Phase 2 — convert the command modules — DONE (`7148421` onward)

Result: 0 type errors; 1230 of 1230 tests in 65 files after phases 2–4 were
integrated. Argument narrowing lives in `src/lib/util/cliArgs.ts`
(`scalarPositionals`, `legacyOptionValue`, `legacyLiteral`). The user-visible
parsing differences are listed under 1.0.0 in `CHANGELOG.md`.

Ten files, 63 `fn` signatures. The work as measured before it started:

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

## Phase 3 — `chord.ts` and `chord.test.ts` — DONE (`a4dd458`)

Both failing tests below pass; 1231 of 1231 tests in 66 files at `296eb6e`.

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

## Phase 4 — re-entrancy and `fakeCli` semantics — DONE (`31ade53`)

`peprnApp.fakeCli` now resolves to the CHILDMOST module's own result (its key
in `task.result` is the command path as typed), runs `internal`, and throws on
a task error, an unknown command, or anything other than exactly one task.
A nested run inside a running command completes (1.0's `app.run` takes no
lock); this is pinned in `src/lib/peprnApp.test.ts`. The notes below are the
pre-phase analysis.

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

## Phase 5 — modernization this major permits — DONE

Measured at the end: 0 type errors; 1262 of 1262 tests in 70 files. madge
circular: 29 → 1 (`core/mem > core/types > lib/schemas > lib/ui/note/startEnd`,
a type-only edge plus a dynamic `import()`); runtime cycles with type-only
imports skipped: 29 → 0, pinned by `src/importCycles.test.ts`. App subpaths
importing in plain node: 15 → 21 of 44 (`src/lib/importHygiene.subpaths.test.ts`);
the rest reach `user-tables`, Tone.js or `window.realtimeTickRef` and need a
redesign. No module hung — the failures throw at once. `package.json` has an
explicit 46-entry exports map (`src/packageExports.test.ts`). The range test
commands moved to `src/commands/rangeUtilTests/` and left the `lib/util`
barrel; the published `.d.ts` files that import peprn are
`public/js/commands/**` and `lib/peprnApp.d.ts` only. `peprnIsNum` and the
`cliArgs` JSDoc still contain the word.

Follow-up after the phase (`364e164` to `b8bfab1`), measured at the end: 0
type errors with the test files included (`yarn typecheck`; they had 25); 1275
of 1275 tests in 73 files, in about 15 s. Phase 5 had made the suite take a
minute: cutting the `lib/fetch` to lib-barrel edge left nothing to load the
song-name word list unless `songUtil` happened to be imported, so every
`initNewSong` in `duplicateImport.test.ts` waited out its 3 s cap. The loader
now lives in `songNamesUtil`, beside the promise it settles. `window` state is
published through `core/globalHost`, `lib/music` builds its piano only where
Web Audio exists, and the tick interval is unref'd in node, so nothing in
ollave needs a browser at import: 23 of the 45 exported subpaths import in
plain node, and the other 22 stop inside `user-tables` 0.0.20 (all 45 pass
against 0.0.21). `song init` and `song track init` work and are tested against
the real tables.

The brief, as written before the phase:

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
- **Finish the type leak removal.** Stop re-exporting peprn types from
  ollave's public surface (`legacyCli.ts` was already deleted in phase 2), so the next peprn major is not automatically an ollave major.

## Phase 6 — release

The remaining work.

0. `user-tables` 0.0.21 first (branch `node-import` in the `user-tables`
   repo): `npm publish`, then here `yarn add user-tables@^0.0.21` and drop the
   exclusion list in `src/lib/importHygiene.subpaths.test.ts`. The app needs
   the same range: `^0.0.20` pins 0.0.20 exactly, and two ranges would install
   two copies of the tables module.
1. `master` merge (version is already `1.0.0` in `package.json`)
2. `yarn ts-build && yarn js-build && yarn test`
3. `npm publish` (OTP)
4. App: `web/package.json` → `^1.0.0`, `yarn install`,
   `rm -rf web/node_modules/.vite`, type-check, checks, build. This is a code
   migration, not only a version bump: the app imports `fakeCli` from `peprn`
   in 8 files (it must come from `ollave/lib/peprnApp`, with the app handle
   passed to `registerApp`) and `useCreateApp` from `peprn/browser` in 2.
   `OllavePage.tsx` also calls `lengthenBarFn` with the old flat argument.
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
