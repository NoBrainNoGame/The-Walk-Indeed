import { describe, expect, test } from "bun:test"
import type { Characteristics } from "../data/characteristics.ts"
import { weapons } from "../data/weapons.ts"
import {
  deviatedAngle,
  goreKill,
  headshotChance,
  meleeDamage,
  meleeHitChance,
  pierceDamage,
  rollZombieGait,
  shotSpread,
  weaponSkill,
} from "./combat.ts"

const base: Characteristics = {
  diplomacy: 0,
  leadership: 0,
  closeCombatSkill: 0,
  charisma: 0,
  metabolism: 0,
  socialEngineering: 0,
  strength: 0,
  dexterity: 0,
  firearmHandling: 0,
  mentalHealth: 0,
}

describe("weapon skills", () => {
  test("every weapon weighs its characteristics to 1", () => {
    for (const weapon of Object.values(weapons)) {
      const sum = Object.values(weapon.skills).reduce(
        (total: number, weight) => total + (weight ?? 0),
        0,
      )
      expect(sum).toBeCloseTo(1)
    }
  })

  test("each kind of weapon asks for its own abilities", () => {
    const strong = { ...base, strength: 100 }
    const dexterous = { ...base, dexterity: 100 }
    const gunner = { ...base, firearmHandling: 100 }

    expect(weaponSkill(weapons.axe, strong)).toBeGreaterThan(
      weaponSkill(weapons.knife, strong),
    )
    expect(weaponSkill(weapons.knife, dexterous)).toBeGreaterThan(
      weaponSkill(weapons.bat, dexterous),
    )
    expect(weaponSkill(weapons.pistol, gunner)).toBe(60)
    expect(weaponSkill(weapons.pistol, strong)).toBe(0)
  })

  test("skill improves melee hits and damage", () => {
    expect(meleeHitChance(100)).toBeGreaterThan(meleeHitChance(0))
    expect(meleeDamage(weapons.bat, 100)).toBe(weapons.bat.damage * 1.5)
    expect(meleeDamage(weapons.bat, 0)).toBe(weapons.bat.damage * 0.5)
  })

  test("skill narrows the shot spread", () => {
    expect(shotSpread(weapons.pistol, 0)).toBe(14)
    expect(shotSpread(weapons.pistol, 100)).toBeCloseTo(1.4)
    expect(deviatedAngle(90, 10, 0.5)).toBe(90)
    expect(deviatedAngle(90, 10, 0)).toBe(80)
  })
})

describe("zombie bodies", () => {
  test("most zombies walk, a few crawl or lost a limb", () => {
    expect(rollZombieGait(0)).toBe("crawl")
    expect(rollZombieGait(0.1)).toBe("walk-noleg")
    expect(rollZombieGait(0.2)).toBe("walk-noarm")
    expect(rollZombieGait(0.9)).toBe("walk")
  })

  test("firearm kills always blow the head up", () => {
    expect(goreKill(true, false)).toBe(true)
    expect(goreKill(false, false)).toBe(false)
  })

  test("bullets lose power through each body", () => {
    expect(pierceDamage(100, 0)).toBe(100)
    expect(pierceDamage(100, 1)).toBeLessThan(100)
    expect(pierceDamage(100, 2)).toBeLessThan(pierceDamage(100, 1))
    expect(headshotChance(1)).toBeGreaterThan(headshotChance(0))
  })
})
