import {
  BUILDING_CHANCE,
  BUILDING_LOTS_PER_SIDE,
  CHUNK_TILES,
  CONTAINER_CHANCE,
  DIRT_LEVEL,
  FOREST_LEVEL,
  ROAD_CHANCE,
  ROAD_HALF_WIDTH,
  ROAD_SPACING,
  ROCK_CHANCE,
  SHORE_LEVEL,
  TOWN_THRESHOLD,
  TREE_CHANCE,
  TREE_CHANCE_IN_FOREST,
  WATER_LEVEL,
} from "../utils/constants.ts"
import { hash2d } from "../utils/random.ts"
import type { ContainerKind } from "./loot.ts"
import { fractalNoise } from "./noise.ts"

export const Ground = {
  Grass: 0,
  Forest: 1,
  Dirt: 2,
  Sand: 3,
  Water: 4,
  Road: 5,
  Floor: 6,
  Wall: 7,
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

export const RoadMarking = { None: 0, Horizontal: 1, Vertical: 2 } as const

export type ChunkData = {
  cx: number
  cy: number
  ground: Uint8Array
  props: Uint8Array
  /**
   * Visual variant of the ground tile (grass flavour, road marking, ...).
   */
  variants: Uint8Array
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
   * Searchable furniture in the interior corners, away from the door.
   */
  containers: { x: number; y: number; prop: ContainerProp }[]
}

const Salt = {
  RoadH: 1,
  RoadV: 2,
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
  return ground === Ground.Water || ground === Ground.Wall
}

export function tileIndex(localX: number, localY: number): number {
  return localY * CHUNK_TILES + localX
}

/**
 * Deterministic world generator: the same seed always yields the same world.
 */
export class WorldGenerator {
  private readonly _buildings = new Map<string, Building[]>()

  public constructor(public readonly seed: number) {}

  public generateChunk(cx: number, cy: number): ChunkData {
    const size = CHUNK_TILES * CHUNK_TILES
    const chunk: ChunkData = {
      cx,
      cy,
      ground: new Uint8Array(size),
      props: new Uint8Array(size),
      variants: new Uint8Array(size),
    }

    for (let ly = 0; ly < CHUNK_TILES; ly++) {
      for (let lx = 0; lx < CHUNK_TILES; lx++) {
        const tx = cx * CHUNK_TILES + lx
        const ty = cy * CHUNK_TILES + ly
        const index = tileIndex(lx, ly)
        const ground = this.groundAt(tx, ty)

        chunk.ground[index] = ground
        chunk.variants[index] = this._variant(tx, ty, ground)
        chunk.props[index] = this._propAt(tx, ty, ground)
      }
    }

    return chunk
  }

  public groundAt(tx: number, ty: number): Ground {
    const building = this.buildingAt(tx, ty)
    if (building) return buildingTile(building, tx, ty)

    if (this.isRoad(tx, ty)) return Ground.Road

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
    return this._roadRow(ty) !== null || this._roadColumn(tx) !== null
  }

  public buildingAt(tx: number, ty: number): Building | null {
    const bx = Math.floor(tx / ROAD_SPACING)
    const by = Math.floor(ty / ROAD_SPACING)

    for (const building of this.buildingsInBlock(bx, by)) {
      if (
        tx >= building.x &&
        tx < building.x + building.width &&
        ty >= building.y &&
        ty < building.y + building.height
      ) {
        return building
      }
    }

    return null
  }

  public buildingsInBlock(bx: number, by: number): Building[] {
    const key = `${bx},${by}`
    const cached = this._buildings.get(key)
    if (cached) return cached

    const buildings: Building[] = []
    const town = fractalNoise(this.seed, bx, by, {
      scale: 4,
      octaves: 2,
      salt: Salt.Town,
    })

    if (town > TOWN_THRESHOLD) {
      const margin = ROAD_HALF_WIDTH + 2
      const lotSize = Math.floor(
        (ROAD_SPACING - margin * 2) / BUILDING_LOTS_PER_SIDE,
      )

      for (let ly = 0; ly < BUILDING_LOTS_PER_SIDE; ly++) {
        for (let lx = 0; lx < BUILDING_LOTS_PER_SIDE; lx++) {
          const building = this._lotBuilding(bx, by, lx, ly, margin, lotSize)
          if (building) buildings.push(building)
        }
      }
    }

    this._buildings.set(key, buildings)
    return buildings
  }

  private _lotBuilding(
    bx: number,
    by: number,
    lx: number,
    ly: number,
    margin: number,
    lotSize: number,
  ): Building | null {
    const lotX = bx * ROAD_SPACING + margin + lx * lotSize
    const lotY = by * ROAD_SPACING + margin + ly * lotSize
    const lotSeed = bx * 7919 + lx * 31 + ly

    const roll = (salt: number) =>
      hash2d(this.seed, lotSeed, by * 7919 + ly, Salt.Lot * 16 + salt)

    if (roll(0) > BUILDING_CHANCE) return null

    const width = 6 + Math.floor(roll(1) * Math.min(5, lotSize - 6))
    const height = 5 + Math.floor(roll(2) * Math.min(5, lotSize - 5))
    const x = lotX + Math.floor(roll(3) * (lotSize - width))
    const y = lotY + Math.floor(roll(4) * (lotSize - height))

    if (this._elevation(x + width / 2, y + height / 2) < SHORE_LEVEL) {
      return null
    }

    const side = Math.floor(roll(5) * 4)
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
    const doorTiles = [
      [doorX, doorY],
      doorHorizontal ? [doorX + 1, doorY] : [doorX, doorY + 1],
    ] as const

    const corners = [
      [x + 1, y + 1],
      [x + width - 2, y + 1],
      [x + 1, y + height - 2],
      [x + width - 2, y + height - 2],
    ] as const

    const containers: Building["containers"] = []
    corners.forEach(([cx, cy], index) => {
      const nearDoor = doorTiles.some(
        ([dx, dy]) => Math.max(Math.abs(cx - dx), Math.abs(cy - dy)) <= 1,
      )
      if (nearDoor || roll(10 + index) > CONTAINER_CHANCE) return
      const kind = roll(20 + index)
      containers.push({
        x: cx,
        y: cy,
        prop: kind < 0.3 ? Prop.Fridge : kind < 0.7 ? Prop.Cabinet : Prop.Crate,
      })
    })

    return {
      x,
      y,
      width,
      height,
      doorHorizontal,
      doorX,
      doorY,
      containers,
    }
  }

  private _roadRow(ty: number): number | null {
    return this._roadLine(ty, Salt.RoadH)
  }

  private _roadColumn(tx: number): number | null {
    return this._roadLine(tx, Salt.RoadV)
  }

  /**
   * Index of the road line covering `coordinate`, if that line exists.
   */
  private _roadLine(coordinate: number, salt: number): number | null {
    const line = Math.round(coordinate / ROAD_SPACING)
    if (Math.abs(coordinate - line * ROAD_SPACING) > ROAD_HALF_WIDTH) {
      return null
    }
    if (line === 0) return line
    return hash2d(this.seed, line, 0, salt) < ROAD_CHANCE ? line : null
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

  private _variant(tx: number, ty: number, ground: Ground): number {
    if (ground === Ground.Road) {
      const row = this._roadRow(ty)
      const column = this._roadColumn(tx)
      if (row !== null && column !== null) return RoadMarking.None
      if (row !== null && ty === row * ROAD_SPACING && tx % 2 === 0) {
        return RoadMarking.Horizontal
      }
      if (column !== null && tx === column * ROAD_SPACING && ty % 2 === 0) {
        return RoadMarking.Vertical
      }
      return RoadMarking.None
    }

    const roll = hash2d(this.seed, tx, ty, Salt.Variant)
    if (ground === Ground.Grass) return roll < 0.75 ? 0 : roll < 0.93 ? 1 : 2
    if (ground === Ground.Wall) return roll < 0.72 ? 0 : roll < 0.86 ? 1 : 2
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

function buildingTile(building: Building, tx: number, ty: number): Ground {
  const edge =
    tx === building.x ||
    ty === building.y ||
    tx === building.x + building.width - 1 ||
    ty === building.y + building.height - 1

  if (!edge) return Ground.Floor

  const door = building.doorHorizontal
    ? ty === building.doorY &&
      (tx === building.doorX || tx === building.doorX + 1)
    : tx === building.doorX &&
      (ty === building.doorY || ty === building.doorY + 1)

  return door ? Ground.Floor : Ground.Wall
}
