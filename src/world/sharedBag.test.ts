import { describe, expect, test } from "bun:test"
import Inventory from "./Inventory.ts"
import { bagGroup, SharedBag } from "./sharedBag.ts"

describe("shared bag", () => {
  test("groups members chained within the radius, closest first", () => {
    const a = { position: { x: 0, y: 0 } }
    const b = { position: { x: 90, y: 0 } }
    const c = { position: { x: 50, y: 0 } }
    const far = { position: { x: 400, y: 0 } }
    expect(bagGroup([a, b, c, far], a, 60)).toEqual([a, c, b])
    expect(bagGroup([a, b, c, far], far, 60)).toEqual([far])
  })

  test("counts add up and the owner's bag is used first", () => {
    const own = new Inventory()
    const other = new Inventory()
    own.add("planks", 1)
    other.add("planks", 4)
    other.add("nails", 6)
    const bag = new SharedBag([own, other])
    expect(bag.count("planks")).toBe(5)
    expect(bag.remove("planks", 3)).toBe(3)
    expect(own.count("planks")).toBe(0)
    expect(other.count("planks")).toBe(2)
    expect(bag.remove("scrap")).toBe(0)
    expect(new Map(bag.entries()).get("nails")).toBe(6)
  })
})
