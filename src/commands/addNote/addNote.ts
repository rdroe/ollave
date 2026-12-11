import type { Module } from 'peprn'
import { z } from 'zod'

import { setLatestMap } from '../../core/observables'
import { mapSongToMidiTicks } from '../../lib/mapSongToTicks'
import { addNoteToBar } from '../../lib/addNote'
import { isScaleNameWithTonic, peprnIsNum, phaseScale } from '../../lib/helpers'
import { isNoteNameWithOctave, isStringArray } from '../../lib/util/barsUtil'
import { legacyLiteral } from '../../lib/util/cliArgs'
import { phaseCount, phaseExists } from '../../lib/util/phaseUtil'
import { parseNoteTags } from '../../lib/util/tagsUtil'

const addNote: Module = {
  help: {
    description: '',
    examples: {
      'c3 --barName aphrodite:0 --tags x=1 y=2 z=3,4': `Add a c3 note at 0 with these tags`,
    },
  },
  options: {
    tags: {
      type: 'string',
      alias: 't',
      array: true,
    },
  },
  fn: async ({ args }) => {
    const {
      barName = 'default:1',
      updatePhaseScale,
      tags,
      doAddSlider = true,
    } = args.options
    const [note] = args.positional
    if (!isNoteNameWithOctave(note)) {
      throw new Error('Note must be a valid note name')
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
      // Awaited: creating a phase writes its row first, and the bars only
      // exist once that resolves. Unawaited, the first note into a new phase
      // failed with "Bar ... not found".
      await phaseCount(phaseName, parseInt(barIndex) + 1, true)
    }
    if (!Array.isArray(tags) || !isStringArray(tags)) {
      throw new Error('Tags must be a string array')
    }
    const phaseScaleArrOrUndefined = z
      .string()
      .or(z.undefined())
      .transform((str) => {
        if (!str) {
          return undefined
        }
        const [scaleTonic, scaleName] = str.split(' ')
        if (!isScaleNameWithTonic(str)) {
          throw new Error(`Scale ${str} not found`)
        }
        return [scaleTonic, scaleName]
      })
      .parse(updatePhaseScale)

    if (phaseScaleArrOrUndefined) {
      const [scaleTonic, scaleName] = phaseScaleArrOrUndefined
      phaseScale(phaseName, scaleName, scaleTonic)
    }

    const parsedNoteTags = parseNoteTags(tags)
    const noteObj = await addNoteToBar(
      note,
      barName,
      parsedNoteTags,
      z.boolean().parse(legacyLiteral(doAddSlider))
    )
    setLatestMap(mapSongToMidiTicks())
    return noteObj
  },
}

export default addNote
