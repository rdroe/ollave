import { mem } from '../core/mem'

import { makeNoteByBar, NoteByBar } from './schemas'
import { randId } from './util/common'
import { parseColonTag } from './util/parseColonTag'
import { phaseCount } from './util/phaseUtil'
import {
  calcFractionalDelay,
  getTagData,
  TagEntries,
  unparseTagEntries,
} from './util/tagsUtil'

export const addNoteToBar = async (
  note: string,
  barName: string,
  tagsIn: TagEntries,
  _doAddSlider: boolean = false
): Promise<NoteByBar> => {
  let barObj = mem().notesByBar[barName]
  const parsedBarName = parseColonTag(barName)
  if (!parsedBarName) {
    throw new Error(`${barName} is not a bar tag`)
  }
  const [phaseName, barNumber] = parsedBarName
  const tags = unparseTagEntries(tagsIn)
  if (!barObj) {
    if (phaseName) {
      phaseCount(phaseName, barNumber + 1, true)
      barObj = mem().notesByBar[barName]
    }
    if (!barObj) {
      throw new Error(`Bar ${barName} not found`)
    }
  }

  let noteId = getTagData(tagsIn, 'noteId')?.[0]
  if (!noteId) {
    noteId = randId('', 6)
    tags.push(`noteId=${noteId}`)
  }

  if (typeof noteId !== 'string') {
    throw new Error('noteId tag is missing or non-string ' + noteId)
  }

  if (typeof getTagData(tagsIn, 'barDelay')?.[0] !== 'number') {
    const fractionalDelay = calcFractionalDelay(tagsIn)
    if (typeof fractionalDelay !== 'number') {
      console.warn('timing info is missing or non-number ' + tagsIn.toString())
    }
    tags.push(`barDelay=${fractionalDelay}`)
  }

  // `barId` is how a SOUNDING note finds its track: playback resolves the
  // phase from this tag (lib/trackResolve getPhaseId) and the phase names the
  // track, which names the instrument. Without it every note added here fell
  // back to track 0 and played on the piano no matter which phase it was
  // written to — so a note added to a drum track was silent as drums.
  // The compiler stamps it on gesture-generated notes; this is the same tag
  // for hand-added ones, and the bar is already known from `barName`.
  if (typeof getTagData(tagsIn, 'barId')?.[0] !== 'string') {
    tags.push(`barId=${barName}`)
  }

  const noteObj = makeNoteByBar(note, tags)
  barObj.push(noteObj)

  // addSlider functionality removed - not used by web app
  return noteObj
}
