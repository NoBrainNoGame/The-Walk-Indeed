import {
  Assets,
  Container,
  Point,
  type PointData,
  type Rectangle,
  Sprite,
  type Spritesheet,
  type Texture,
} from "pixi.js"
import type { ItemStacks } from "../data/items.ts"
import type Survival from "../scenes/Survival.ts"
import {
  CHARACTER_COLLISION_OFFSET_Y,
  CHUNK_DATA_KEEP_RADIUS,
  CHUNK_LOAD_MARGIN,
  CHUNK_LOADS_PER_FRAME,
  CHUNK_SIZE,
  CHUNK_TILES,
  CHUNK_UNLOAD_MARGIN,
  LEVEL_OFFSET_TILES,
  TILE_SIZE,
  WALL_HEIGHT,
  WATER_FRAME_MS,
  WINDOW_HITS,
  WINDOW_PEEK_TILES,
} from "../utils/constants.ts"
import { isAreaFree, type SolidTest } from "./collision.ts"
import {
  type ChunkData,
  containerKinds,
  Ground,
  isContainerProp,
  isSolidGround,
  Prop,
  tileIndex,
  WorldGenerator,
} from "./generation.ts"
import { tileLevel } from "./levels.ts"
import { type ContainerKind, rollLoot } from "./loot.ts"
import { paintRoads } from "./RoadPainter.ts"
import { REMEMBERED_TINT } from "./Upright.ts"
import Volume from "./Volume.ts"

const TILESET = "/assets/tiles/tiles.json"

type ChunkView = {
  cx: number
  cy: number
  floor: Container
  lights: Container
  props: Sprite[]
  walls: Volume[]
  water: Sprite[]
  roads: Sprite | null
}

const groundFrames: Record<Ground, readonly string[]> = {
  [Ground.Grass]: ["grass-0", "grass-1", "grass-2"],
  [Ground.Forest]: ["forest-0", "forest-1"],
  [Ground.Dirt]: ["dirt-0", "dirt-1"],
  [Ground.Sand]: ["sand-0", "sand-0"],
  [Ground.Water]: ["water-0", "water-1"],
  [Ground.Road]: ["road-0", "road-h", "road-v"],
  [Ground.Floor]: ["floor-0", "floor-1"],
  [Ground.Wall]: ["wall-0"],
  [Ground.Window]: ["wall-lit", "wall-dim"],
  [Ground.BrokenWindow]: ["wall-dim"],
  [Ground.Stairs]: ["stairs-up", "stairs-down"],
  [Ground.Void]: ["grass-0"],
}

const VOID_TINT = 0x45405a
const MOONLIGHT = 0x9ab4ff
const LAMPLIGHT = 0xf2c45a
const CHUNKS_PER_LEVEL = LEVEL_OFFSET_TILES / CHUNK_TILES

const propFrames: Record<Exclude<Prop, 0>, string> = {
  [Prop.Tree]: "tree",
  [Prop.Pine]: "pine",
  [Prop.Rock]: "rock",
  [Prop.Cabinet]: "cabinet",
  [Prop.Fridge]: "fridge",
  [Prop.Crate]: "crate",
}

export type ContainerSpot = { tx: number; ty: number; kind: ContainerKind }

const pending: Point[] = []

function chunkKey(cx: number, cy: number): string {
  return `${cx},${cy}`
}

/**
 * Infinite seeded terrain: generates chunk data on demand, shows the chunks
 * around the camera and answers collision queries.
 */
function tileList(map: Map<string, Set<number>>): string[] {
  const tiles: string[] = []
  for (const [key, indices] of map) {
    const [cx = 0, cy = 0] = key.split(",").map(Number)
    for (const index of indices) {
      const lx = index % CHUNK_TILES
      const ly = Math.floor(index / CHUNK_TILES)
      tiles.push(`${cx * CHUNK_TILES + lx},${cy * CHUNK_TILES + ly}`)
    }
  }
  return tiles
}

export default class Terrain {
  public readonly generator: WorldGenerator
  public readonly isSolidAt: SolidTest = (x, y) =>
    this.isSolidTile(Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE))

  /**
   * Same as `isSolidAt` for those who cannot climb (crawlers, the badly
   * hurt): broken windows stay closed to them.
   */
  public readonly isSolidAtGrounded: SolidTest = (x, y) => {
    const tx = Math.floor(x / TILE_SIZE)
    const ty = Math.floor(y / TILE_SIZE)
    return (
      this.isSolidTile(tx, ty) ||
      this.groundTile(tx, ty) === Ground.BrokenWindow
    )
  }

  private readonly _data = new Map<string, ChunkData>()
  private readonly _views = new Map<string, ChunkView>()

  /**
   * Contents left in the containers already opened, by tile key. Part of the
   * world diff to save (phase 5).
   */
  private readonly _opened = new Map<string, ItemStacks>()
  /**
   * Tiles taken apart (walls, windows, furniture, trees), by chunk: part of
   * the world diff to save.
   */
  private readonly _removed = new Map<string, Set<number>>()
  /**
   * Windows smashed (by chunk) and the hits taken by those still whole.
   */
  private readonly _broken = new Map<string, Set<number>>()
  private readonly _windowHits = new Map<string, number>()
  private readonly _containerSprites = new Map<string, Sprite>()
  private readonly _propSprites = new Map<
    Sprite,
    { tx: number; ty: number; isContainer: boolean }
  >()
  /**
   * Built structures that block movement or sight (set by the camp).
   */
  /**
   * Set while a troop member moves or plans a path: gates open for it.
   */
  public troopPass = false
  public structures: {
    isSolidTile: (tx: number, ty: number) => boolean
    isOpaqueTile: (tx: number, ty: number) => boolean
  } | null = null
  /**
   * Parked vehicles, in the way of everyone.
   */
  public vehicles: { isSolidTile: (tx: number, ty: number) => boolean } | null =
    null
  private _sheet!: Spritesheet
  private _waterFrame = 0
  private _waterCooldownMs = WATER_FRAME_MS

  public constructor(
    private readonly _world: Survival,
    public readonly seed: number,
  ) {
    this.generator = new WorldGenerator(seed)
  }

  public get tileSize(): number {
    return TILE_SIZE
  }

  public get loadedChunks(): number {
    return this._views.size
  }

  public async load(): Promise<void> {
    this._sheet = await Assets.load<Spritesheet>(TILESET)
  }

  public chunk(cx: number, cy: number): ChunkData {
    const key = chunkKey(cx, cy)
    let data = this._data.get(key)
    if (!data) {
      data = this.generator.generateChunk(cx, cy)
      for (const index of this._broken.get(key) ?? []) {
        if (data.ground[index] === Ground.Window) {
          data.ground[index] = Ground.BrokenWindow
        }
      }
      for (const index of this._removed.get(key) ?? []) {
        this._clear(data, index)
      }
      this._data.set(key, data)
    }
    return data
  }

  /**
   * Takes what stands on a tile away for good: a wall or window becomes
   * floor, furniture or a tree disappears. The chunks around are redrawn.
   */
  public removeTile(tx: number, ty: number): void {
    const cx = Math.floor(tx / CHUNK_TILES)
    const cy = Math.floor(ty / CHUNK_TILES)
    const key = chunkKey(cx, cy)
    const index = tileIndex(tx - cx * CHUNK_TILES, ty - cy * CHUNK_TILES)
    let removed = this._removed.get(key)
    if (!removed) {
      removed = new Set()
      this._removed.set(key, removed)
    }
    removed.add(index)
    this._clear(this.chunk(cx, cy), index)
    this._opened.delete(chunkKey(tx, ty))
    this._redrawAround(tx, ty)
  }

  /**
   * A hit on the window at (tx, ty); returns true when it breaks.
   */
  public hitWindow(tx: number, ty: number, hits = 1): boolean {
    if (this.groundTile(tx, ty) !== Ground.Window) return false
    const key = chunkKey(tx, ty)
    const taken = (this._windowHits.get(key) ?? 0) + hits
    if (taken < WINDOW_HITS) {
      this._windowHits.set(key, taken)
      return false
    }
    this._windowHits.delete(key)
    this.breakWindow(tx, ty)
    return true
  }

  /**
   * Smashes the window at (tx, ty): it becomes an opening.
   */
  public breakWindow(tx: number, ty: number): void {
    if (this.groundTile(tx, ty) !== Ground.Window) return
    const cx = Math.floor(tx / CHUNK_TILES)
    const cy = Math.floor(ty / CHUNK_TILES)
    const key = chunkKey(cx, cy)
    const index = tileIndex(tx - cx * CHUNK_TILES, ty - cy * CHUNK_TILES)
    let broken = this._broken.get(key)
    if (!broken) {
      broken = new Set()
      this._broken.set(key, broken)
    }
    broken.add(index)
    this.chunk(cx, cy).ground[index] = Ground.BrokenWindow
    this._redrawAround(tx, ty)
  }

  /**
   * Windows smashed, as "tx,ty" (world diff to save).
   */
  public get brokenTiles(): string[] {
    return tileList(this._broken)
  }

  public restoreBroken(tiles: string[]): void {
    for (const tile of tiles) {
      const [tx = 0, ty = 0] = tile.split(",").map(Number)
      this.breakWindow(tx, ty)
    }
  }

  private _redrawAround(tx: number, ty: number): void {
    const redraw = new Set<string>()
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ncx = Math.floor((tx + dx) / CHUNK_TILES)
        const ncy = Math.floor((ty + dy) / CHUNK_TILES)
        const nkey = chunkKey(ncx, ncy)
        if (redraw.has(nkey)) continue
        redraw.add(nkey)
        const view = this._views.get(nkey)
        if (!view) continue
        this._hide(nkey, view)
        this._show(ncx, ncy)
      }
    }
  }

  /**
   * Tiles taken apart, as "tx,ty" (world diff to save).
   */
  public get removedTiles(): string[] {
    return tileList(this._removed)
  }

  public restoreRemoved(tiles: string[]): void {
    for (const tile of tiles) {
      const [tx = 0, ty = 0] = tile.split(",").map(Number)
      this.removeTile(tx, ty)
    }
  }

  private _clear(data: ChunkData, index: number): void {
    data.props[index] = Prop.None
    const ground = data.ground[index]
    if (
      ground === Ground.Wall ||
      ground === Ground.Window ||
      ground === Ground.BrokenWindow
    ) {
      data.ground[index] = Ground.Floor
    }
  }

  public groundTile(tx: number, ty: number): Ground {
    const cx = Math.floor(tx / CHUNK_TILES)
    const cy = Math.floor(ty / CHUNK_TILES)
    const data = this.chunk(cx, cy)
    return (data.ground[
      tileIndex(tx - cx * CHUNK_TILES, ty - cy * CHUNK_TILES)
    ] ?? Ground.Grass) as Ground
  }

  /**
   * The stairs to take to go from `from` toward `to` on another floor: down
   * from the current building, or up into the building of `to`.
   */
  public stairsToward(from: PointData, to: PointData): PointData | null {
    const level = tileLevel(Math.floor(from.x / TILE_SIZE))
    const anchor = level > 0 ? from : to
    const building = this.generator.buildingAt(
      Math.floor(anchor.x / TILE_SIZE),
      Math.floor((anchor.y + CHARACTER_COLLISION_OFFSET_Y) / TILE_SIZE),
    )
    if (!building?.stairs) return null
    return {
      x: (building.stairs.x + level * LEVEL_OFFSET_TILES + 0.5) * TILE_SIZE,
      y: (building.stairs.y + 0.5) * TILE_SIZE - CHARACTER_COLLISION_OFFSET_Y,
    }
  }

  /**
   * Blocks the line of sight: walls and trees. Windows only let through the
   * gaze of someone standing right next to them (at `ox, oy`).
   */
  public readonly isOpaqueTile = (
    tx: number,
    ty: number,
    ox = Number.NaN,
    oy = Number.NaN,
  ): boolean => {
    const cx = Math.floor(tx / CHUNK_TILES)
    const cy = Math.floor(ty / CHUNK_TILES)
    const data = this.chunk(cx, cy)
    const index = tileIndex(tx - cx * CHUNK_TILES, ty - cy * CHUNK_TILES)
    const prop = data.props[index]
    const ground = data.ground[index]
    if (ground === Ground.BrokenWindow) return false
    if (ground === Ground.Window) {
      return !(
        Math.abs(tx - ox) <= WINDOW_PEEK_TILES &&
        Math.abs(ty - oy) <= WINDOW_PEEK_TILES
      )
    }
    return (
      ground === Ground.Wall ||
      prop === Prop.Tree ||
      prop === Prop.Pine ||
      (this.structures?.isOpaqueTile(tx, ty) ?? false)
    )
  }

  public forEachProp(
    callback: (
      tx: number,
      ty: number,
      sprite: Sprite,
      isContainer: boolean,
    ) => void,
  ): void {
    for (const [sprite, { tx, ty, isContainer }] of this._propSprites) {
      callback(tx, ty, sprite, isContainer)
    }
  }

  public isSolidTile(tx: number, ty: number, withStructures = true): boolean {
    const cx = Math.floor(tx / CHUNK_TILES)
    const cy = Math.floor(ty / CHUNK_TILES)
    const data = this.chunk(cx, cy)
    const index = tileIndex(tx - cx * CHUNK_TILES, ty - cy * CHUNK_TILES)
    return (
      isSolidGround(data.ground[index] ?? 0) ||
      (data.props[index] ?? 0) !== Prop.None ||
      (withStructures && (this.structures?.isSolidTile(tx, ty) ?? false)) ||
      (this.vehicles?.isSolidTile(tx, ty) ?? false)
    )
  }

  public propAt(tx: number, ty: number): Prop {
    const cx = Math.floor(tx / CHUNK_TILES)
    const cy = Math.floor(ty / CHUNK_TILES)
    const data = this.chunk(cx, cy)
    return (data.props[
      tileIndex(tx - cx * CHUNK_TILES, ty - cy * CHUNK_TILES)
    ] ?? Prop.None) as Prop
  }

  /**
   * Closest searchable container whose tile center is within `range`
   * (optionally only those accepted by `filter`).
   */
  public findContainer(
    position: PointData,
    range: number,
    filter?: (tx: number, ty: number) => boolean,
  ): ContainerSpot | null {
    const reach = Math.ceil(range / TILE_SIZE)
    const ptx = Math.floor(position.x / TILE_SIZE)
    const pty = Math.floor(position.y / TILE_SIZE)
    let best: ContainerSpot | null = null
    let bestDistance = range

    for (let ty = pty - reach; ty <= pty + reach; ty++) {
      for (let tx = ptx - reach; tx <= ptx + reach; tx++) {
        const prop = this.propAt(tx, ty)
        if (!isContainerProp(prop)) continue
        if (filter && !filter(tx, ty)) continue
        const distance = Math.hypot(
          (tx + 0.5) * TILE_SIZE - position.x,
          (ty + 0.5) * TILE_SIZE - position.y,
        )
        if (distance <= bestDistance) {
          best = { tx, ty, kind: containerKinds[prop] }
          bestDistance = distance
        }
      }
    }

    return best
  }

  public isOpened(tx: number, ty: number): boolean {
    return this._opened.has(chunkKey(tx, ty))
  }

  /**
   * Contents of a container, rolled from the seed the first time it is
   * opened. The returned stacks are live: take items out of them.
   */
  public openContainer(spot: ContainerSpot): ItemStacks {
    const key = chunkKey(spot.tx, spot.ty)
    let contents = this._opened.get(key)
    if (!contents) {
      contents = rollLoot(
        this.seed,
        spot.tx,
        spot.ty,
        spot.kind,
        this.generator.buildingAt(spot.tx, spot.ty)?.place ?? null,
      )
      this._opened.set(key, contents)
      const sprite = this._containerSprites.get(key)
      if (sprite) sprite.texture = this._texture(`${spot.kind}-open`)
    }
    return contents
  }

  public isWalkable(position: PointData): boolean {
    return isAreaFree(position.x, position.y, this.isSolidAt)
  }

  /**
   * Closest walkable tile center around `near`, searched in growing rings.
   */
  public findWalkable(near: PointData, maxRadiusTiles = 20): Point {
    const tx = Math.floor(near.x / TILE_SIZE)
    const ty = Math.floor(near.y / TILE_SIZE)
    const candidate = new Point()

    for (let radius = 0; radius <= maxRadiusTiles; radius++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue
          candidate.set(
            (tx + dx + 0.5) * TILE_SIZE,
            (ty + dy + 0.5) * TILE_SIZE - TILE_SIZE / 4,
          )
          if (this.isWalkable(candidate)) return candidate
        }
      }
    }

    return candidate.set(near.x, near.y)
  }

  /**
   * Distance travelled from `from` along a unit direction before hitting a
   * solid tile, capped at `range`.
   */
  public raycast(
    from: PointData,
    dx: number,
    dy: number,
    range: number,
    withStructures = true,
    windows: { tx: number; ty: number }[] | null = null,
  ) {
    const step = TILE_SIZE / 4
    for (let distance = step; distance < range; distance += step) {
      const x = from.x + dx * distance
      const y = from.y + dy * distance
      const tx = Math.floor(x / TILE_SIZE)
      const ty = Math.floor(y / TILE_SIZE)
      if (windows && this.groundTile(tx, ty) === Ground.Window) {
        const last = windows.at(-1)
        if (!last || last.tx !== tx || last.ty !== ty) windows.push({ tx, ty })
        continue
      }
      if (this.isSolidTile(tx, ty, withStructures)) {
        return distance
      }
    }
    return range
  }

  /**
   * Shows the chunks around `view`, hides far ones and animates water.
   */
  public update(view: Rectangle, deltaMs: number, immediate = false): void {
    const left = Math.floor(view.x / CHUNK_SIZE)
    const top = Math.floor(view.y / CHUNK_SIZE)
    const right = Math.floor((view.x + view.width) / CHUNK_SIZE)
    const bottom = Math.floor((view.y + view.height) / CHUNK_SIZE)
    const centerX = (left + right) / 2
    const centerY = (top + bottom) / 2

    pending.length = 0
    for (
      let cy = top - CHUNK_LOAD_MARGIN;
      cy <= bottom + CHUNK_LOAD_MARGIN;
      cy++
    ) {
      for (
        let cx = left - CHUNK_LOAD_MARGIN;
        cx <= right + CHUNK_LOAD_MARGIN;
        cx++
      ) {
        if (!this._views.has(chunkKey(cx, cy))) pending.push(new Point(cx, cy))
      }
    }

    pending.sort(
      (a, b) =>
        Math.hypot(a.x - centerX, a.y - centerY) -
        Math.hypot(b.x - centerX, b.y - centerY),
    )

    const budget = immediate ? pending.length : CHUNK_LOADS_PER_FRAME
    for (const chunk of pending.slice(0, budget)) this._show(chunk.x, chunk.y)

    for (const [key, chunkView] of this._views) {
      const { cx, cy } = chunkView
      if (
        cx < left - CHUNK_UNLOAD_MARGIN ||
        cx > right + CHUNK_UNLOAD_MARGIN ||
        cy < top - CHUNK_UNLOAD_MARGIN ||
        cy > bottom + CHUNK_UNLOAD_MARGIN
      ) {
        this._hide(key, chunkView)
      }
    }

    for (const [key, data] of this._data) {
      if (
        Math.abs(data.cx - centerX) > CHUNK_DATA_KEEP_RADIUS ||
        Math.abs(data.cy - centerY) > CHUNK_DATA_KEEP_RADIUS
      ) {
        this._data.delete(key)
      }
    }

    this._animateWater(deltaMs)
  }

  public destroy(): void {
    for (const [key, chunkView] of this._views) this._hide(key, chunkView)
    this._data.clear()
  }

  public get sheet(): Spritesheet {
    return this._sheet
  }

  /**
   * Opened containers and what is left in them (world diff to save).
   */
  public get openedContainers(): [string, ItemStacks][] {
    return [...this._opened.entries()]
  }

  public restoreOpened(entries: [string, ItemStacks][]): void {
    for (const [key, stacks] of entries) this._opened.set(key, stacks)
  }

  /**
   * Windows are not drawn on the walls: moonlight falls in through them,
   * and the light of the lit ones spills outside.
   */
  private _showWindowLight(
    layer: Container,
    light: { tx: number; ty: number; lit: boolean },
  ): void {
    const { tx, ty, lit } = light
    const horizontal =
      !this._isWallTile(tx, ty - 1) && !this._isWallTile(tx, ty + 1)
    const sides = horizontal
      ? [
          { dx: 0, dy: -1, rotation: Math.PI },
          { dx: 0, dy: 1, rotation: 0 },
        ]
      : [
          { dx: -1, dy: 0, rotation: Math.PI / 2 },
          { dx: 1, dy: 0, rotation: -Math.PI / 2 },
        ]
    for (const { dx, dy, rotation } of sides) {
      const ground = this.groundTile(tx + dx, ty + dy)
      const inside = ground === Ground.Floor || ground === Ground.Stairs
      if (!inside && !lit) continue
      const beam = new Sprite({
        texture: this._texture("light-beam"),
        anchor: { x: 0.5, y: 0 },
        position: {
          x: (tx + 0.5 + dx * 0.5) * TILE_SIZE,
          y: (ty + 0.5 + dy * 0.5) * TILE_SIZE,
        },
        rotation,
        tint: inside ? MOONLIGHT : LAMPLIGHT,
        alpha: inside ? 0.28 : 0.35,
        blendMode: "add",
      })
      layer.addChild(beam)
    }
  }

  private _isWallTile(tx: number, ty: number): boolean {
    const ground = this.groundTile(tx, ty)
    return (
      ground === Ground.Wall ||
      ground === Ground.Window ||
      ground === Ground.BrokenWindow
    )
  }

  /**
   * A wall tile made of four quarters picked from its neighbours, like RPG
   * Maker autotiles: each quarter looks at the side, the vertical and the
   * diagonal neighbour of its corner. A wall with open ground below shows
   * its brick face in its lower half.
   */
  private _showWall(volume: Volume, tx: number, ty: number): void {
    const T = TILE_SIZE
    const half = T / 2
    const H = WALL_HEIGHT
    const x0 = tx * T
    const y0 = ty * T
    const x1 = x0 + T
    const y1 = y0 + T
    const ground = this.groundTile(tx, ty)
    const window = ground === Ground.Window || ground === Ground.BrokenWindow
    const windowFrame = this._texture(
      ground === Ground.BrokenWindow
        ? "window-face-broken"
        : `window-face-${this.generator.variantAt(tx, ty) === 0 ? "lit" : "dim"}`,
    )
    const flank = (x: number, side: -1 | 1) => {
      const [far, near] = side < 0 ? [y0, y1] : [y1, y0]
      for (const [a, b, corner] of [
        [far, (far + near) / 2, "bl"],
        [(far + near) / 2, near, "br"],
      ] as const) {
        volume.add(
          this._texture(`wq-face-mid-${corner}`),
          [x, a, H, x, b, H, x, b, 0, x, a, 0],
          tx,
          ty,
          side,
        )
      }
      if (window) {
        volume.add(
          windowFrame,
          [x, far, H, x, near, H, x, near, 0, x, far, 0],
          tx,
          ty,
          side,
          0.5,
          1,
        )
      }
    }
    if (!this._isWallTile(tx - 1, ty)) flank(x0, -1)
    if (!this._isWallTile(tx + 1, ty)) flank(x1, 1)

    if (!this._isWallTile(tx, ty + 1)) {
      for (const sx of [-1, 1]) {
        const kind = this._isWallTile(tx + sx, ty) ? "mid" : "end"
        const left = sx < 0 ? x0 : x0 + half
        volume.add(
          this._texture(`wq-face-${kind}-${sx < 0 ? "bl" : "br"}`),
          [left, y1, H, left + half, y1, H, left + half, y1, 0, left, y1, 0],
          tx,
          ty,
        )
      }
      if (window) {
        volume.add(
          windowFrame,
          [x0, y1, H, x1, y1, H, x1, y1, 0, x0, y1, 0],
          tx,
          ty,
          0,
          0.5,
          1,
        )
      }
    }

    for (const sy of [-1, 1]) {
      for (const sx of [-1, 1]) {
        const corner = `${sy < 0 ? "t" : "b"}${sx < 0 ? "l" : "r"}`
        const side = this._isWallTile(tx + sx, ty)
        const vertical = this._isWallTile(tx, ty + sy)
        const diagonal = this._isWallTile(tx + sx, ty + sy)
        const kind =
          !side && !vertical
            ? "outer"
            : side && !vertical
              ? "hedge"
              : !side
                ? "vedge"
                : diagonal
                  ? "full"
                  : "inner"
        const left = sx < 0 ? x0 : x0 + half
        const top = sy < 0 ? y0 : y0 + half
        volume.add(
          this._texture(`wq-${kind}-${corner}`),
          [
            left,
            top,
            H,
            left + half,
            top,
            H,
            left + half,
            top + half,
            H,
            left,
            top + half,
            H,
          ],
          tx,
          ty,
        )
      }
    }
  }

  private _texture(name: string): Texture {
    const texture = this._sheet.textures[`tiles-${name}`]
    if (!texture) throw new Error(`Missing tile texture ${name}`)
    return texture
  }

  private _show(cx: number, cy: number): void {
    const data = this.chunk(cx, cy)
    const floor = new Container({
      label: `chunk ${cx},${cy}`,
      position: { x: cx * CHUNK_SIZE, y: cy * CHUNK_SIZE },
      cullable: true,
      cullableChildren: false,
    })
    const lightLayer = new Container({
      label: `lights ${cx},${cy}`,
      cullable: true,
      cullableChildren: false,
    })
    const chunkView: ChunkView = {
      cx,
      cy,
      floor,
      lights: lightLayer,
      props: [],
      walls: [],
      water: [],
      roads: null,
    }
    const wallRows = new Map<number, Volume>()
    const wallRow = (ly: number): Volume => {
      let row = wallRows.get(ly)
      if (!row) {
        row = new Volume(this._sheet.textureSource, REMEMBERED_TINT)
        row.zIndex = cy * CHUNK_SIZE + (ly + 1) * TILE_SIZE
        wallRows.set(ly, row)
      }
      return row
    }
    const lights: { tx: number; ty: number; lit: boolean }[] = []
    const below =
      tileLevel(cx * CHUNK_TILES) > 0
        ? this.generator.generateChunk(cx - CHUNKS_PER_LEVEL, cy)
        : null

    for (let ly = 0; ly < CHUNK_TILES; ly++) {
      for (let lx = 0; lx < CHUNK_TILES; lx++) {
        const index = tileIndex(lx, ly)
        const isVoid = data.ground[index] === Ground.Void
        const source = isVoid ? below : data
        const ground = (source?.natural[index] ?? Ground.Grass) as Ground
        const frames = groundFrames[ground]
        const variant =
          ground === Ground.Water
            ? this._waterFrame
            : (source?.variants[index] ?? 0) % frames.length

        if (
          !isVoid &&
          (ground === Ground.Wall ||
            ground === Ground.Window ||
            ground === Ground.BrokenWindow)
        ) {
          const tx = cx * CHUNK_TILES + lx
          const ty = cy * CHUNK_TILES + ly
          this._showWall(wallRow(ly), tx, ty)
          if (ground === Ground.Window) {
            lights.push({ tx, ty, lit: variant === 0 })
          }
          continue
        }

        const tile = new Sprite({
          texture: this._texture(frames[variant] ?? frames[0] ?? "grass-0"),
          position: { x: lx * TILE_SIZE, y: ly * TILE_SIZE },
        })
        if (isVoid) tile.tint = VOID_TINT
        floor.addChild(tile)
        if (ground === Ground.Water && !isVoid) chunkView.water.push(tile)

        const prop = (data.props[index] ?? Prop.None) as Prop
        if (prop !== Prop.None) {
          const tx = cx * CHUNK_TILES + lx
          const ty = cy * CHUNK_TILES + ly
          const opened = isContainerProp(prop) && this.isOpened(tx, ty)
          const sprite = new Sprite({
            texture: this._texture(
              opened ? `${propFrames[prop]}-open` : propFrames[prop],
            ),
            anchor: { x: 0.5, y: 1 },
            position: {
              x: cx * CHUNK_SIZE + (lx + 0.5) * TILE_SIZE,
              y: cy * CHUNK_SIZE + (ly + 1) * TILE_SIZE,
            },
            cullable: true,
          })
          sprite.zIndex = sprite.y - TILE_SIZE / 2
          sprite.alpha = 0
          chunkView.props.push(sprite)
          this._propSprites.set(sprite, {
            tx,
            ty,
            isContainer: isContainerProp(prop),
          })
          this._world.characterStage.addChild(sprite)
          if (isContainerProp(prop)) {
            this._containerSprites.set(chunkKey(tx, ty), sprite)
          }
        }
      }
    }

    if (tileLevel(cx * CHUNK_TILES) === 0) {
      const roads = paintRoads(
        this.generator.roads,
        cx * CHUNK_TILES,
        cy * CHUNK_TILES,
        CHUNK_TILES,
      )
      if (roads) {
        floor.addChild(roads)
        chunkView.roads = roads
      }
    }

    for (const row of wallRows.values()) {
      this._world.characterStage.addChild(row)
      chunkView.walls.push(row)
    }
    for (const light of lights) this._showWindowLight(lightLayer, light)
    this._world.floorStage.addChild(floor)
    this._world.floorEffectsStage.addChildAt(lightLayer, 0)
    this._views.set(chunkKey(cx, cy), chunkView)
  }

  private _hide(key: string, chunkView: ChunkView): void {
    const roads = chunkView.roads?.texture
    chunkView.floor.destroy({ children: true })
    roads?.destroy(true)
    chunkView.lights.destroy({ children: true })
    for (const row of chunkView.walls) row.destroy()
    for (const prop of chunkView.props) {
      this._propSprites.delete(prop)
      prop.destroy()
    }
    for (const [key, sprite] of this._containerSprites) {
      if (sprite.destroyed) this._containerSprites.delete(key)
    }
    this._views.delete(key)
  }

  private _animateWater(deltaMs: number): void {
    this._waterCooldownMs -= deltaMs
    if (this._waterCooldownMs > 0) return

    this._waterCooldownMs += WATER_FRAME_MS
    this._waterFrame = 1 - this._waterFrame

    const texture = this._texture(`water-${this._waterFrame}`)
    for (const chunkView of this._views.values()) {
      for (const tile of chunkView.water) tile.texture = texture
    }
  }
}
