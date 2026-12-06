import {
  Container,
  type PointData,
  type Rectangle,
  Sprite,
  Texture,
} from "pixi.js"
import type Survival from "../scenes/Survival.ts"
import {
  CHARACTER_MEMORY_MS,
  CHUNK_SIZE,
  CHUNK_TILES,
  CHUNK_UNLOAD_MARGIN,
  FOG_COLOR,
  FURNITURE_MEMORY_MS,
  REMEMBERED_FOG_ALPHA,
  TILE_SIZE,
  VISION_INTERVAL_MS,
  VISION_RADIUS_TILES,
  WATCHTOWER_VISION_BONUS_TILES,
} from "../utils/constants.ts"
import type Character from "./Character.ts"
import { computeVisibility, tileKey, type VisionOrigin } from "./vision.ts"

const UNSEEN = 0
const REMEMBERED = 1
const VISIBLE = 2

type FogChunk = {
  cx: number
  cy: number
  context: CanvasRenderingContext2D
  image: ImageData
  texture: Texture
  sprite: Sprite
  states: Uint8Array
}

const origins: VisionOrigin[] = []
const red = (FOG_COLOR >> 16) & 255
const green = (FOG_COLOR >> 8) & 255
const blue = FOG_COLOR & 255

function chunkKey(cx: number, cy: number): string {
  return `${cx},${cy}`
}

/**
 * Line of sight of the survivors: hides what they cannot see, dims what they
 * remember, and fades out characters and furniture once out of sight.
 */
export default class FogOfWar {
  public readonly layer = new Container({ label: "fog" })

  private readonly _visible = new Set<number>()
  /**
   * Tiles drawn at least this clear (1: remembered, 2: visible) without
   * counting as seen: the roofs and fronts of houses seen from outside.
   */
  public readonly lifted = new Map<number, number>()
  private readonly _explored = new Map<string, Uint8Array>()
  private readonly _chunks = new Map<string, FogChunk>()
  private readonly _furnitureSeenAt = new Map<number, number>()
  private _cooldownMs = 0

  public constructor(private readonly _world: Survival) {}

  public isVisibleTile(tx: number, ty: number): boolean {
    return this._visible.has(tileKey(tx, ty))
  }

  public isVisible(position: PointData): boolean {
    return this.isVisibleTile(
      Math.floor(position.x / TILE_SIZE),
      Math.floor(position.y / TILE_SIZE),
    )
  }

  /**
   * 0: never seen, 1: remembered, 2: in sight (counting lifted tiles).
   */
  public tileState(tx: number, ty: number): number {
    const own = this.isVisibleTile(tx, ty)
      ? VISIBLE
      : this.isExplored(tx, ty)
        ? REMEMBERED
        : UNSEEN
    return Math.max(own, this.lifted.get(tileKey(tx, ty)) ?? UNSEEN)
  }

  /**
   * Explored tiles of a chunk (1 per explored tile), if any were seen.
   */
  public exploredChunk(cx: number, cy: number): Uint8Array | undefined {
    return this._explored.get(chunkKey(cx, cy))
  }

  public isExplored(tx: number, ty: number): boolean {
    const cx = Math.floor(tx / CHUNK_TILES)
    const cy = Math.floor(ty / CHUNK_TILES)
    const explored = this._explored.get(chunkKey(cx, cy))
    return (
      explored?.[
        (ty - cy * CHUNK_TILES) * CHUNK_TILES + tx - cx * CHUNK_TILES
      ] === 1
    )
  }

  /**
   * Recomputes the line of sight (throttled) and redraws the fog around
   * `view`; then fades remembered characters and furniture.
   */
  public update(view: Rectangle, deltaMs: number, force = false): void {
    this._cooldownMs -= deltaMs
    if (force || this._cooldownMs <= 0) {
      this._cooldownMs = VISION_INTERVAL_MS
      this._computeVisibility()
      this._syncChunks(view)
    }

    this._fadeCharacters(deltaMs)
    this._fadeProps()
  }

  public destroy(): void {
    for (const chunk of this._chunks.values()) this._destroyChunk(chunk)
    this._chunks.clear()
    this.layer.destroy({ children: true })
  }

  private _computeVisibility(): void {
    origins.length = 0
    for (const survivor of this._world.survivors) {
      if (!survivor.canAct) continue
      origins.push({
        tx: Math.floor(survivor.position.x / TILE_SIZE),
        ty: Math.floor(survivor.position.y / TILE_SIZE),
        radius: this._world.camp.nearWatchtower(survivor.position)
          ? VISION_RADIUS_TILES + WATCHTOWER_VISION_BONUS_TILES
          : VISION_RADIUS_TILES,
      })
    }

    const terrain = this._world.terrain
    computeVisibility(
      origins,
      VISION_RADIUS_TILES,
      terrain.isOpaqueTile,
      this._visible,
    )

    for (const key of this._visible) {
      const ty = (key % (1 << 21)) - (1 << 20)
      const tx = Math.round((key - ty - (1 << 20)) / (1 << 21)) - (1 << 20)
      const cx = Math.floor(tx / CHUNK_TILES)
      const cy = Math.floor(ty / CHUNK_TILES)
      const chunk = chunkKey(cx, cy)
      let explored = this._explored.get(chunk)
      if (!explored) {
        explored = new Uint8Array(CHUNK_TILES * CHUNK_TILES)
        this._explored.set(chunk, explored)
      }
      explored[(ty - cy * CHUNK_TILES) * CHUNK_TILES + tx - cx * CHUNK_TILES] =
        1
    }
  }

  private _syncChunks(view: Rectangle): void {
    const margin = CHUNK_UNLOAD_MARGIN
    const left = Math.floor(view.x / CHUNK_SIZE) - margin
    const top = Math.floor(view.y / CHUNK_SIZE) - margin
    const right = Math.floor((view.x + view.width) / CHUNK_SIZE) + margin
    const bottom = Math.floor((view.y + view.height) / CHUNK_SIZE) + margin

    for (const [key, chunk] of this._chunks) {
      if (
        chunk.cx < left ||
        chunk.cx > right ||
        chunk.cy < top ||
        chunk.cy > bottom
      ) {
        this._destroyChunk(chunk)
        this._chunks.delete(key)
      }
    }

    for (let cy = top; cy <= bottom; cy++) {
      for (let cx = left; cx <= right; cx++) {
        const key = chunkKey(cx, cy)
        let chunk = this._chunks.get(key)
        if (!chunk) {
          chunk = this._createChunk(cx, cy)
          this._chunks.set(key, chunk)
        }
        this._redraw(chunk)
      }
    }
  }

  private _createChunk(cx: number, cy: number): FogChunk {
    const canvas = document.createElement("canvas")
    canvas.width = CHUNK_TILES
    canvas.height = CHUNK_TILES
    const context = canvas.getContext("2d")
    if (!context) throw new Error("No 2d context for the fog")

    const image = context.createImageData(CHUNK_TILES, CHUNK_TILES)
    const texture = Texture.from(canvas)
    const sprite = new Sprite({
      texture,
      position: { x: cx * CHUNK_SIZE, y: cy * CHUNK_SIZE },
      scale: TILE_SIZE,
    })
    this.layer.addChild(sprite)

    const states = new Uint8Array(CHUNK_TILES * CHUNK_TILES).fill(255)
    return { cx, cy, context, image, texture, sprite, states }
  }

  private _redraw(chunk: FogChunk): void {
    const explored = this._explored.get(chunkKey(chunk.cx, chunk.cy))
    const baseX = chunk.cx * CHUNK_TILES
    const baseY = chunk.cy * CHUNK_TILES
    const data = chunk.image.data
    let changed = false

    for (let ly = 0; ly < CHUNK_TILES; ly++) {
      for (let lx = 0; lx < CHUNK_TILES; lx++) {
        const index = ly * CHUNK_TILES + lx
        const key = tileKey(baseX + lx, baseY + ly)
        const state = Math.max(
          this._visible.has(key)
            ? VISIBLE
            : explored?.[index] === 1
              ? REMEMBERED
              : UNSEEN,
          this.lifted.get(key) ?? UNSEEN,
        )
        if (chunk.states[index] === state) continue

        chunk.states[index] = state
        changed = true
        const offset = index * 4
        data[offset] = red
        data[offset + 1] = green
        data[offset + 2] = blue
        data[offset + 3] =
          state === VISIBLE
            ? 0
            : state === REMEMBERED
              ? Math.round(REMEMBERED_FOG_ALPHA * 255)
              : 255
      }
    }

    if (!changed) return
    chunk.context.putImageData(chunk.image, 0, 0)
    chunk.texture.source.update()
  }

  private _destroyChunk(chunk: FogChunk): void {
    chunk.sprite.destroy()
    chunk.texture.destroy(true)
  }

  private _fadeCharacters(deltaMs: number): void {
    for (const zombie of this._world.zombies) this._fade(zombie, deltaMs)
    for (const stranger of this._world.strangers) {
      this._fade(stranger, deltaMs)
    }
  }

  private _fade(character: Character, deltaMs: number): void {
    const seen = this.isVisible(character.position)
    character.seen = seen
    character.memoryMs = seen
      ? CHARACTER_MEMORY_MS
      : Math.max(0, character.memoryMs - deltaMs)

    const alpha = character.memoryMs / CHARACTER_MEMORY_MS
    character.container.alpha = alpha
    character.container.visible = alpha > 0
  }

  private _fadeProps(): void {
    const now = this._world.time

    this._world.terrain.forEachProp((tx, ty, sprite, isContainer) => {
      if (!isContainer) {
        sprite.alpha = this.isExplored(tx, ty) ? 1 : 0
        return
      }

      const key = tileKey(tx, ty)
      if (this.isVisibleTile(tx, ty)) this._furnitureSeenAt.set(key, now)
      const seenAt = this._furnitureSeenAt.get(key)
      sprite.alpha =
        seenAt === undefined
          ? 0
          : Math.max(0, 1 - (now - seenAt) / FURNITURE_MEMORY_MS)
    })
  }
}
