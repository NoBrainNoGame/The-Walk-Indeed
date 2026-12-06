import { describe, expect, test } from "bun:test"
import { findPath } from "./pathfinding.ts"

describe("findPath", () => {
  test("goes straight in the open", () => {
    const path = findPath({ tx: 0, ty: 0 }, { tx: 3, ty: 0 }, () => false, 100)
    expect(path).toEqual([
      { tx: 1, ty: 0 },
      { tx: 2, ty: 0 },
      { tx: 3, ty: 0 },
    ])
  })

  test("goes around a wall through its gap", () => {
    const wall = (tx: number, ty: number) => tx === 2 && ty !== 5
    const path = findPath({ tx: 0, ty: 0 }, { tx: 4, ty: 0 }, wall, 500)
    expect(path).not.toBeNull()
    expect(path?.some((tile) => tile.tx === 2 && tile.ty === 5)).toBe(true)
    for (const tile of path ?? []) expect(wall(tile.tx, tile.ty)).toBe(false)
  })

  test("never cuts a corner", () => {
    const blocked = (tx: number, ty: number) =>
      (tx === 1 && ty === 0) || (tx === 0 && ty === 1)
    const path = findPath({ tx: 0, ty: 0 }, { tx: 1, ty: 1 }, blocked, 100)
    expect(path?.length).toBeGreaterThan(1)
    expect(path?.[0]).not.toEqual({ tx: 1, ty: 1 })
  })

  test("gives up on unreachable goals", () => {
    const box = (tx: number, ty: number) =>
      Math.max(Math.abs(tx - 10), Math.abs(ty)) === 2
    expect(findPath({ tx: 0, ty: 0 }, { tx: 10, ty: 0 }, box, 200)).toBe(null)
  })
})
