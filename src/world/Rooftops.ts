import { Container, Graphics, Sprite, type Ticker } from "pixi.js"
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
import { tileKey } from "./vision.ts"

const REFRESH_MS = 200
const FADE_PER_MS = 1 / 180
const OUTLINE = 0x0b0716

type RoofView = {
  building: Building
  /**
   * One upright strip per row of tiles (the front, then each roof row),
   * each planted on its own row so the roof follows the ground's tilt.
   */
  parts: Container[]
  alpha: number
  /**
   * Seen from outside: shown whole while nobody sees inside.
   */
  closed: boolean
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
      view.alpha =
        view.alpha < target
          ? Math.min(target, view.alpha + step)
          : Math.max(target, view.alpha - step)
      for (const part of view.parts) {
        part.alpha = view.alpha
        part.visible = view.alpha > 0
      }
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
    for (const part of view.parts) part.destroy({ children: true })
  }

  private _create(building: Building): RoofView {
    const world = this._world
    const sheet = world.terrain.sheet
    const texture = (name: string) => sheet.textures[`tiles-${name}`]
    const floors = building.levels.length
    const height = floors * STOREY_HEIGHT
    const left = building.x * TILE_SIZE
    const width = building.width * TILE_SIZE
    const bottom = (building.y + building.height) * TILE_SIZE
    const parts: Container[] = []
    const strip = (rowBottom: number) => {
      const part = new Container({
        label: "rooftop",
        position: { x: left, y: rowBottom },
        zIndex: bottom + 0.5,
        cullable: true,
      })
      parts.push(part)
      return part
    }

    const front = strip(bottom)
    const southRow = building.y + building.height - 1
    for (let floor = 0; floor < floors; floor++) {
      const layout = building.levels[floor]
      for (let i = 0; i < building.width; i++) {
        const tx = building.x + i
        const ground =
          layout?.[(building.height - 1) * building.width + i] ?? Ground.Wall
        let frame = "facade-wall"
        if (ground === Ground.Window) {
          const lit =
            world.terrain.generator.variantAt(
              tx + floor * LEVEL_OFFSET_TILES,
              southRow,
            ) === 0
          frame = lit ? "facade-window-lit" : "facade-window-dim"
        } else if (ground === Ground.Floor) {
          const leftHalf =
            world.terrain.generator.groundAt(tx - 1, southRow) !== Ground.Floor
          frame = leftHalf ? "facade-door-l" : "facade-door-r"
        }
        front.addChild(
          new Sprite({
            texture: texture(frame),
            position: { x: i * TILE_SIZE, y: -(floor + 1) * STOREY_HEIGHT },
          }),
        )
      }
    }

    const roofTop = building.y * TILE_SIZE - height
    const rows = building.height
    const ridge = Math.floor(rows / 2)
    for (let row = 0; row < rows; row++) {
      const frame =
        row === ridge ? "roof-ridge" : row < ridge ? "roof-n" : "roof-s"
      const part = strip(roofTop + (row + 1) * TILE_SIZE)
      for (let i = 0; i < building.width; i++) {
        part.addChild(
          new Sprite({
            texture: texture(frame),
            position: { x: i * TILE_SIZE, y: -TILE_SIZE },
          }),
        )
      }
      const outline = new Graphics()
      outline
        .rect(-3, -TILE_SIZE, 3, TILE_SIZE)
        .rect(width, -TILE_SIZE, 3, TILE_SIZE)
      if (row === 0) outline.rect(-3, -TILE_SIZE - 3, width + 6, 3)
      if (row === rows - 1) {
        outline.rect(-3, 0, width + 6, 3)
        part.addChild(outline.fill(OUTLINE))
        part.addChild(
          new Graphics()
            .rect(0, 3, width, 4)
            .fill({ color: OUTLINE, alpha: 0.6 }),
        )
      } else {
        part.addChild(outline.fill(OUTLINE))
      }
    }
    for (const part of parts) world.characterStage.addChild(part)
    return { building, parts, alpha: 1, closed: true }
  }
}
