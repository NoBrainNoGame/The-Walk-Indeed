import { describe, expect, test } from "bun:test"
import { vehicles } from "../data/vehicles.ts"
import { CRASH_DAMAGE, CRASH_MIN_SPEED, TILE_SIZE } from "../utils/constants.ts"
import {
  angleDifference,
  bodyPoints,
  crashDamage,
  rollVehicles,
  turnToward,
  type VehicleSpawn,
  vehicleCondition,
} from "./driving.ts"
import { Ground, WorldGenerator } from "./generation.ts"

describe("vehicles in the world", () => {
  const generator = new WorldGenerator(21)
  const spawns: VehicleSpawn[] = []
  for (let cy = -12; cy < 12; cy++) {
    for (let cx = -12; cx < 12; cx++) {
      spawns.push(...rollVehicles(generator, cx, cy))
    }
  }

  test("are the same for a seed", () => {
    expect(rollVehicles(new WorldGenerator(21), 3, 0)).toEqual(
      rollVehicles(generator, 3, 0),
    )
  })

  test("cars and motorbikes park on roads, horses on grass", () => {
    const kinds = new Set(spawns.map((spawn) => spawn.kind))
    expect(kinds.has("car")).toBe(true)
    expect(kinds.has("moto")).toBe(true)
    expect(kinds.has("bike")).toBe(true)
    expect(kinds.has("horse")).toBe(true)
    for (const spawn of spawns) {
      const tx = Math.floor(spawn.x / TILE_SIZE)
      const ty = Math.floor(spawn.y / TILE_SIZE)
      if (spawn.kind === "moto") expect(generator.isRoad(tx, ty)).toBe(true)
      if (spawn.kind === "horse") {
        expect(generator.groundAt(tx, ty)).toBe(Ground.Grass)
      }
    }
  })

  test("come in every condition, horses always ready", () => {
    const cars = [21, 22, 23, 24, 25].flatMap((seed) => {
      const world = new WorldGenerator(seed)
      const found: VehicleSpawn[] = []
      for (let cy = -12; cy < 12; cy++) {
        for (let cx = -12; cx < 12; cx++) {
          found.push(...rollVehicles(world, cx, cy))
        }
      }
      return found.filter((spawn) => spawn.kind === "car")
    })
    const conditions = new Set(cars.map((spawn) => vehicleCondition(spawn)))
    expect(conditions).toEqual(new Set(["working", "empty", "broken", "wreck"]))
    for (const spawn of spawns.filter((spawn) => spawn.kind === "horse")) {
      expect(vehicleCondition(spawn)).toBe("working")
    }
  })
})

describe("driving", () => {
  test("crashing harder smashes the front more, horses just stop", () => {
    expect(crashDamage("car", CRASH_MIN_SPEED - 0.1)).toBe(0)
    expect(crashDamage("car", vehicles.car.maxSpeed)).toBe(CRASH_DAMAGE)
    expect(crashDamage("car", 5)).toBeLessThan(CRASH_DAMAGE)
    expect(crashDamage("horse", vehicles.horse.maxSpeed)).toBe(0)
  })

  test("a smashed front breaks the vehicle, an empty tank stops it", () => {
    const car = { kind: "car" as const, wreck: false, health: 50, fuel: 10 }
    expect(vehicleCondition({ ...car, front: 100 })).toBe("working")
    expect(vehicleCondition({ ...car, front: 0 })).toBe("broken")
    expect(vehicleCondition({ ...car, front: 100, fuel: 0 })).toBe("empty")
    expect(
      vehicleCondition({ ...car, kind: "bike", front: 100, fuel: 0 }),
    ).toBe("working")
  })

  test("steering turns the shortest way, little by little", () => {
    expect(angleDifference(350, 10)).toBe(20)
    expect(angleDifference(10, 350)).toBe(-20)
    expect(turnToward(0, 90, 5)).toBe(5)
    expect(turnToward(0, 270, 5)).toBe(355)
    expect(turnToward(0, 3, 5)).toBe(3)
  })

  test("the body is checked along its whole length", () => {
    const points = bodyPoints({ x: 0, y: 0 }, 40, 18, [])
    expect(points.some((point) => point.x === -40 && point.y === -18)).toBe(
      true,
    )
    expect(points.some((point) => point.x === 40 && point.y === 18)).toBe(true)
    expect(points.length).toBeGreaterThan(8)
  })
})
