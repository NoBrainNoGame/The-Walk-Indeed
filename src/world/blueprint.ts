/**
 * Tiles of a dragged plan: a straight line along the longest axis, or the
 * outline of the rectangle when the drag spans both directions.
 */
export function blueprintTiles(
  start: { tx: number; ty: number },
  end: { tx: number; ty: number },
): { tx: number; ty: number }[] {
  const x0 = Math.min(start.tx, end.tx)
  const x1 = Math.max(start.tx, end.tx)
  const y0 = Math.min(start.ty, end.ty)
  const y1 = Math.max(start.ty, end.ty)
  const tiles: { tx: number; ty: number }[] = []
  if (x1 - x0 >= 1 && y1 - y0 >= 1) {
    for (let tx = x0; tx <= x1; tx++) {
      tiles.push({ tx, ty: y0 }, { tx, ty: y1 })
    }
    for (let ty = y0 + 1; ty < y1; ty++) {
      tiles.push({ tx: x0, ty }, { tx: x1, ty })
    }
    return tiles
  }
  if (x1 - x0 >= y1 - y0) {
    for (let tx = x0; tx <= x1; tx++) tiles.push({ tx, ty: start.ty })
  } else {
    for (let ty = y0; ty <= y1; ty++) tiles.push({ tx: start.tx, ty })
  }
  return tiles
}
