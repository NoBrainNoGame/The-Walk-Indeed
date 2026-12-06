import { hash2d } from "../utils/random.ts"

function smooth(t: number): number {
  return t * t * (3 - 2 * t)
}

/**
 * Smoothly interpolated lattice noise in [-1, 1].
 */
export function valueNoise(
  seed: number,
  x: number,
  y: number,
  salt = 0,
): number {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const tx = smooth(x - x0)
  const ty = smooth(y - y0)

  const a = hash2d(seed, x0, y0, salt)
  const b = hash2d(seed, x0 + 1, y0, salt)
  const c = hash2d(seed, x0, y0 + 1, salt)
  const d = hash2d(seed, x0 + 1, y0 + 1, salt)

  const top = a + (b - a) * tx
  const bottom = c + (d - c) * tx

  return (top + (bottom - top) * ty) * 2 - 1
}

/**
 * Fractal sum of value noise octaves, normalized to [-1, 1].
 */
export function fractalNoise(
  seed: number,
  x: number,
  y: number,
  options: { scale: number; octaves?: number; salt?: number },
): number {
  const { scale, octaves = 3, salt = 0 } = options
  let total = 0
  let amplitude = 1
  let frequency = 1 / scale
  let max = 0

  for (let octave = 0; octave < octaves; octave++) {
    total +=
      valueNoise(seed, x * frequency, y * frequency, salt + octave * 101) *
      amplitude
    max += amplitude
    amplitude /= 2
    frequency *= 2
  }

  return total / max
}
