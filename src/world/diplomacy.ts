import type { Characteristics } from "../data/characteristics.ts"
import { type ItemName, type ItemStacks, items } from "../data/items.ts"
import type { Temperament } from "../data/strangers.ts"
import { LIE_DETECTION_BASE } from "../utils/constants.ts"

export type QuestionId = "walkers" | "people" | "why"

/**
 * What the troop really did: answers are checked against it.
 */
export type TroopRecord = { walkers: number; people: number }

export type Answer = {
  text: string
  /**
   * Whether the answer is true for this troop's record.
   */
  honest: boolean
  /**
   * Trust gained when believed (lies included).
   */
  trust: number
}

export type Question = { id: QuestionId; text: string; answers: Answer[] }

export function baseTrust(
  temperament: Temperament,
  speaker: Characteristics,
): number {
  const base =
    temperament === "friendly" ? 40 : temperament === "wary" ? 15 : -40
  return base + Math.round((speaker.charisma - 50) / 5)
}

/**
 * The three emblematic questions, with answers built from the troop's
 * real record: one honest answer and tempting lies.
 */
export function questions(record: TroopRecord): Question[] {
  const { walkers, people } = record
  return [
    {
      id: "walkers",
      text: "How many walkers have you killed?",
      answers: [
        {
          text: `${walkers}. I keep count.`,
          honest: true,
          trust: 5 + Math.min(15, Math.floor(walkers / 2)),
        },
        {
          text: "Not many. I stay out of their way.",
          honest: walkers <= 10,
          trust: 5,
        },
        { text: "Enough to lose count.", honest: walkers >= 100, trust: 15 },
      ],
    },
    {
      id: "people",
      text: "How many people have you killed?",
      answers: [
        {
          text: `${people}.`,
          honest: true,
          trust: people === 0 ? 15 : -5,
        },
        { text: "None. Never.", honest: people === 0, trust: 15 },
        { text: "That's between me and them.", honest: true, trust: -10 },
      ],
    },
    {
      id: "why",
      text: "Why?",
      answers: [
        { text: "They shot first.", honest: true, trust: 5 },
        { text: "We needed what they had.", honest: true, trust: -20 },
        { text: "They were bitten. It was mercy.", honest: true, trust: 0 },
      ],
    },
  ]
}

/**
 * Chance that the stranger sees through a lie: sharp strangers catch more,
 * smooth talkers get away with more.
 */
export function lieDetectionChance(
  stranger: Characteristics,
  speaker: Characteristics,
): number {
  const chance =
    LIE_DETECTION_BASE +
    (stranger.socialEngineering - speaker.socialEngineering) / 150
  return Math.min(0.9, Math.max(0.05, chance))
}

/**
 * Trust change for one answer; `roll` in [0, 1) decides whether a lie is
 * caught.
 */
export function answerTrust(
  answer: Answer,
  stranger: Characteristics,
  speaker: Characteristics,
  roll: number,
): { trust: number; caught: boolean } {
  if (answer.honest) return { trust: answer.trust, caught: false }
  const caught = roll < lieDetectionChance(stranger, speaker)
  return { trust: caught ? -25 : answer.trust, caught }
}

export function recruitChance(
  trust: number,
  speaker: Characteristics,
  troopSize: number,
): number {
  const score =
    trust + speaker.diplomacy / 5 + speaker.leadership / 10 - troopSize * 4
  return Math.min(0.95, Math.max(0, score / 100))
}

export type TradeOffer = {
  give: [ItemName, number]
  want: [ItemName, number]
}

const WANTED: ItemName[] = [
  "cannedFood",
  "chips",
  "soda",
  "pistolAmmo",
  "bandage",
]

/**
 * What the stranger would trade: one of its non-weapon stacks for
 * something it lacks that the speaker carries. A good diplomat (and a
 * trusted one) gets more.
 */
export function tradeOffer(
  stranger: ItemStacks,
  speaker: ItemStacks,
  trust: number,
  diplomacy: number,
): TradeOffer | null {
  const want = WANTED.find(
    (name) => !stranger[name] && (speaker[name] ?? 0) > 0,
  )
  if (!want) return null
  const give = (Object.entries(stranger) as [ItemName, number][])
    .filter(([name, count]) => count > 0 && items[name].category !== "weapon")
    .sort((a, b) => b[1] - a[1])[0]
  if (!give) return null
  const share = Math.min(1, 0.4 + diplomacy / 200 + Math.max(0, trust) / 200)
  const amount = Math.max(1, Math.ceil(give[1] * share))
  return { give: [give[0], amount], want: [want, 1] }
}
