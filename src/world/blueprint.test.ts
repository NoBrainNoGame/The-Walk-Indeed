import { describe, expect, test } from "bun:test"
import { blueprintTiles } from "./blueprint.ts"

describe("blueprints", () => {
  test("a drag along one axis is a line", () => {
    expect(blueprintTiles({ tx: 2, ty: 5 }, { tx: 6, ty: 5 })).toHaveLength(5)
    const column = blueprintTiles({ tx: 1, ty: 1 }, { tx: 1, ty: -2 })
    expect(column.map((tile) => tile.ty).sort()).toEqual([-1, -2, 0, 1])
  })

  test("a drag over both axes is the outline of a rectangle", () => {
    const tiles = blueprintTiles({ tx: 0, ty: 0 }, { tx: 4, ty: 3 })
    expect(tiles).toHaveLength(14)
    const keys = new Set(tiles.map((tile) => `${tile.tx},${tile.ty}`))
    expect(keys.size).toBe(14)
    expect(keys.has("2,1")).toBe(false)
    expect(keys.has("4,3")).toBe(true)
  })
})
