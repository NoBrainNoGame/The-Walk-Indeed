/**
 * The 2.5D tilt, as a mapping between the flat (top-down) screen and the
 * tilted one. Coordinates are shares of the screen (0 to 1, top left 0).
 * Row `v` of the tilted screen is magnified by `1 + tilt * v`: the far
 * (top) rows show more of the world than the near ones.
 */
export function flatFromTilted(
  u: number,
  v: number,
  tilt: number,
  out: { x: number; y: number },
): { x: number; y: number } {
  if (tilt <= 0) {
    out.x = u
    out.y = v
    return out
  }
  const scale = 1 + tilt * v
  out.x = 0.5 + (u - 0.5) / scale
  out.y = Math.log(scale) / tilt
  return out
}

export function tiltedFromFlat(
  x: number,
  y: number,
  tilt: number,
  out: { x: number; y: number },
): { x: number; y: number } {
  if (tilt <= 0) {
    out.x = x
    out.y = y
    return out
  }
  const scale = Math.exp(tilt * y)
  out.y = (scale - 1) / tilt
  out.x = 0.5 + (x - 0.5) * scale
  return out
}

/**
 * Magnification of the tilted screen at the row showing flat row `y`.
 */
export function tiltScale(y: number, tilt: number): number {
  return tilt <= 0 ? 1 : Math.exp(tilt * y)
}
