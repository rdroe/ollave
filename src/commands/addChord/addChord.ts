import type { Module } from 'peprn'
import { z } from 'zod'

import {
  addChord,
  DEFAULT_ARP,
  DEFAULT_CHORD_PLACEMENTS,
} from '../../lib/addChord'
import { isStringArray, isChordCsvArg } from '../../lib/util/barsUtil'
import { peprnIsNum } from '../../lib/util/common'
import { legacyLiteral, legacyOptionValue } from '../../lib/util/cliArgs'
import { phaseCount, phaseExists } from '../../lib/util/phaseUtil'

const isChordPlacement = (arp: unknown): arp is 0 | 1 | 2 | 3 => {
  return typeof arp === 'number' && [0, 1, 2, 3].includes(arp)
}
const addChordModule: Module = {
  help: {
    description: 'Add a chord to a phase and bar',
    examples: {
      'Cm,3 --arp 0th half,eigth half,quarter --barName aphrodite:0 --tags x=1 y=2 z=3,4': `Add a Cm chord at 0 arpeggiated so that the first note is played at 0, the second at 1/2, the third at a halfplus an eigth, and with the added tags`,
    },
  },
  options: {
    tags: {
      type: 'string',
      alias: 't',
      array: true,
    },
    arp: {
      array: true,
    },
  },
  fn: async ({ args }) => {
    const {
      barName = 'default:1',
      tags = [],
      scaleTonic,
      scaleName,
      addSlider = false,
    } = args.options
    const arpOption = legacyOptionValue(args.options.arp)
    const arp = arpOption === undefined ? DEFAULT_ARP : arpOption
    const [chordName] = args.positional
    if (typeof chordName !== 'string' || !isChordCsvArg(chordName)) {
      throw new Error(
        'Chord must be a valid chord name with comma-separated octave'
      )
    }
    if (typeof barName !== 'string') {
      throw new Error('Bar name must be a string')
    }
    const [phaseName, barIndex] = barName.split(':')
    if (!phaseName || !barIndex || !peprnIsNum(barIndex)) {
      throw new Error(
        'Phase should match phaseName:barIndex; instead got ' + barName
      )
    }
    if (!phaseExists(phaseName)) {
      await phaseCount(phaseName, parseInt(barIndex) + 1)
    }
    if (!Array.isArray(tags) || !isStringArray(tags)) {
      throw new Error('Tags must be a string array')
    }

    let finalArp: number[] | string[] | 0 | 1 | 2 | 3 | null = null
    if (isChordPlacement(arp)) {
      finalArp = DEFAULT_CHORD_PLACEMENTS[arp]
    } else {
      const stringParse = z.array(z.string()).safeParse(arp)
      const numberParse = z.array(z.number()).safeParse(arp)
      if (stringParse.success) {
        finalArp = stringParse.data
      } else if (numberParse.success) {
        finalArp = numberParse.data
      } else {
        finalArp = null
      }
    }
    if (!finalArp) {
      throw new Error(
        'Arp must be a string array, number array, or the number 1, 2, or 3'
      )
    }

    if (
      !['string', 'undefined'].includes(typeof scaleTonic) ||
      !['string', 'undefined'].includes(typeof scaleName)
    ) {
      throw new Error('Scale tonic and scale name must be strings')
    }
    const retVar = addChord(
      chordName,
      phaseName,
      parseInt(barIndex),
      finalArp,
      tags,
      z.string().or(z.undefined()).parse(scaleTonic),
      z.string().or(z.undefined()).parse(scaleName),
      z.boolean().or(z.undefined()).parse(legacyLiteral(addSlider)) ?? false
    )

    return retVar
  },
}

export default addChordModule
