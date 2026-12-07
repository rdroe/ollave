/**
 * Where the app serves `web/public/audio` from. Sample maps, the General MIDI
 * soundfont and the SpessaSynth worklet all resolve against this.
 */
// `window?.` does not help when there is no window at all: a bare reference to
// an undeclared global throws before the optional chain is reached.
const location = typeof window !== 'undefined' ? window.location : undefined
const port = location?.port ?? '8080'
const host = location?.hostname ?? 'localhost'

export const AUDIO_BASE = `//${host}:${port}/audio`
export const SOUNDFONT_URL = `${AUDIO_BASE}/soundfonts/FluidR3_GM.sf2`
export const SPESSA_WORKLET_URL = `${AUDIO_BASE}/soundfonts/spessasynth_processor.min.js`
