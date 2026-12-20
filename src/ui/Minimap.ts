import { Container, Graphics, Sprite, Texture, type Ticker } from "pixi.js"
import { sfx } from "../audio/sfx.ts"
import Entity from "../core/Entity.ts"
import { input } from "../core/input.ts"
import { pixi } from "../core/pixi.ts"
import type Survival from "../scenes/Survival.ts"
import {
  CHUNK_TILES,
  FOG_COLOR,
  MAP_PAGE_TILES,
  TILE_SIZE,
} from "../utils/constants.ts"
import { GameAction } from "../utils/enums.ts"
import { Ground, Prop } from "../world/generation.ts"
import { memberColor } from "../world/PlanMarkers.ts"
import { palette } from "./palette.ts"
import { pixelText } from "./pixelFont.ts"
import { HUD_MARGIN, troopListBottom } from "./SurvivalHud.ts"

const MINI_TILES = 56
const MINI_PIXELS = 3
/**
 * Screen pixels per tile on the large map, from far to close.
 */
const ZOOMS = [0.125, 0.25, 0.5, 1, 2, 3, 4, 6, 8, 12] as const
const DRAG_THRESHOLD = 4
const SKETCH_ROAD = 0x8a7a9c
const SKETCH_BUILDING = 0xa08ad0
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

type Page = {
  roads: { points: { x: number; y: number }[]; width: number }[]
  rects: { x: number; y: number; width: number; height: number }[]
  buildings: { x: number; y: number; width: number; height: number }[]
}

type MapView = {
  container: Container
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
  image: ImageData
  texture: Texture
  sprite: Sprite
  markers: Graphics
  sketch: Graphics
  clip: Graphics
  frame: Graphics
  tiles: number
  rows: number
  pixels: number
  /**
   * Tiles per canvas pixel (more than one when zoomed far out).
   */
  stride: number
}

function createView(
  tiles: number,
  pixels: number,
  rows = tiles,
  stride = 1,
): MapView {
  const canvas = document.createElement("canvas")
  canvas.width = tiles
  canvas.height = rows
  const context = canvas.getContext("2d") as CanvasRenderingContext2D
  const image = context.createImageData(tiles, rows)
  const texture = Texture.from(canvas)
  texture.source.scaleMode = "nearest"
  const sprite = new Sprite(texture)
  sprite.scale.set(pixels)
  const container = new Container()
  const frame = new Graphics()
  const markers = new Graphics()
  const sketch = new Graphics()
  const clip = new Graphics()
  sketch.mask = clip
  container.addChild(frame, sprite, sketch, clip, markers)
  return {
    container,
    canvas,
    context,
    image,
    texture,
    sprite,
    markers,
    sketch,
    clip,
    frame,
    tiles,
    rows,
    pixels,
    stride,
  }
}

/**
 * Map of what the troop has explored, drawn one pixel per tile: a small
 * one under the troop list, and a large one opened with `M` or by clicking
 * the small one. The large map zooms with the wheel (towards the pointer)
 * and pans by dragging; `M`, `Esc` or a click outside it closes it.
 * Members, camp, vehicles, the zombies and strangers in sight, and the
 * names of the places discovered are marked on it.
 */
export default class Minimap extends Entity {
  public readonly container = new Container({ label: "minimap" })
  private readonly _mini = createView(MINI_TILES, MINI_PIXELS)
  private _large: MapView | null = null
  private readonly _largeLayer = new Container({ label: "map" })
  private readonly _backdrop = new Graphics()
  private readonly _title = pixelText({
    text: "MAP · WHEEL: ZOOM · DRAG: MOVE · M: CLOSE",
    scale: 2,
  })
  private readonly _labels = new Container({ label: "place names" })
  private _redrawMs = 0
  private _open = false
  private readonly _pages = new Map<string, Page>()
  private _zoom = 4
  private readonly _center = { x: 0, y: 0 }
  private _drag: { x: number; y: number; cx: number; cy: number } | null = null
  private _dragged = false
  private readonly _onWheel = (event: WheelEvent) => {
    if (!this._open || !this._large) return
    event.preventDefault()
    const rect = pixi.canvas.getBoundingClientRect()
    const scaleX = pixi.screen.width / rect.width
    const scaleY = pixi.screen.height / rect.height
    this._zoomAt(
      (event.clientX - rect.left) * scaleX,
      (event.clientY - rect.top) * scaleY,
      event.deltaY < 0 ? 1 : -1,
    )
  }

  public constructor(private readonly _world: Survival) {
    super()
    const mini = this._mini.container
    mini.eventMode = "static"
    mini.cursor = "pointer"
    mini.on("pointertap", () => this.toggle())
    this._largeLayer.eventMode = "static"
    this._largeLayer.on("pointerdown", (event) => {
      this._drag = {
        x: event.global.x,
        y: event.global.y,
        cx: this._center.x,
        cy: this._center.y,
      }
      this._dragged = false
    })
    this._largeLayer.on("globalpointermove", (event) => {
      const drag = this._drag
      if (!drag || !this._open) return
      const dx = event.global.x - drag.x
      const dy = event.global.y - drag.y
      if (!this._dragged && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
      this._dragged = true
      const zoom = ZOOMS[this._zoom] ?? 2
      this._center.x = drag.cx - dx / zoom
      this._center.y = drag.cy - dy / zoom
      this._redrawMs = 0
    })
    const release = () => {
      this._drag = null
    }
    this._largeLayer.on("pointerup", release)
    this._largeLayer.on("pointerupoutside", release)
    this._largeLayer.on("pointertap", (event) => {
      if (this._dragged) {
        this._dragged = false
        return
      }
      const map = this._large?.container
      if (!map) return
      const inside =
        event.global.x >= map.x &&
        event.global.y >= map.y &&
        event.global.x <= map.x + map.width &&
        event.global.y <= map.y + map.height
      if (!inside) this.toggle()
    })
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
    this._drag = null
    if (this._open) {
      const focus = this._world.leader?.position ?? this._world.camera.position
      this._center.x = focus.x / TILE_SIZE
      this._center.y = focus.y / TILE_SIZE
      this._world.container.addChild(this.container)
    }
  }

  public override async onSetup(): Promise<void> {
    this._world.container.addChild(this.container)
    pixi.canvas.addEventListener("wheel", this._onWheel, { passive: false })
  }

  /**
   * Zooms the large map in (`step` > 0) or out, keeping the tile under the
   * screen point (x, y) where it is.
   */
  private _zoomAt(x: number, y: number, step: number): void {
    const map = this._large?.container
    if (!map) return
    const next = Math.max(0, Math.min(ZOOMS.length - 1, this._zoom + step))
    if (next === this._zoom) return
    const before = ZOOMS[this._zoom] ?? 2
    const after = ZOOMS[next] ?? 2
    const view = this._large
    if (!view) return
    const offsetX = x - map.x - (view.tiles * view.pixels) / 2
    const offsetY = y - map.y - (view.rows * view.pixels) / 2
    this._center.x += offsetX / before - offsetX / after
    this._center.y += offsetY / before - offsetY / after
    this._zoom = next
    this._redrawMs = 0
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
    const focus = world.leader?.position ?? world.camera.position
    this._draw(this._mini, focus.x / TILE_SIZE, focus.y / TILE_SIZE)
    if (this._open && this._large) {
      this._draw(this._large, this._center.x, this._center.y)
      this._drawLabels(this._large)
    }
  }

  public override onDestroy(): void {
    pixi.canvas.removeEventListener("wheel", this._onWheel)
    for (const view of [this._mini, this._large]) {
      if (!view) continue
      view.texture.destroy(true)
    }
    this.container.destroy({ children: true })
  }

  private _layoutLarge(width: number, height: number): void {
    const zoom = ZOOMS[this._zoom] ?? 2
    const pixels = Math.max(1, zoom)
    const stride = Math.max(1, 1 / zoom)
    const roomWidth = width - 80
    const roomHeight = height - 120
    const tiles = Math.floor(roomWidth / pixels)
    const rows = Math.floor(roomHeight / pixels)
    const view = this._large
    if (
      !view ||
      view.tiles !== tiles ||
      view.rows !== rows ||
      view.pixels !== pixels ||
      view.stride !== stride
    ) {
      if (view) {
        view.texture.destroy(true)
        view.container.destroy({ children: true })
      }
      this._large = createView(tiles, pixels, rows, stride)
      this._largeLayer.addChild(this._large.container, this._labels)
      this._redrawMs = 0
    }
    const large = this._large
    if (!large) return
    this._backdrop
      .clear()
      .rect(0, 0, width, height)
      .fill({ color: palette.outline, alpha: 0.75 })
    large.container.position.set(
      Math.round((width - tiles * pixels) / 2),
      Math.round((height - rows * pixels) / 2) + 12,
    )
    this._labels.position.copyFrom(large.container.position)
    this._title.position.set(
      Math.round((width - this._title.width) / 2),
      large.container.y - 28,
    )
  }

  /**
   * Names of the discovered places (their centre explored) on the map.
   */
  private _drawLabels(view: MapView): void {
    for (const child of this._labels.removeChildren()) child.destroy()
    const pixels = view.pixels / view.stride
    const left = this._center.x - (view.tiles * view.stride) / 2
    const top = this._center.y - (view.rows * view.stride) / 2
    const roads = this._world.terrain.generator.roads
    const seen = new Set<string>()
    const step = 420
    const spanX = view.tiles * view.stride
    const spanY = view.rows * view.stride
    for (let y = top - step; y < top + spanY + step; y += step) {
      for (let x = left - step; x < left + spanX + step; x += step) {
        for (const poi of roads.poisNear(x, y, step)) {
          const key = `${poi.kind}${poi.cx},${poi.cy}`
          if (seen.has(key)) continue
          seen.add(key)
          const page = `${Math.floor(poi.x / MAP_PAGE_TILES)},${Math.floor(poi.y / MAP_PAGE_TILES)}`
          if (
            !this._world.atlas.has(page) &&
            !this._world.fog.isExplored(Math.round(poi.x), Math.round(poi.y))
          ) {
            continue
          }
          const sx = (poi.x - left) * pixels
          const sy = (poi.y - top) * pixels
          if (
            sx < 0 ||
            sy < 0 ||
            sx > view.tiles * pixels ||
            sy > view.rows * pixels
          ) {
            continue
          }
          const label = pixelText({ text: poi.name.toUpperCase(), scale: 1 })
          label.tint = palette.active
          label.position.set(
            Math.round(sx - label.width / 2),
            Math.round(sy - 14),
          )
          this._labels.addChild(label)
        }
      }
    }
  }

  /**
   * Roads and buildings of a revealed atlas page, read once from the
   * world generator.
   */
  private _page(key: string): Page {
    const cached = this._pages.get(key)
    if (cached) return cached
    const [px = 0, py = 0] = key.split(",").map(Number)
    const x0 = px * MAP_PAGE_TILES
    const y0 = py * MAP_PAGE_TILES
    const x1 = x0 + MAP_PAGE_TILES
    const y1 = y0 + MAP_PAGE_TILES
    const generator = this._world.terrain.generator
    const page: Page = { roads: [], rects: [], buildings: [] }
    const inside = (point: { x: number; y: number }) =>
      point.x >= x0 - 4 &&
      point.x <= x1 + 4 &&
      point.y >= y0 - 4 &&
      point.y <= y1 + 4
    for (const shape of generator.roads.shapesIn(x0, y0, x1, y1)) {
      if (shape.rect) {
        page.rects.push(shape.rect)
        continue
      }
      let run: { x: number; y: number }[] = []
      for (const point of shape.points) {
        if (inside(point)) run.push(point)
        else if (run.length > 0) {
          page.roads.push({ points: run, width: shape.halfWidth * 2 + 1 })
          run = []
        }
      }
      if (run.length > 1) {
        page.roads.push({ points: run, width: shape.halfWidth * 2 + 1 })
      }
    }
    const center = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }
    for (const poi of generator.roads.poisNear(
      center.x,
      center.y,
      MAP_PAGE_TILES,
    )) {
      for (const building of generator.buildingsOf(poi)) {
        if (inside(building)) page.buildings.push(building)
      }
    }
    this._pages.set(key, page)
    return page
  }

  /**
   * What the map pieces show: roads and buildings of the revealed pages,
   * drawn like ink on the map, explored or not.
   */
  private _drawAtlas(view: MapView, left: number, top: number): void {
    const sketch = view.sketch.clear()
    const atlas = this._world.atlas
    if (atlas.size === 0) return
    const scale = view.pixels / view.stride
    const spanX = view.tiles * view.stride
    const spanY = view.rows * view.stride
    const sx = (x: number) => (x + 0.5 - left) * scale
    const sy = (y: number) => (y + 0.5 - top) * scale
    for (const key of atlas) {
      const [px = 0, py = 0] = key.split(",").map(Number)
      const x0 = px * MAP_PAGE_TILES
      const y0 = py * MAP_PAGE_TILES
      if (
        x0 > left + spanX ||
        y0 > top + spanY ||
        x0 + MAP_PAGE_TILES < left ||
        y0 + MAP_PAGE_TILES < top
      ) {
        continue
      }
      const page = this._page(key)
      sketch
        .rect(
          (x0 - left) * scale,
          (y0 - top) * scale,
          MAP_PAGE_TILES * scale,
          MAP_PAGE_TILES * scale,
        )
        .stroke({ color: palette.plum, width: 1 })
      const step = Math.max(1, Math.round(2 / scale))
      for (const road of page.roads) {
        const first = road.points[0]
        if (!first) continue
        sketch.moveTo(sx(first.x), sy(first.y))
        for (let i = step; i < road.points.length; i += step) {
          const point = road.points[i]
          if (point) sketch.lineTo(sx(point.x), sy(point.y))
        }
        const last = road.points[road.points.length - 1]
        if (last) sketch.lineTo(sx(last.x), sy(last.y))
        sketch.stroke({
          color: SKETCH_ROAD,
          width: Math.max(1, Math.min(8, road.width * scale)),
          cap: "round",
          join: "round",
        })
      }
      for (const rect of [...page.rects, ...page.buildings]) {
        sketch.rect(
          (rect.x - left) * scale,
          (rect.y - top) * scale,
          Math.max(1, rect.width * scale),
          Math.max(1, rect.height * scale),
        )
      }
      sketch.fill(SKETCH_BUILDING)
    }
    view.clip
      .clear()
      .rect(0, 0, view.tiles * view.pixels, view.rows * view.pixels)
      .fill(0xffffff)
  }

  private _draw(view: MapView, centerX: number, centerY: number): void {
    const world = this._world
    const tiles = view.tiles
    const rows = view.rows
    const stride = view.stride
    const left = Math.floor(centerX - (tiles * stride) / 2)
    const top = Math.floor(centerY - (rows * stride) / 2)
    const data = view.image.data
    const fog = world.fog
    const terrain = world.terrain
    const fogRed = (FOG_COLOR >> 16) & 255
    const fogGreen = (FOG_COLOR >> 8) & 255
    const fogBlue = FOG_COLOR & 255

    for (let y = 0; y < rows; y++) {
      const ty = top + y * stride
      const cy = Math.floor(ty / CHUNK_TILES)
      const ly = ty - cy * CHUNK_TILES
      let cx = Number.NaN
      let explored: Uint8Array | undefined
      let chunk: ReturnType<typeof terrain.chunk> | null = null
      for (let x = 0; x < tiles; x++) {
        const tx = left + x * stride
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
    this._drawAtlas(view, left, top)

    const size = tiles * view.pixels
    const height = rows * view.pixels
    view.frame
      .clear()
      .rect(-2, -2, size + 4, height + 4)
      .fill(palette.panel)
      .stroke({ color: palette.plum, width: 2, alignment: 1 })

    const markers = view.markers.clear()
    const dot = (px: number, py: number, color: number, radius: number) => {
      const x = ((px / TILE_SIZE - left) / stride) * view.pixels
      const y = ((py / TILE_SIZE - top) / stride) * view.pixels
      if (x < 0 || y < 0 || x > size || y > height) return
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
