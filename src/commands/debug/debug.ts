import type { Module } from 'peprn'
import { mem } from '../../core/mem'

const debug: Module = {
    fn: () => Promise.resolve(),
    submodules: {

        loggle: {
            fn: () => {
                if (mem().doLog) {
                    mem().doLog = false
                } else {
                    mem().doLog = true
                }
                return Promise.resolve()
            }

        }
    }

}

export default debug
