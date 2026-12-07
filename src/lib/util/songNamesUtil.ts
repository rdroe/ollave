import { mem } from '../../core/mem'

const { songNames } = mem()

let words: string[] = []

export let namesResolver: ((value: unknown) => void) | null = null

export const namesPromise = new Promise((res) => {
  namesResolver = res
})

// The loader sits beside the promise it settles, so every module that waits
// on namesPromise also starts the load. It used to live in songUtil, which
// lib/fetch reached only through the lib barrel; once that edge was cut, a
// song created without songUtil loaded waited out initNewSong's 3 s cap and
// was named by timestamp.
import('../words.js').then((w) => {
  const wordList = w.words.split('\n')
  words = wordList
  for (let i = 0; i < 100; i++) {
    const rand = Math.floor(Math.random() * wordList.length)
    songNames.push(wordList[rand])
  }
  namesResolver?.(songNames)
})

export const getSongNames = () => {
  return namesPromise.then(() => {
    return songNames
  })
}

export const getRandomWord = async () => {
  await namesPromise
  // find a short  random word (<= 7 letters) by using randomness in the index
  // in a loop, returning the first random find that is <= 7 letters
  // the index should be random. it can fail after 10000 tries.
  for (let i = 0; i < 10000; i++) {
    const randomIndex = Math.floor(Math.random() * words.length)
    const word = words[randomIndex]
    if (word.length <= 7) {
      return word
    }
  }
  throw new Error('Failed to find a short word')
}
