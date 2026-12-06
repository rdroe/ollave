import type { Module } from 'peprn'

import { mem } from '../../core/mem'
import {
  airSpeed,
  exportableTick,
  setAirSpeed,
  tempoFromAirSpeed,
} from '../../core/observables/masterTicksObservable'
import { addTempoSlider } from '../../lib/addTempoSlider'
import { legacyLiteral } from '../../lib/util/cliArgs'

const tempo: Module = {
  help: {
    description: 'Change the speed of a phase',
    examples: {
      '12': 'Change the speed of the track 120 * .12 (the min)',
      '825': 'Change the speed of the track 120 * .12 (the max)',
    },
  },
  fn: async ({ args }) => {
    // peprn 1.0: the flat arg bag is gone. Positionals live under
    // `positional` (as `unknown`, hence the guard below doing real work now),
    // and options are namespaced under `options` instead of sitting at the top
    // level alongside them.
    const [speed] = args.positional
    const addSlider = legacyLiteral(args.options.addSlider ?? true)
    if (typeof speed !== 'number') throw new Error('Speed must be a number')
    setAirSpeed(speed)
    const currTick = exportableTick()
    mem().playedMap[currTick] = mem().playedMap[currTick] || []

    mem().playedMap[currTick].push({
      note: `tempo: ${tempoFromAirSpeed(airSpeed())}`,
      compositionTags: [],
    })
    if (addSlider) {
      addTempoSlider('#controls-1')
    }
  },
}

export default tempo
