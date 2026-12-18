import {
  Graphics,
  RenderTexture,
  Sprite,
  Texture,
  type TextureSource,
} from "pixi.js"
import { pixi } from "../core/pixi.ts"
import { CUL_DE_SAC_RADIUS, TILE_SIZE } from "../utils/constants.ts"
import {
  type Point,
  type RoadNetwork,
  type RoadShape,
  RoadTile,
} from "./roads.ts"

/**
 * World pixels per pixel of the road art: roads are drawn in the chunky
 * pixels of the tileset (tiles are 16 art pixels scaled x2).
 */
const PIXEL = 2
const TILE = TILE_SIZE / PIXEL
const ASPHALT = 0x241c2a
const ASPHALT_LIGHT = 0x2e2534
const ASPHALT_DARK = 0x1a1420
const SHOULDER = 0x15101b
const LINE = 0x8a6a3a
const STRIPE = 0x7a6c8c
const DASH = 0.75
const DASH_PERIOD = 2.5

let grain: Texture | null = null

/**
 * A small asphalt grain, repeated over every road.
 */
function asphaltGrain(): Texture {
  if (grain) return grain
  const size = 32
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext("2d")
  if (context) {
    const hex = (color: number) => `#${color.toString(16).padStart(6, "0")}`
    context.fillStyle = hex(ASPHALT)
    context.fillRect(0, 0, size, size)
    let seed = 7
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (let i = 0; i < 150; i++) {
      context.fillStyle = hex(random() < 0.6 ? ASPHALT_DARK : ASPHALT_LIGHT)
      context.fillRect(
        Math.floor(random() * size),
        Math.floor(random() * size),
        1,
        1,
      )
    }
  }
  grain = Texture.from(canvas)
  const source: TextureSource = grain.source
  source.scaleMode = "nearest"
  source.addressMode = "repeat"
  return grain
}

const lengths = new WeakMap<RoadShape, number[]>()

type Box = { x0: number; y0: number; x1: number; y1: number }

function near(a: Point, b: Point, box: Box, margin: number): boolean {
  return (
    Math.max(a.x, b.x) >= box.x0 - margin &&
    Math.min(a.x, b.x) <= box.x1 + margin &&
    Math.max(a.y, b.y) >= box.y0 - margin &&
    Math.min(a.y, b.y) <= box.y1 + margin
  )
}

/**
 * The stretches of a polyline that pass near a chunk (long roads are
 * thousands of points long).
 */
function nearRuns(
  points: Point[],
  tx0: number,
  ty0: number,
  tiles: number,
): Point[][] {
  const box = { x0: tx0, y0: ty0, x1: tx0 + tiles, y1: ty0 + tiles }
  const runs: Point[][] = []
  let run: Point[] | null = null
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    if (!a || !b) continue
    if (near(a, b, box, 4)) {
      if (!run) {
        run = [a]
        runs.push(run)
      }
      run.push(b)
    } else run = null
  }
  return runs
}

/**
 * Distance along the shape from its first point to each point (tiles).
 */
function arcLengths(shape: RoadShape): number[] {
  const cached = lengths.get(shape)
  if (cached) return cached
  const result = [0]
  for (let i = 1; i < shape.points.length; i++) {
    const a = shape.points[i - 1]
    const b = shape.points[i]
    const previous = result[i - 1] ?? 0
    result.push(a && b ? previous + Math.hypot(b.x - a.x, b.y - a.y) : previous)
  }
  lengths.set(shape, result)
  return result
}

/**
 * Draws the roads of one chunk as smooth shapes (no tile steps) in a
 * texture: shoulders, asphalt with its grain, dashed middle lines that
 * follow the road (none on crossroads), zebra crossings where town
 * streets meet, turning circles and parking lots with their stalls.
 */
export function paintRoads(
  roads: RoadNetwork,
  tx0: number,
  ty0: number,
  tiles: number,
): Sprite | null {
  const shapes = roads.shapesIn(tx0, ty0, tx0 + tiles, ty0 + tiles)
  if (shapes.length === 0) return null
  const size = tiles * TILE
  const g = new Graphics()
  const at = (point: Point) => ({
    x: (point.x + 0.5 - tx0) * TILE,
    y: (point.y + 0.5 - ty0) * TILE,
  })
  const texture = asphaltGrain()
  const fill = {
    texture,
    textureSpace: "global" as const,
    color: 0xffffff,
  }
  for (const pass of ["shoulder", "asphalt"] as const) {
    for (const shape of shapes) {
      const grow = pass === "shoulder" ? 1 : 0
      if (shape.rect) {
        const { x, y, width, height } = shape.rect
        g.rect(
          (x - tx0) * TILE - grow,
          (y - ty0) * TILE - grow,
          width * TILE + grow * 2,
          height * TILE + grow * 2,
        )
        if (pass === "shoulder") g.fill(SHOULDER)
        else g.fill(fill)
        continue
      }
      const width = (shape.halfWidth * 2 + 1) * TILE + grow * 2
      for (const run of nearRuns(shape.points, tx0, ty0, tiles)) {
        const first = run[0]
        if (!first) continue
        const start = at(first)
        g.moveTo(start.x, start.y)
        for (const point of run.slice(1)) {
          const next = at(point)
          g.lineTo(next.x, next.y)
        }
        g.stroke({
          width,
          cap: "round",
          join: "round",
          ...(pass === "shoulder" ? { color: SHOULDER } : fill),
        })
      }
      const points = [shape.points[0], shape.points[shape.points.length - 1]]
        .filter((point): point is Point => point !== undefined)
        .map(at)
      const circles = [
        shape.culStart ? points[0] : undefined,
        shape.culEnd ? points[points.length - 1] : undefined,
      ]
      for (const center of circles) {
        if (!center) continue
        g.circle(center.x, center.y, CUL_DE_SAC_RADIUS * TILE + grow)
        if (pass === "shoulder") g.fill(SHOULDER)
        else g.fill(fill)
      }
    }
  }

  for (const shape of shapes) {
    if (shape.rect) paintStalls(g, shape, tx0, ty0)
    else if (shape.kind !== "lane") {
      paintMarkings(g, roads, shape, at, {
        x0: tx0,
        y0: ty0,
        x1: tx0 + tiles,
        y1: ty0 + tiles,
      })
    }
  }

  const target = RenderTexture.create({
    width: size,
    height: size,
    scaleMode: "nearest",
  })
  pixi.renderer.render({ container: g, target, clear: true })
  g.destroy()
  const sprite = new Sprite(target)
  sprite.scale.set(PIXEL)
  return sprite
}

function paintMarkings(
  g: Graphics,
  roads: RoadNetwork,
  shape: RoadShape,
  at: (point: Point) => Point,
  box: Box,
): void {
  const points = shape.points
  const along = arcLengths(shape)
  const total = along[along.length - 1] ?? 0
  const keepOff = shape.kind === "street" ? 2 : 4
  const zebra = shape.kind === "street"
  let wasJunction = false
  let nextDash = DASH_PERIOD / 2

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    const start = along[i] ?? 0
    const end = along[i + 1] ?? 0
    if (!a || !b || end <= start) continue
    if (!near(a, b, box, 4)) {
      while (nextDash < end) nextDash += DASH_PERIOD
      wasJunction = false
      continue
    }
    const dx = (b.x - a.x) / (end - start)
    const dy = (b.y - a.y) / (end - start)
    for (let s = Math.ceil(start * 2) / 2; s < end; s += 0.5) {
      const t = s - start
      const p = { x: a.x + dx * t, y: a.y + dy * t }
      const junction =
        roads.roadAt(Math.round(p.x), Math.round(p.y)) === RoadTile.Junction
      if (zebra && junction !== wasJunction && s > 1 && s < total - 1) {
        const back = junction ? -1.4 : 1.4
        crossing(
          g,
          at({ x: p.x + dx * back, y: p.y + dy * back }),
          dx,
          dy,
          shape,
        )
      }
      wasJunction = junction
    }
    while (nextDash < end) {
      const t = nextDash - start
      const p = { x: a.x + dx * t, y: a.y + dy * t }
      const clear =
        nextDash > keepOff &&
        nextDash < total - keepOff &&
        roads.roadAt(Math.round(p.x), Math.round(p.y)) !== RoadTile.Junction &&
        roads.roadAt(
          Math.round(p.x + dx * DASH),
          Math.round(p.y + dy * DASH),
        ) !== RoadTile.Junction
      if (clear) dash(g, at(p), dx, dy)
      nextDash += DASH_PERIOD
    }
  }
}

/**
 * One dash of the middle line, along the road.
 */
function dash(g: Graphics, center: Point, dx: number, dy: number): void {
  const half = (DASH * TILE) / 2
  const nx = -dy
  const ny = dx
  const w = 1
  g.poly([
    center.x - dx * half - nx * w,
    center.y - dy * half - ny * w,
    center.x + dx * half - nx * w,
    center.y + dy * half - ny * w,
    center.x + dx * half + nx * w,
    center.y + dy * half + ny * w,
    center.x - dx * half + nx * w,
    center.y - dy * half + ny * w,
  ]).fill(LINE)
}

/**
 * A zebra crossing across the road at `center`.
 */
function crossing(
  g: Graphics,
  center: Point,
  dx: number,
  dy: number,
  shape: RoadShape,
): void {
  const nx = -dy
  const ny = dx
  const halfWidth = (shape.halfWidth + 0.4) * TILE
  const length = TILE * 0.45
  for (let k = -halfWidth + 2; k <= halfWidth - 2; k += 5) {
    const cx = center.x + nx * k
    const cy = center.y + ny * k
    g.poly([
      cx - dx * length - nx,
      cy - dy * length - ny,
      cx + dx * length - nx,
      cy + dy * length - ny,
      cx + dx * length + nx * 1.5,
      cy + dy * length + ny * 1.5,
      cx - dx * length + nx * 1.5,
      cy - dy * length + ny * 1.5,
    ]).fill(STRIPE)
  }
}

/**
 * Stalls of a parking lot: two rows facing an aisle, a line between cars.
 */
function paintStalls(
  g: Graphics,
  shape: RoadShape,
  tx0: number,
  ty0: number,
): void {
  const rect = shape.rect
  if (!rect) return
  const x0 = (rect.x - tx0) * TILE
  const y0 = (rect.y - ty0) * TILE
  const w = rect.width * TILE
  const h = rect.height * TILE
  const depth = 2.75 * TILE
  const stall = 1.5 * TILE
  if (shape.stallsAlongX) {
    for (let x = x0 + 2; x <= x0 + w - 2; x += stall) {
      g.rect(Math.round(x), y0 + 2, 1, depth)
      g.rect(Math.round(x), y0 + h - 2 - depth, 1, depth)
    }
    g.rect(x0 + 2, y0 + 2 + depth, w - 4, 1)
    g.rect(x0 + 2, y0 + h - 2 - depth, w - 4, 1)
  } else {
    for (let y = y0 + 2; y <= y0 + h - 2; y += stall) {
      g.rect(x0 + 2, Math.round(y), depth, 1)
      g.rect(x0 + w - 2 - depth, Math.round(y), depth, 1)
    }
    g.rect(x0 + 2 + depth, y0 + 2, 1, h - 4)
    g.rect(x0 + w - 2 - depth, y0 + 2, 1, h - 4)
  }
  g.fill(STRIPE)
}
