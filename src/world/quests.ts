import { backgrounds } from "../data/backgrounds.ts"
import { type ItemName, items } from "../data/items.ts"
import { type KnowledgeName, knowledges } from "../data/knowledges.ts"
import { CRAFT_NAILS, CRAFT_SCRAP_COST } from "../utils/constants.ts"
import { type ContainerKind, lootTables } from "./loot.ts"
import { type SalvageKind, salvageTable } from "./salvage.ts"

/**
 * Something missing to do an action: a number of items (any of `items`
 * counts) or a knowledge (any of `any`).
 */
export type Requirement =
  | { kind: "items"; items: readonly ItemName[]; count: number }
  | { kind: "knowledge"; any: readonly KnowledgeName[] }

/**
 * What the troop has to find before an action it tried can be done.
 * Unstarred quests fade away after a while, starred ones stay.
 */
export type Quest = {
  key: string
  title: string
  needs: Requirement[]
  starred: boolean
  bornAt: number
  /**
   * Only this member's bag counts (food, ammo: items are not shared).
   */
  owner?: string
}

/**
 * A troop member as far as quests are concerned.
 */
export type QuestHolder = {
  readonly name: string
  readonly inventory: { count: (item: ItemName) => number }
  readonly knowledges: { has: (knowledge: KnowledgeName) => boolean }
}

export type QuestLine = { text: string; hint: string; done: boolean }

export type QuestProgress = {
  lines: QuestLine[]
  /**
   * The member who has everything (in the bags pooled around them).
   */
  ready: string | null
}

const containerNames: Record<ContainerKind, string> = {
  cabinet: "cabinets",
  fridge: "fridges",
  crate: "crates",
}

const salvageNames: Record<SalvageKind, string> = {
  wall: "walls",
  window: "windows",
  tree: "trees",
  pine: "trees",
  cabinet: "cabinets",
  fridge: "fridges",
  crate: "crates",
}

const wreckItems: readonly ItemName[] = ["scrap", "spareParts", "fuel"]

/**
 * Where any of `wanted` can be found or how it is made, most reliable
 * first.
 */
export function itemSources(wanted: ItemName | readonly ItemName[]): string[] {
  const list: readonly ItemName[] =
    typeof wanted === "string" ? [wanted] : wanted
  const sources: string[] = []
  const takeApart = new Set<string>()
  for (const [kind, salvage] of Object.entries(salvageTable)) {
    if (list.some((item) => (salvage.items[item] ?? 0) > 0)) {
      takeApart.add(salvageNames[kind as SalvageKind])
    }
  }
  if (takeApart.size > 0) sources.push(`take apart ${[...takeApart].join("/")}`)
  if (list.includes("nails")) {
    sources.push(`workbench: ${CRAFT_SCRAP_COST} scrap = ${CRAFT_NAILS}`)
  }
  if (list.some((item) => wreckItems.includes(item))) {
    sources.push("scavenge wrecks")
  }
  const search: string[] = []
  for (const [kind, table] of Object.entries(lootTables)) {
    if (table.some((entry) => list.includes(entry.item))) {
      search.push(containerNames[kind as ContainerKind])
    }
  }
  if (search.length > 0) sources.push(`search ${search.join("/")}`)
  return sources
}

/**
 * How the troop can get a knowledge: recruit someone who had the job, or
 * learn it from a member who knows it.
 */
export function knowledgeSources(knowledge: KnowledgeName): string[] {
  const jobs = Object.values(backgrounds)
    .filter((background) =>
      (background.knowledges as readonly KnowledgeName[]).includes(knowledge),
    )
    .map((background) => background.displayName.toLowerCase())
  const sources: string[] = []
  if (jobs.length > 0) sources.push(`recruit a ${jobs.slice(0, 2).join("/")}`)
  sources.push("or take a lesson")
  return sources
}

type Bag = Pick<QuestHolder, "inventory" | "knowledges">

export function heldCount(holder: Bag, wanted: readonly ItemName[]): number {
  let total = 0
  for (const item of wanted) total += holder.inventory.count(item)
  return total
}

export function requirementMet(requirement: Requirement, holder: Bag): boolean {
  if (requirement.kind === "knowledge") {
    return requirement.any.some((knowledge) => holder.knowledges.has(knowledge))
  }
  return heldCount(holder, requirement.items) >= requirement.count
}

function itemsLabel(wanted: readonly ItemName[]): string {
  const first = wanted[0]
  if (!first) return "?"
  if (wanted.length === 1) return items[first].displayName
  const category = items[first].category
  if (wanted.every((item) => items[item].category === category)) {
    return (
      { weapon: "Blade", ammo: "Ammo", food: "Food", medical: "Medical" }[
        category as "weapon"
      ] ?? items[first].displayName
    )
  }
  return wanted.map((item) => items[item].displayName).join("/")
}

/**
 * Lines to show for a quest: each requirement with the best count in a
 * pooled bag (or who knows the skill), and where to look.
 */
export function questProgress(
  quest: Quest,
  holders: readonly QuestHolder[],
): QuestProgress {
  const lines: QuestLine[] = []
  if (quest.owner) {
    holders = holders.filter((holder) => holder.name === quest.owner)
  }
  for (const requirement of quest.needs) {
    if (requirement.kind === "knowledge") {
      const knower = holders.find((holder) =>
        requirementMet(requirement, holder),
      )
      const first = requirement.any[0]
      const name = requirement.any
        .map((knowledge) => knowledges[knowledge].displayName)
        .join("/")
      lines.push({
        text: knower ? `${name}: ${knower.name}` : `Skill: ${name}`,
        hint: first ? knowledgeSources(first).join(" ") : "",
        done: knower !== undefined,
      })
      continue
    }
    const best = Math.max(
      0,
      ...holders.map((holder) => heldCount(holder, requirement.items)),
    )
    const sources = itemSources(requirement.items)
    lines.push({
      text: `${itemsLabel(requirement.items)} ${Math.min(best, requirement.count)}/${requirement.count}`,
      hint: sources.slice(0, 2).join(", "),
      done: best >= requirement.count,
    })
  }
  const ready = holders.find((holder) =>
    quest.needs.every((requirement) => requirementMet(requirement, holder)),
  )
  return { lines, ready: ready?.name ?? null }
}

/**
 * Same action, same quest: requirements are replaced, the star is kept.
 */
export function upsertQuest(
  quests: Quest[],
  quest: Omit<Quest, "starred">,
  maxUnstarred: number,
): Quest {
  const existing = quests.find((other) => other.key === quest.key)
  if (existing) {
    existing.title = quest.title
    existing.needs = quest.needs
    existing.bornAt = quest.bornAt
    existing.owner = quest.owner
    return existing
  }
  const added: Quest = { ...quest, starred: false }
  quests.unshift(added)
  let unstarred = 0
  for (let i = 0; i < quests.length; i++) {
    if (quests[i]?.starred) continue
    unstarred++
    if (unstarred > maxUnstarred) {
      quests.splice(i, 1)
      i--
    }
  }
  return added
}

/**
 * Drops unstarred quests older than `ttl` or that someone can now do
 * (`isReady`, returned as completed). Starred quests stay until unstarred.
 */
export function pruneQuests(
  quests: Quest[],
  now: number,
  ttl: number,
  isReady: (quest: Quest) => boolean,
): Quest[] {
  const completed: Quest[] = []
  for (let i = quests.length - 1; i >= 0; i--) {
    const quest = quests[i]
    if (!quest) continue
    if (quest.starred) continue
    if (isReady(quest)) {
      completed.push(quest)
      quests.splice(i, 1)
    } else if (now - quest.bornAt > ttl) {
      quests.splice(i, 1)
    }
  }
  return completed
}
