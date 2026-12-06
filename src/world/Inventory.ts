import {
  type ItemName,
  type ItemStacks,
  itemNames,
  items,
} from "../data/items.ts"
import { INVENTORY_MAX_WEIGHT } from "../utils/constants.ts"

/**
 * Items carried by a survivor, limited by weight.
 */
export default class Inventory {
  private readonly _counts = new Map<ItemName, number>()

  public constructor(
    initial: ItemStacks = {},
    public readonly maxWeight = INVENTORY_MAX_WEIGHT,
  ) {
    for (const name of itemNames) {
      const count = initial[name]
      if (count) this._counts.set(name, count)
    }
  }

  public get weight(): number {
    let total = 0
    for (const [name, count] of this._counts)
      total += items[name].weight * count
    return total
  }

  /**
   * Replaces the content (loading a save).
   */
  public restore(entries: [ItemName, number][]): void {
    this._counts.clear()
    for (const [name, count] of entries) {
      if (name in items && count > 0) this._counts.set(name, count)
    }
  }

  public count(name: ItemName): number {
    return this._counts.get(name) ?? 0
  }

  public has(name: ItemName): boolean {
    return this.count(name) > 0
  }

  /**
   * Entries in catalog order.
   */
  public entries(): [ItemName, number][] {
    return itemNames
      .filter((name) => this.has(name))
      .map((name) => [name, this.count(name)])
  }

  /**
   * How many units of `name` still fit.
   */
  public room(name: ItemName): number {
    const free = this.maxWeight - this.weight
    return Math.max(0, Math.floor(free / items[name].weight + 1e-9))
  }

  /**
   * Adds as many units as fit and returns how many were added.
   */
  public add(name: ItemName, count = 1): number {
    const added = Math.min(count, this.room(name))
    if (added > 0) this._counts.set(name, this.count(name) + added)
    return added
  }

  /**
   * Removes up to `count` units and returns how many were removed.
   */
  public remove(name: ItemName, count = 1): number {
    const removed = Math.min(count, this.count(name))
    const left = this.count(name) - removed
    if (left > 0) this._counts.set(name, left)
    else this._counts.delete(name)
    return removed
  }
}
