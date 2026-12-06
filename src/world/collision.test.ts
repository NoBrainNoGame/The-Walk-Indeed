import { describe, expect, test } from "bun:test"
import { isAreaFree, moveWithCollisions, separation } from "./collision.ts"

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

describe("separation", () => {
  test("pushes overlapping characters apart, half each", () => {
    const out = { x: 0, y: 0 }
    expect(separation({ x: 0, y: 0 }, { x: 10, y: 0 }, 20, 1, 100, out)).toBe(
      true,
    )
    expect(out.x).toBeCloseTo(-5)
    expect(out.y).toBeCloseTo(0)
  })

  test("leaves characters far enough apart alone", () => {
    const out = { x: 0, y: 0 }
    expect(separation({ x: 0, y: 0 }, { x: 25, y: 0 }, 20, 1, 100, out)).toBe(
      false,
    )
  })

  test("separates characters on the exact same spot and caps the push", () => {
    const out = { x: 0, y: 0 }
    separation({ x: 5, y: 5 }, { x: 5, y: 5 }, 20, 1, 3, out)
    expect(Math.hypot(out.x, out.y)).toBe(3)
  })
})
