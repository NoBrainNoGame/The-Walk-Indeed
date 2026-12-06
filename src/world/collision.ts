import type { PointData } from "pixi.js"
import {
  CHARACTER_COLLISION_HALF_SIZE,
  CHARACTER_COLLISION_OFFSET_Y,
} from "../utils/constants.ts"

export type SolidTest = (x: number, y: number) => boolean

/**
 * Whether a character standing at `x, y` overlaps no solid point.
 */
export function isAreaFree(x: number, y: number, isSolid: SolidTest): boolean {
  const half = CHARACTER_COLLISION_HALF_SIZE
  const feet = y + CHARACTER_COLLISION_OFFSET_Y

  return (
    !isSolid(x - half, feet - half) &&
    !isSolid(x + half, feet - half) &&
    !isSolid(x - half, feet + half) &&
    !isSolid(x + half, feet + half)
  )
}

/**
 * Moves `position` by `dx, dy`, one axis at a time so that characters slide
 * along obstacles. Returns true when a move was (partly) blocked.
 */
export function moveWithCollisions(
  position: PointData,
  dx: number,
  dy: number,
  isSolid: SolidTest,
): boolean {
  let blocked = false

  if (dx !== 0) {
    if (isAreaFree(position.x + dx, position.y, isSolid)) position.x += dx
    else blocked = true
  }

  if (dy !== 0) {
    if (isAreaFree(position.x, position.y + dy, isSolid)) position.y += dy
    else blocked = true
  }

  return blocked
}

/**
 * How far `a` and `b` must each move (in opposite directions) so that their
 * feet circles stop overlapping, scaled by `strength` and capped at
 * `maxPush`. Writes `a`'s share into `out` (`b` takes the opposite) and
 * returns false when they do not overlap.
 */
export function separation(
  a: PointData,
  b: PointData,
  minDistance: number,
  strength: number,
  maxPush: number,
  out: { x: number; y: number },
): boolean {
  let dx = a.x - b.x
  let dy = a.y - b.y
  let distance = Math.hypot(dx, dy)
  if (distance >= minDistance) return false

  if (distance < 0.001) {
    dx = 1
    dy = 0
    distance = 1
  } else {
    dx /= distance
    dy /= distance
  }

  const push = Math.min(maxPush, ((minDistance - distance) / 2) * strength)
  out.x = dx * push
  out.y = dy * push
  return true
}
