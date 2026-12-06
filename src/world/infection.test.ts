import { describe, expect, test } from "bun:test"
import {
  INFECTION_ACTIVE_MS,
  INFECTION_FAINT_MS,
  ZOMBIE_BITE_BASE_CHANCE,
} from "../utils/constants.ts"
import {
  biteChance,
  createInfection,
  infectionFactor,
  rollBiteZone,
} from "./infection.ts"

describe("infection", () => {
  test("close combat skill lowers the bite chance", () => {
    expect(biteChance(0)).toBe(ZOMBIE_BITE_BASE_CHANCE)
    expect(biteChance(100)).toBeCloseTo(ZOMBIE_BITE_BASE_CHANCE * 0.3)
    expect(biteChance(70)).toBeLessThan(biteChance(20))
  })

  test("bite zones follow their weights", () => {
    expect(rollBiteZone(0)).toBe("head")
    expect(rollBiteZone(0.09)).toBe("head")
    expect(rollBiteZone(0.1)).toBe("extremity")
    expect(rollBiteZone(0.54)).toBe("extremity")
    expect(rollBiteZone(0.56)).toBe("body")
    expect(rollBiteZone(0.999)).toBe("body")
  })

  test("metabolism stretches the infection from x0.75 to x1.5", () => {
    expect(infectionFactor(0)).toBe(0.75)
    expect(infectionFactor(100)).toBe(1.5)
    expect(infectionFactor(200)).toBe(1.5)
  })

  test("infection timeline: active, then fainted, then rising", () => {
    const infection = createInfection(1000, "body", 100)

    expect(infection.faintAt).toBe(1000 + INFECTION_ACTIVE_MS * 1.5)
    expect(infection.riseAt).toBe(infection.faintAt + INFECTION_FAINT_MS * 1.5)
  })
})
