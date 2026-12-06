import type { PointData } from "pixi.js"
import { LEVEL_OFFSET_TILES, TILE_SIZE } from "../utils/constants.ts"

export const LEVEL_OFFSET = LEVEL_OFFSET_TILES * TILE_SIZE

/**
 * 0 on the ground, 1 on an upper floor.
 */
export function tileLevel(tx: number): number {
  return tx >= LEVEL_OFFSET_TILES / 2 ? 1 : 0
}

export function levelOf(x: number): number {
  return x >= LEVEL_OFFSET / 2 ? 1 : 0
}

/**
 * The x coordinate projected on the ground floor.
 */
export function groundX(x: number): number {
  return x - levelOf(x) * LEVEL_OFFSET
}

/**
 * Distance between two points seen from above, whatever their floor.
 */
export function groundDist(a: PointData, b: PointData): number {
  return Math.hypot(groundX(a.x) - groundX(b.x), a.y - b.y)
}
