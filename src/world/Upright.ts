import type { Container } from "pixi.js"
import type Survival from "../scenes/Survival.ts"
import {
  FOG_COLOR,
  PERSPECTIVE_TILT,
  REMEMBERED_FOG_ALPHA,
  TILE_SIZE,
} from "../utils/constants.ts"
import Volume from "./Volume.ts"

const FOG_REFRESH_MS = 100
const VOLUME_MARGIN = TILE_SIZE * 6

type Placement = {
  worldX: number
  worldY: number
  shownX: number
  shownY: number
  scaleX: number
  scaleY: number
  shownScaleX: number
  shownScaleY: number
  tint: number
  shownTint: number
}

function channel(shift: number): number {
  const fog = (FOG_COLOR >> shift) & 255
  return Math.round(
    255 * (1 - REMEMBERED_FOG_ALPHA) + fog * REMEMBERED_FOG_ALPHA,
  )
}

export const REMEMBERED_TINT =
  (channel(16) << 16) | (channel(8) << 8) | channel(0)

function multiply(a: number, b: number): number {
  let color = 0
  for (const shift of [16, 8, 0]) {
    const value = (((a >> shift) & 255) * ((b >> shift) & 255)) / 255
    color |= Math.round(value) << shift
  }
  return color
}

/**
 * Things standing in the 2.5D world (characters, walls, trees, vehicles,
 * houses) are not tilted with the ground: each one is planted upright on
 * the screen point where its anchor (its feet) shows, and only grows with
 * the magnification there. Entities keep writing world positions; this
 * pass, run just before rendering, turns them into screen positions. It
 * also applies the fog, since these stand above the fog layer.
 */
export default class Upright {
  private readonly _placements = new WeakMap<Container, Placement>()
  private readonly _volumes = new WeakSet<Volume>()
  private readonly _tileState = (tx: number, ty: number) =>
    this._world.fog.tileState(tx, ty)
  private _fogMs = 0

  public constructor(private readonly _world: Survival) {}

  public project(deltaMs: number): void {
    const view = this._world.camera.view
    const tilt = PERSPECTIVE_TILT
    this._fogMs -= deltaMs
    const refreshFog = this._fogMs <= 0
    if (refreshFog) this._fogMs = FOG_REFRESH_MS

    for (const child of this._world.characterStage.children) {
      if (child instanceof Volume) {
        if (refreshFog || !this._volumes.has(child)) {
          this._volumes.add(child)
          child.fog(this._tileState)
        }
        child.project(view, VOLUME_MARGIN)
        continue
      }
      let placement = this._placements.get(child)
      const fresh = !placement
      if (!placement) {
        placement = {
          worldX: child.x,
          worldY: child.y,
          shownX: Number.NaN,
          shownY: Number.NaN,
          scaleX: child.scale.x,
          scaleY: child.scale.y,
          shownScaleX: Number.NaN,
          shownScaleY: Number.NaN,
          tint: child.tint,
          shownTint: Number.NaN,
        }
        this._placements.set(child, placement)
      } else {
        if (child.x !== placement.shownX || child.y !== placement.shownY) {
          placement.worldX = child.x
          placement.worldY = child.y
        }
        if (child.scale.x !== placement.shownScaleX) {
          placement.scaleX = child.scale.x
        }
        if (child.scale.y !== placement.shownScaleY) {
          placement.scaleY = child.scale.y
        }
      }

      const u = (placement.worldX - view.x) / view.width
      const v = (placement.worldY - view.y) / view.height
      const k = tilt > 0 ? Math.exp(tilt * v) : 1
      const x = Math.round((0.5 + (u - 0.5) * k) * view.width)
      const y = Math.round((tilt > 0 ? (k - 1) / tilt : v) * view.height)
      child.position.set(x, y)
      child.scale.set(placement.scaleX * k, placement.scaleY * k)
      placement.shownX = child.x
      placement.shownY = child.y
      placement.shownScaleX = child.scale.x
      placement.shownScaleY = child.scale.y

      if (fresh || refreshFog) this._fog(child, placement)
    }
  }

  private _fog(child: Container, placement: Placement): void {
    const fog = this._world.fog
    if (child.tint !== placement.shownTint) placement.tint = child.tint
    const state = fog.tileState(
      Math.floor(placement.worldX / TILE_SIZE),
      Math.floor((placement.worldY - 1) / TILE_SIZE),
    )
    child.renderable = state > 0
    child.tint =
      state === 2 ? placement.tint : multiply(placement.tint, REMEMBERED_TINT)
    placement.shownTint = child.tint
  }
}
