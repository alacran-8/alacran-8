import { createHash } from 'node:crypto'

export const shortHash = text => createHash('sha256').update(text).digest('hex').slice(0,7)

export function createRng(seed) {
  let state = parseInt(shortHash(String(seed)), 16)
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}
