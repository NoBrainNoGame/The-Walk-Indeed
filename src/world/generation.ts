import {
  CHUNK_TILES,
  CONTAINER_CHANCE,
  DIRT_LEVEL,
  FOREST_LEVEL,
  LEVEL_OFFSET_TILES,
  ROAD_HALF_WIDTH,
  ROAD_SPACING,
  ROCK_CHANCE,
  SHORE_LEVEL,
  TREE_CHANCE,
  TREE_CHANCE_IN_FOREST,
  UPPER_FLOOR_CHANCE,
  UPPER_FLOOR_MIN_AREA,
  UPPER_WINDOW_SPACING,
  WATER_LEVEL,
  WINDOW_SPACING,
} from "../utils/constants.ts"
import { hash2d } from "../utils/random.ts"
import { tileLevel } from "./levels.ts"
import type { ContainerKind } from "./loot.ts"
import { fractalNoise } from "./noise.ts"
import { type Poi, type PoiKind, poiKinds, RoadNetwork } from "./roads.ts"

export const Ground = {
  Grass: 0,
  Forest: 1,
  Dirt: 2,
  Sand: 3,
  Water: 4,
  Road: 5,
  Floor: 6,
  Wall: 7,
  /**
   * Solid, but someone standing next to it sees through.
   */
  Window: 8,
  /**
   * Walking onto it leads to the other floor.
   */
  Stairs: 9,
  /**
   * Around upper floors: empty air above the ground.
   */
  Void: 10,
  /**
   * A smashed window: an opening that can be climbed through, slowly, by
   * those who still stand well on their legs.
   */
  BrokenWindow: 11,
} as const

export type Ground = (typeof Ground)[keyof typeof Ground]

export const Prop = {
  None: 0,
  Tree: 1,
  Pine: 2,
  Rock: 3,
  Cabinet: 4,
  Fridge: 5,
  Crate: 6,
} as const

export type Prop = (typeof Prop)[keyof typeof Prop]

export type ContainerProp =
  | typeof Prop.Cabinet
  | typeof Prop.Fridge
  | typeof Prop.Crate

export const containerKinds: Record<ContainerProp, ContainerKind> = {
  [Prop.Cabinet]: "cabinet",
  [Prop.Fridge]: "fridge",
  [Prop.Crate]: "crate",
}

export function isContainerProp(prop: number): prop is ContainerProp {
  return prop === Prop.Cabinet || prop === Prop.Fridge || prop === Prop.Crate
}

export type ChunkData = {
  cx: number
  cy: number
  ground: Uint8Array
  props: Uint8Array
  /**
   * Visual variant of the ground tile (grass flavour, lit window, ...);
   * for a road, the variant of the ground under it.
   */
  variants: Uint8Array
  /**
   * Ground under the roads (roads are drawn over it, smooth).
   */
  natural: Uint8Array
}

export type Building = {
  x: number
  y: number
  width: number
  height: number
  doorX: number
  doorY: number
  doorHorizontal: boolean
  /**
   * Ground of every tile, row by row, for each floor (ground floor first).
   */
  levels: Uint8Array[]
  /**
   * Stairs tile (ground floor coordinates) when there is an upper floor.
   */
  stairs: { x: number; y: number } | null
  /**
   * Searchable furniture in room corners, away from doors. Upper floor
   * containers are in upper floor coordinates.
   */
  containers: { x: number; y: number; prop: ContainerProp }[]
  /**
   * Kind of place it belongs to (shapes what its furniture holds).
   */
  place: PoiKind
}

type Room = { x0: number; y0: number; x1: number; y1: number }

/**
 * Share of fridges and cabinets (the rest are crates) in each kind of place.
 */
const FURNITURE: Record<PoiKind, readonly [number, number]> = {
  town: [0.3, 0.4],
  farm: [0.2, 0.2],
  gasStation: [0.5, 0.1],
  hospital: [0.05, 0.85],
  policeStation: [0.1, 0.6],
  school: [0.4, 0.5],
  militaryBase: [0.1, 0.3],
  metropolis: [0.35, 0.4],
  motel: [0.4, 0.5],
}

const Salt = {
  Elevation: 3,
  Moisture: 4,
  Town: 5,
  Lot: 6,
  Variant: 7,
  Prop: 8,
  PropKind: 9,
  Dirt: 10,
} as const

export function isSolidGround(ground: number): boolean {
  return (
    ground === Ground.Water ||
    ground === Ground.Wall ||
    ground === Ground.Window ||
    ground === Ground.Void
  )
}

function overlaps(a: Building, b: Building, gap: number): boolean {
  return (
    a.x < b.x + b.width + gap &&
    b.x < a.x + a.width + gap &&
    a.y < b.y + b.height + gap &&
    b.y < a.y + a.height + gap
  )
}

export function tileIndex(localX: number, localY: number): number {
  return localY * CHUNK_TILES + localX
}

/**
 * Deterministic world generator: the same seed always yields the same world.
 */
export class WorldGenerator {
  private readonly _buildings = new Map<string, Building[]>()
  private readonly _places = new Map<Poi, Building[]>()
  public readonly roads: RoadNetwork

  public constructor(public readonly seed: number) {
    this.roads = new RoadNetwork(
      seed,
      (x, y) => this._elevation(x, y) < SHORE_LEVEL,
    )
  }

  public generateChunk(cx: number, cy: number): ChunkData {
    const size = CHUNK_TILES * CHUNK_TILES
    const chunk: ChunkData = {
      cx,
      cy,
      ground: new Uint8Array(size),
      props: new Uint8Array(size),
      variants: new Uint8Array(size),
      natural: new Uint8Array(size),
    }

    for (let ly = 0; ly < CHUNK_TILES; ly++) {
      for (let lx = 0; lx < CHUNK_TILES; lx++) {
        const tx = cx * CHUNK_TILES + lx
        const ty = cy * CHUNK_TILES + ly
        const index = tileIndex(lx, ly)
        const ground = this.groundAt(tx, ty)

        const natural =
          ground === Ground.Road ? this._naturalGround(tx, ty) : ground
        chunk.ground[index] = ground
        chunk.natural[index] = natural
        chunk.variants[index] = this._variant(tx, ty, natural)
        chunk.props[index] = this._propAt(tx, ty, ground)
      }
    }

    return chunk
  }

  public groundAt(tx: number, ty: number): Ground {
    const level = tileLevel(tx)
    const building = this.buildingAt(tx, ty)
    const layout = building?.levels[level]
    if (building && layout) {
      const lx = tx - level * LEVEL_OFFSET_TILES - building.x
      return (layout[(ty - building.y) * building.width + lx] ??
        Ground.Wall) as Ground
    }
    if (level > 0) return Ground.Void

    if (this.isRoad(tx, ty)) return Ground.Road
    return this._naturalGround(tx, ty)
  }

  /**
   * The ground of a tile outside buildings, as if no road ran there.
   */
  private _naturalGround(tx: number, ty: number): Ground {
    const elevation = this._elevation(tx, ty)
    if (elevation < WATER_LEVEL) return Ground.Water
    if (elevation < SHORE_LEVEL) return Ground.Sand

    const moisture = this._moisture(tx, ty)
    if (moisture > FOREST_LEVEL) return Ground.Forest
    if (
      moisture < DIRT_LEVEL &&
      hash2d(this.seed, tx >> 2, ty >> 2, Salt.Dirt) < 0.7
    ) {
      return Ground.Dirt
    }

    return Ground.Grass
  }

  public isRoad(tx: number, ty: number): boolean {
    return this.roads.isRoad(tx, ty)
  }

  /**
   * The building covering this tile, on any floor.
   */
  public buildingAt(tx: number, ty: number): Building | null {
    tx -= tileLevel(tx) * LEVEL_OFFSET_TILES
    const bx = Math.floor(tx / ROAD_SPACING)
    const by = Math.floor(ty / ROAD_SPACING)

    for (let dy = -1; dy <= 0; dy++) {
      for (let dx = -1; dx <= 0; dx++) {
        for (const building of this.buildingsInBlock(bx + dx, by + dy)) {
          if (
            tx >= building.x &&
            tx < building.x + building.width &&
            ty >= building.y &&
            ty < building.y + building.height
          ) {
            return building
          }
        }
      }
    }

    return null
  }

  /**
   * Buildings whose top-left corner is in block (bx, by).
   */
  public buildingsInBlock(bx: number, by: number): Building[] {
    const key = `${bx},${by}`
    const cached = this._buildings.get(key)
    if (cached) return cached

    const buildings: Building[] = []
    for (const poi of this.roads.poisNear(
      (bx + 0.5) * ROAD_SPACING,
      (by + 0.5) * ROAD_SPACING,
      ROAD_SPACING * 2,
    )) {
      for (const building of this.buildingsOf(poi)) {
        if (
          Math.floor(building.x / ROAD_SPACING) === bx &&
          Math.floor(building.y / ROAD_SPACING) === by
        ) {
          buildings.push(building)
        }
      }
    }

    this._buildings.set(key, buildings)
    return buildings
  }

  /**
   * Buildings of a place, lined up along its streets on both sides with
   * their door on the street, never on a road, over water or against
   * another building.
   */
  public buildingsOf(poi: Poi): Building[] {
    const cached = this._places.get(poi)
    if (cached) return cached
    const buildings: Building[] = []
    this._places.set(poi, buildings)
    const kind = poiKinds[poi.kind]
    let index = 0
    const roll = (salt: number) =>
      hash2d(
        this.seed,
        poi.cx * 7919 + index,
        poi.cy * 7919,
        Salt.Lot * 16 + salt,
      )

    for (const street of this.roads.streetsOf(poi)) {
      if (street.rect) continue
      const a = street.points[0]
      const b = street.points[street.points.length - 1]
      if (!a || !b) continue
      const horizontal = a.y === b.y
      const start = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y)
      const end = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y)
      const line = horizontal ? a.y : a.x
      for (const near of [true, false]) {
        let cursor = Math.round(start) + 2
        while (cursor < end - 6 && buildings.length < kind.buildings) {
          index++
          const along = kind.minSize + Math.floor(roll(1) * kind.sizeRange)
          const depth = kind.minSize - 1 + Math.floor(roll(2) * kind.sizeRange)
          const gap = 1 + Math.floor(roll(3) * 3)
          const skip = roll(0) > kind.density
          const offset = ROAD_HALF_WIDTH + 2
          const across = near
            ? Math.round(line) + offset
            : Math.round(line) - offset - depth + 1
          const x = horizontal ? cursor : across
          const y = horizontal ? across : cursor
          const width = horizontal ? along : depth
          const height = horizontal ? depth : along
          cursor += along + gap
          if (skip) continue
          const side = horizontal ? (near ? 0 : 1) : near ? 2 : 3
          const building = this._building(
            x,
            y,
            width,
            height,
            side,
            roll,
            poi.kind,
          )
          if (
            !building ||
            buildings.some((other) => overlaps(other, building, 2))
          ) {
            continue
          }
          buildings.push(building)
        }
      }
    }
    if (buildings.length === 0 && !kind.major) {
      const fallback = this._anyBuilding(poi, roll)
      if (fallback) buildings.push(fallback)
    }
    return buildings
  }

  /**
   * A place by a road always has its building: the first spot around its
   * centre, spiralling out, where one fits (shrinking it if needed).
   */
  private _anyBuilding(
    poi: Poi,
    roll: (salt: number) => number,
  ): Building | null {
    const kind = poiKinds[poi.kind]
    for (let size = kind.minSize + 2; size >= 7; size--) {
      for (let ring = 0; ring <= poi.radius + 6; ring += 2) {
        for (let dy = -ring; dy <= ring; dy += 2) {
          for (let dx = -ring; dx <= ring; dx += 2) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue
            const x = Math.round(poi.x + dx - size / 2)
            const y = Math.round(poi.y + dy - size / 2)
            const side = dy >= 0 ? 0 : 1
            const building = this._building(
              x,
              y,
              size,
              size,
              side,
              roll,
              poi.kind,
            )
            if (building) return building
          }
        }
      }
    }
    return null
  }

  private _building(
    x: number,
    y: number,
    width: number,
    height: number,
    side: number,
    roll: (salt: number) => number,
    place: PoiKind,
  ): Building | null {
    for (let ty = y - 1; ty <= y + height; ty++) {
      for (let tx = x - 1; tx <= x + width; tx++) {
        if (this.isRoad(tx, ty)) return null
        if (this._elevation(tx, ty) < SHORE_LEVEL) return null
      }
    }

    const doorHorizontal = side < 2
    const along = doorHorizontal ? width : height
    const doorOffset = 1 + Math.floor(roll(6) * (along - 3))

    const doorX = doorHorizontal
      ? x + doorOffset
      : side === 2
        ? x
        : x + width - 1
    const doorY = doorHorizontal
      ? side === 0
        ? y
        : y + height - 1
      : y + doorOffset
    const door = [
      { x: doorX - x, y: doorY - y },
      doorHorizontal
        ? { x: doorX - x + 1, y: doorY - y }
        : { x: doorX - x, y: doorY - y + 1 },
    ]

    const ground = new BuildingLayout(width, height, roll, 0)
    for (const tile of door) ground.open(tile.x, tile.y)
    ground.partition()

    const upper =
      width * height >= UPPER_FLOOR_MIN_AREA && roll(7) < UPPER_FLOOR_CHANCE
    const stairs = upper ? ground.pickStairs() : null
    const levels = [ground]
    if (stairs) {
      const first = new BuildingLayout(width, height, roll, 1)
      first.partition(stairs)
      levels.push(first)
    }

    const containers: Building["containers"] = []
    let furniture = 0
    levels.forEach((layout, level) => {
      if (stairs) layout.set(stairs.x, stairs.y, Ground.Stairs)
      layout.addWindows(level === 0 ? WINDOW_SPACING : UPPER_WINDOW_SPACING)
      for (const spot of layout.furnitureSpots(stairs)) {
        const index = furniture++
        if (roll(40 + index) > CONTAINER_CHANCE) continue
        const kind = roll(80 + index)
        const [fridge, cabinet] = FURNITURE[place]
        containers.push({
          x: x + spot.x + level * LEVEL_OFFSET_TILES,
          y: y + spot.y,
          prop:
            kind < fridge
              ? Prop.Fridge
              : kind < fridge + cabinet
                ? Prop.Cabinet
                : Prop.Crate,
        })
      }
    })

    return {
      x,
      y,
      width,
      height,
      doorHorizontal,
      doorX,
      doorY,
      levels: levels.map((layout) => layout.tiles),
      stairs: stairs ? { x: x + stairs.x, y: y + stairs.y } : null,
      containers,
      place,
    }
  }

  private _elevation(tx: number, ty: number): number {
    return fractalNoise(this.seed, tx, ty, {
      scale: 48,
      salt: Salt.Elevation,
    })
  }

  private _moisture(tx: number, ty: number): number {
    return fractalNoise(this.seed, tx, ty, { scale: 36, salt: Salt.Moisture })
  }

  /**
   * Visual variant of a tile (lit or dark window, grass flavour, ...).
   */
  public variantAt(tx: number, ty: number): number {
    const ground = this.groundAt(tx, ty)
    return this._variant(
      tx,
      ty,
      ground === Ground.Road ? this._naturalGround(tx, ty) : ground,
    )
  }

  private _variant(tx: number, ty: number, ground: Ground): number {
    const roll = hash2d(this.seed, tx, ty, Salt.Variant)
    if (ground === Ground.Grass) return roll < 0.75 ? 0 : roll < 0.93 ? 1 : 2
    if (ground === Ground.Window) return roll < 0.5 ? 0 : 1
    if (ground === Ground.Stairs) return tileLevel(tx)
    return roll < 0.5 ? 0 : 1
  }

  private _propAt(tx: number, ty: number, ground: Ground): Prop {
    if (ground === Ground.Floor) {
      const container = this.buildingAt(tx, ty)?.containers.find(
        (c) => c.x === tx && c.y === ty,
      )
      return container?.prop ?? Prop.None
    }
    if (ground !== Ground.Grass && ground !== Ground.Forest) return Prop.None
    if (this._nearRoadOrBuilding(tx, ty)) return Prop.None

    const roll = hash2d(this.seed, tx, ty, Salt.Prop)
    const kind = hash2d(this.seed, tx, ty, Salt.PropKind)

    if (ground === Ground.Forest) {
      if (roll < TREE_CHANCE_IN_FOREST) {
        return kind < 0.5 ? Prop.Pine : Prop.Tree
      }
    } else if (roll < TREE_CHANCE) {
      return Prop.Tree
    }

    return roll > 1 - ROCK_CHANCE ? Prop.Rock : Prop.None
  }

  private _nearRoadOrBuilding(tx: number, ty: number): boolean {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (this.isRoad(tx + dx, ty + dy)) return true
        if (this.buildingAt(tx + dx, ty + dy)) return true
      }
    }
    return false
  }
}

const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

/**
 * One floor of a building: outer walls, rooms split by inner walls with a
 * doorway each, windows and stairs. Coordinates are local to the building.
 */
class BuildingLayout {
  public readonly tiles: Uint8Array
  public readonly rooms: Room[] = []
  private readonly _openings: { x: number; y: number }[] = []
  private _salt: number

  public constructor(
    private readonly _width: number,
    private readonly _height: number,
    private readonly _roll: (salt: number) => number,
    level: number,
  ) {
    this.tiles = new Uint8Array(_width * _height)
    this._salt = 200 + level * 100
    for (let y = 0; y < _height; y++) {
      for (let x = 0; x < _width; x++) {
        const edge = x === 0 || y === 0 || x === _width - 1 || y === _height - 1
        this.set(x, y, edge ? Ground.Wall : Ground.Floor)
      }
    }
  }

  public get(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this._width || y >= this._height) {
      return Ground.Wall
    }
    return this.tiles[y * this._width + x] ?? Ground.Wall
  }

  public set(x: number, y: number, ground: Ground): void {
    this.tiles[y * this._width + x] = ground
  }

  /**
   * A gap in a wall (outer door or inner doorway).
   */
  public open(x: number, y: number): void {
    this.set(x, y, Ground.Floor)
    this._openings.push({ x, y })
  }

  /**
   * Splits the interior into rooms. Every floor tile stays reachable (from
   * the door, or from `stairs` upstairs), otherwise the floor stays open.
   */
  public partition(stairs?: { x: number; y: number }): void {
    const backup = this.tiles.slice()
    const openings = this._openings.length
    this._split({ x0: 1, y0: 1, x1: this._width - 2, y1: this._height - 2 }, 0)
    const start = stairs ?? this._inside(this._openings[0])
    if (
      start &&
      this.get(start.x, start.y) === Ground.Floor &&
      !(stairs && this._nearOpening(stairs.x, stairs.y)) &&
      this._allReachable(start)
    ) {
      return
    }
    this.tiles.set(backup)
    this._openings.length = openings
    this.rooms.length = 0
    this.rooms.push({ x0: 1, y0: 1, x1: this._width - 2, y1: this._height - 2 })
  }

  /**
   * A room corner for the stairs, away from doorways.
   */
  public pickStairs(): { x: number; y: number } | null {
    const spots = this._corners().filter(
      (spot) => !this._nearOpening(spot.x, spot.y),
    )
    if (spots.length === 0) return null
    return spots[Math.floor(this._next() * spots.length)] ?? null
  }

  /**
   * Room corners free for furniture.
   */
  public furnitureSpots(
    stairs: { x: number; y: number } | null,
  ): { x: number; y: number }[] {
    return this._corners().filter(
      (spot) =>
        !this._nearOpening(spot.x, spot.y) &&
        !(
          stairs &&
          Math.max(Math.abs(spot.x - stairs.x), Math.abs(spot.y - stairs.y)) <=
            1
        ),
    )
  }

  /**
   * Turns some outer wall tiles into windows: never on corners, next to a
   * door or where an inner wall meets the outer one.
   */
  public addWindows(spacing: number): void {
    const phase = Math.floor(this._next() * spacing)
    let index = 0
    const consider = (
      x: number,
      y: number,
      inside: { x: number; y: number },
    ) => {
      index++
      if ((index + phase) % spacing !== 0) return
      if (this.get(x, y) !== Ground.Wall) return
      if (this.get(inside.x, inside.y) !== Ground.Floor) return
      if (this._nearOpening(x, y)) return
      this.set(x, y, Ground.Window)
    }
    for (let x = 1; x < this._width - 1; x++) {
      consider(x, 0, { x, y: 1 })
      consider(x, this._height - 1, { x, y: this._height - 2 })
    }
    for (let y = 1; y < this._height - 1; y++) {
      consider(0, y, { x: 1, y })
      consider(this._width - 1, y, { x: this._width - 2, y })
    }
  }

  private _next(): number {
    return this._roll(this._salt++)
  }

  private _split(room: Room, depth: number): void {
    const width = room.x1 - room.x0 + 1
    const height = room.y1 - room.y0 + 1
    const canSplitX = width >= 7
    const canSplitY = height >= 7
    const stop = this._next() < (depth === 0 ? 0.1 : 0.35)
    if (depth >= 3 || stop || (!canSplitX && !canSplitY)) {
      this.rooms.push(room)
      return
    }
    const vertical = canSplitX && (!canSplitY || width >= height)
    const low = vertical ? room.x0 + 3 : room.y0 + 3
    const high = vertical ? room.x1 - 3 : room.y1 - 3
    const first = low + Math.floor(this._next() * (high - low + 1))

    for (let i = 0; i <= high - low; i++) {
      const at = low + ((first - low + i) % (high - low + 1))
      const touchesOpening = vertical
        ? this._isOpening(at, room.y0 - 1) || this._isOpening(at, room.y1 + 1)
        : this._isOpening(room.x0 - 1, at) || this._isOpening(room.x1 + 1, at)
      if (touchesOpening) continue

      const from = vertical ? room.y0 : room.x0
      const to = vertical ? room.y1 : room.x1
      for (let k = from; k <= to; k++) {
        if (vertical) this.set(at, k, Ground.Wall)
        else this.set(k, at, Ground.Wall)
      }
      const gap = from + Math.floor(this._next() * (to - from + 1))
      if (vertical) this.open(at, gap)
      else this.open(gap, at)

      const halves: Room[] = vertical
        ? [
            { ...room, x1: at - 1 },
            { ...room, x0: at + 1 },
          ]
        : [
            { ...room, y1: at - 1 },
            { ...room, y0: at + 1 },
          ]
      for (const half of halves) this._split(half, depth + 1)
      return
    }
    this.rooms.push(room)
  }

  private _corners(): { x: number; y: number }[] {
    const spots: { x: number; y: number }[] = []
    for (const room of this.rooms) {
      for (const [x, y] of [
        [room.x0, room.y0],
        [room.x1, room.y0],
        [room.x0, room.y1],
        [room.x1, room.y1],
      ] as const) {
        if (this.get(x, y) !== Ground.Floor) continue
        if (spots.some((spot) => spot.x === x && spot.y === y)) continue
        spots.push({ x, y })
      }
    }
    return spots
  }

  private _isOpening(x: number, y: number): boolean {
    return this._openings.some((opening) => opening.x === x && opening.y === y)
  }

  private _nearOpening(x: number, y: number): boolean {
    return this._openings.some(
      (opening) =>
        Math.max(Math.abs(opening.x - x), Math.abs(opening.y - y)) <= 1,
    )
  }

  /**
   * The floor tile just inside an outer door.
   */
  private _inside(
    opening: { x: number; y: number } | undefined,
  ): { x: number; y: number } | null {
    if (!opening) return null
    for (const [dx, dy] of NEIGHBOURS) {
      const x = opening.x + dx
      const y = opening.y + dy
      if (x > 0 && y > 0 && x < this._width - 1 && y < this._height - 1) {
        return { x, y }
      }
    }
    return null
  }

  private _allReachable(start: { x: number; y: number }): boolean {
    const seen = new Uint8Array(this.tiles.length)
    const queue = [start]
    seen[start.y * this._width + start.x] = 1
    let reached = 0
    while (queue.length > 0) {
      const tile = queue.pop()
      if (!tile) break
      reached++
      for (const [dx, dy] of NEIGHBOURS) {
        const x: number = tile.x + dx
        const y: number = tile.y + dy
        if (x <= 0 || y <= 0 || x >= this._width - 1 || y >= this._height - 1) {
          continue
        }
        const index = y * this._width + x
        if (seen[index] || this.tiles[index] !== Ground.Floor) continue
        seen[index] = 1
        queue.push({ x, y })
      }
    }
    let floors = 0
    for (let y = 1; y < this._height - 1; y++) {
      for (let x = 1; x < this._width - 1; x++) {
        if (this.get(x, y) === Ground.Floor) floors++
      }
    }
    return reached === floors
  }
}
