import { describe, expect, test } from "bun:test"
import { computeVisibility, tileKey } from "./vision.ts"

describe("computeVisibility", () => {
  test("sees all around in the open, within the radius", () => {
    const visible = computeVisibility([{ tx: 0, ty: 0 }], 5, () => false)
    expect(visible.has(tileKey(0, 0))).toBe(true)
    expect(visible.has(tileKey(5, 0))).toBe(true)
    expect(visible.has(tileKey(3, 3))).toBe(true)
    expect(visible.has(tileKey(5, 5))).toBe(false)
    expect(visible.has(tileKey(7, 0))).toBe(false)
  })

  test("walls are seen but hide what is behind them", () => {
    const wall = (tx: number) => tx === 2
    const visible = computeVisibility([{ tx: 0, ty: 0 }], 6, wall)
    expect(visible.has(tileKey(2, 0))).toBe(true)
    expect(visible.has(tileKey(3, 0))).toBe(false)
    expect(visible.has(tileKey(-4, 0))).toBe(true)
  })

  test("several survivors share what they see", () => {
    const visible = computeVisibility(
      [
        { tx: 0, ty: 0 },
        { tx: 20, ty: 0 },
      ],
      3,
      () => false,
    )
    expect(visible.has(tileKey(2, 0))).toBe(true)
    expect(visible.has(tileKey(18, 0))).toBe(true)
    expect(visible.has(tileKey(10, 0))).toBe(false)
  })

  test("tile keys are unique for negative coordinates", () => {
    expect(tileKey(-1, 0)).not.toBe(tileKey(0, -1))
    expect(tileKey(-3, 7)).toBe(tileKey(-3, 7))
  })
})
