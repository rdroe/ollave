import { browser } from 'user-tables'

import {
  phaseRecordSchema,
  songRecordSchema,
  trackRecordSchema,
} from './schemas'

// Its own module so barTemplates/propagate can read a song without importing
// lib/fetch.ts, which imports barTemplates/fetch, which imports propagate.
// Re-exported from lib/fetch.ts.

export const fetchSongAndTracksBySongId = async (songId: number) => {
  const songs = (
    await (await browser.userTables.where('song', {})).sortBy('updatedAt')
  ).reverse()

  if (!songs.length) {
    console.error('no songs found')
    return null
  }
  const song = songs.find((song1) => {
    return song1.id === songId
  })
  if (!song || song.id === undefined) {
    console.error('song not found')
    return null
  }
  return fetchSongAndTracks(song.id)
}

export async function fetchSongAndTracks(songId: number) {
  const coll = await browser.userTables.where('song', { id: songId })
  const fetched = await coll.first()
  if (!fetched) {
    throw new Error(`song ${songId} not found`)
  }
  // get the track ids  //
  const validSong = songRecordSchema.parse(fetched.data)
  const trackIds = validSong['track-ids']
    .map(([trackId]) => {
      return trackId
    })
    .filter((trackId) => {
      return trackId !== undefined
    })
  // now fetch each track
  const validatedTracks = await Promise.all(
    trackIds.map(async (trackId) => {
      const fetched = await (
        await browser.userTables.where('track', { id: trackId })
      ).first()
      if (!fetched) {
        throw new Error(`track ${trackId} not found`)
      }
      return trackRecordSchema.parse(fetched.data)
    })
  )

  const allDbPhases = (
    await (await browser.userTables.where('phase', {})).toArray()
  ).map(({ data }) => data)
  const phases = await Promise.all(
    validatedTracks.flatMap((track) =>
      track['phase-ids'].map(async (phaseId) => {
        const phase = allDbPhases.find((phase) => phase.id === phaseId)
        if (!phase) {
          throw new Error(`phase ${phaseId} not found`)
        }
        return phaseRecordSchema.parse(phase)
      })
    )
  )

  return {
    song: validSong,
    tracks: validatedTracks,
    phases,
  }
}
