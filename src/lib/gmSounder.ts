/**
 * General MIDI playback via SpessaSynth + the FluidR3_GM soundfont.
 *
 * One WorkletSynthesizer serves the whole app: the soundfont is ~141MB, so it
 * is fetched lazily on the first GM note/assignment and never at all for a
 * song made only of piano and sampled tracks. Each track drives its own MIDI
 * channel on that shared synth, so tracks can hold different programs at once.
 *
 * Context: this synth CANNOT share Tone's context. Tone 14 builds on
 * `standardized-audio-context`, so `tone.getContext().rawContext` is that
 * library's wrapper, not a native `BaseAudioContext` — and SpessaSynth
 * constructs a native `AudioWorkletNode`, which rejects it with "parameter 1
 * is not of type 'BaseAudioContext'". So we own a native AudioContext here.
 *
 * Time: the `Sounder` contract hands us a Tone time string (`'+<seconds>'`),
 * but SpessaSynth wants absolute AudioContext seconds — and, because of the
 * above, seconds on OUR clock, whose epoch differs from Tone's. Scheduling is
 * therefore relative, never absolute across clocks: `ctx.currentTime +
 * lookAhead + seconds`, mirroring how Tone resolves `'+s'` as
 * `currentTime + lookAhead + s`. Both engines are handed "now + offset" at the
 * same instant against clocks driven by the same audio hardware, so sampled
 * and GM notes stay aligned, and nothing accumulates drift because every note
 * is scheduled fresh off the current time.
 */
import { WorkletSynthesizer } from 'spessasynth_lib'
import * as tone from 'tone'

import { SOUNDFONT_URL, SPESSA_WORKLET_URL } from './audioHost'
import {
  GM_PERCUSSION_CHANNEL,
  gmProgramOf,
  isGmDrums,
} from './gmPrograms'
import type { Sounder } from './sounderTypes'

/** GM reserves channel 9 for percussion, so melodic tracks step over it. */
export { GM_PERCUSSION_CHANNEL } from './gmPrograms'
export const MAX_MIDI_CHANNEL = 15

/**
 * Track index -> MIDI channel, skipping the percussion channel and clamping at
 * the last channel: 0..8 map straight through, 9 -> 10, ... 14 -> 15, and
 * every track past that shares channel 15.
 */
export const channelForTrack = (trackIdx: number): number => {
    const idx =
        Number.isFinite(trackIdx) && trackIdx > 0 ? Math.floor(trackIdx) : 0
    const channel = idx < GM_PERCUSSION_CHANNEL ? idx : idx + 1
    return Math.min(channel, MAX_MIDI_CHANNEL)
}

/**
 * The channel a track's notes sound on, given its instrument.
 *
 * A drum kit is not a program: it is channel 9 itself, where each note number
 * names a piece of the kit. So a kit track ignores the melodic mapping above
 * and lands on 9 — the very channel every other track steps over. Two kit
 * tracks legitimately share it; GM has exactly one kit channel.
 */
export const channelForInstrument = (
    trackIdx: number,
    instrument: string
): number =>
    isGmDrums(instrument)
        ? GM_PERCUSSION_CHANNEL
        : channelForTrack(trackIdx)

/**
 * Seconds out of a Tone relative-time string. Returns null for anything that
 * is not `+<number>` so callers can fall back to "now" instead of throwing.
 */
export const parseRelativeSeconds = (time: string): number | null => {
    if (typeof time !== 'string') return null
    const trimmed = time.trim()
    if (!trimmed.startsWith('+')) return null
    const rest = trimmed.slice(1)
    if (rest === '') return null
    const seconds = Number(rest)
    return Number.isFinite(seconds) ? seconds : null
}

/** Sounder velocity is 0-1; MIDI wants 1-127 (0 would mean note-off). */
export const toMidiVelocity = (velocity: number): number => {
    if (!Number.isFinite(velocity)) return 1
    return Math.min(127, Math.max(1, Math.round(velocity * 127)))
}

/** Note name -> MIDI number, or null if Tone cannot parse the name. */
export const toMidiNote = (note: string): number | null => {
    try {
        const midi = tone.Frequency(note).toMidi()
        return Number.isFinite(midi) ? Math.round(midi) : null
    } catch {
        return null
    }
}

/**
 * Our own native AudioContext — see the note at the top of this file on why
 * Tone's cannot be reused. Created on first GM use, never before.
 */
let gmContext: AudioContext | null = null
const rawContext = (): AudioContext => (gmContext ??= new AudioContext())

/** Tone's scheduling lookAhead, so GM notes land with the sampled ones. */
const lookAhead = (): number => {
    const value = Number(tone.getContext().lookAhead)
    return Number.isFinite(value) ? value : 0
}

/**
 * Absolute seconds on OUR context's clock for a Sounder time string. Relative
 * to our own currentTime — Tone's epoch is a different clock, so its absolute
 * times are meaningless here.
 */
const absoluteTime = (time: string): number => {
    const ctx = rawContext()
    const seconds = parseRelativeSeconds(time)
    if (seconds === null) return ctx.currentTime
    return ctx.currentTime + lookAhead() + seconds
}

let synth: WorkletSynthesizer | null = null
let synthLoad: Promise<void> | null = null
let synthReady = false
let connectRequested = false
let didConnectSynth = false
/** channel -> program, so assignments made before load are replayed after it. */
const channelPrograms = new Map<number, number>()

/**
 * Resume on the NEXT user gesture, once.
 *
 * `connectSynth` usually runs from `initOnUserAction`, i.e. inside a gesture,
 * where `resume()` is granted. But it also runs from the end of the soundfont
 * load, which lands whenever the 141MB download finishes — outside any
 * gesture. Chrome refuses that resume ("The AudioContext was not allowed to
 * start"), and because `didConnectSynth` has already latched, nothing tries
 * again: every GM note is silently dropped for the rest of the session while
 * the sampled piano plays normally. Arming a one-shot listener costs nothing
 * when the context is already running and is the whole fix when it is not.
 */
const resumeOnNextGesture = (ctx: AudioContext): void => {
    if (typeof window === 'undefined') return
    const resume = () => {
        void ctx.resume()
    }
    const opts = { once: true, capture: true } as const
    window.addEventListener('pointerdown', resume, opts)
    window.addEventListener('keydown', resume, opts)
}

const connectSynth = (): void => {
    if (!synth || !synthReady || didConnectSynth) return
    const ctx = rawContext()
    synth.connect(ctx.destination)
    didConnectSynth = true
    // Resume HERE, not at load time: connect runs from initOnUserAction, i.e.
    // after a user gesture. A context created outside a gesture is suspended,
    // and Chrome leaves resume() pending until one arrives — awaiting it during
    // load would stall the soundfont fetch forever.
    if (ctx.state === 'suspended') {
        void ctx.resume()
        // resume() may be refused outright when we got here from the soundfont
        // load rather than from a gesture; it also resolves asynchronously, so
        // the state here is not yet the verdict. Arm the retry either way.
        resumeOnNextGesture(ctx)
    }
}

/** The GM context's state, or null before one exists. For diagnostics. */
export const gmContextState = (): string | null => gmContext?.state ?? null

const loadSynth = async (): Promise<void> => {
    const ctx = rawContext()
    // Deliberately NOT resuming here — see connectSynth. addModule and the
    // soundfont fetch both work fine on a suspended context.
    await ctx.audioWorklet.addModule(SPESSA_WORKLET_URL)
    const created = new WorkletSynthesizer(ctx)
    const response = await fetch(SOUNDFONT_URL)
    if (!response.ok) {
        throw new Error(
            `soundfont fetch failed: ${response.status} ${SOUNDFONT_URL}`
        )
    }
    await created.soundBankManager.addSoundBank(
        await response.arrayBuffer(),
        'main'
    )
    await created.isReady
    synth = created
    synthReady = true
    // Drum mode BEFORE the program changes: a kit channel's program selects
    // WHICH kit, which only means anything once the channel is a drum channel.
    drumChannels.forEach((channel) => {
        created.midiChannels[channel]?.setDrums(true)
    })
    channelPrograms.forEach((program, channel) => {
        created.programChange(channel, program)
    })
    if (connectRequested) connectSynth()
}

/**
 * Kick off the one-time worklet + soundfont load. Safe to call repeatedly; a
 * failure is logged and leaves every GM sounder permanently silent rather than
 * taking playback down.
 */
const ensureSynth = (): void => {
    if (synthLoad) return
    synthLoad = loadSynth().catch((err: unknown) => {
        console.error('error loading the General MIDI synth', err)
    })
}

const setProgram = (channel: number, program: number): void => {
    if (channelPrograms.get(channel) === program) return
    channelPrograms.set(channel, program)
    if (synth && synthReady) synth.programChange(channel, program)
}

/**
 * Channels told to play the drum kit, so the instruction can be replayed
 * after a load that had not happened when the track was assigned.
 */
const drumChannels = new Set<number>()

/**
 * Put a channel into drum mode, where note numbers name kit pieces.
 *
 * General MIDI says channel 9 is percussion by default and SpessaSynth
 * follows GM, so this is belt and braces — but it is one message, and it
 * makes a kit track sound like a kit REGARDLESS of what a previous
 * assignment or a GS/XG bank select left on the channel.
 */
const setDrumChannel = (channel: number): void => {
    drumChannels.add(channel)
    if (synth && synthReady) synth.midiChannels[channel]?.setDrums(true)
}

/**
 * Track index -> its sounder AND the channel that sounder was built for. The
 * channel is part of the entry because a track can move between a melodic
 * program and the kit, which changes its channel; the cached sounder has the
 * old channel baked into its closure and must be replaced, not reused.
 */
const gmSounders = new Map<number, { channel: number; sounder: Sounder }>()

const makeGmSounder = (channel: number): Sounder => ({
    // A still-loading synth drops its notes (matches the piano's own gate).
    keyDown: ({ note, time, velocity }) => {
        if (!synth || !synthReady) return
        const midiNote = toMidiNote(note)
        if (midiNote === null) return
        synth.noteOn(channel, midiNote, toMidiVelocity(velocity), {
            time: absoluteTime(time),
        })
    },
    keyUp: ({ note, time }) => {
        if (!synth || !synthReady) return
        const midiNote = toMidiNote(note)
        if (midiNote === null) return
        synth.noteOff(channel, midiNote, { time: absoluteTime(time) })
    },
    connect: () => {
        connectRequested = true
        connectSynth()
    },
    isLoaded: () => synthReady,
})

/**
 * The GM sounder for a track, pointed at `instrument` (`gm:<0-127>` or
 * `gm:drums`). One sounder per track; re-calling with a different instrument
 * re-programs the channel. The first call starts the soundfont download.
 *
 * Takes the NAME rather than a program number because the drum kit has no
 * program — it is the percussion channel — so the channel and the program are
 * both consequences of the name and have to be decided together.
 */
export const getGmSounder = (trackIdx: number, instrument: string): Sounder => {
    ensureSynth()
    const channel = channelForInstrument(trackIdx, instrument)
    if (isGmDrums(instrument)) {
        setDrumChannel(channel)
        // Program 0 on a drum channel is the Standard kit. Sent explicitly so
        // a kit track cannot inherit another kit left on the channel.
        setProgram(channel, 0)
    } else {
        setProgram(channel, gmProgramOf(instrument) ?? 0)
    }

    // Keyed by track, but the CHANNEL is baked into the sounder, so a track
    // that switches between melodic and kit needs a fresh one.
    const existing = gmSounders.get(trackIdx)
    if (existing && existing.channel === channel) return existing.sounder
    const sounder = makeGmSounder(channel)
    gmSounders.set(trackIdx, { channel, sounder })
    return sounder
}

/**
 * Connect every GM sounder built so far. Called from `initOnUserAction`, which
 * may run after a sounder was already constructed; it never triggers the
 * soundfont download on its own.
 */
export const connectGmSounders = (): void => {
    if (gmSounders.size === 0) return
    connectRequested = true
    connectSynth()
}
