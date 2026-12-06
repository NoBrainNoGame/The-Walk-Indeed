import { describe, expect, test } from "bun:test"
import {
  ZOMBIE_BASE_SPAWN_INTERVAL_MS,
  ZOMBIE_INITIAL_COUNT,
  ZOMBIE_MAX_ACTIVE,
  ZOMBIE_MIN_SPAWN_INTERVAL_MS,
} from "../utils/constants.ts"
import { zombieWave } from "./difficulty.ts"

describe("zombieWave", () => {
  test("starts small", () => {
    expect(zombieWave(0)).toEqual({
      maxActive: ZOMBIE_INITIAL_COUNT,
      spawnIntervalMs: ZOMBIE_BASE_SPAWN_INTERVAL_MS,
    })
  })

  test("grows with time", () => {
    const early = zombieWave(60_000)
    const late = zombieWave(5 * 60_000)

    expect(late.maxActive).toBeGreaterThan(early.maxActive)
    expect(late.spawnIntervalMs).toBeLessThan(early.spawnIntervalMs)
  })

  test("is capped", () => {
    expect(zombieWave(10 * 60 * 60_000)).toEqual({
      maxActive: ZOMBIE_MAX_ACTIVE,
      spawnIntervalMs: ZOMBIE_MIN_SPAWN_INTERVAL_MS,
    })
  })
})
