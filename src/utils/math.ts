import { Point, PointData } from "pixi.js"
import { Direction, DirectionAngle } from "./enums"

export function dist(a: Point, b: Point) {
  return Math.sqrt(Math.pow(a.x - b.x, 2) + Math.pow(a.y - b.y, 2))
}

/**
 * Calculate angle between two points in degrees
 */
export function angleBetween(a: Point, b: Point) {
  const dx = b.x - a.x
  const dy = b.y - a.y

  return (Math.atan2(dy, dx) * 180) / Math.PI
}

export function angleToDirection(angle: number): Direction {
  const angleNorm = ((angle % 360) + 360) % 360

  if (
    angleNorm <= DirectionAngle.RIGHT + 45 ||
    angleNorm > DirectionAngle.UP + 45
  ) {
    return Direction.RIGHT // 315° - 45° ou 0° ± 45°
  } else if (
    angleNorm > DirectionAngle.RIGHT + 45 &&
    angleNorm <= DirectionAngle.DOWN + 45
  ) {
    return Direction.DOWN // 90° ± 45°
  } else if (
    angleNorm > DirectionAngle.DOWN + 45 &&
    angleNorm <= DirectionAngle.LEFT + 45
  ) {
    return Direction.LEFT // 180° ± 45°
  } else {
    return Direction.UP // 270° ± 45°
  }
}

/**
 * Convert angle (degrees) to point
 */
export function angleToPoint(angle: number): PointData {
  return {
    x: Math.cos((angle * Math.PI) / 180),
    y: Math.sin((angle * Math.PI) / 180),
  }
}
