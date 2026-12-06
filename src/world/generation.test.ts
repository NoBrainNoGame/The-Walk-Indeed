import { describe, expect, test } from "bun:test"
import { CHUNK_TILES } from "../utils/constants.ts"
import { hash2d, mulberry32 } from "../utils/random.ts"
import {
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
    const buildings = [-3, -2, -1, 0, 1, 2].flatMap((bx) =>
      generator.buildingsInBlock(bx, 1),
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
