# PLAN — General MIDI drum kit (`gm:drums`)

Status: plan only, nothing built. Written 2026-09-19 against ollave 0.9.4 and
the app at commit `ff65262`.

## Goal

A track can be a **drum kit**. Its notes play as kit pieces (kick, snare,
hats…) through the FluidR3 soundfont's standard kit, they export to a `.mid`
file on MIDI channel 10 so any DAW reads them as drums, and the timeline and
editor call them by piece name. Everything here must work with notes entered
by hand (CLI `addNote`, the editor's Manual notes tab) — no drum gesture UI.

## Non-goals (Part 3, later)

- A drum-aware gesture source in the bar editor (kit picker, step grid).
- Any change to the gesture schema or `compile.ts`.
- Kits other than the GM Standard kit (no brush/jazz/electronic kit switch).

## Why it does not work today

- The GM sounder routes track N to MIDI channel N, **deliberately skipping
  channel 9** (`channelForTrack` in `src/lib/gmSounder.ts`), because channel 9
  is GM's percussion channel. So no track can reach the kit.
- `gm:114` is program 114 = "Steel Drums", a pitched melodic instrument. In
  GM a kit is not a program at all; it is channel 9 plus a note→piece map.
- MIDI export computes its channel separately, from the track record
  (`trackChannel(track, idx)` in `src/lib/download.ts`, defined in
  `src/lib/schemas.ts`), and stamps a program change from
  `programForInstrument`. Neither knows about a kit.

## Vocabulary and conventions (read before coding)

- **Instrument name**: the string stored on `track.instrument`. Existing
  values: sampled names (`'piano'`, `'violin'`…, see `INSTRUMENT_NAMES` in
  `src/lib/instrumentSamples.ts`) and `gm:<0-127>` (`src/lib/gmPrograms.ts`).
  New value: **`gm:drums`**. Exactly this string; no program number.
- **Octave convention**: ollave note names go through Tone
  (`toMidiNote` in `gmSounder.ts` uses `tone.Frequency(name).toMidi()`), where
  **C4 = MIDI 60**. GM kick is MIDI 36 = **C2**, snare 38 = **D2**, closed hat
  42 = **F#2**. Do NOT write "C1 kick" anywhere — that is the other convention
  and it will play the wrong piece.
- **Kit note map** (GM Standard, the subset we name; anything else on a kit
  track still plays whatever the soundfont has at that number):

  | piece        | MIDI | note name |
  |--------------|------|-----------|
  | kick         | 36   | C2        |
  | rim          | 37   | C#2       |
  | snare        | 38   | D2        |
  | clap         | 39   | D#2       |
  | low tom      | 45   | A2        |
  | closed hat   | 42   | F#2       |
  | pedal hat    | 44   | G#2       |
  | open hat     | 46   | A#2       |
  | mid tom      | 47   | B2        |
  | crash        | 49   | C#3       |
  | high tom     | 50   | D3        |
  | ride         | 51   | D#3       |
  | ride bell    | 53   | F3        |
  | cowbell      | 56   | G#3       |

  Notes stay stored as ordinary note names (`c2`, `d2`, `f#2`). Nothing in
  the note schema, `notesByBar`, bar documents or IndexedDB changes. The kit
  map is a **display and authoring aid**, never a storage format.

## Part 1 — playback: route a kit track to channel 9

All in `~/sites/ollave`.

### 1.1 `src/lib/gmPrograms.ts`

Add, next to the existing helpers:

```ts
/** The one non-program GM instrument: the Standard drum kit on channel 9. */
export const GM_DRUMS = 'gm:drums'
export const isGmDrums = (name: string): boolean => name === GM_DRUMS
```

Keep `gmProgramOf('gm:drums')` returning `null` (the regex already rejects
it) — code that means "melodic GM program" must keep NOT matching drums.

Change `isGmInstrument`:

```ts
export const isGmInstrument = (name: string): boolean =>
    isGmDrums(name) || gmProgramOf(name) !== null
```

Change `gmLabel` so `'gm:drums'` → `'Drum Kit'`. Add `GM_DRUMS` to
`GM_INSTRUMENT_NAMES` (append at the end, after the 128 programs).

Tests, `src/lib/gmPrograms.test.ts` (add to the existing file):
- `isGmInstrument('gm:drums')` is true; `gmProgramOf('gm:drums')` is null;
  `gmLabel('gm:drums')` is `'Drum Kit'`; `isGmDrums('gm:114')` is false.

### 1.2 `src/lib/gmSounder.ts`

`channelForTrack(trackIdx)` stays as is for melodic tracks. Add:

```ts
/** Channel for a track's instrument: the kit lives on channel 9, always. */
export const channelForInstrument = (trackIdx: number, name: string): number =>
    isGmDrums(name) ? GM_PERCUSSION_CHANNEL : channelForTrack(trackIdx)
```

`getGmSounder(trackIdx, program)` currently takes a program number. Change
its signature to take the **instrument name** and derive both channel and
program inside:

```ts
export const getGmSounder = (trackIdx: number, name: string): Sounder
```

- If `isGmDrums(name)`: channel = 9; do NOT call `setProgram` (the kit is
  bank/channel behaviour; a program change on channel 9 selects a different
  kit and we want the Standard kit, program 0 — sending `programChange(9, 0)`
  once is fine and explicit, do that).
- Else: channel = `channelForTrack(trackIdx)`, program = `gmProgramOf(name)`
  (non-null here; throw if null, that is a programmer error).
- The `gmSounders` cache is keyed by `trackIdx`. Two tracks can now share
  channel 9 (two kit tracks). That is correct GM behaviour; note-offs are
  per note number so they do not collide unless both tracks hit the same
  piece at the same tick, which is musically the same hit anyway.

Also make the SpessaSynth channel 9 actually use the percussion bank. In
`loadSynth`, after `await created.isReady`, add
`created.controllerChange?.(9, 0, 128)` **only if** SpessaSynth's
`WorkletSynthesizer` does not already treat channel 9 as drums by default.
Check first: play a note on channel 9 in a scratch page; if it is a kit
piece, skip this. (SpessaSynth follows GM: channel 9 is drums by default.
Verify rather than assume — 5 minutes.)

Tests, `src/lib/gmSounder.test.ts` (add a `describe('channelForInstrument')`):
- `channelForInstrument(0, 'gm:drums')` → 9; `channelForInstrument(3,
  'gm:drums')` → 9; `channelForInstrument(9, 'gm:24')` → 10 (unchanged
  skip); `channelForInstrument(3, 'gm:114')` → 3.

### 1.3 `src/lib/music.ts`

`sounderFor(name, trackIdx)` currently does
`const gmProgram = gmProgramOf(name); if (gmProgram !== null) { getGmSounder(trackIdx, gmProgram) … }`.
Change to:

```ts
if (isGmInstrument(name)) {
    const sounder = getGmSounder(trackIdx, name)
    if (didRunInit) sounder.connect()
    return sounder
}
```

Nothing else in this file changes. `playMusic` already hands each note's
name to the sounder; a kit track's `c2` becomes MIDI 36 on channel 9.

### 1.4 `src/lib/trackInstruments.ts`

`setTrackInstrumentAndSave` validates with `isGmInstrument`, which now
accepts `gm:drums`. No change needed; add a test in
`src/lib/trackInstruments.test.ts`: setting `'gm:drums'` on a track persists
`instrument: 'gm:drums'` on the track row (mirror the existing `accepts
piano` test).

### 1.5 The suspended-context problem (found 2026-09-19, unresolved)

On the tab where drums were tested, the console showed "The AudioContext was
not allowed to start" three times and GM notes were silent while the piano
played. `gmSounder.ts` owns a **separate native AudioContext** (it cannot
share Tone's) and only calls `ctx.resume()` inside `connectSynth`, which runs
from `initOnUserAction`. If the soundfont finishes loading AFTER the user's
first gesture, `connectSynth` runs from the load promise, not from a gesture,
and Chrome may refuse the resume.

Fix as part of Part 1, in `gmSounder.ts`:
- In `connectSynth`, after `void ctx.resume()`, if `ctx.state` is still
  `'suspended'`, register a one-shot `pointerdown`/`keydown` listener on
  `window` (`{ once: true, capture: true }`) that calls `ctx.resume()`.
- Add `export const gmContextState = (): string | null` returning
  `gmContext?.state ?? null` so the app can show "click to enable drums" if
  it ever needs to, and so the check below can be scripted.

Acceptance: load /ollave2 fresh, set a track to Drum Kit, press Play, hear
the kit. Then reload, press Play FIRST (before the soundfont has loaded),
wait, and confirm the kit comes in once loaded without another click.

## Part 2 — kit pieces by name: labels, authoring aids, export

### 2.1 Kit map module — `src/lib/drumKit.ts` (new)

```ts
export type KitPiece = { midi: number; note: string; name: string; short: string }
export const GM_STANDARD_KIT: readonly KitPiece[]   // the table above; note names lowercase 'c2'
export const kitPieceForNote = (note: string): KitPiece | null  // via toMidiNote → lookup
export const kitPieceForMidi = (midi: number): KitPiece | null
export const kitNoteForName = (name: string): string | null     // 'kick' -> 'c2' (case-insensitive, also accepts short)
```

`short` is what the timeline shows: `K`, `S`, `HH`, `OH`, `Cr`, `Rd`, `T1`,
`T2`, `T3`, `Rm`, `Cp`, `CB`, `PH`, `RB`.

Tests, `src/lib/drumKit.test.ts`: `kitPieceForNote('c2').name === 'kick'`;
`kitPieceForNote('C2')` same (case); `kitPieceForNote('c4')` is null;
`kitNoteForName('Snare') === 'd2'`; every entry's `note` round-trips through
`kitPieceForNote` to itself.

Export it from wherever `gmPrograms` is exported for the app (check
`package.json` `exports` — the app imports `ollave/lib/gmPrograms` as a
subpath, so `ollave/lib/drumKit` will resolve the same way once built;
confirm by grepping `"./lib/*"` in `package.json`).

### 2.2 CLI authoring — `addNote` accepts piece names on a kit track

`src/commands/addNote/addNote.ts` validates `isNoteNameWithOctave(note)`.
Before that check, add: if the note is not a valid note name AND
`kitNoteForName(note)` is non-null, substitute the kit note. Do this
**regardless of the track's instrument** (the CLI does not know the track
cheaply, and `kick` is never a valid pitch name so there is no ambiguity).
Then `addNote kick --barName pronoia:0 --tags barDelay=0 …` works.

Test: `src/commands/addNote` has no test file; add
`src/lib/addNoteKit.test.ts` that calls the command module's `fn` with
`positionalNonCommands: ['snare']` on a seeded song and asserts the stored
note is `'d2'` (see `test/setup.ts` and `src/lib/util/testSongFixture.ts`
for the seeding pattern; mock `./music` like `multiTrack.test.ts` does).

### 2.3 MIDI export — channel 9 and no program change for a kit

`src/lib/download.ts`, `downloadSong`:

```ts
const channels = tracks.map((track, idx) =>
  isGmDrums(trackInstrument(track, idx)) ? GM_PERCUSSION_CHANNEL : trackChannel(track, idx)
)
const programs = tracks.map((track, idx) => {
  const name = trackInstrument(track, idx)
  return isGmDrums(name) ? 0 : programForInstrument(name)
})
```

Program 0 on channel 9 is the Standard kit in every GM player; emitting it
is harmless and explicit. `midi.ts` needs no change — it writes whatever
channel it is given.

**Verify the writer's octave convention before trusting this.** `midi.ts`
calls `track.noteOn(channel, relNote[0], …)` with a note NAME. The MIDI
writer library may use C3 = 60 or C4 = 60. Write the test first:

Test, `src/lib/midiExport.test.ts` (extend `describe('MIDI channels')`):
- a song with track 1 = `gm:drums` and one note `c2` exports that note on
  channel 9 with **note number 36**. Parse the bytes the way the existing
  tests in that file do. If the number comes out 24 or 48, the writer's
  convention differs from Tone's: convert kit-track note names to numbers
  with `toMidiNote` before handing them to the writer (kit tracks only; do
  not touch melodic tracks' behaviour in this change).
- a `gm:drums` track emits a program change of 0 on channel 9 (or none —
  pick one, assert it).
- a melodic `gm:114` track still exports on its `trackChannel` with program
  114 (regression guard).

Also the realtime take download (`dl -p`, `CaptureControls` in the app): find
where it builds channels/programs (grep `downloadEvents(` callers in
`src/lib`) and apply the same two lines. If it does not carry per-track
instruments today, leave it and note that in the commit message.

### 2.4 App: timeline labels — `web/src/v2/core/timelineModel.ts`

`derivePhaseLane` labels a group `chord ?? 'notes'`. For a kit track's
groups, label with the pieces instead: collect `kitPieceForNote(n.note)` for
the group's notes, unique, in ascending MIDI order, joined with a space:
`K S HH`. Fall back to `'notes'` when no note maps.

The snapshot (`src/v2/core/snapshot.ts`) does not carry the track
instrument; add `instrument?: string` to `SnapshotTrack` and fill it from
`track.instrument`. `TimelineTrack` in `contracts.ts` gets the same optional
field. `deriveTimelineData` passes `isGmDrums(track.instrument)` into
`derivePhaseLane` so the label rule is per track.

Tests: `web/src/v2/core/__checks__/timelineModel.check.ts` — add a fixture
track with `instrument: 'gm:drums'` and a bar of `c2`, `d2`, `f#2`; assert the
group label is `'K S HH'`, and that the same notes on a non-kit track label
`'notes'`. Run with
`node web/src/v2/core/__checks__/runChecks.mjs timelineModel`.

### 2.5 App: instrument picker — `web/src/v2/components/chrome/InstrumentControl.tsx`

Add one `MenuItem` with `value={GM_DRUMS}` labelled **Drum Kit** under a
small **Drums** subheader, placed BEFORE the 16 melodic family groups (it is
the thing people look for). `gmLabel` already renders the chip text once 1.1
is in. Nothing else changes; `choose` → `setTrackInstrumentAndSave` accepts it
after 1.4.

### 2.6 App: manual notes and jam keys on a kit track (small, do last)

- Manual notes tab (`ManualNotesPanel.tsx`, `ManualNoteFields`): when the
  focused bar's track is a kit, show the piece name next to the pitch field
  (`kitPieceForNote(pitch)?.name ?? '—'`). Do not change the field itself.
- Jam scale keys (`web/src/v2/components/jam/scaleKeys.ts` +
  `scaleKeysRuntime.ts`): when the selected bar's track is a kit, keys 1–7
  play `kick, snare, closed hat, open hat, low tom, high tom, crash` instead
  of the scale, and the caption says so. `scaleKeys.ts` is pure and has
  checks in `__checks__`; add the kit case there.

## Order of work

1. Part 1.1 → 1.4 with tests (`yarn test` in ollave). Build:
   `yarn ts-build && yarn css-build && yarn js-build`.
2. Stage the build into the app for a live check:
   `cp -R ~/sites/ollave/public/js/. ~/sites/rw-app/my-redwood-project/node_modules/ollave/public/js/ && rm -rf ~/sites/rw-app/my-redwood-project/web/node_modules/.vite/deps`, restart `yarn rw dev`.
   Set a track to Drum Kit, `addNote c2 --barName <phase>:0 --tags barDelay=0 duration=64 velocity=110`, play. You must hear a kick.
3. Part 1.5 (context resume), verified as described.
4. Part 2.1 → 2.3 with tests; rebuild; re-stage; export a `.mid` from the
   song menu and open it in any DAW or `midicsv`: kit notes on channel 10
   (1-based), note 36 for the kick.
5. Part 2.4 → 2.6 in the app; `yarn eslint` the changed files;
   `node web/src/v2/core/__checks__/runChecks.mjs`; `yarn rw type-check web`
   (nine pre-existing errors in v1 files are expected; none in `src/v2`).
6. Release: in ollave `git commit`, `npm version patch` (→ 0.9.5),
   `npm publish` (needs the owner's npm OTP), `git push && git push --tags`.
   In the app: bump `web/package.json` to `^0.9.5`, `yarn install`, commit
   `web/package.json` + `yarn.lock`, push, deploy per `DEPLOYMENT.md`.

## Gotchas collected while investigating

- The app's instrument list is built from `GM_PROGRAM_NAMES` by family in
  blocks of 8; do not append the kit inside that loop or it will land under
  "Sound Effects".
- `trackChannel(track, idx)` (export) and `channelForTrack(idx)` (live) are
  two different functions with two different fallbacks. Part 1 and Part 2.3
  each special-case the kit; do not try to unify them in this change.
- `isNoteNameWithOctave` accepts a single trailing digit only, so `c10` is
  invalid — irrelevant for drums (all kit notes are octave 2–3).
- Loading the soundfont is ~142MB and lazy; the first kit note after a fresh
  load is dropped until `synthReady`. That is existing behaviour for all GM
  instruments, not a drum bug.
- The steel-drum test part written on 2026-09-19 is still on the imported
  song's `drums` track (phase `pronoia`, groupIds prefixed `drm`). Clear it
  before writing a real kit part: select the pronoia bars → Bar actions →
  Clear, or `phase pronoia 4` to drop the bars past the original four.
