import { describe, expect, test } from "bun:test"
import { flatFromTilted, tiltedFromFlat, tiltScale } from "./perspective.ts"

describe("2.5D tilt", () => {
  test("the two mappings undo each other", () => {
    const out = { x: 0, y: 0 }
    for (const [u, v] of [
      [0, 0],
      [0.3, 0.7],
      [1, 0.5],
      [0.5, 1],
    ] as const) {
      const flat = flatFromTilted(u, v, 0.35, { x: 0, y: 0 })
      tiltedFromFlat(flat.x, flat.y, 0.35, out)
      expect(out.x).toBeCloseTo(u)
      expect(out.y).toBeCloseTo(v)
    }
  })

  test("far rows show more of the world, near rows are magnified", () => {
    const top = flatFromTilted(0, 0, 0.35, { x: 0, y: 0 })
    const bottom = flatFromTilted(0, 1, 0.35, { x: 0, y: 0 })
    expect(top.x).toBe(0)
    expect(bottom.x).toBeGreaterThan(0)
    expect(bottom.y).toBeLessThan(1)
    expect(tiltScale(1, 0.35)).toBeGreaterThan(tiltScale(0, 0.35))
  })

  test("no tilt is a flat top-down view", () => {
    expect(flatFromTilted(0.2, 0.8, 0, { x: 0, y: 0 })).toEqual({
      x: 0.2,
      y: 0.8,
    })
  })
})
