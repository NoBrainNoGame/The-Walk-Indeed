export function randomInRange(min: number, max: number): number {
  return Math.random() * (max - min) + min
}

export function randomIntInRange(min: number, max: number): number {
  return Math.floor(randomInRange(min, max))
}

export function randomEntry<T>(array: readonly T[]): T {
  return array[randomIntInRange(0, array.length)] as T
}

/**
 * Seeded pseudo-random generator returning floats in [0, 1).
 */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Deterministic hash of integer coordinates, as a float in [0, 1).
 */
export function hash2d(seed: number, x: number, y: number, salt = 0): number {
  let h = (seed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0
  h = Math.imul(h ^ Math.imul(x | 0, 0x85ebca6b), 0xc2b2ae35)
  h = Math.imul(h ^ Math.imul(y | 0, 0x27d4eb2f), 0x165667b1)
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  h ^= h >>> 12
  h = Math.imul(h, 0x297a2d39)
  h ^= h >>> 15
  return (h >>> 0) / 4294967296
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31)
}
