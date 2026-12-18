import { describe, expect, test } from "bun:test"
import {
  blendWithRules,
  describeSituation,
  parseJudgement,
  type RecruitContext,
  recruitPrompt,
} from "./recruit.ts"

const context: RecruitContext = {
  stranger: {
    name: "Glen",
    job: "pizza courier",
    temperament: "friendly",
    description: "Knows every shortcut",
    trust: 35,
  },
  speaker: {
    name: "Nick",
    job: "police officer",
    diplomacy: 60,
    leadership: 70,
    charisma: 55,
  },
  troop: {
    size: 3,
    max: 8,
    wounded: 1,
    hungry: 0,
    food: 4,
    ammo: 12,
    medical: 2,
    camp: true,
    walkersKilled: 20,
    peopleKilled: 0,
    minutesSurvived: 12,
  },
  transcript: [
    { by: "stranger", text: "How many walkers have you killed?" },
    { by: "troop", text: "About twenty.", note: "true" },
  ],
  rulesChance: 0.4,
}

describe("recruitment judges", () => {
  test("read a chance and a reason", () => {
    expect(parseJudgement("62 | they seem honest")).toEqual({
      chance: 0.62,
      reason: "they seem honest",
    })
    expect(parseJudgement("Chance: 15% - too many mouths")?.chance).toBe(0.15)
    expect(parseJudgement("no idea")).toBeNull()
    expect(parseJudgement("250")).toBeNull()
  })

  test("the local model only sways the rules", () => {
    expect(blendWithRules(0.4, 0.9)).toBeCloseTo(0.65)
    expect(blendWithRules(0.4, 0.05)).toBeCloseTo(0.15)
    expect(blendWithRules(0.9, 1)).toBe(0.95)
  })

  test("see the game state, the stranger's story and the talk", () => {
    const text = describeSituation(context)
    expect(text).toContain("Glen")
    expect(text).toContain("3/8")
    expect(text).toContain("About twenty. (true)")
    expect(recruitPrompt(context).user).toBe(text)
  })
})
