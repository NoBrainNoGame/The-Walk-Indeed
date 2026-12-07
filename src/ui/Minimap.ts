import { Container, Graphics, Sprite, Texture, type Ticker } from "pixi.js"
import { sfx } from "../audio/sfx.ts"
import Entity from "../core/Entity.ts"
import { input } from "../core/input.ts"
import { pixi } from "../core/pixi.ts"
import type Survival from "../scenes/Survival.ts"
import { CHUNK_TILES, FOG_COLOR, TILE_SIZE } from "../utils/constants.ts"
import { GameAction } from "../utils/enums.ts"
import { Ground, Prop } from "../world/generation.ts"
import { memberColor } from "../world/PlanMarkers.ts"
import { palette } from "./palette.ts"
import { pixelText } from "./pixelFont.ts"
import { HUD_MARGIN, troopListBottom } from "./SurvivalHud.ts"

const MINI_TILES = 56
const MINI_PIXELS = 3
const LARGE_TILES = 150
const REDRAW_MS = 250
const REMEMBERED = 0.55

const groundColors: Record<number, number> = {
  [Ground.Grass]: 0x2f4a3a,
  [Ground.Forest]: 0x223c2e,
  [Ground.Dirt]: 0x4e3e34,
  [Ground.Sand]: 0x6e6452,
  [Ground.Water]: 0x1e2e62,
  [Ground.Road]: 0x3c3650,
  [Ground.Floor]: 0x6e4c3a,
  [Ground.Wall]: 0xa08ad0,
  [Ground.Window]: 0xf2c45a,
  [Ground.BrokenWindow]: 0x6a5a88,
  [Ground.Stairs]: 0xd8cce8,
  [Ground.Void]: 0x150f1e,
}

const propColors: Record<number, number> = {
  [Prop.Tree]: 0x14301e,
  [Prop.Pine]: 0x10281a,
  [Prop.Rock]: 0x6a6a78,
  [Prop.Cabinet]: 0x9a6a40,
  [Prop.Fridge]: 0xb8aec8,
  [Prop.Crate]: 0x9a6a40,
}

type MapView = {
  container: Container
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
  image: ImageData
  texture: Texture
  sprite: Sprite
  markers: Graphics
  frame: Graphics
  tiles: number
  pixels: number
}

function createView(tiles: number, pixels: number): MapView {
  const canvas = document.createElement("canvas")
  canvas.width = tiles
  canvas.height = tiles
  const context = canvas.getContext("2d") as CanvasRenderingContext2D
  const image = context.createImageData(tiles, tiles)
  const texture = Texture.from(canvas)
  texture.source.scaleMode = "nearest"
  const sprite = new Sprite(texture)
  sprite.scale.set(pixels)
  const container = new Container()
  const frame = new Graphics()
  const markers = new Graphics()
  container.addChild(frame, sprite, markers)
  return {
    container,
    canvas,
    context,
    image,
    texture,
    sprite,
    markers,
    frame,
    tiles,
    pixels,
  }
}

/**
 * Map of what the troop has explored, drawn one pixel per tile: a small
 * one under the troop list, and a large one opened with `M` or by clicking
 * the small one (`M`, `Esc` or a click closes it). Members, camp,
 * vehicles and the zombies and strangers in sight are marked on it.
 */
export default class Minimap extends Entity {
  public readonly container = new Container({ label: "minimap" })
  private readonly _mini = createView(MINI_TILES, MINI_PIXELS)
  private _large: MapView | null = null
  private readonly _largeLayer = new Container({ label: "map" })
  private readonly _backdrop = new Graphics()
  private readonly _title = pixelText({ text: "MAP · M TO CLOSE", scale: 2 })
  private _redrawMs = 0
  private _open = false

  public constructor(private readonly _world: Survival) {
    super()
    const mini = this._mini.container
    mini.eventMode = "static"
    mini.cursor = "pointer"
    mini.on("pointertap", () => this.toggle())
    this._largeLayer.eventMode = "static"
    this._largeLayer.on("pointertap", () => this.toggle())
    this._largeLayer.visible = false
    this._title.tint = palette.active
    this._largeLayer.addChild(this._backdrop, this._title)
    this.container.addChild(mini, this._largeLayer)
  }

  public get isOpen(): boolean {
    return this._open
  }

  public toggle(): void {
    this._open = !this._open
    ;(this._open ? sfx.open : sfx.close)()
    this._largeLayer.visible = this._open
    this._redrawMs = 0
    if (this._open) this._world.container.addChild(this.container)
  }

  public override async onSetup(): Promise<void> {
    this._world.container.addChild(this.container)
  }

  public override onUpdate(ticker: Ticker): void {
    const world = this._world
    if (world.isGameOver) {
      this.container.visible = false
      return
    }
    this.container.visible = true
    if (input.isActionJustPressed(GameAction.Map)) this.toggle()
    if (this._open && input.isActionJustPressed(GameAction.Cancel)) {
      this.toggle()
    }

    const { width, height } = pixi.screen
    const size = MINI_TILES * MINI_PIXELS
    this._mini.container.position.set(
      width - HUD_MARGIN - size,
      troopListBottom(world.survivors.length) + 4,
    )

    if (this._open) this._layoutLarge(width, height)

    this._redrawMs -= ticker.deltaMS
    if (this._redrawMs > 0) return
    this._redrawMs = REDRAW_MS
    this._draw(this._mini)
    if (this._open && this._large) this._draw(this._large)
  }

  public override onDestroy(): void {
    for (const view of [this._mini, this._large]) {
      if (!view) continue
      view.texture.destroy(true)
    }
    this.container.destroy({ children: true })
  }

  private _layoutLarge(width: number, height: number): void {
    const room = Math.min(width, height) - 120
    const pixels = Math.max(2, Math.floor(room / LARGE_TILES))
    const tiles = Math.floor(room / pixels)
    if (!this._large || this._large.tiles !== tiles) {
      if (this._large) {
        this._large.texture.destroy(true)
        this._large.container.destroy({ children: true })
      }
      this._large = createView(tiles, pixels)
      this._largeLayer.addChild(this._large.container)
      this._redrawMs = 0
    }
    const size = tiles * pixels
    this._backdrop
      .clear()
      .rect(0, 0, width, height)
      .fill({ color: palette.outline, alpha: 0.75 })
    this._large.container.position.set(
      Math.round((width - size) / 2),
      Math.round((height - size) / 2) + 12,
    )
    this._title.position.set(
      Math.round((width - this._title.width) / 2),
      this._large.container.y - 28,
    )
  }

  private _draw(view: MapView): void {
    const world = this._world
    const center = world.leader?.position ?? world.camera.position
    const tiles = view.tiles
    const left = Math.floor(center.x / TILE_SIZE) - Math.floor(tiles / 2)
    const top = Math.floor(center.y / TILE_SIZE) - Math.floor(tiles / 2)
    const data = view.image.data
    const fog = world.fog
    const terrain = world.terrain
    const fogRed = (FOG_COLOR >> 16) & 255
    const fogGreen = (FOG_COLOR >> 8) & 255
    const fogBlue = FOG_COLOR & 255

    for (let y = 0; y < tiles; y++) {
      const ty = top + y
      const cy = Math.floor(ty / CHUNK_TILES)
      const ly = ty - cy * CHUNK_TILES
      let cx = Number.NaN
      let explored: Uint8Array | undefined
      let chunk: ReturnType<typeof terrain.chunk> | null = null
      for (let x = 0; x < tiles; x++) {
        const tx = left + x
        const tcx = Math.floor(tx / CHUNK_TILES)
        if (tcx !== cx) {
          cx = tcx
          explored = fog.exploredChunk(cx, cy)
          chunk = explored ? terrain.chunk(cx, cy) : null
        }
        const index = ly * CHUNK_TILES + tx - cx * CHUNK_TILES
        const offset = (y * tiles + x) * 4
        data[offset + 3] = 255
        if (!chunk || explored?.[index] !== 1) {
          data[offset] = fogRed
          data[offset + 1] = fogGreen
          data[offset + 2] = fogBlue
          continue
        }
        const prop = chunk.props[index] ?? 0
        const color =
          prop !== 0
            ? (propColors[prop] ?? 0)
            : (groundColors[chunk.ground[index] ?? 0] ?? 0)
        const shade = fog.isVisibleTile(tx, ty) ? 1 : REMEMBERED
        data[offset] = ((color >> 16) & 255) * shade
        data[offset + 1] = ((color >> 8) & 255) * shade
        data[offset + 2] = (color & 255) * shade
      }
    }
    view.context.putImageData(view.image, 0, 0)
    view.texture.source.update()

    const size = tiles * view.pixels
    view.frame
      .clear()
      .rect(-2, -2, size + 4, size + 4)
      .fill(palette.panel)
      .stroke({ color: palette.plum, width: 2, alignment: 1 })

    const markers = view.markers.clear()
    const dot = (px: number, py: number, color: number, radius: number) => {
      const x = (px / TILE_SIZE - left) * view.pixels
      const y = (py / TILE_SIZE - top) * view.pixels
      if (x < 0 || y < 0 || x > size || y > size) return
      markers.rect(
        Math.round(x - radius),
        Math.round(y - radius),
        radius * 2,
        radius * 2,
      )
      markers.fill(color)
    }
    const big = view.pixels > MINI_PIXELS ? 1 : 0
    for (const site of world.camp.sites) {
      dot(site.position.x, site.position.y, palette.moon, 2 + big)
    }
    for (const vehicle of world.vehicles) {
      if (vehicle.isDestroyed) continue
      const tx = Math.floor(vehicle.position.x / TILE_SIZE)
      const ty = Math.floor(vehicle.position.y / TILE_SIZE)
      if (!fog.isExplored(tx, ty)) continue
      dot(vehicle.position.x, vehicle.position.y, palette.idle, 2 + big)
    }
    for (const zombie of world.zombies) {
      if (
        zombie.isDestroyed ||
        !zombie.seen ||
        !fog.isVisible(zombie.position)
      ) {
        continue
      }
      dot(zombie.position.x, zombie.position.y, palette.title, 1 + big)
    }
    for (const stranger of world.strangers) {
      if (!stranger.canAct || !fog.isVisible(stranger.position)) continue
      dot(
        stranger.position.x,
        stranger.position.y,
        stranger.hostile ? palette.title : palette.active,
        2 + big,
      )
    }
    world.survivors.forEach((survivor, index) => {
      if (!survivor.canAct) return
      dot(
        survivor.position.x,
        survivor.position.y,
        survivor.selected ? palette.good : memberColor(index),
        2 + big,
      )
    })
  }
}
