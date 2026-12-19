import type { Ticker } from "pixi.js"
import Entity from "../core/Entity.ts"
import type Survival from "../scenes/Survival.ts"
import {
  CHARACTER_COLLISION_OFFSET_Y,
  LEVEL_OFFSET_TILES,
  ROAD_SPACING,
  STOREY_HEIGHT,
  TILE_SIZE,
} from "../utils/constants.ts"
import { type Building, Ground } from "./generation.ts"
import { levelOf } from "./levels.ts"
import type { PoiKind } from "./roads.ts"
import { REMEMBERED_TINT } from "./Upright.ts"
import Volume from "./Volume.ts"
import { tileKey } from "./vision.ts"

const REFRESH_MS = 200
const FADE_PER_MS = 1 / 180

type RoofView = {
  building: Building
  volume: Volume
  /**
   * Seen from outside: shown whole while nobody sees inside.
   */
  closed: boolean
}

/**
 * Look of the special buildings (tiles `<frame>-<skin>` and a roof emblem);
 * the houses of towns keep the default plum walls and red roofs.
 */
const BUILDING_SKINS: Partial<Record<PoiKind, string>> = {
  metropolis: "city",
  hospital: "hospital",
  policeStation: "police",
  gasStation: "gas",
  school: "school",
  motel: "motel",
  militaryBase: "military",
  farm: "farm",
}

/**
 * Buildings seen in 2.5D: while no survivor has a line of sight inside, a
 * house shows whole, its front wall (one storey per floor) and its roof
 * standing above its walls and hiding what is inside or behind it. As soon
 * as someone sees in (through the door, a window or from inside), it opens
 * up to show its rooms.
 */
export default class Rooftops extends Entity {
  private readonly _views = new Map<Building, RoofView>()
  private _refreshMs = 0

  public constructor(private readonly _world: Survival) {
    super()
  }

  public override onUpdate(ticker: Ticker): void {
    this._refreshMs -= ticker.deltaMS
    if (this._refreshMs <= 0) {
      this._refreshMs = REFRESH_MS
      this._refresh()
    }
    const step = ticker.deltaMS * FADE_PER_MS
    for (const view of this._views.values()) {
      const target = view.closed ? 1 : 0
      const volume = view.volume
      volume.alpha =
        volume.alpha < target
          ? Math.min(target, volume.alpha + step)
          : Math.max(target, volume.alpha - step)
      volume.renderable = volume.alpha > 0
    }
  }

  public override onDestroy(): void {
    for (const view of this._views.values()) this._remove(view)
    this._views.clear()
  }

  private _refresh(): void {
    const world = this._world
    const view = world.camera.view
    const upstairs = levelOf(view.x) > 0
    const seen = new Set<Building>()
    world.fog.lifted.clear()
    if (!upstairs) {
      const margin = TILE_SIZE * 4
      const block = ROAD_SPACING * TILE_SIZE
      const bx0 = Math.floor((view.x - margin) / block)
      const bx1 = Math.floor((view.x + view.width + margin) / block)
      const by0 = Math.floor((view.y - margin) / block)
      const by1 = Math.floor((view.y + view.height + margin) / block)
      for (let by = by0; by <= by1; by++) {
        for (let bx = bx0; bx <= bx1; bx++) {
          for (const building of world.terrain.generator.buildingsInBlock(
            bx,
            by,
          )) {
            seen.add(building)
            let roof = this._views.get(building)
            if (!roof) {
              roof = this._create(building)
              this._views.set(building, roof)
            }
            roof.closed = !this._seenInside(building)
            if (roof.closed) this._lift(building)
          }
        }
      }
    }
    for (const [building, roof] of this._views) {
      if (seen.has(building)) continue
      this._remove(roof)
      this._views.delete(building)
    }
  }

  /**
   * A closed house seen from outside shows whole, as clear as its
   * clearest outer wall.
   */
  private _lift(building: Building): void {
    const fog = this._world.fog
    let state = 0
    const right = building.x + building.width - 1
    const bottom = building.y + building.height - 1
    for (let tx = building.x; tx <= right && state < 2; tx++) {
      for (let ty = building.y; ty <= bottom && state < 2; ty++) {
        if (
          tx !== building.x &&
          tx !== right &&
          ty !== building.y &&
          ty !== bottom
        ) {
          continue
        }
        if (fog.isVisibleTile(tx, ty)) state = 2
        else if (state === 0 && fog.isExplored(tx, ty)) state = 1
      }
    }
    if (state === 0) return
    const top = building.y - building.levels.length
    for (let ty = top; ty <= bottom; ty++) {
      for (let tx = building.x; tx <= right; tx++) {
        const key = tileKey(tx, ty)
        fog.lifted.set(key, Math.max(fog.lifted.get(key) ?? 0, state))
      }
    }
  }

  private _seenInside(building: Building): boolean {
    const world = this._world
    for (const survivor of world.survivors) {
      if (!survivor.canAct || levelOf(survivor.position.x) > 0) continue
      const tx = Math.floor(survivor.position.x / TILE_SIZE)
      const ty = Math.floor(
        (survivor.position.y + CHARACTER_COLLISION_OFFSET_Y) / TILE_SIZE,
      )
      if (
        tx >= building.x &&
        ty >= building.y &&
        tx < building.x + building.width &&
        ty < building.y + building.height
      ) {
        return true
      }
    }
    for (let ty = building.y + 1; ty < building.y + building.height - 1; ty++) {
      for (
        let tx = building.x + 1;
        tx < building.x + building.width - 1;
        tx++
      ) {
        if (world.fog.isVisibleTile(tx, ty)) return true
      }
    }
    return false
  }

  private _remove(view: RoofView): void {
    view.volume.destroy()
  }

  private _create(building: Building): RoofView {
    const world = this._world
    const generator = world.terrain.generator
    const sheet = world.terrain.sheet
    const skin = BUILDING_SKINS[building.place]
    const texture = (name: string) => {
      const skinned =
        skin && !name.startsWith("roof-emblem")
          ? sheet.textures[`tiles-${name}-${skin}`]
          : undefined
      const frame = skinned ?? sheet.textures[`tiles-${name}`]
      if (!frame) throw new Error(`Missing tile texture ${name}`)
      return frame
    }
    const T = TILE_SIZE
    const floors = building.levels.length
    const height = floors * STOREY_HEIGHT
    const x0 = building.x * T
    const x1 = (building.x + building.width) * T
    const y0 = building.y * T
    const y1 = (building.y + building.height) * T
    const right = building.x + building.width - 1
    const southRow = building.y + building.height - 1
    const volume = new Volume(sheet.textureSource, REMEMBERED_TINT)
    volume.label = "house"
    volume.zIndex = y1 + 0.5

    const wallFrame = (tx: number, ty: number, floor: number) => {
      const layout = building.levels[floor]
      const ground =
        layout?.[(ty - building.y) * building.width + tx - building.x] ??
        Ground.Wall
      if (ground !== Ground.Window) return "facade-wall"
      const lit = generator.variantAt(tx + floor * LEVEL_OFFSET_TILES, ty) === 0
      return lit ? "facade-window-lit" : "facade-window-dim"
    }

    for (let floor = 0; floor < floors; floor++) {
      const top = (floor + 1) * STOREY_HEIGHT
      const bottom = floor * STOREY_HEIGHT
      for (let ty = building.y; ty <= southRow; ty++) {
        const north = ty * T
        const south = north + T
        volume.add(
          texture(wallFrame(building.x, ty, floor)),
          [
            x0,
            north,
            top,
            x0,
            south,
            top,
            x0,
            south,
            bottom,
            x0,
            north,
            bottom,
          ],
          building.x,
          ty,
          -1,
        )
        volume.add(
          texture(wallFrame(right, ty, floor)),
          [
            x1,
            south,
            top,
            x1,
            north,
            top,
            x1,
            north,
            bottom,
            x1,
            south,
            bottom,
          ],
          right,
          ty,
          1,
        )
      }
      for (let tx = building.x; tx <= right; tx++) {
        const ground =
          building.levels[floor]?.[
            (building.height - 1) * building.width + tx - building.x
          ] ?? Ground.Wall
        let frame = wallFrame(tx, southRow, floor)
        if (ground === Ground.Floor) {
          frame =
            generator.groundAt(tx - 1, southRow) !== Ground.Floor
              ? "facade-door-l"
              : "facade-door-r"
        }
        const left = tx * T
        volume.add(
          texture(frame),
          [
            left,
            y1,
            top,
            left + T,
            y1,
            top,
            left + T,
            y1,
            bottom,
            left,
            y1,
            bottom,
          ],
          tx,
          southRow,
        )
      }
    }

    const ridge = Math.floor(building.height / 2)
    const emblemX = building.x + Math.floor(building.width / 2)
    const emblem = skin && skin !== "city" ? `roof-emblem-${skin}` : null
    for (let row = 0; row < building.height; row++) {
      const frame =
        row === ridge ? "roof-ridge" : row < ridge ? "roof-n" : "roof-s"
      const north = y0 + row * T
      for (let tx = building.x; tx <= right; tx++) {
        const left = tx * T
        volume.add(
          texture(emblem && row === ridge && tx === emblemX ? emblem : frame),
          [
            left,
            north,
            height,
            left + T,
            north,
            height,
            left + T,
            north + T,
            height,
            left,
            north + T,
            height,
          ],
          tx,
          building.y + row,
        )
      }
    }
    world.characterStage.addChild(volume)
    return { building, volume, closed: true }
  }
}
