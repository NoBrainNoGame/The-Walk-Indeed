import type { PointData } from "pixi.js"

const KEY_OFFSET = 32768
const KEY_STRIDE = 65536

export default class SpatialGrid<T extends { position: PointData }> {
  private readonly _cells = new Map<number, T[]>()
  private readonly _pool: T[][] = []

  public constructor(private readonly _cellSize: number) {}

  public clear(): void {
    for (const cell of this._cells.values()) {
      cell.length = 0
      this._pool.push(cell)
    }

    this._cells.clear()
  }

  public insert(item: T): void {
    const key = this._key(
      this._cellOf(item.position.x),
      this._cellOf(item.position.y),
    )

    let cell = this._cells.get(key)

    if (!cell) {
      cell = this._pool.pop() ?? []
      this._cells.set(key, cell)
    }

    cell.push(item)
  }

  /**
   * Fills `out` with every item stored in the cells overlapping the square
   * around `center`. Callers still have to check the exact distance.
   */
  public query(center: PointData, radius: number, out: T[]): T[] {
    out.length = 0

    const minX = this._cellOf(center.x - radius)
    const maxX = this._cellOf(center.x + radius)
    const minY = this._cellOf(center.y - radius)
    const maxY = this._cellOf(center.y + radius)

    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        const cell = this._cells.get(this._key(x, y))
        if (cell) for (const item of cell) out.push(item)
      }
    }

    return out
  }

  private _cellOf(coordinate: number): number {
    return Math.floor(coordinate / this._cellSize)
  }

  private _key(x: number, y: number): number {
    return (x + KEY_OFFSET) * KEY_STRIDE + (y + KEY_OFFSET)
  }
}
