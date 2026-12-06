import { TagData, TagEntry, TagEntries } from '../schemaTypes'

import { peprnIsNum, isCsvArg, parseCsvArg } from './common'

// Re-export types for backward compatibility
export type { TagData, TagEntry, TagEntries }

/**
 * Input is eg ['x=1', 'y=2', 'z=3,4']
 * @param tags
 * @returns
 */
export const parseNoteTags = (tags: string[]): TagEntries => {
  // Hot path: this runs for every note on every bar rebuild (a renumber of a
  // long phase parses ~1000 notes' tags). It used to console.log the noteId
  // tag twice per note — with DevTools open that alone cost hundreds of
  // milliseconds per edit — and copy the accumulator on every tag.
  const parsedTags: TagEntries = []
  for (const tag of tags) {
    const eq = tag.indexOf('=')
    if (eq < 0) {
      parsedTags.push([tag, []] as [nm: string, data: TagData])
      continue
    }
    const name = tag.slice(0, eq)
    const raw = tag.slice(eq + 1)

    let tagDat: TagData = []
    if (peprnIsNum(raw)) {
      tagDat = [parseFloat(raw)]
    } else if (isCsvArg(raw)) {
      tagDat = parseCsvArg(raw)
    } else {
      tagDat = [raw]
    }
    parsedTags.push([name, tagDat])
  }

  return parsedTags
}
