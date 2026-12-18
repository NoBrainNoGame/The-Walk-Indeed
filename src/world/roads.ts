import {
  CUL_DE_SAC_RADIUS,
  MINOR_POI_CELL_TILES,
  MINOR_POI_CHANCE,
  MINOR_POI_ROAD_REACH,
  POI_CELL_TILES,
  POI_CHANCE,
  ROAD_HALF_WIDTH,
  ROAD_MAX_LENGTH,
  ROAD_RASTER_TILES,
} from "../utils/constants.ts"
import { hash2d } from "../utils/random.ts"

type PoiKindInfo = {
  label: string
  /**
   * Major places sit kilometres apart and are linked by the road network;
   * minor ones line those roads.
   */
  major: boolean
  radius: number
  density: number
  weight: number
  buildings: number
  minSize: number
  sizeRange: number
  parking: boolean
}

/**
 * Places that mattered before the outbreak; roads were built to link them.
 */
export const poiKinds = {
  metropolis: {
    label: "Dead city",
    major: true,
    radius: 240,
    density: 0.92,
    weight: 0.04,
    buildings: 900,
    minSize: 9,
    sizeRange: 8,
    parking: true,
  },
  town: {
    label: "Ghost town",
    major: true,
    radius: 38,
    density: 0.85,
    weight: 0.84,
    buildings: 28,
    minSize: 8,
    sizeRange: 5,
    parking: true,
  },
  militaryBase: {
    label: "Military outpost",
    major: true,
    radius: 16,
    density: 0.9,
    weight: 0.12,
    buildings: 5,
    minSize: 8,
    sizeRange: 4,
    parking: true,
  },
  farm: {
    label: "Farm",
    major: false,
    radius: 13,
    density: 0.9,
    weight: 0.32,
    buildings: 3,
    minSize: 8,
    sizeRange: 6,
    parking: false,
  },
  gasStation: {
    label: "Gas station",
    major: false,
    radius: 10,
    density: 1,
    weight: 0.22,
    buildings: 1,
    minSize: 8,
    sizeRange: 2,
    parking: true,
  },
  motel: {
    label: "Motel",
    major: false,
    radius: 12,
    density: 1,
    weight: 0.12,
    buildings: 2,
    minSize: 9,
    sizeRange: 5,
    parking: true,
  },
  hospital: {
    label: "Hospital",
    major: false,
    radius: 13,
    density: 1,
    weight: 0.1,
    buildings: 2,
    minSize: 12,
    sizeRange: 5,
    parking: true,
  },
  policeStation: {
    label: "Police station",
    major: false,
    radius: 11,
    density: 1,
    weight: 0.1,
    buildings: 1,
    minSize: 10,
    sizeRange: 4,
    parking: true,
  },
  school: {
    label: "School",
    major: false,
    radius: 12,
    density: 1,
    weight: 0.14,
    buildings: 2,
    minSize: 11,
    sizeRange: 4,
    parking: true,
  },
} as const satisfies Record<string, PoiKindInfo>

export type PoiKind = keyof typeof poiKinds

export type Point = { x: number; y: number }

export type Poi = {
  /**
   * Cell of its grid (major or minor) it belongs to.
   */
  cx: number
  cy: number
  kind: PoiKind
  name: string
  x: number
  y: number
  radius: number
}

export type ShapeKind = "road" | "street" | "lane" | "parking"

/**
 * Something paved: a polyline of `points` (in tiles, a point being a tile
 * centre) `halfWidth` tiles on each side, maybe with a cul-de-sac (a
 * turning circle) at its first or last point; or a parking lot (`rect`).
 */
export type RoadShape = {
  kind: ShapeKind
  points: Point[]
  halfWidth: number
  culStart: boolean
  culEnd: boolean
  rect: { x: number; y: number; width: number; height: number } | null
  /**
   * Parking stalls follow each other along x (cars point north or south),
   * or along y.
   */
  stallsAlongX: boolean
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
  /**
   * Covered by two paved shapes: a crossroads (no middle line there).
   */
  Junction: 2,
  Parking: 3,
} as const

const Salt = {
  Exists: 101,
  X: 102,
  Y: 103,
  Kind: 104,
  Name: 105,
  Bend: 106,
  Street: 107,
  Minor: 120,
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
const METROPOLISES = [
  "Paris",
  "Los Angeles",
  "New York",
  "London",
  "Tokyo",
  "Chicago",
  "Berlin",
  "Rome",
  "Madrid",
  "Mexico City",
  "Sao Paulo",
  "Cairo",
] as const
const KINDS = Object.keys(poiKinds) as PoiKind[]
const MAJOR_KINDS = KINDS.filter((kind) => poiKinds[kind].major)
const MINOR_KINDS = KINDS.filter((kind) => !poiKinds[kind].major)
const METROPOLIS_BLOCK = 22
const MAJOR_REACH = Math.ceil(ROAD_MAX_LENGTH / POI_CELL_TILES) + 1

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function pickKind(kinds: readonly PoiKind[], roll: number): PoiKind {
  const total = kinds.reduce((sum, kind) => sum + poiKinds[kind].weight, 0)
  let pick = roll * total
  for (const kind of kinds) {
    pick -= poiKinds[kind].weight
    if (pick <= 0) return kind
  }
  return kinds[kinds.length - 1] ?? "town"
}

/**
 * The road network of a seed. Major places (ghost towns, rare dead
 * cities, military outposts) sit kilometres apart on a jittered grid, a
 * ghost town at the origin; they are linked like metro stations by the
 * relative neighbourhood graph: two places get a road when no third one
 * is closer to both of them. That graph contains the minimum spanning
 * tree (everything is reachable) plus a few loops, without the long
 * redundant links of a full triangulation. Roads meander between the
 * street ends of their places. Minor places (farms, gas stations, motels,
 * schools...) line those roads, reached by a straight lane. Towns have
 * streets, cul-de-sacs and a parking lot; dead cities a grid of blocks.
 * Everything is computed on demand, per area, from the seed only.
 */
export class RoadNetwork {
  private readonly _majors = new Map<string, Poi | null>()
  private readonly _minors = new Map<string, Poi | null>()
  private readonly _links = new Map<Poi, Poi[]>()
  private readonly _streets = new Map<Poi, RoadShape[]>()
  private readonly _cells = new Map<string, RoadShape[]>()
  private readonly _rasters = new Map<string, Uint8Array>()
  private readonly _lanes = new Map<Poi, Point>()

  public constructor(
    public readonly seed: number,
    private readonly _isWet: (x: number, y: number) => boolean = () => false,
  ) {}

  /**
   * The major place of a cell of the major grid, if any.
   */
  public poiInCell(cx: number, cy: number): Poi | null {
    const key = `${cx},${cy}`
    const cached = this._majors.get(key)
    if (cached !== undefined) return cached
    const poi = this._createMajor(cx, cy)
    this._majors.set(key, poi)
    return poi
  }

  /**
   * The minor place of a cell of the minor grid, if any.
   */
  public minorInCell(cx: number, cy: number): Poi | null {
    const key = `${cx},${cy}`
    const cached = this._minors.get(key)
    if (cached !== undefined) return cached
    const poi = this._createMinor(cx, cy)
    this._minors.set(key, poi)
    return poi
  }

  /**
   * Places whose area reaches within `range` of (x, y).
   */
  public poisNear(x: number, y: number, range = 0): Poi[] {
    const here = { x, y }
    const found = this._majorsNear(x, y).filter(
      (poi) => distance(poi, here) <= poi.radius + range,
    )
    const nx = Math.floor(x / MINOR_POI_CELL_TILES)
    const ny = Math.floor(y / MINOR_POI_CELL_TILES)
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const poi = this.minorInCell(nx + dx, ny + dy)
        if (poi && distance(poi, here) <= poi.radius + range) found.push(poi)
      }
    }
    return found
  }

  /**
   * The place the tile is in, if any.
   */
  public poiAt(x: number, y: number): Poi | null {
    return this.poisNear(x, y)[0] ?? null
  }

  public roadAt(tx: number, ty: number): number {
    const size = ROAD_RASTER_TILES
    const rx = Math.floor(tx / size)
    const ry = Math.floor(ty / size)
    const raster = this._raster(rx, ry)
    return raster[(ty - ry * size) * size + tx - rx * size] ?? RoadTile.None
  }

  public isRoad(tx: number, ty: number): boolean {
    return this.roadAt(tx, ty) !== RoadTile.None
  }

  /**
   * Major places linked to a major place (relative neighbourhood graph).
   */
  public linksOf(poi: Poi): Poi[] {
    const cached = this._links.get(poi)
    if (cached) return cached
    const links: Poi[] = []
    this._links.set(poi, links)
    if (!poiKinds[poi.kind].major) return links
    const others: Poi[] = []
    for (let dy = -MAJOR_REACH; dy <= MAJOR_REACH; dy++) {
      for (let dx = -MAJOR_REACH; dx <= MAJOR_REACH; dx++) {
        const other = this.poiInCell(poi.cx + dx, poi.cy + dy)
        if (other && other !== poi) others.push(other)
      }
    }
    for (const other of others) {
      const length = distance(poi, other)
      if (length > ROAD_MAX_LENGTH) continue
      const blocked = others.some(
        (third) =>
          third !== other &&
          Math.max(distance(poi, third), distance(other, third)) < length,
      )
      if (!blocked) links.push(other)
    }
    return links
  }

  /**
   * Roads owned by a cell of the major grid (each road by one of its
   * ends), and the streets of its place.
   */
  public shapesOfCell(cx: number, cy: number): RoadShape[] {
    const key = `${cx},${cy}`
    const cached = this._cells.get(key)
    if (cached) return cached
    const shapes: RoadShape[] = []
    this._cells.set(key, shapes)
    const poi = this.poiInCell(cx, cy)
    if (!poi) return shapes
    for (const other of this.linksOf(poi)) {
      if (owns(poi, other)) shapes.push(this._road(poi, other))
    }
    shapes.push(...this.streetsOf(poi))
    return shapes
  }

  /**
   * Everything paved touching the rectangle (tiles).
   */
  public shapesIn(x0: number, y0: number, x1: number, y1: number): RoadShape[] {
    const shapes: RoadShape[] = []
    const margin = CUL_DE_SAC_RADIUS + 2
    const keep = (shape: RoadShape) => {
      if (
        shape.maxX >= x0 - margin &&
        shape.minX <= x1 + margin &&
        shape.maxY >= y0 - margin &&
        shape.minY <= y1 + margin
      ) {
        shapes.push(shape)
      }
    }
    const mx = Math.floor((x0 + x1) / 2 / POI_CELL_TILES)
    const my = Math.floor((y0 + y1) / 2 / POI_CELL_TILES)
    for (let dy = -MAJOR_REACH; dy <= MAJOR_REACH; dy++) {
      for (let dx = -MAJOR_REACH; dx <= MAJOR_REACH; dx++) {
        for (const shape of this.shapesOfCell(mx + dx, my + dy)) keep(shape)
      }
    }
    const span = MINOR_POI_ROAD_REACH + 60
    const nx0 = Math.floor((x0 - span) / MINOR_POI_CELL_TILES)
    const nx1 = Math.floor((x1 + span) / MINOR_POI_CELL_TILES)
    const ny0 = Math.floor((y0 - span) / MINOR_POI_CELL_TILES)
    const ny1 = Math.floor((y1 + span) / MINOR_POI_CELL_TILES)
    for (let ny = ny0; ny <= ny1; ny++) {
      for (let nx = nx0; nx <= nx1; nx++) {
        const poi = this.minorInCell(nx, ny)
        if (poi) for (const shape of this.streetsOf(poi)) keep(shape)
      }
    }
    return shapes
  }

  /**
   * The direction (degrees) of the paved shape nearest to a tile, to park
   * a car along it.
   */
  public headingAt(tx: number, ty: number): number {
    let best = 0
    let bestDistance = Number.POSITIVE_INFINITY
    for (const shape of this.shapesIn(tx, ty, tx, ty)) {
      const rect = shape.rect
      if (rect) {
        const inside =
          tx >= rect.x &&
          tx < rect.x + rect.width &&
          ty >= rect.y &&
          ty < rect.y + rect.height
        if (inside) return shape.stallsAlongX ? 90 : 0
        continue
      }
      for (let i = 0; i < shape.points.length - 1; i++) {
        const a = shape.points[i]
        const b = shape.points[i + 1]
        if (!a || !b) continue
        const gap = segmentDistance({ x: tx, y: ty }, a, b)
        if (gap < bestDistance) {
          bestDistance = gap
          best = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
        }
      }
    }
    return ((best % 360) + 360) % 360
  }

  /**
   * The straight streets, lanes and parking lots of a place: in a town a
   * main street and a cross street through the square (their ends no road
   * comes in by turn into cul-de-sacs), a back street or two, short side
   * streets ending in cul-de-sacs and a parking lot; in a dead city a grid
   * of blocks and parking lots; elsewhere a lane square to the road it
   * lines, ending in a turning circle, with a parking lot.
   */
  public streetsOf(poi: Poi): RoadShape[] {
    const cached = this._streets.get(poi)
    if (cached) return cached
    const shapes: RoadShape[] = []
    this._streets.set(poi, shapes)
    const info = poiKinds[poi.kind]
    const roll = (salt: number) =>
      hash2d(this.seed, poi.cx * 31 + salt, poi.cy * 31, Salt.Street)
    const { x, y, radius } = poi

    if (!info.major) {
      const lane = this._lanes.get(poi)
      if (!lane) return shapes
      const end = {
        x: x + Math.sign(x - lane.x) * radius,
        y: y + Math.sign(y - lane.y) * radius,
      }
      shapes.push(street("lane", [lane, end], false, true))
      if (info.parking) shapes.push(laneParking(poi, lane, roll(1)))
      return shapes
    }

    if (poi.kind === "metropolis") {
      const blocks = Math.floor(radius / METROPOLIS_BLOCK)
      for (let k = -blocks; k <= blocks; k++) {
        const offset = k * METROPOLIS_BLOCK
        const half = Math.floor(Math.sqrt(radius * radius - offset * offset))
        shapes.push(
          street("street", [
            { x: x - half, y: y + offset },
            { x: x + half, y: y + offset },
          ]),
          street("street", [
            { x: x + offset, y: y - half },
            { x: x + offset, y: y + half },
          ]),
        )
      }
      for (let i = 0; i < 8; i++) {
        const bx = Math.floor((roll(10 + i) - 0.5) * blocks * 1.4)
        const by = Math.floor((roll(20 + i) - 0.5) * blocks * 1.4)
        shapes.push(
          parkingLot(
            x + bx * METROPOLIS_BLOCK + 3,
            y + by * METROPOLIS_BLOCK + 3,
            METROPOLIS_BLOCK - 5,
            METROPOLIS_BLOCK - 5,
            roll(30 + i) < 0.5,
          ),
        )
      }
      return shapes
    }

    const used = new Set<string>()
    for (const other of this.linksOf(poi)) {
      const end = this._entrance(poi, other)
      used.add(`${end.x},${end.y}`)
    }
    const closed = (point: Point) => !used.has(`${point.x},${point.y}`)
    for (const [start, end] of mainEnds(poi)) {
      shapes.push(street("street", [start, end], closed(start), closed(end)))
    }
    if (poi.kind === "militaryBase") {
      shapes.push(parkingLot(x + 3, y + 3, 10, 8, true))
      return shapes
    }

    const back = Math.round(radius * 0.55)
    const side = roll(2) < 0.5 ? 1 : -1
    const arm = Math.round(radius * 0.7)
    shapes.push(
      street(
        "street",
        [
          { x: x - arm, y: y + back * side },
          { x: x + arm, y: y + back * side },
        ],
        true,
        true,
      ),
    )
    if (roll(3) > 0.35) {
      shapes.push(
        street(
          "street",
          [
            { x: x - back * side, y: y - arm },
            { x: x - back * side, y: y + arm },
          ],
          true,
          true,
        ),
      )
    }
    const sides = 2 + Math.floor(roll(4) * 3)
    for (let i = 0; i < sides; i++) {
      const along = Math.round((roll(40 + i) - 0.5) * radius * 1.4)
      if (Math.abs(along) < 9) continue
      const length = 10 + Math.floor(roll(50 + i) * 8)
      const up = roll(60 + i) < 0.5 ? -1 : 1
      const horizontal = roll(70 + i) < 0.5
      const start = horizontal ? { x: x + along, y } : { x, y: y + along }
      const end = horizontal
        ? { x: start.x, y: start.y + up * length }
        : { x: start.x + up * length, y: start.y }
      shapes.push(street("street", [start, end], false, true))
    }
    shapes.push(
      side > 0
        ? parkingLot(x + 3, y - 11, 12, 8, true)
        : parkingLot(x - 15, y + 3, 12, 8, true),
    )
    return shapes
  }

  private _majorsNear(x: number, y: number): Poi[] {
    const found: Poi[] = []
    const mx = Math.floor(x / POI_CELL_TILES)
    const my = Math.floor(y / POI_CELL_TILES)
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const poi = this.poiInCell(mx + dx, my + dy)
        if (poi) found.push(poi)
      }
    }
    return found
  }

  private _name(cx: number, cy: number, kind: PoiKind): string {
    const roll = (salt: number) => hash2d(this.seed, cx, cy, Salt.Name + salt)
    if (kind === "metropolis") {
      return METROPOLISES[Math.floor(roll(0) * METROPOLISES.length)] ?? "Paris"
    }
    const first = SYLLABLES[Math.floor(roll(0) * SYLLABLES.length)] ?? "ash"
    const last = ENDINGS[Math.floor(roll(1) * ENDINGS.length)] ?? "ton"
    return `${first.charAt(0).toUpperCase()}${first.slice(1)}${last}`
  }

  private _createMajor(cx: number, cy: number): Poi | null {
    const roll = (salt: number) => hash2d(this.seed, cx, cy, salt)
    if (cx === 0 && cy === 0) {
      return {
        cx,
        cy,
        kind: "town",
        name: this._name(cx, cy, "town"),
        x: 0,
        y: 0,
        radius: poiKinds.town.radius,
      }
    }
    if (roll(Salt.Exists) > POI_CHANCE) return null
    const margin = POI_CELL_TILES * 0.2
    const span = POI_CELL_TILES - margin * 2
    const x = Math.round(cx * POI_CELL_TILES + margin + roll(Salt.X) * span)
    const y = Math.round(cy * POI_CELL_TILES + margin + roll(Salt.Y) * span)
    if (this._isWet(x, y)) return null
    const kind = pickKind(MAJOR_KINDS, roll(Salt.Kind))
    return {
      cx,
      cy,
      kind,
      name: this._name(cx, cy, kind),
      x,
      y,
      radius: poiKinds[kind].radius,
    }
  }

  /**
   * A minor place next to the nearest road between major places, at the
   * end of a straight lane square to that road.
   */
  private _createMinor(cx: number, cy: number): Poi | null {
    const roll = (salt: number) => hash2d(this.seed, cx, cy, Salt.Minor + salt)
    if (roll(0) > MINOR_POI_CHANCE) return null
    const center = {
      x: (cx + 0.2 + roll(1) * 0.6) * MINOR_POI_CELL_TILES,
      y: (cy + 0.2 + roll(2) * 0.6) * MINOR_POI_CELL_TILES,
    }
    const reach = MINOR_POI_ROAD_REACH
    let nearest: { point: Point; next: Point } | null = null
    let gap = reach
    const mx = Math.floor(center.x / POI_CELL_TILES)
    const my = Math.floor(center.y / POI_CELL_TILES)
    for (let dy = -MAJOR_REACH; dy <= MAJOR_REACH; dy++) {
      for (let dx = -MAJOR_REACH; dx <= MAJOR_REACH; dx++) {
        for (const shape of this.shapesOfCell(mx + dx, my + dy)) {
          if (
            shape.kind !== "road" ||
            shape.maxX < center.x - reach ||
            shape.minX > center.x + reach ||
            shape.maxY < center.y - reach ||
            shape.minY > center.y + reach
          ) {
            continue
          }
          const points = shape.points
          for (let i = 20; i < points.length - 21; i++) {
            const point = points[i]
            const next = points[i + 1]
            if (!point || !next) continue
            const d = distance(point, center)
            if (d < gap) {
              gap = d
              nearest = { point, next }
            }
          }
        }
      }
    }
    if (!nearest) return null
    const kind = pickKind(MINOR_KINDS, roll(3))
    const info = poiKinds[kind]
    const { point, next } = nearest
    const sideways =
      Math.abs(next.x - point.x) > Math.abs(next.y - point.y)
        ? { x: 0, y: center.y >= point.y ? 1 : -1 }
        : { x: center.x >= point.x ? 1 : -1, y: 0 }
    const length = info.radius + 8 + Math.floor(roll(4) * 10)
    const lane = { x: Math.round(point.x), y: Math.round(point.y) }
    const x = lane.x + sideways.x * length
    const y = lane.y + sideways.y * length
    if (this._isWet(x, y)) return null
    for (const major of this._majorsNear(x, y)) {
      if (distance(major, { x, y }) < major.radius + 60) return null
    }
    const poi: Poi = {
      cx,
      cy,
      kind,
      name: this._name(cx + 7919, cy, kind),
      x,
      y,
      radius: info.radius,
    }
    this._lanes.set(poi, lane)
    return poi
  }

  /**
   * A road from `from` to `to`, meandering by a few seeded arcs that
   * vanish at its ends, so it leaves and reaches each place straight.
   */
  private _road(from: Poi, to: Poi): RoadShape {
    const a = this._entrance(from, to)
    const b = this._entrance(to, from)
    const length = Math.max(1, distance(a, b))
    const nx = -(b.y - a.y) / length
    const ny = (b.x - a.x) / length
    const roll = (salt: number) =>
      hash2d(this.seed, from.cx * 977 + to.cx, from.cy * 977 + to.cy, salt) *
        2 -
      1
    const amplitude = Math.min(length * 0.09, 420)
    const arcs = [1, 2, 3, 5, 8].map((harmonic, index) => ({
      harmonic,
      amplitude: (roll(Salt.Bend + index) * amplitude) / harmonic ** 1.25,
    }))
    const steps = Math.max(2, Math.ceil(length / 3))
    const points: Point[] = []
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      let offset = 0
      for (const arc of arcs) {
        offset += arc.amplitude * Math.sin(Math.PI * arc.harmonic * t)
      }
      points.push({
        x: a.x + (b.x - a.x) * t + nx * offset,
        y: a.y + (b.y - a.y) * t + ny * offset,
      })
    }
    return shape("road", points, ROAD_HALF_WIDTH, false, false, null, false)
  }

  /**
   * Where a road towards `other` leaves `poi`: the end of one of its main
   * streets closest to `other`, so roads come in as the streets go on.
   */
  private _entrance(poi: Poi, other: Poi): Point {
    let best: Point = { x: poi.x, y: poi.y }
    let bestDistance = Number.POSITIVE_INFINITY
    for (const ends of mainEnds(poi)) {
      for (const end of ends) {
        const gap = distance(end, other)
        if (gap < bestDistance) {
          best = end
          bestDistance = gap
        }
      }
    }
    return best
  }

  private _raster(rx: number, ry: number): Uint8Array {
    const key = `${rx},${ry}`
    const cached = this._rasters.get(key)
    if (cached) return cached
    const size = ROAD_RASTER_TILES
    const raster = new Uint8Array(size * size)
    const owners = new Int16Array(size * size).fill(-1)
    this._rasters.set(key, raster)
    const x0 = rx * size
    const y0 = ry * size
    const shapes = this.shapesIn(x0, y0, x0 + size, y0 + size)
    shapes.forEach((shape, index) => {
      stamp(raster, owners, index, x0, y0, shape)
    })
    return raster
  }
}

function owns(a: Poi, b: Poi): boolean {
  return a.cy < b.cy || (a.cy === b.cy && a.cx < b.cx)
}

/**
 * Ends of the main street and of the cross street of a major place.
 */
function mainEnds(poi: Poi): [Point, Point][] {
  const { x, y } = poi
  const reach =
    poi.kind === "metropolis"
      ? Math.floor(poi.radius / METROPOLIS_BLOCK) * METROPOLIS_BLOCK
      : poi.radius
  return [
    [
      { x: x - reach, y },
      { x: x + reach, y },
    ],
    [
      { x, y: y - reach },
      { x, y: y + reach },
    ],
  ]
}

function shape(
  kind: ShapeKind,
  points: Point[],
  halfWidth: number,
  culStart: boolean,
  culEnd: boolean,
  rect: RoadShape["rect"],
  stallsAlongX: boolean,
): RoadShape {
  const xs = rect ? [rect.x, rect.x + rect.width] : points.map((p) => p.x)
  const ys = rect ? [rect.y, rect.y + rect.height] : points.map((p) => p.y)
  const pad = culStart || culEnd ? CUL_DE_SAC_RADIUS : halfWidth
  return {
    kind,
    points,
    halfWidth,
    culStart,
    culEnd,
    rect,
    stallsAlongX,
    minX: Math.min(...xs) - pad,
    minY: Math.min(...ys) - pad,
    maxX: Math.max(...xs) + pad,
    maxY: Math.max(...ys) + pad,
  }
}

function street(
  kind: ShapeKind,
  points: Point[],
  culStart = false,
  culEnd = false,
): RoadShape {
  const halfWidth = kind === "lane" ? ROAD_HALF_WIDTH - 0.5 : ROAD_HALF_WIDTH
  return shape(kind, points, halfWidth, culStart, culEnd, null, false)
}

function parkingLot(
  x: number,
  y: number,
  width: number,
  height: number,
  stallsAlongX: boolean,
): RoadShape {
  return shape(
    "parking",
    [],
    0,
    false,
    false,
    { x: Math.round(x), y: Math.round(y), width, height },
    stallsAlongX,
  )
}

function laneParking(poi: Poi, lane: Point, roll: number): RoadShape {
  const side = roll < 0.5 ? 1 : -1
  if (lane.y === poi.y) {
    return parkingLot(poi.x - 6, side > 0 ? poi.y + 2 : poi.y - 9, 12, 8, true)
  }
  return parkingLot(side > 0 ? poi.x + 2 : poi.x - 9, poi.y - 6, 8, 12, false)
}

export function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = dx * dx + dy * dy
  const t =
    length === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length))
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t))
}

/**
 * Paints a shape into a raster of road tiles (tiles whose centre it
 * covers), marking crossroads where another shape is already there.
 */
function stamp(
  raster: Uint8Array,
  owners: Int16Array,
  index: number,
  x0: number,
  y0: number,
  shape: RoadShape,
): void {
  const size = ROAD_RASTER_TILES
  const mark = (tx: number, ty: number, value: number) => {
    const lx = tx - x0
    const ly = ty - y0
    if (lx < 0 || ly < 0 || lx >= size || ly >= size) return
    const at = ly * size + lx
    const owner = owners[at] ?? -1
    if (owner === -1) {
      owners[at] = index
      raster[at] = value
    } else if (owner !== index) {
      const current = raster[at]
      raster[at] =
        current === RoadTile.Parking || value === RoadTile.Parking
          ? RoadTile.Road
          : RoadTile.Junction
    }
  }

  const rect = shape.rect
  if (rect) {
    for (let ty = rect.y; ty < rect.y + rect.height; ty++) {
      for (let tx = rect.x; tx < rect.x + rect.width; tx++) {
        mark(tx, ty, RoadTile.Parking)
      }
    }
    return
  }
  if (
    shape.maxX < x0 ||
    shape.minX > x0 + size ||
    shape.maxY < y0 ||
    shape.minY > y0 + size
  ) {
    return
  }
  const radius = shape.halfWidth + 0.5
  const reach = Math.ceil(radius)
  const points = shape.points
  const covered = new Set<number>()
  const cover = (tx: number, ty: number) => {
    const key = (ty - y0) * size + (tx - x0)
    if (covered.has(key)) return
    covered.add(key)
    mark(tx, ty, RoadTile.Road)
  }
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    if (!a || !b) continue
    if (
      Math.max(a.x, b.x) < x0 - reach ||
      Math.min(a.x, b.x) > x0 + size + reach ||
      Math.max(a.y, b.y) < y0 - reach ||
      Math.min(a.y, b.y) > y0 + size + reach
    ) {
      continue
    }
    const tx0 = Math.max(x0, Math.floor(Math.min(a.x, b.x) - reach))
    const tx1 = Math.min(x0 + size - 1, Math.ceil(Math.max(a.x, b.x) + reach))
    const ty0 = Math.max(y0, Math.floor(Math.min(a.y, b.y) - reach))
    const ty1 = Math.min(y0 + size - 1, Math.ceil(Math.max(a.y, b.y) + reach))
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (segmentDistance({ x: tx, y: ty }, a, b) <= radius) cover(tx, ty)
      }
    }
  }
  const circles = [
    shape.culStart ? points[0] : undefined,
    shape.culEnd ? points[points.length - 1] : undefined,
  ]
  for (const center of circles) {
    if (!center) continue
    const r = CUL_DE_SAC_RADIUS
    for (
      let ty = Math.floor(center.y - r);
      ty <= Math.ceil(center.y + r);
      ty++
    ) {
      for (
        let tx = Math.floor(center.x - r);
        tx <= Math.ceil(center.x + r);
        tx++
      ) {
        if (Math.hypot(tx - center.x, ty - center.y) <= r) cover(tx, ty)
      }
    }
  }
}

/**
 * Centres and headings of the stalls of a parking lot (tiles, degrees).
 */
export function parkingStalls(
  shape: RoadShape,
): { x: number; y: number; heading: number }[] {
  const rect = shape.rect
  if (!rect) return []
  const stalls: { x: number; y: number; heading: number }[] = []
  if (shape.stallsAlongX) {
    for (let x = rect.x + 0.75; x + 0.75 <= rect.x + rect.width; x += 1.5) {
      stalls.push({ x, y: rect.y + 1.4, heading: 270 })
      stalls.push({ x, y: rect.y + rect.height - 1.4, heading: 90 })
    }
  } else {
    for (let y = rect.y + 0.75; y + 0.75 <= rect.y + rect.height; y += 1.5) {
      stalls.push({ x: rect.x + 1.4, y, heading: 180 })
      stalls.push({ x: rect.x + rect.width - 1.4, y, heading: 0 })
    }
  }
  return stalls
}
