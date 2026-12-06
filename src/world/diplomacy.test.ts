import { describe, expect, test } from "bun:test"
import type { Characteristics } from "../data/characteristics.ts"
import { generateStranger } from "../data/strangers.ts"
import {
  answerTrust,
  lieDetectionChance,
  questions,
  recruitChance,
  tradeOffer,
} from "./diplomacy.ts"

const stats = (socialEngineering: number, extra = {}): Characteristics => ({
  mentalHealth: 50,
  charisma: 50,
  leadership: 50,
  metabolism: 50,
  closeCombatSkill: 50,
  strength: 50,
  dexterity: 50,
  firearmHandling: 50,
  socialEngineering,
  diplomacy: 50,
  ...extra,
})

describe("diplomacy", () => {
  test("answers are checked against the troop's real record", () => {
    const [walkers, people] = questions({ walkers: 4, people: 2 })
    expect(walkers?.answers.map((a) => a.honest)).toEqual([true, true, false])
    expect(people?.answers.map((a) => a.honest)).toEqual([true, false, true])
  })

  test("smooth talkers lie better", () => {
    expect(lieDetectionChance(stats(80), stats(0))).toBeGreaterThan(
      lieDetectionChance(stats(0), stats(80)),
    )
  })

  test("a caught lie costs trust, an honest answer never does", () => {
    const lie = { text: "None.", honest: false, trust: 15 }
    expect(answerTrust(lie, stats(90), stats(0), 0).caught).toBe(true)
    expect(answerTrust(lie, stats(90), stats(0), 0).trust).toBe(-25)
    expect(answerTrust(lie, stats(0), stats(90), 0.99).trust).toBe(15)
    const truth = { text: "3.", honest: true, trust: 8 }
    expect(answerTrust(truth, stats(90), stats(0), 0)).toEqual({
      trust: 8,
      caught: false,
    })
  })

  test("recruiting is harder for a bigger troop", () => {
    const speaker = stats(50)
    expect(recruitChance(50, speaker, 3)).toBeGreaterThan(
      recruitChance(50, speaker, 7),
    )
    expect(recruitChance(-100, speaker, 3)).toBe(0)
    expect(recruitChance(1000, speaker, 0)).toBe(0.95)
  })

  test("strangers trade what they have for what they lack", () => {
    const offer = tradeOffer({ bandage: 4, knife: 1 }, { chips: 2 }, 20, 60)
    expect(offer?.want).toEqual(["chips", 1])
    expect(offer?.give[0]).toBe("bandage")
    expect(tradeOffer({ knife: 1 }, { chips: 2 }, 20, 60)).toBeNull()
  })

  test("generated strangers are deterministic", () => {
    expect(generateStranger(1234, "wary")).toEqual(
      generateStranger(1234, "wary"),
    )
    expect(generateStranger(99, "hostile").temperament).toBe("hostile")
  })
})
