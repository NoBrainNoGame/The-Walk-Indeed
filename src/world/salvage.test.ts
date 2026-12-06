import { describe, expect, test } from "bun:test"
import { SALVAGE_REFUND } from "../utils/constants.ts"
import {
  mergeItems,
  salvageTable,
  structureSalvage,
  structureSalvageMs,
} from "./salvage.ts"

describe("salvage", () => {
  test("an unbuilt site gives back everything paid, nothing if unpaid", () => {
    const cost = { planks: 3, nails: 6 }
    expect(structureSalvage(cost, false, true, 0)).toEqual(cost)
    expect(structureSalvage(cost, false, false, 1)).toEqual({})
  })

  test("a built structure gives back part of its cost, less if damaged", () => {
    const cost = { planks: 4, nails: 10 }
    const whole = structureSalvage(cost, true, true, 1)
    expect(whole.planks).toBe(Math.floor(4 * SALVAGE_REFUND))
    const broken = structureSalvage(cost, true, true, 0.2)
    expect(broken.nails ?? 0).toBeLessThan(whole.nails ?? 0)
  })

  test("houses and trees give raw materials", () => {
    for (const salvage of Object.values(salvageTable)) {
      expect(salvage.ms).toBeGreaterThan(0)
      expect(Object.keys(salvage.items).length).toBeGreaterThan(0)
    }
    expect(salvageTable.wall.items.planks).toBeGreaterThan(0)
    expect(structureSalvageMs(16_000)).toBe(8000)
    expect(mergeItems({ planks: 1 }, { planks: 2, scrap: 1 })).toEqual({
      planks: 3,
      scrap: 1,
    })
  })
})
