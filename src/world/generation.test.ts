import { describe, expect, test } from "bun:test"
import { CHUNK_TILES, LEVEL_OFFSET_TILES } from "../utils/constants.ts"
import { hash2d, mulberry32 } from "../utils/random.ts"
import {
  type Building,
  Ground,
  isSolidGround,
  Prop,
  tileIndex,
  WorldGenerator,
} from "./generation.ts"
import { fractalNoise, valueNoise } from "./noise.ts"

describe("seeded randomness", () => {
  test("mulberry32 is deterministic and in [0, 1)", () => {
    const a = mulberry32(42)
    const b = mulberry32(42)
    for (let i = 0; i < 100; i++) {
      const value = a()
      expect(value).toBe(b())
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
    }
  })

  test("hash2d depends on seed, coordinates and salt", () => {
    expect(hash2d(1, 2, 3)).toBe(hash2d(1, 2, 3))
    expect(hash2d(1, 2, 3)).not.toBe(hash2d(2, 2, 3))
    expect(hash2d(1, 2, 3)).not.toBe(hash2d(1, 3, 2))
    expect(hash2d(1, 2, 3)).not.toBe(hash2d(1, 2, 3, 1))
  })

  test("noise stays in [-1, 1] and is continuous", () => {
    for (let i = 0; i < 200; i++) {
      const x = i * 0.37
      const value = fractalNoise(7, x, -x, { scale: 10 })
      expect(Math.abs(value)).toBeLessThanOrEqual(1)
      expect(
        Math.abs(valueNoise(7, x, 1) - valueNoise(7, x + 0.01, 1)),
      ).toBeLessThan(0.1)
    }
  })
})

describe("WorldGenerator", () => {
  test("same seed gives the same chunks", () => {
    const a = new WorldGenerator(1234).generateChunk(3, -2)
    const b = new WorldGenerator(1234).generateChunk(3, -2)
    expect(a).toEqual(b)
  })

  test("different seeds give different worlds", () => {
    const tiles = (seed: number) => {
      const generator = new WorldGenerator(seed)
      return [-2, -1, 1, 2].flatMap((c) => [
        ...generator.generateChunk(c, c).ground,
      ])
    }
    expect(tiles(1)).not.toEqual(tiles(2))
  })

  test("the origin is a walkable crossroads", () => {
    for (const seed of [1, 99, 123456]) {
      const generator = new WorldGenerator(seed)
      const chunk = generator.generateChunk(0, 0)
      expect(chunk.ground[tileIndex(0, 0)]).toBe(Ground.Road)
      expect(chunk.props[tileIndex(0, 0)]).toBe(Prop.None)
      expect(generator.isRoad(10, 0)).toBe(true)
      expect(generator.isRoad(0, 10)).toBe(true)
    }
  })

  test("buildings are closed by walls except for their door", () => {
    const generator = new WorldGenerator(5)
    const buildings = [-2, -1, 0, 1].flatMap((bx) =>
      [-2, -1, 0, 1].flatMap((by) => generator.buildingsInBlock(bx, by)),
    )
    expect(buildings.length).toBeGreaterThan(0)

    for (const building of buildings) {
      let doors = 0
      for (let x = building.x; x < building.x + building.width; x++) {
        for (const y of [building.y, building.y + building.height - 1]) {
          if (generator.groundAt(x, y) === Ground.Floor) doors++
        }
      }
      for (let y = building.y + 1; y < building.y + building.height - 1; y++) {
        for (const x of [building.x, building.x + building.width - 1]) {
          if (generator.groundAt(x, y) === Ground.Floor) doors++
        }
      }
      expect(doors).toBe(2)
    }
  })

  test("produces varied terrain", () => {
    const generator = new WorldGenerator(77)
    const seen = new Set<number>()
    const props = new Set<number>()
    for (let cy = -6; cy < 6; cy++) {
      for (let cx = -6; cx < 6; cx++) {
        const chunk = generator.generateChunk(cx, cy)
        for (const ground of chunk.ground) seen.add(ground)
        for (const prop of chunk.props) props.add(prop)
      }
    }
    expect(seen.size).toBeGreaterThanOrEqual(6)
    expect(props.has(Prop.Tree)).toBe(true)
    expect(isSolidGround(Ground.Wall)).toBe(true)
    expect(isSolidGround(Ground.Road)).toBe(false)
    expect(CHUNK_TILES).toBe(16)
  })
})

describe("building containers", () => {
  test("sit in interior corners, never next to the door", () => {
    const generator = new WorldGenerator(8)
    let total = 0
    for (let bx = -4; bx < 4; bx++) {
      for (let by = -4; by < 4; by++) {
        for (const building of generator.buildingsInBlock(bx, by)) {
          for (const container of building.containers) {
            total++
            expect(generator.groundAt(container.x, container.y)).toBe(
              Ground.Floor,
            )
            const distance = Math.max(
              Math.abs(container.x - building.doorX),
              Math.abs(container.y - building.doorY),
            )
            expect(distance).toBeGreaterThan(1)
            const chunk = generator.generateChunk(
              Math.floor(container.x / CHUNK_TILES),
              Math.floor(container.y / CHUNK_TILES),
            )
            const index = tileIndex(
              container.x - chunk.cx * CHUNK_TILES,
              container.y - chunk.cy * CHUNK_TILES,
            )
            expect(chunk.props[index]).toBe(container.prop)
          }
        }
      }
    }
    expect(total).toBeGreaterThan(10)
  })
})

describe("houses", () => {
  const generator = new WorldGenerator(11)
  const buildings: Building[] = []
  for (let bx = -5; bx < 5; bx++) {
    for (let by = -5; by < 5; by++) {
      buildings.push(...generator.buildingsInBlock(bx, by))
    }
  }

  const reachable = (building: Building, level: number) => {
    const offset = level * LEVEL_OFFSET_TILES
    const inside = (x: number, y: number) =>
      x > building.x &&
      y > building.y &&
      x < building.x + building.width - 1 &&
      y < building.y + building.height - 1
    const walkable = (x: number, y: number) => {
      const ground = generator.groundAt(x + offset, y)
      return ground === Ground.Floor || ground === Ground.Stairs
    }
    const start = building.stairs ?? {
      x: building.doorHorizontal
        ? building.doorX
        : building.doorX === building.x
          ? building.x + 1
          : building.doorX - 1,
      y: building.doorHorizontal
        ? building.doorY === building.y
          ? building.y + 1
          : building.doorY - 1
        : building.doorY,
    }
    const seen = new Set([`${start.x},${start.y}`])
    const queue = [start]
    while (queue.length > 0) {
      const tile = queue.pop()
      if (!tile) break
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const x = tile.x + dx
        const y = tile.y + dy
        const key = `${x},${y}`
        if (seen.has(key) || !inside(x, y) || !walkable(x, y)) continue
        seen.add(key)
        queue.push({ x, y })
      }
    }
    let total = 0
    for (let y = building.y + 1; y < building.y + building.height - 1; y++) {
      for (let x = building.x + 1; x < building.x + building.width - 1; x++) {
        if (walkable(x, y)) total++
      }
    }
    return seen.size === total
  }

  test("have rooms, every one of them reachable", () => {
    let partitioned = 0
    for (const building of buildings) {
      let inner = 0
      for (let y = building.y + 1; y < building.y + building.height - 1; y++) {
        for (let x = building.x + 1; x < building.x + building.width - 1; x++) {
          if (generator.groundAt(x, y) === Ground.Wall) inner++
        }
      }
      if (inner > 0) partitioned++
      expect(reachable(building, 0)).toBe(true)
      if (building.stairs) expect(reachable(building, 1)).toBe(true)
    }
    expect(partitioned).toBeGreaterThan(buildings.length / 2)
  })

  test("some have an upper floor reached by stairs on both floors", () => {
    const worlds = new Map<Building, WorldGenerator>()
    const upper = [11, 12, 13, 14, 15, 16].flatMap((seed) => {
      const world = new WorldGenerator(seed)
      const town = world.roads.poiInCell(0, 0)
      const found = town
        ? world.buildingsOf(town).filter((building) => building.stairs)
        : []
      for (const building of found) worlds.set(building, world)
      return found
    })
    const worldOf = (building: Building) => worlds.get(building) ?? generator
    expect(upper.length).toBeGreaterThan(0)
    for (const building of upper) {
      const stairs = building.stairs
      if (!stairs) continue
      const world = worldOf(building)
      expect(world.groundAt(stairs.x, stairs.y)).toBe(Ground.Stairs)
      expect(world.groundAt(stairs.x + LEVEL_OFFSET_TILES, stairs.y)).toBe(
        Ground.Stairs,
      )
      expect(
        world.groundAt(building.x - 1 + LEVEL_OFFSET_TILES, building.y),
      ).toBe(Ground.Void)
      expect(world.buildingAt(stairs.x + LEVEL_OFFSET_TILES, stairs.y)).toBe(
        building,
      )
    }
    expect(isSolidGround(Ground.Void)).toBe(true)
  })

  test("windows are few and never next to the door", () => {
    let walls = 0
    let windows = 0
    for (const building of buildings) {
      for (let y = building.y; y < building.y + building.height; y++) {
        for (let x = building.x; x < building.x + building.width; x++) {
          const ground = generator.groundAt(x, y)
          if (ground === Ground.Wall) walls++
          if (ground !== Ground.Window) continue
          windows++
          const distance = Math.max(
            Math.abs(x - building.doorX),
            Math.abs(y - building.doorY),
          )
          expect(distance).toBeGreaterThan(1)
        }
      }
    }
    expect(windows).toBeGreaterThan(0)
    expect(windows / (walls + windows)).toBeLessThan(0.2)
  })
})
