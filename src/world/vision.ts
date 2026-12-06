const OFFSET = 1 << 20

/**
 * Packs tile coordinates into one number (valid for |t| < 2^20).
 */
export function tileKey(tx: number, ty: number): number {
  return (tx + OFFSET) * (OFFSET * 2) + (ty + OFFSET)
}

export type TilePoint = { tx: number; ty: number }

/**
 * Where someone looks from, optionally farther than the default radius.
 */
export type VisionOrigin = TilePoint & { radius?: number }

/**
 * Tiles seen from `origins`: rays are cast to every tile of the square
 * perimeter of `radius`, stopping on opaque tiles (which are seen) and beyond
 * `radius`.
 */
export function computeVisibility(
  origins: readonly VisionOrigin[],
  defaultRadius: number,
  isOpaque: (tx: number, ty: number, ox: number, oy: number) => boolean,
  visible = new Set<number>(),
): Set<number> {
  visible.clear()

  for (const { tx: ox, ty: oy, radius: own } of origins) {
    const radius = own ?? defaultRadius
    visible.add(tileKey(ox, oy))

    for (let i = -radius; i <= radius; i++) {
      castRay(ox, oy, ox + i, oy - radius, radius, isOpaque, visible)
      castRay(ox, oy, ox + i, oy + radius, radius, isOpaque, visible)
      castRay(ox, oy, ox - radius, oy + i, radius, isOpaque, visible)
      castRay(ox, oy, ox + radius, oy + i, radius, isOpaque, visible)
    }
  }

  return visible
}

function castRay(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  isOpaque: (tx: number, ty: number, ox: number, oy: number) => boolean,
  visible: Set<number>,
): void {
  const dx = Math.abs(x1 - x0)
  const dy = -Math.abs(y1 - y0)
  const sx = x0 < x1 ? 1 : -1
  const sy = y0 < y1 ? 1 : -1
  const limit = (radius + 0.5) * (radius + 0.5)
  let error = dx + dy
  let x = x0
  let y = y0

  while (x !== x1 || y !== y1) {
    const doubled = 2 * error
    if (doubled >= dy) {
      error += dy
      x += sx
    }
    if (doubled <= dx) {
      error += dx
      y += sy
    }

    if ((x - x0) * (x - x0) + (y - y0) * (y - y0) > limit) return
    visible.add(tileKey(x, y))
    if (isOpaque(x, y, x0, y0)) return
  }
}
