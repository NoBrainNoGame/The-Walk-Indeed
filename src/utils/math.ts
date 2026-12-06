import type { Point, PointData } from "pixi.js"
import { Direction } from "./enums.ts"

const DEGREES_PER_RADIAN = 180 / Math.PI

export function dist(a: PointData, b: PointData): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/**
 * Angle in degrees of the vector going from `a` to `b`.
 */
export function angleBetween(a: PointData, b: PointData): number {
  return Math.atan2(b.y - a.y, b.x - a.x) * DEGREES_PER_RADIAN
}

export function vectorAngle(vector: PointData): number {
  return Math.atan2(vector.y, vector.x) * DEGREES_PER_RADIAN
}

/**
 * Writes the unit vector of `angle` (degrees) into `out`.
 */
export function angleToVector(angle: number, out: Point): Point {
  const radians = angle / DEGREES_PER_RADIAN
  return out.set(Math.cos(radians), Math.sin(radians))
}

export function angleToDirection(angle: number): Direction {
  const normalized = ((angle % 360) + 360) % 360

  if (normalized > 315 || normalized <= 45) return Direction.RIGHT
  if (normalized <= 135) return Direction.DOWN
  if (normalized <= 225) return Direction.LEFT
  return Direction.UP
}
