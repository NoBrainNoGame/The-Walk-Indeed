import { describe, expect, test } from "bun:test"
import Inventory from "./Inventory.ts"

describe("Inventory", () => {
  test("starts with the given items in catalog order", () => {
    const inventory = new Inventory({ pistolAmmo: 15, knife: 1 })
    expect(inventory.entries()).toEqual([
      ["knife", 1],
      ["pistolAmmo", 15],
    ])
    expect(inventory.weight).toBeCloseTo(0.6)
  })

  test("adds only what fits under the max weight", () => {
    const inventory = new Inventory({}, 5)
    expect(inventory.add("planks", 4)).toBe(2)
    expect(inventory.add("cannedFood", 3)).toBe(2)
    expect(inventory.add("cannedFood")).toBe(0)
    expect(inventory.weight).toBe(5)
  })

  test("removes items and forgets empty stacks", () => {
    const inventory = new Inventory({ bandage: 2 })
    expect(inventory.remove("bandage", 5)).toBe(2)
    expect(inventory.has("bandage")).toBe(false)
    expect(inventory.entries()).toEqual([])
  })
})
