import { describe, expect, test } from "bun:test"
import { POI_CELL_TILES } from "../utils/constants.ts"
import { WorldGenerator } from "./generation.ts"
import { RoadNetwork, RoadTile } from "./roads.ts"

function neighbours(network: RoadNetwork, range: number) {
  const pois = []
  for (let cy = -range; cy <= range; cy++) {
    for (let cx = -range; cx <= range; cx++) {
      const poi = network.poiInCell(cx, cy)
      if (poi) pois.push(poi)
    }
  }
  return pois
}

describe("road network", () => {
  test("a ghost town stands at the origin", () => {
    const network = new RoadNetwork(3)
    const origin = network.poiInCell(0, 0)
    expect(origin?.kind).toBe("town")
    expect(network.poiAt(0, 0)).toBe(origin ?? null)
    expect(network.isRoad(0, 0)).toBe(true)
  })

  test("is the same for the same seed", () => {
    const a = new RoadNetwork(77)
    const b = new RoadNetwork(77)
    for (let i = 0; i < 400; i++) {
      const x = (i * 37) % 300
      const y = (i * 53) % 300
      expect(a.roadAt(x, y)).toBe(b.roadAt(x, y))
    }
    expect(a.poiInCell(2, 1)).toEqual(b.poiInCell(2, 1))
  })

  test("links places like a relative neighbourhood graph", () => {
    const network = new RoadNetwork(9)
    const pois = neighbours(network, 3)
    let links = 0
    for (const poi of neighbours(network, 1)) {
      for (const other of network.linksOf(poi)) {
        links++
        expect(network.linksOf(other)).toContain(poi)
        const length = Math.hypot(poi.x - other.x, poi.y - other.y)
        for (const third of pois) {
          if (third === poi || third === other) continue
          const far = Math.max(
            Math.hypot(third.x - poi.x, third.y - poi.y),
            Math.hypot(third.x - other.x, third.y - other.y),
          )
          expect(far).toBeGreaterThanOrEqual(length)
        }
      }
    }
    expect(links).toBeGreaterThan(0)
  })

  test("major places are kilometres apart, minor ones line the roads", () => {
    const network = new RoadNetwork(12)
    const pois = neighbours(network, 2)
    for (const a of pois) {
      for (const b of pois) {
        if (a === b) continue
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(
          POI_CELL_TILES * 0.35,
        )
      }
    }
    let minors = 0
    for (let cy = -6; cy <= 6; cy++) {
      for (let cx = -6; cx <= 6; cx++) {
        const minor = network.minorInCell(cx, cy)
        if (!minor) continue
        minors++
        expect(network.isRoad(minor.x, minor.y)).toBe(true)
      }
    }
    expect(minors).toBeGreaterThan(0)
  })

  test("parking lots and cul-de-sacs are paved", () => {
    const network = new RoadNetwork(3)
    const town = network.poiInCell(0, 0)
    if (!town) throw new Error("no town")
    const shapes = network.streetsOf(town)
    const lot = shapes.find((shape) => shape.rect)?.rect
    expect(lot).toBeTruthy()
    if (lot) expect(network.roadAt(lot.x + 1, lot.y + 1)).toBe(RoadTile.Parking)
    const dead = shapes.find((shape) => shape.culEnd && !shape.rect)
    const end = dead?.points[dead.points.length - 1]
    expect(end).toBeTruthy()
    if (end) expect(network.isRoad(end.x + 3, end.y)).toBe(true)
  })

  test("every place near the origin is reached by a road", () => {
    const network = new RoadNetwork(21)
    for (const poi of neighbours(network, 2)) {
      expect(network.isRoad(Math.round(poi.x), Math.round(poi.y))).toBe(true)
    }
  })

  test("places have buildings by their streets, never on a road", () => {
    const generator = new WorldGenerator(4)
    let total = 0
    for (let cy = -1; cy <= 1; cy++) {
      for (let cx = -1; cx <= 1; cx++) {
        const poi = generator.roads.poiInCell(cx, cy)
        if (!poi) continue
        for (const building of generator.buildingsOf(poi)) {
          total++
          expect(building.place).toBe(poi.kind)
          for (let y = building.y; y < building.y + building.height; y++) {
            for (let x = building.x; x < building.x + building.width; x++) {
              expect(generator.isRoad(x, y)).toBe(false)
            }
          }
        }
      }
    }
    expect(total).toBeGreaterThan(5)
  })
})
