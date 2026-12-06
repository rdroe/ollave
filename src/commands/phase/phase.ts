import type { Module } from 'peprn'
import { z } from 'zod'

import { mem } from '../../core/mem'
import { setLatestMap } from '../../core/observables'
import { allScales } from '../../lib/graphh'
import { DEFAULT_VELOCITY } from '../../lib/shared/midiMappingCore'
import { isNum, isString } from '../../lib/helpers'
import {
  legacyLiteral,
  legacyOptionValue,
  scalarPositionals,
} from '../../lib/util/cliArgs'
import { mapSongToMidiTicks } from '../../lib/mapSongToTicks'
import {
  copyBarNotesToEndOfPhase,
  copyBarNotesWithNoteIdsAndGroupIds,
} from '../../lib/util/barsUtil'
import {
  getAllPhaseBarNotes,
  phaseCount,
  phaseExists,
  phaseFollowsPhase,
  phaseUnfollows,
} from '../../lib/util/phaseUtil'
import { getPhaseChordNames } from '../../lib/util/graphUtil'
import { getRandomWord } from '../../lib/util/songUtil'

const { observables } = mem()
export const findPhase = (name: string) => {
  return observables[name] || null
}

/**
Should work like this:
a cue equals a "phase" from notes.
this command should be renamed "phase" or possibly "phases".
start cue aphro should start a new subject that subscribes to the master ticks subject. the arguments include (at least) a length in bars.
a new command

phases and tracks
we need to add the track, song, entities and the track-song (or song-track) property on one of those.
*/
import { parseColonTag } from '../../lib/util/parseColonTag'

export { parseColonTag }

const notes = (phaseOrBarTag?: string) => {
  let notes: ReturnType<typeof mem>['notesByBar']['string'] = []
  if (!phaseOrBarTag) {
    notes = Object.values(mem().notesByBar).flat()
  } else if (mem().phases[phaseOrBarTag]) {
    notes = getAllPhaseBarNotes(phaseOrBarTag).flat()
  } else if (parseColonTag(phaseOrBarTag)) {
    notes = mem().notesByBar[phaseOrBarTag]
  }
  return {
    tag: (newTag: string) => {
      notes.forEach((note) => {
        note.tags.push(newTag)
      })
    },
  }
}

const module: Module = {
  help: {
    description: 'Create a subscribable time interval',
  },

  fn: async () => {
    // can't recall why this was here
    // if (!isString(phaseName)) {
    //     throw new Error('Phase name is required')
    // }

    // if (rest.length === 0) {
    //     throw new Error('Further arguments are required')
    // }
    return null
  },
  submodules: {
    $: {
      fn: async ({ args }) => {
        const [phaseName] = args.wildcards
        const [barCnt] = args.positional
        // find this phase id, then the track id.
        const alreadyExists = phaseExists(phaseName)
        const trackId = alreadyExists ? mem().tracks?.[0]?.id : undefined
        if (isString(phaseName) && isNum(barCnt)) {
          phaseCount(phaseName, barCnt, true, trackId)
          return getAllPhaseBarNotes(phaseName)
        }
        return phaseName
      },
      submodules: {
        follows: {
          // 0.4 let any option swallow every token up to the next flag; array
          // keeps `--off x y` from leaking `y` into the objects.
          options: {
            off: { array: true },
          },
          fn: async ({ args }) => {
            const off = legacyLiteral(legacyOptionValue(args.options.off))
            // peprn 1.0 cannot hand a child its parent's result. 'phase $'
            // returned its wildcard, the phase name, for these lines.
            const [phaseName1] = args.wildcards
            const objects = scalarPositionals(args.positional).map(String)
            if (off) {
              return phaseUnfollows(phaseName1, objects)
            }
            return phaseFollowsPhase(phaseName1, objects)
          },
        },
        unfollows: {
          fn: async ({ args }) => {
            // See follows: the parent's result was its wildcard.
            const [phaseName1] = args.wildcards
            const objects = scalarPositionals(args.positional).map(String)
            return phaseUnfollows(phaseName1, objects)
          },
        },
        scale: {
          fn: async ({ args }) => {
            const [userTonic = '', userScale = ''] = scalarPositionals(
              args.positional
            ).map(String)
            const [phaseName1] = args.wildcards

            mem().phases[phaseName1].scaleName = userScale
            mem().phases[phaseName1].scaleTonic = userTonic
            notes(phaseName1).tag(`scaleTonic=${userTonic}`)
            notes(phaseName1).tag(`scaleName=${userScale}`)
            setLatestMap(mapSongToMidiTicks())
          },
        },
        velocityPirate: {
          fn: async ({ args }) => {
            const [phaseName1] = args.wildcards

            Object.keys(mem().notesByBar).forEach((barId) => {
              if (!barId.includes(phaseName1)) {
                return
              }
              mem().notesByBar[barId].forEach((note) => {
                if (note.tagsObj.velocity?.[0] !== 60) {
                  return
                }
                note.tagsObj.velocity = [DEFAULT_VELOCITY]
              })
            })
            setLatestMap(mapSongToMidiTicks())
          },
        },
        push: {},
      },
    },
    copyBarNotes: {
      fn: async ({ args }) => {
        const [barId1, barId2] = z
          .array(z.string())
          .parse(args.positional)
        copyBarNotesWithNoteIdsAndGroupIds(barId1, barId2)
      },
    },
    duplicateBars: {
      options: {
        barIds: {
          array: true,
          type: 'string',
          alias: 'b',
        },
      },
      fn: async ({ args }) => {
        const barIdsRaw = args.options.barIds
        const { barIds } = z
          .object({
            barIds: z.array(z.string()),
          })
          .parse({
            barIds: barIdsRaw,
          })
        copyBarNotesToEndOfPhase(barIds)
      },
    },
    scaleChords: {
      fn: async ({ args }) => {

        const [scaleTonic, scaleName] = scalarPositionals(args.positional)
        // 0.4 passed a missing or numeric scale name through, and
        // getPhaseChordNames threw on its toLowerCase.
        if (!isString(scaleName)) {
          throw new Error('scaleChords needs a scale name, e.g. C major')
        }
        return getPhaseChordNames(String(scaleTonic), scaleName, 'all')

      },
    },
    allScales: {
      fn: async () => {
        return allScales
      },
    },
    randomWord: {
      fn: async () => {
        return getRandomWord()
      },
    },
  },
  
}

export default module
