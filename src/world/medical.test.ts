import { describe, expect, test } from "bun:test"
import { HUNGER_PER_MINUTE } from "../utils/constants.ts"
import { lootTables, rollLoot } from "./loot.ts"
import {
  amputationOutcome,
  healingAmount,
  hungerRate,
  medicalTraining,
  stabilizeChance,
} from "./medical.ts"

describe("medical rules", () => {
  test("training comes from the best medical knowledge", () => {
    expect(medicalTraining((k) => k === "firstAid")).toBe("firstAid")
    expect(medicalTraining(() => true)).toBe("medicine")
    expect(medicalTraining(() => false)).toBe("none")
  })

  test("amputation outcomes follow the success chance", () => {
    expect(amputationOutcome("none", 0.05)).toBe("clean")
    expect(amputationOutcome("none", 0.14)).toBe("slowHemorrhage")
    expect(amputationOutcome("none", 0.2)).toBe("hemorrhage")
    expect(amputationOutcome("medicine", 0.6)).toBe("clean")
    expect(amputationOutcome("medicine", 0.8)).toBe("slowHemorrhage")
    expect(amputationOutcome("firstAid", 0.7)).toBe("hemorrhage")
  })

  test("only trained people can stop a hemorrhage", () => {
    expect(stabilizeChance("none")).toBe(0)
    expect(stabilizeChance("firstAid")).toBe(0.6)
    expect(stabilizeChance("medicine")).toBe(1)
  })

  test("medkits need training to be fully effective", () => {
    expect(healingAmount(60, true, "none")).toBe(30)
    expect(healingAmount(60, true, "firstAid")).toBe(60)
    expect(healingAmount(20, false, "none")).toBe(20)
  })

  test("a high metabolism gets hungry faster", () => {
    expect(hungerRate(100)).toBeGreaterThan(hungerRate(0))
    expect(hungerRate(50) * 60_000).toBeCloseTo(HUNGER_PER_MINUTE)
  })
})

describe("rollLoot", () => {
  test("is deterministic per seed and tile", () => {
    expect(rollLoot(1, 4, 5, "crate")).toEqual(rollLoot(1, 4, 5, "crate"))
  })

  test("only yields items of the container's table, within bounds", () => {
    for (let i = 0; i < 200; i++) {
      const loot = rollLoot(9, i, -i, "fridge")
      for (const [item, count] of Object.entries(loot)) {
        const entry = lootTables.fridge.find((e) => e.item === item)
        expect(entry).toBeDefined()
        expect(count).toBeGreaterThanOrEqual(entry?.min ?? 0)
        expect(count).toBeLessThanOrEqual(entry?.max ?? 0)
      }
    }
  })

  test("containers are worth searching", () => {
    let found = 0
    for (let i = 0; i < 100; i++) {
      found += Object.keys(rollLoot(3, i, i, "cabinet") as object).length
    }
    expect(found).toBeGreaterThan(50)
  })
})
