import type { PointData } from "pixi.js"
import { type VehicleKind, vehicles } from "../data/vehicles.ts"
import {
  BIKE_CHANCE,
  CHUNK_TILES,
  CRASH_DAMAGE,
  CRASH_MIN_SPEED,
  HORSE_CHANCE,
  PARKING_CAR_CHANCE,
  ROAD_VEHICLE_CHANCE,
  TILE_SIZE,
} from "../utils/constants.ts"
import { hash2d } from "../utils/random.ts"
import { Ground, Prop, type WorldGenerator } from "./generation.ts"
import { parkingStalls } from "./roads.ts"

/**
 * working: ready to go; empty: runs but its tank is dry; broken: a
 * mechanic can fix it; wreck: good for scrap only.
 */
export type VehicleCondition = "working" | "empty" | "broken" | "wreck"

export type VehicleSpawn = {
  id: string
  kind: VehicleKind
  x: number
  y: number
  heading: number
  fuel: number
  front: number
  health: number
  wreck: boolean
  tint: number
}

const TINTS = [0xc0182a, 0x4ac0ff, 0xf2c45a, 0x8fa37a, 0xe4dce6, 0x6a5a88]
const SALT = 911

/**
 * The vehicles parked in a chunk, the same for a given seed: cars and
 * motorbikes on roads, bicycles by houses, horses in the fields.
 */
export function rollVehicles(
  generator: WorldGenerator,
  cx: number,
  cy: number,
): VehicleSpawn[] {
  const seed = generator.seed
  const roll = (salt: number) => hash2d(seed, cx, cy, SALT + salt)
  const spawns: VehicleSpawn[] = []
  const pick = (
    salt: number,
    accept: (tx: number, ty: number) => boolean,
  ): { tx: number; ty: number } | null => {
    for (let attempt = 0; attempt < 24; attempt++) {
      const tx =
        cx * CHUNK_TILES + Math.floor(roll(salt + attempt * 2) * CHUNK_TILES)
      const ty =
        cy * CHUNK_TILES +
        Math.floor(roll(salt + attempt * 2 + 1) * CHUNK_TILES)
      if (accept(tx, ty)) return { tx, ty }
    }
    return null
  }
  const free = (tx: number, ty: number) =>
    generator.groundAt(tx, ty) !== Ground.Water &&
    generator.groundAt(tx, ty) !== Ground.Wall &&
    generator.groundAt(tx, ty) !== Ground.Window &&
    generator.generateChunk(
      Math.floor(tx / CHUNK_TILES),
      Math.floor(ty / CHUNK_TILES),
    ).props[
      (ty - Math.floor(ty / CHUNK_TILES) * CHUNK_TILES) * CHUNK_TILES +
        tx -
        Math.floor(tx / CHUNK_TILES) * CHUNK_TILES
    ] === Prop.None
  const add = (
    kind: VehicleKind,
    spot: { tx: number; ty: number },
    heading: number,
    salt: number,
    at?: { x: number; y: number },
  ) => {
    const condition = roll(salt)
    const definition = vehicles[kind]
    const motor = definition.tank > 0
    const wreck = motor && condition > 0.78
    const broken = !definition.animal && condition > (motor ? 0.55 : 0.7)
    const empty = motor && condition > 0.3 && condition <= 0.55
    const horizontal = Math.abs(Math.cos((heading * Math.PI) / 180)) > 0.7
    const long = definition.halfLength > TILE_SIZE / 2
    spawns.push({
      id: `${kind}:${spot.tx},${spot.ty}`,
      kind,
      x: at?.x ?? (spot.tx + (long && horizontal ? 1 : 0.5)) * TILE_SIZE,
      y: at?.y ?? (spot.ty + (long && !horizontal ? 1 : 0.5)) * TILE_SIZE,
      heading,
      fuel: empty
        ? 0
        : Math.round(definition.tank * (0.25 + roll(salt + 1) * 0.5)),
      front: broken ? 0 : 100,
      health: wreck ? 0 : definition.health,
      wreck,
      tint: definition.animal
        ? 0xffffff
        : (TINTS[Math.floor(roll(salt + 2) * TINTS.length)] ?? 0xffffff),
    })
  }

  if (roll(0) < ROAD_VEHICLE_CHANCE) {
    const car = roll(1) < 0.72
    const spot = pick(100, (tx, ty) => {
      if (!generator.isRoad(tx, ty)) return false
      if (!car) return true
      const horizontal = generator.isRoad(tx + 1, ty)
      return horizontal || generator.isRoad(tx, ty + 1)
    })
    if (spot) {
      const along = generator.roads.headingAt(spot.tx, spot.ty)
      const heading =
        Math.round(((along + (roll(2) < 0.5 ? 180 : 0)) % 360) / 22.5) * 22.5
      add(car ? "car" : "moto", spot, heading % 360, 10)
    }
  }

  const x0 = cx * CHUNK_TILES
  const y0 = cy * CHUNK_TILES
  for (const lot of generator.roads.shapesIn(
    x0,
    y0,
    x0 + CHUNK_TILES,
    y0 + CHUNK_TILES,
  )) {
    if (!lot.rect) continue
    for (const stall of parkingStalls(lot)) {
      const tx = Math.floor(stall.x)
      const ty = Math.floor(stall.y)
      if (
        tx < x0 ||
        ty < y0 ||
        tx >= x0 + CHUNK_TILES ||
        ty >= y0 + CHUNK_TILES
      ) {
        continue
      }
      const chance = hash2d(seed, tx, ty, SALT + 50)
      if (chance > PARKING_CAR_CHANCE) continue
      add(
        chance < PARKING_CAR_CHANCE * 0.15 ? "moto" : "car",
        { tx, ty },
        stall.heading,
        60 + (tx % 7) * 3 + (ty % 5),
        { x: stall.x * TILE_SIZE, y: stall.y * TILE_SIZE },
      )
    }
  }

  if (roll(3) < BIKE_CHANCE) {
    const spot = pick(200, (tx, ty) => {
      const ground = generator.groundAt(tx, ty)
      if (ground !== Ground.Grass && ground !== Ground.Dirt) return false
      if (!free(tx, ty)) return false
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (generator.buildingAt(tx + dx, ty + dy)) return true
        }
      }
      return false
    })
    if (spot) add("bike", spot, roll(4) < 0.5 ? 0 : 180, 20)
  }

  if (roll(5) < HORSE_CHANCE) {
    const spot = pick(300, (tx, ty) => {
      if (generator.groundAt(tx, ty) !== Ground.Grass || !free(tx, ty)) {
        return false
      }
      return !generator.buildingAt(tx, ty) && !generator.isRoad(tx, ty)
    })
    if (spot) add("horse", spot, roll(6) < 0.5 ? 0 : 180, 30)
  }

  return spawns
}

export function vehicleCondition(vehicle: {
  kind: VehicleKind
  wreck: boolean
  front: number
  health: number
  fuel: number
}): VehicleCondition {
  if (vehicle.wreck) return "wreck"
  if (vehicle.front <= 0 || vehicle.health <= 0) return "broken"
  if (vehicles[vehicle.kind].tank > 0 && vehicle.fuel <= 0) return "empty"
  return "working"
}

/**
 * Damage to the front when hitting a wall at `speed` (0 below the crash
 * speed, animals never crash).
 */
export function crashDamage(kind: VehicleKind, speed: number): number {
  const definition = vehicles[kind]
  if (definition.animal || speed < CRASH_MIN_SPEED) return 0
  const share =
    (speed - CRASH_MIN_SPEED) / (definition.maxSpeed - CRASH_MIN_SPEED)
  return Math.round(CRASH_DAMAGE * Math.min(1, Math.max(0.15, share)))
}

/**
 * Signed smallest difference from `from` to `to`, in degrees (-180, 180].
 */
export function angleDifference(from: number, to: number): number {
  let difference = (((to - from) % 360) + 360) % 360
  if (difference > 180) difference -= 360
  return difference
}

/**
 * The heading turned toward `target` by at most `maxTurn` degrees.
 */
export function turnToward(
  heading: number,
  target: number,
  maxTurn: number,
): number {
  const difference = angleDifference(heading, target)
  const turn = Math.max(-maxTurn, Math.min(maxTurn, difference))
  return (((heading + turn) % 360) + 360) % 360
}

/**
 * Points along the edges of a body centered on `center`, `halfX` by
 * `halfY`, no more than a third of a tile apart.
 */
export function bodyPoints(
  center: PointData,
  halfX: number,
  halfY: number,
  out: PointData[],
): PointData[] {
  out.length = 0
  const step = TILE_SIZE / 3
  const countX = Math.ceil((halfX * 2) / step)
  const countY = Math.ceil((halfY * 2) / step)
  for (let i = 0; i <= countX; i++) {
    const x = center.x - halfX + (i * halfX * 2) / countX
    out.push({ x, y: center.y - halfY }, { x, y: center.y + halfY })
  }
  for (let i = 1; i < countY; i++) {
    const y = center.y - halfY + (i * halfY * 2) / countY
    out.push({ x: center.x - halfX, y }, { x: center.x + halfX, y })
  }
  return out
}
