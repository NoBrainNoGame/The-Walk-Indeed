import {
  POI_CELL_TILES,
  POI_CHANCE,
  ROAD_HALF_WIDTH,
  ROAD_MAX_LENGTH,
  ROAD_RASTER_TILES,
} from "../utils/constants.ts"
import { hash2d } from "../utils/random.ts"

/**
 * Places that mattered before the outbreak; roads were built to link them.
 */
export const poiKinds = {
  town: {
    label: "Ghost town",
    radius: 34,
    density: 0.85,
    weight: 0.36,
    buildings: 24,
    minSize: 8,
    sizeRange: 5,
  },
  farm: {
    label: "Farm",
    radius: 13,
    density: 0.9,
    weight: 0.16,
    buildings: 3,
    minSize: 8,
    sizeRange: 6,
  },
  gasStation: {
    label: "Gas station",
    radius: 9,
    density: 1,
    weight: 0.14,
    buildings: 1,
    minSize: 8,
    sizeRange: 2,
  },
  hospital: {
    label: "Hospital",
    radius: 12,
    density: 1,
    weight: 0.08,
    buildings: 2,
    minSize: 12,
    sizeRange: 5,
  },
  policeStation: {
    label: "Police station",
    radius: 10,
    density: 1,
    weight: 0.08,
    buildings: 1,
    minSize: 10,
    sizeRange: 4,
  },
  school: {
    label: "School",
    radius: 11,
    density: 1,
    weight: 0.1,
    buildings: 2,
    minSize: 11,
    sizeRange: 4,
  },
  militaryBase: {
    label: "Military outpost",
    radius: 14,
    density: 0.9,
    weight: 0.08,
    buildings: 4,
    minSize: 8,
    sizeRange: 4,
  },
} as const

export type PoiKind = keyof typeof poiKinds

export type Poi = {
  /**
   * Cell of the POI grid it belongs to (one POI at most per cell).
   */
  cx: number
  cy: number
  kind: PoiKind
  name: string
  x: number
  y: number
  radius: number
}

export type RoadEdge = {
  from: Poi
  to: Poi
  /**
   * Points along the road, in tiles, ends included.
   */
  points: { x: number; y: number }[]
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/**
 * What a tile holds in the road raster.
 */
export const RoadTile = {
  None: 0,
  Road: 1,
  LineHorizontal: 2,
  LineVertical: 3,
} as const

const Salt = {
  Exists: 101,
  X: 102,
  Y: 103,
  Kind: 104,
  Name: 105,
  Bend: 106,
  Street: 107,
} as const

const SYLLABLES = [
  "ash",
  "brook",
  "cedar",
  "elm",
  "fair",
  "glen",
  "haven",
  "iron",
  "lake",
  "mill",
  "north",
  "oak",
  "pine",
  "red",
  "stone",
  "willow",
] as const
const ENDINGS = [
  "field",
  "ford",
  "ton",
  "ville",
  "wood",
  "bury",
  "dale",
  "ridge",
] as const
const KINDS = Object.keys(poiKinds) as PoiKind[]

function distance(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/**
 * The road network of a seed: points of interest scattered on a jittered
 * grid (a ghost town at the origin), linked like metro stations by the
 * relative neighbourhood graph: two places get a road when no third one is
 * closer to both of them. That graph contains the minimum spanning tree
 * (everything is reachable) plus a few loops, without the long redundant
 * links of a full triangulation. Roads bend smoothly between their ends;
 * towns add their own streets. Everything is computed on demand, per area,
 * and only depends on the seed.
 */
export class RoadNetwork {
  private readonly _pois = new Map<string, Poi | null>()
  private readonly _edges = new Map<string, RoadEdge[]>()
  private readonly _rasters = new Map<string, Uint8Array>()

  public constructor(
    public readonly seed: number,
    private readonly _isWet: (x: number, y: number) => boolean = () => false,
  ) {}

  /**
   * The point of interest of a grid cell, if any.
   */
  public poiInCell(cx: number, cy: number): Poi | null {
    const key = `${cx},${cy}`
    const cached = this._pois.get(key)
    if (cached !== undefined) return cached
    const poi = this._createPoi(cx, cy)
    this._pois.set(key, poi)
    return poi
  }

  /**
   * Points of interest whose area reaches within `range` of (x, y).
   */
  public poisNear(x: number, y: number, range = 0): Poi[] {
    const cx = Math.floor(x / POI_CELL_TILES)
    const cy = Math.floor(y / POI_CELL_TILES)
    const found: Poi[] = []
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const poi = this.poiInCell(cx + dx, cy + dy)
        if (poi && distance(poi, { x, y }) <= poi.radius + range) {
          found.push(poi)
        }
      }
    }
    return found
  }

  /**
   * The point of interest the tile is in, if any.
   */
  public poiAt(x: number, y: number): Poi | null {
    return this.poisNear(x, y)[0] ?? null
  }

  public roadAt(tx: number, ty: number): number {
    const rx = Math.floor(tx / ROAD_RASTER_TILES)
    const ry = Math.floor(ty / ROAD_RASTER_TILES)
    const raster = this._raster(rx, ry)
    return (
      raster[
        (ty - ry * ROAD_RASTER_TILES) * ROAD_RASTER_TILES +
          tx -
          rx * ROAD_RASTER_TILES
      ] ?? RoadTile.None
    )
  }

  public isRoad(tx: number, ty: number): boolean {
    return this.roadAt(tx, ty) !== RoadTile.None
  }

  /**
   * Roads owned by a cell's point of interest: links towards neighbours of
   * the relative neighbourhood graph (each link owned by one end), and the
   * streets of a town.
   */
  public edgesOfCell(cx: number, cy: number): RoadEdge[] {
    const key = `${cx},${cy}`
    const cached = this._edges.get(key)
    if (cached) return cached
    const edges: RoadEdge[] = []
    this._edges.set(key, edges)
    const poi = this.poiInCell(cx, cy)
    if (!poi) return edges

    const reach = Math.ceil(ROAD_MAX_LENGTH / POI_CELL_TILES)
    const witnesses: Poi[] = []
    for (let dy = -reach - 1; dy <= reach + 1; dy++) {
      for (let dx = -reach - 1; dx <= reach + 1; dx++) {
        const other = this.poiInCell(cx + dx, cy + dy)
        if (other && other !== poi) witnesses.push(other)
      }
    }
    for (const other of witnesses) {
      if (!this._owns(poi, other)) continue
      const length = distance(poi, other)
      if (length > ROAD_MAX_LENGTH) continue
      const blocked = witnesses.some(
        (third) =>
          third !== other &&
          Math.max(distance(poi, third), distance(other, third)) < length,
      )
      if (!blocked) edges.push(this._road(poi, other))
    }
    edges.push(...this.streetsOf(poi).map((points) => edge(poi, poi, points)))
    return edges
  }

  private _owns(a: Poi, b: Poi): boolean {
    return a.cy < b.cy || (a.cy === b.cy && a.cx < b.cx)
  }

  private _createPoi(cx: number, cy: number): Poi | null {
    const roll = (salt: number) => hash2d(this.seed, cx, cy, salt)
    if (cx === 0 && cy === 0) {
      return {
        cx,
        cy,
        kind: "town",
        name: this._name(cx, cy),
        x: 0,
        y: 0,
        radius: poiKinds.town.radius,
      }
    }
    if (roll(Salt.Exists) > POI_CHANCE) return null
    const margin = POI_CELL_TILES * 0.18
    const span = POI_CELL_TILES - margin * 2
    const x = Math.round(cx * POI_CELL_TILES + margin + roll(Salt.X) * span)
    const y = Math.round(cy * POI_CELL_TILES + margin + roll(Salt.Y) * span)
    if (this._isWet(x, y)) return null
    let pick = roll(Salt.Kind)
    let kind: PoiKind = "town"
    for (const candidate of KINDS) {
      pick -= poiKinds[candidate].weight
      if (pick <= 0) {
        kind = candidate
        break
      }
    }
    return {
      cx,
      cy,
      kind,
      name: this._name(cx, cy),
      x,
      y,
      radius: poiKinds[kind].radius,
    }
  }

  private _name(cx: number, cy: number): string {
    const first =
      SYLLABLES[
        Math.floor(hash2d(this.seed, cx, cy, Salt.Name) * SYLLABLES.length)
      ] ?? "ash"
    const last =
      ENDINGS[
        Math.floor(hash2d(this.seed, cx, cy, Salt.Name + 1) * ENDINGS.length)
      ] ?? "ton"
    return `${first.charAt(0).toUpperCase()}${first.slice(1)}${last}`
  }

  /**
   * A road from `a` to `b`, bent by two seeded arcs that vanish at its
   * ends, so it leaves and reaches each place straight.
   */
  private _road(from: Poi, to: Poi): RoadEdge {
    const a = this._entrance(from, to)
    const b = this._entrance(to, from)
    const length = Math.max(1, distance(a, b))
    const nx = -(b.y - a.y) / length
    const ny = (b.x - a.x) / length
    const roll = (salt: number) =>
      hash2d(this.seed, from.cx * 977 + to.cx, from.cy * 977 + to.cy, salt) *
        2 -
      1
    const bend = Math.min(length * 0.16, 18)
    const first = roll(Salt.Bend) * bend
    const second = roll(Salt.Bend + 1) * bend * 0.45
    const steps = Math.max(2, Math.ceil(length / 3))
    const points: { x: number; y: number }[] = []
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const offset =
        first * Math.sin(Math.PI * t) + second * Math.sin(2 * Math.PI * t)
      points.push({
        x: a.x + (b.x - a.x) * t + nx * offset,
        y: a.y + (b.y - a.y) * t + ny * offset,
      })
    }
    return edge(from, to, points)
  }

  /**
   * Where a road towards `other` leaves `poi`: the end of one of its main
   * streets closest to `other`, so roads come in as the streets go on.
   */
  private _entrance(poi: Poi, other: Poi): { x: number; y: number } {
    let best = { x: poi.x, y: poi.y }
    let bestDistance = Number.POSITIVE_INFINITY
    for (const street of this.streetsOf(poi).slice(0, 2)) {
      for (const end of [street[0], street[street.length - 1]]) {
        if (!end) continue
        const gap = distance(end, other)
        if (gap < bestDistance) {
          best = end
          bestDistance = gap
        }
      }
    }
    return best
  }

  /**
   * The straight streets of a place: in a town, a main street and a cross
   * street through the square, plus back streets; elsewhere a single lane
   * (parking, farmyard) across the place.
   */
  public streetsOf(poi: Poi): { x: number; y: number }[][] {
    const reach = poi.radius
    const { x, y } = poi
    const roll = hash2d(this.seed, poi.cx, poi.cy, Salt.Street)
    if (poi.kind !== "town") {
      return roll < 0.5
        ? [
            [
              { x: x - reach, y },
              { x: x + reach, y },
            ],
          ]
        : [
            [
              { x, y: y - reach },
              { x, y: y + reach },
            ],
          ]
    }
    const streets: { x: number; y: number }[][] = [
      [
        { x: x - reach, y },
        { x: x + reach, y },
      ],
      [
        { x, y: y - reach },
        { x, y: y + reach },
      ],
    ]
    const back = Math.round(reach * 0.6)
    if (roll < 0.75) {
      streets.push([
        { x: x - Math.round(reach * 0.7), y: y + back },
        { x: x + Math.round(reach * 0.7), y: y + back },
      ])
    }
    if (roll > 0.25) {
      streets.push([
        { x: x + back, y: y - Math.round(reach * 0.7) },
        { x: x + back, y: y + Math.round(reach * 0.7) },
      ])
    }
    return streets
  }

  private _raster(rx: number, ry: number): Uint8Array {
    const key = `${rx},${ry}`
    const cached = this._rasters.get(key)
    if (cached) return cached
    const size = ROAD_RASTER_TILES
    const raster = new Uint8Array(size * size)
    this._rasters.set(key, raster)

    const x0 = rx * size
    const y0 = ry * size
    const margin = ROAD_HALF_WIDTH + 2
    const reach = Math.ceil(ROAD_MAX_LENGTH / POI_CELL_TILES) + 1
    const pcx = Math.floor((x0 + size / 2) / POI_CELL_TILES)
    const pcy = Math.floor((y0 + size / 2) / POI_CELL_TILES)
    const radius = ROAD_HALF_WIDTH + 0.5

    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        for (const road of this.edgesOfCell(pcx + dx, pcy + dy)) {
          if (
            road.maxX < x0 - margin ||
            road.minX > x0 + size + margin ||
            road.maxY < y0 - margin ||
            road.minY > y0 + size + margin
          ) {
            continue
          }
          stamp(raster, x0, y0, road.points, radius)
        }
      }
    }
    return raster
  }
}

function edge(
  from: Poi,
  to: Poi,
  points: { x: number; y: number }[],
): RoadEdge {
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  return {
    from,
    to,
    points,
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  }
}

/**
 * Paints a road into a raster: every tile within `radius` of the line, and
 * dashed middle lines along it (not where roads cross).
 */
function stamp(
  raster: Uint8Array,
  x0: number,
  y0: number,
  points: { x: number; y: number }[],
  radius: number,
): void {
  const size = ROAD_RASTER_TILES
  const reach = Math.ceil(radius)
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    if (!a || !b) continue
    const length = distance(a, b)
    const steps = Math.max(1, Math.ceil(length * 2))
    const horizontal = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y)
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      const px = a.x + (b.x - a.x) * t
      const py = a.y + (b.y - a.y) * t
      const cx = Math.round(px)
      const cy = Math.round(py)
      for (let ty = cy - reach; ty <= cy + reach; ty++) {
        const ly = ty - y0
        if (ly < 0 || ly >= size) continue
        for (let tx = cx - reach; tx <= cx + reach; tx++) {
          const lx = tx - x0
          if (lx < 0 || lx >= size) continue
          if (Math.hypot(tx - px, ty - py) > radius) continue
          const index = ly * size + lx
          const line =
            tx === cx && ty === cy
              ? horizontal
                ? tx % 2 === 0
                  ? RoadTile.LineHorizontal
                  : RoadTile.Road
                : ty % 2 === 0
                  ? RoadTile.LineVertical
                  : RoadTile.Road
              : RoadTile.Road
          const current = raster[index] ?? RoadTile.None
          if (current === RoadTile.None) raster[index] = line
          else if (line !== RoadTile.Road && current !== line) {
            raster[index] = current === RoadTile.Road ? line : RoadTile.Road
          }
        }
      }
    }
  }
}
