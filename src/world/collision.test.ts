import { describe, expect, test } from "bun:test"
import { isAreaFree, moveWithCollisions } from "./collision.ts"

const wallAtX100 = (x: number) => x >= 100

describe("moveWithCollisions", () => {
  test("moves freely in open space", () => {
    const position = { x: 0, y: 0 }
    expect(moveWithCollisions(position, 5, -3, () => false)).toBe(false)
    expect(position).toEqual({ x: 5, y: -3 })
  })

  test("stops against a wall but slides along it", () => {
    const position = { x: 85, y: 0 }
    expect(moveWithCollisions(position, 10, 4, wallAtX100)).toBe(true)
    expect(position).toEqual({ x: 85, y: 4 })
  })

  test("never ends inside a solid area", () => {
    const position = { x: 0, y: 0 }
    for (let i = 0; i < 100; i++) moveWithCollisions(position, 3, 0, wallAtX100)
    expect(isAreaFree(position.x, position.y, wallAtX100)).toBe(true)
  })
})
