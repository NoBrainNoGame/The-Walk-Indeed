import { describe, expect, test } from "bun:test"
import type { ItemName } from "../data/items.ts"
import type { KnowledgeName } from "../data/knowledges.ts"
import {
  itemSources,
  knowledgeSources,
  pruneQuests,
  type Quest,
  type QuestHolder,
  questProgress,
  upsertQuest,
} from "./quests.ts"

function holder(
  name: string,
  bag: Partial<Record<ItemName, number>>,
  known: KnowledgeName[] = [],
): QuestHolder {
  return {
    name,
    inventory: { count: (item) => bag[item] ?? 0 },
    knowledges: { has: (knowledge) => known.includes(knowledge) },
  }
}

function quest(key: string, bornAt = 0): Omit<Quest, "starred"> {
  return {
    key,
    title: key,
    bornAt,
    needs: [{ kind: "items", items: ["planks"], count: 3 }],
  }
}

describe("quests", () => {
  test("sources tell where raw materials come from", () => {
    expect(itemSources("planks")[0]).toContain("trees")
    expect(itemSources("nails").join()).toContain("workbench")
    expect(itemSources("spareParts").join()).toContain("wrecks")
    expect(itemSources("bandage").join()).toContain("cabinets")
    expect(itemSources(["cannedFood", "chips"])).toEqual([
      "search fridges/cabinets",
    ])
    expect(knowledgeSources("mechanics")[0]).toContain("mechanic")
  })

  test("progress counts the best single bag", () => {
    const q: Quest = {
      ...quest("wall"),
      starred: false,
      needs: [
        { kind: "items", items: ["planks"], count: 3 },
        { kind: "knowledge", any: ["engineering", "mechanics"] },
      ],
    }
    const team = [
      holder("Ann", { planks: 2 }),
      holder("Bob", { planks: 1 }, ["mechanics"]),
    ]
    const progress = questProgress(q, team)
    expect(progress.lines[0]?.text).toBe("Planks 2/3")
    expect(progress.lines[0]?.done).toBe(false)
    expect(progress.lines[1]?.done).toBe(true)
    expect(progress.ready).toBeNull()
    const ready = questProgress(q, [
      holder("Cy", { planks: 4 }, ["engineering"]),
    ])
    expect(ready.ready).toBe("Cy")
  })

  test("any of several items counts", () => {
    const q: Quest = {
      ...quest("blade"),
      starred: false,
      needs: [{ kind: "items", items: ["knife", "machete", "axe"], count: 1 }],
    }
    expect(questProgress(q, [holder("A", { axe: 1 })]).ready).toBe("A")
    expect(questProgress(q, [holder("A", {})]).lines[0]?.text).toBe("Blade 0/1")
  })

  test("upsert refreshes, caps unstarred and keeps stars", () => {
    const quests: Quest[] = []
    upsertQuest(quests, quest("a"), 2)
    upsertQuest(quests, quest("b"), 2)
    const a = quests.find((q) => q.key === "a")
    if (a) a.starred = true
    upsertQuest(quests, quest("c"), 2)
    upsertQuest(quests, quest("d"), 2)
    expect(quests.map((q) => q.key).sort()).toEqual(["a", "c", "d"])
    upsertQuest(quests, quest("a", 50), 2)
    expect(quests.length).toBe(3)
    expect(quests.find((q) => q.key === "a")?.starred).toBe(true)
  })

  test("prune expires unstarred and completes ready ones", () => {
    const quests: Quest[] = []
    upsertQuest(quests, quest("old", 0), 5)
    upsertQuest(quests, quest("done", 900), 5)
    upsertQuest(quests, quest("kept", 0), 5)
    const kept = quests.find((q) => q.key === "kept")
    if (kept) kept.starred = true
    const completed = pruneQuests(quests, 1000, 500, (q) => q.key === "done")
    expect(completed.map((q) => q.key)).toEqual(["done"])
    expect(quests.map((q) => q.key)).toEqual(["kept"])
  })
})
