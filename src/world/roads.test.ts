import { describe, expect, test } from "bun:test"
import { POI_CELL_TILES } from "../utils/constants.ts"
import { WorldGenerator } from "./generation.ts"
import { RoadNetwork } from "./roads.ts"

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
    const links = new Set<string>()
    for (let cy = -3; cy <= 3; cy++) {
      for (let cx = -3; cx <= 3; cx++) {
        for (const road of network.edgesOfCell(cx, cy)) {
          if (road.from === road.to) continue
          links.add(`${road.from.name}|${road.to.name}`)
          const length = Math.hypot(
            road.from.x - road.to.x,
            road.from.y - road.to.y,
          )
          for (const third of pois) {
            if (third === road.from || third === road.to) continue
            const far = Math.max(
              Math.hypot(third.x - road.from.x, third.y - road.from.y),
              Math.hypot(third.x - road.to.x, third.y - road.to.y),
            )
            expect(far).toBeGreaterThanOrEqual(length)
          }
        }
      }
    }
    expect(links.size).toBeGreaterThan(pois.length / 2)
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
    expect(POI_CELL_TILES).toBeGreaterThan(0)
  })
})
