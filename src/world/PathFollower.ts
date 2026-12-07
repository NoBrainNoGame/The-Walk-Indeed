import type { Point, PointData } from "pixi.js"
import {
  CHARACTER_COLLISION_HALF_SIZE,
  CHARACTER_COLLISION_OFFSET_Y,
  TILE_SIZE,
  WAYPOINT_REACHED_DISTANCE,
} from "../utils/constants.ts"
import { dist } from "../utils/math.ts"
import { Ground } from "./generation.ts"
import { levelOf } from "./levels.ts"
import { findPath } from "./pathfinding.ts"
import type Terrain from "./Terrain.ts"
import type { TilePoint } from "./vision.ts"

const waypoint = { x: 0, y: 0 }
const origin = { x: 0, y: 0 }
const SIDES = [0, -1, 1] as const

/**
 * Steers a character toward a goal: straight when nothing is in the way,
 * along an A* path around obstacles otherwise.
 */
export default class PathFollower {
  private _path: TilePoint[] | null = null
  private _index = 0
  private _goalTile: TilePoint | null = null
  private _repathCooldownMs = 0

  public constructor(
    private readonly _terrain: Terrain,
    private readonly _maxNodes: number,
    private readonly _repathMs: number,
    private readonly _withStructures = true,
  ) {}

  /**
   * Can climb through broken windows (crawlers and the badly hurt cannot).
   */
  public climb = true
  /**
   * Plans through whole windows too, to smash them (zombies on a hunt).
   */
  public smash = false

  public clear(): void {
    this._path = null
    this._goalTile = null
  }

  /**
   * Sets `velocity` (unit vector) toward `goal`; returns false once within
   * `arriveDistance`.
   */
  public steer(
    position: PointData,
    goal: PointData,
    arriveDistance: number,
    deltaMs: number,
    velocity: Point,
  ): boolean {
    if (levelOf(position.x) !== levelOf(goal.x)) {
      const stairs = this._terrain.stairsToward(position, goal)
      if (!stairs) {
        velocity.set(0, 0)
        return false
      }
      goal = stairs
      arriveDistance = 0
    }

    if (dist(position, goal) <= arriveDistance) {
      velocity.set(0, 0)
      this.clear()
      return false
    }

    this._repathCooldownMs -= deltaMs

    if (this._isClear(position, goal)) {
      this._path = null
      return this._aim(position, goal, velocity)
    }

    const goalTile = toTile(goal)
    const goalChanged =
      !this._goalTile ||
      this._goalTile.tx !== goalTile.tx ||
      this._goalTile.ty !== goalTile.ty

    if ((goalChanged || !this._path) && this._repathCooldownMs <= 0) {
      this._repathCooldownMs = this._repathMs
      this._goalTile = goalTile
      this._path = findPath(
        toTile(position),
        goalTile,
        (tx, ty) => {
          const ground = this._terrain.groundTile(tx, ty)
          if (ground === Ground.Window && this.smash && this.climb) {
            return false
          }
          if (ground === Ground.BrokenWindow) return !this.climb
          return (
            this._terrain.isSolidTile(tx, ty, this._withStructures) ||
            (ground === Ground.Stairs &&
              (tx !== goalTile.tx || ty !== goalTile.ty))
          )
        },
        this._maxNodes,
      )
      this._index = 0
    }

    const path = this._path
    if (!path || this._index >= path.length) {
      return this._aim(position, goal, velocity)
    }

    const next = path[this._index]
    if (!next) return this._aim(position, goal, velocity)

    waypoint.x = (next.tx + 0.5) * TILE_SIZE
    waypoint.y = (next.ty + 0.5) * TILE_SIZE - CHARACTER_COLLISION_OFFSET_Y
    if (dist(position, waypoint) < WAYPOINT_REACHED_DISTANCE) this._index++

    return this._aim(position, waypoint, velocity)
  }

  /**
   * Whether the whole feet box can slide straight to `to`: one ray from the
   * center and one from each side, so that corners are not cut.
   */
  private _isClear(from: PointData, to: PointData): boolean {
    const distance = dist(from, to)
    if (distance < 1) return true
    const dx = (to.x - from.x) / distance
    const dy = (to.y - from.y) / distance
    const side = CHARACTER_COLLISION_HALF_SIZE + 1
    for (const offset of SIDES) {
      origin.x = from.x - dy * side * offset
      origin.y = from.y + CHARACTER_COLLISION_OFFSET_Y + dx * side * offset
      const free = this._terrain.raycast(
        origin,
        dx,
        dy,
        distance,
        this._withStructures,
      )
      if (free < distance) {
        return false
      }
    }
    if (!this.climb) {
      for (let along = 0; along < distance; along += TILE_SIZE / 4) {
        const tx = Math.floor((from.x + dx * along) / TILE_SIZE)
        const ty = Math.floor(
          (from.y + CHARACTER_COLLISION_OFFSET_Y + dy * along) / TILE_SIZE,
        )
        if (this._terrain.groundTile(tx, ty) === Ground.BrokenWindow) {
          return false
        }
      }
    }
    return true
  }

  private _aim(position: PointData, target: PointData, velocity: Point) {
    const dx = target.x - position.x
    const dy = target.y - position.y
    const length = Math.hypot(dx, dy) || 1
    velocity.set(dx / length, dy / length)
    return true
  }
}

function toTile(point: PointData): TilePoint {
  return {
    tx: Math.floor(point.x / TILE_SIZE),
    ty: Math.floor((point.y + CHARACTER_COLLISION_OFFSET_Y) / TILE_SIZE),
  }
}
