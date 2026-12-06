import { describe, expect, it } from 'vitest'

import { compileGesturesToNotes } from './compile'
import { CompileCtx, CompiledNote, Gesture } from './schemas'

const ctx: CompileCtx = {
  phaseName: 'verse',
  scaleTonic: 'A',
  scaleName: 'minor',
  barSizeMultiplier: 1,
  octave: '3',
}

const tag = (n: CompiledNote, name: string) =>
  n.tags.find((t) => t.startsWith(`${name}=`))?.slice(name.length + 1)

/** `[pitch, duration]` in emitted (play) order. */
const durations = (notes: CompiledNote[]) =>
  notes.map((n) => [n.note, Number(tag(n, 'duration'))])

const strum = (extra: Partial<Gesture> = {}): Gesture => ({
  id: 'g1',
  startStep: 0,
  source: { kind: 'chord', chordName: 'Am' },
  mode: 'strum',
  direction: 'down',
  spread: 'tight',
  velocity: 90,
  durationTicks: 128,
  ...extra,
})

/**
 * `strikeDurationTicks` is keyed by play-order POSITION, counted before
 * muted tones drop out. These pin the three consequences the UI relies on:
 * re-ordering moves tones under slots, muting leaves the other slots put,
 * and an absent/null slot falls back to the gesture duration.
 */
describe('strikeDurationTicks', () => {
  it('is ignored when absent (every tone gets the gesture duration)', () => {
    const { notes, errors } = compileGesturesToNotes([strum()], ctx)
    expect(errors).toEqual([])
    expect(durations(notes)).toEqual([
      ['A3', 128],
      ['C4', 128],
      ['E4', 128],
    ])
  })

  it('applies per play-order slot, null slots falling back', () => {
    const { notes } = compileGesturesToNotes(
      [strum({ strikeDurationTicks: [64, null, 384] })],
      ctx
    )
    expect(durations(notes)).toEqual([
      ['A3', 64],
      ['C4', 128],
      ['E4', 384],
    ])
  })

  it('follows play order, not pitch: an up strum reverses which tone gets slot 0', () => {
    const { notes } = compileGesturesToNotes(
      [strum({ direction: 'up', strikeDurationTicks: [64, null, 384] })],
      ctx
    )
    expect(durations(notes)).toEqual([
      ['E4', 64],
      ['C4', 128],
      ['A3', 384],
    ])
  })

  it('follows a custom toneOrder the same way', () => {
    const { notes } = compileGesturesToNotes(
      [strum({ toneOrder: [1, 2, 0], strikeDurationTicks: [64, 256, 384] })],
      ctx
    )
    expect(durations(notes)).toEqual([
      ['C4', 64],
      ['E4', 256],
      ['A3', 384],
    ])
  })

  it('a muted tone keeps its slot so the others do not shift', () => {
    // Mute the middle tone (C4, ascending index 1). Slot 1 goes silent; the
    // third strike still reads slot 2.
    const { notes } = compileGesturesToNotes(
      [strum({ mutedToneIndices: [1], strikeDurationTicks: [64, 256, 384] })],
      ctx
    )
    expect(durations(notes)).toEqual([
      ['A3', 64],
      ['E4', 384],
    ])
  })

  it('slots past the voicing size are ignored, short arrays fall back', () => {
    const { notes } = compileGesturesToNotes(
      [strum({ strikeDurationTicks: [64] })],
      ctx
    )
    expect(durations(notes)).toEqual([
      ['A3', 64],
      ['C4', 128],
      ['E4', 128],
    ])
    const long = compileGesturesToNotes(
      [strum({ strikeDurationTicks: [64, 64, 64, 999, 999] })],
      ctx
    )
    expect(long.errors).toEqual([])
    expect(long.notes).toHaveLength(3)
  })

  it('does not affect the attacks path', () => {
    const { notes } = compileGesturesToNotes(
      [
        strum({
          strikeDurationTicks: [64, 64, 64],
          attacks: [
            {
              offsetTicks: 0,
              selection: { kind: 'all' },
              action: { kind: 'pluck' },
            },
          ],
        }),
      ],
      ctx
    )
    expect(durations(notes).map(([, d]) => d)).toEqual([128, 128, 128])
  })
})
