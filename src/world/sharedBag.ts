import type { PointData } from "pixi.js"
import type { ItemName } from "../data/items.ts"
import { dist } from "../utils/math.ts"

export type Stock = {
  count: (name: ItemName) => number
  remove: (name: ItemName, count?: number) => number
  entries: () => [ItemName, number][]
}

/**
 * The members whose bags are pooled with `from`'s: everyone linked to it by
 * a chain of members less than `radius` apart, `from` first, then the
 * closest.
 */
export function bagGroup<T extends { position: PointData }>(
  members: readonly T[],
  from: T,
  radius: number,
): T[] {
  const group = [from]
  for (let i = 0; i < group.length; i++) {
    const current = group[i]
    if (!current) continue
    for (const other of members) {
      if (group.includes(other)) continue
      if (dist(current.position, other.position) <= radius) group.push(other)
    }
  }
  return [
    from,
    ...group
      .slice(1)
      .sort(
        (a, b) =>
          dist(a.position, from.position) - dist(b.position, from.position),
      ),
  ]
}

/**
 * Bags of a group seen as one: counts add up and items are taken from the
 * first bag (its owner) first, then the others in order.
 */
export class SharedBag implements Stock {
  public constructor(private readonly _stocks: readonly Stock[]) {}

  public get size(): number {
    return this._stocks.length
  }

  public count(name: ItemName): number {
    let total = 0
    for (const stock of this._stocks) total += stock.count(name)
    return total
  }

  public has(name: ItemName): boolean {
    return this.count(name) > 0
  }

  public remove(name: ItemName, count = 1): number {
    let removed = 0
    for (const stock of this._stocks) {
      if (removed >= count) break
      removed += stock.remove(name, count - removed)
    }
    return removed
  }

  public entries(): [ItemName, number][] {
    const totals = new Map<ItemName, number>()
    for (const stock of this._stocks) {
      for (const [name, count] of stock.entries()) {
        totals.set(name, (totals.get(name) ?? 0) + count)
      }
    }
    return [...totals]
  }
}
