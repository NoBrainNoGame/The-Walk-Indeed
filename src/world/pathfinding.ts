import type { TilePoint } from "./vision.ts"

const DIRECTIONS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
] as const

type Node = {
  tx: number
  ty: number
  g: number
  f: number
  parent: Node | null
}

function key(tx: number, ty: number): string {
  return `${tx},${ty}`
}

function heuristic(ax: number, ay: number, bx: number, by: number): number {
  const dx = Math.abs(ax - bx)
  const dy = Math.abs(ay - by)
  return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy)
}

/**
 * A* on the tile grid with diagonal moves (never cutting corners). Returns the
 * tiles from the one after `start` to `goal`, or null when no path is found
 * within `maxNodes` expansions.
 */
export function findPath(
  start: TilePoint,
  goal: TilePoint,
  isBlocked: (tx: number, ty: number) => boolean,
  maxNodes: number,
): TilePoint[] | null {
  if (start.tx === goal.tx && start.ty === goal.ty) return []
  if (isBlocked(goal.tx, goal.ty)) return null

  const open: Node[] = [
    {
      tx: start.tx,
      ty: start.ty,
      g: 0,
      f: heuristic(start.tx, start.ty, goal.tx, goal.ty),
      parent: null,
    },
  ]
  const best = new Map<string, number>([[key(start.tx, start.ty), 0]])
  const closed = new Set<string>()
  let expanded = 0

  while (open.length > 0 && expanded < maxNodes) {
    let lowest = 0
    for (let i = 1; i < open.length; i++) {
      if ((open[i]?.f ?? 0) < (open[lowest]?.f ?? 0)) lowest = i
    }
    const node = open.splice(lowest, 1)[0]
    if (!node) break

    const nodeKey = key(node.tx, node.ty)
    if (closed.has(nodeKey)) continue
    closed.add(nodeKey)
    expanded++

    if (node.tx === goal.tx && node.ty === goal.ty) return unwind(node)

    for (const [dx, dy, cost] of DIRECTIONS) {
      const tx = node.tx + dx
      const ty = node.ty + dy
      if (isBlocked(tx, ty)) continue
      if (dx !== 0 && dy !== 0) {
        if (
          isBlocked(node.tx + dx, node.ty) ||
          isBlocked(node.tx, node.ty + dy)
        )
          continue
      }

      const g = node.g + cost
      const neighbourKey = key(tx, ty)
      if (g >= (best.get(neighbourKey) ?? Number.POSITIVE_INFINITY)) continue
      best.set(neighbourKey, g)
      open.push({
        tx,
        ty,
        g,
        f: g + heuristic(tx, ty, goal.tx, goal.ty),
        parent: node,
      })
    }
  }

  return null
}

function unwind(node: Node): TilePoint[] {
  const path: TilePoint[] = []
  let current: Node | null = node
  while (current?.parent) {
    path.push({ tx: current.tx, ty: current.ty })
    current = current.parent
  }
  return path.reverse()
}
