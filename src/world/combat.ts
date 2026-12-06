import type { PointData } from "pixi.js"
import type { Characteristics } from "../data/characteristics.ts"
import type { Weapon } from "../data/weapons.ts"
import {
  BULLET_PIERCE_DAMAGE_FACTOR,
  GORE_MELEE_CHANCE,
  HEADSHOT_BASE_CHANCE,
  HEADSHOT_SKILL_CHANCE,
  MELEE_DAMAGE_FACTOR_RANGE,
  MELEE_HIT_CHANCE_RANGE,
  MIN_SPREAD_SHARE,
  ZOMBIE_CRAWLER_CHANCE,
  ZOMBIE_NO_ARM_CHANCE,
  ZOMBIE_NO_LEG_CHANCE,
} from "../utils/constants.ts"
import type { Gait } from "./Character.ts"
import type Survivor from "./Survivor.ts"

function lerp([min, max]: readonly [number, number], t: number): number {
  return min + (max - min) * Math.min(1, Math.max(0, t))
}

/**
 * Weighted mix (0-100) of the characteristics the weapon relies on.
 */
export function weaponSkill(
  weapon: Weapon,
  characteristics: Characteristics,
): number {
  let total = 0
  for (const [name, weight] of Object.entries(weapon.skills)) {
    total += characteristics[name as keyof Characteristics] * (weight ?? 0)
  }
  return total
}

export function meleeHitChance(skill: number): number {
  return lerp(MELEE_HIT_CHANCE_RANGE, skill / 100)
}

export function meleeDamage(weapon: Weapon, skill: number): number {
  return weapon.damage * lerp(MELEE_DAMAGE_FACTOR_RANGE, skill / 100)
}

/**
 * Maximum deviation of a shot in degrees: wide for beginners, narrow for
 * trained shooters. The farther the target, the more it matters.
 */
export function shotSpread(weapon: Weapon, skill: number): number {
  const spread = weapon.spreadDegrees ?? 0
  return spread * lerp([1, MIN_SPREAD_SHARE], skill / 100)
}

/**
 * Shot angle from the aimed angle and a roll in [0, 1).
 */
export function deviatedAngle(
  aimDegrees: number,
  spreadDegrees: number,
  roll: number,
): number {
  return aimDegrees + (roll * 2 - 1) * spreadDegrees
}

/**
 * Damage dealt to a character, and whether a kill blows the head up.
 */
export type Hit = {
  damage: number
  from: PointData
  gore: boolean
  /**
   * The human who struck, if any (zombies hit with their teeth).
   */
  by?: Survivor
}

export function goreKill(firearm: boolean, twoHanded: boolean): boolean {
  return firearm || (twoHanded && Math.random() < GORE_MELEE_CHANCE)
}

/**
 * Random body for a fresh zombie: most walk, some lost a limb or crawl.
 */
export function rollZombieGait(roll = Math.random()): Gait {
  if (roll < ZOMBIE_CRAWLER_CHANCE) return "crawl"
  if (roll < ZOMBIE_CRAWLER_CHANCE + ZOMBIE_NO_LEG_CHANCE) return "walk-noleg"
  if (
    roll <
    ZOMBIE_CRAWLER_CHANCE + ZOMBIE_NO_LEG_CHANCE + ZOMBIE_NO_ARM_CHANCE
  )
    return "walk-noarm"
  return "walk"
}

/**
 * Chance that a bullet hitting a body goes through the head (instant,
 * gory kill); otherwise it wounds and goes on.
 */
export function headshotChance(skill: number): number {
  return HEADSHOT_BASE_CHANCE + HEADSHOT_SKILL_CHANCE * skill
}

/**
 * Damage dealt to the `index`-th body on a bullet's path (0 = first).
 */
export function pierceDamage(damage: number, index: number): number {
  return damage * BULLET_PIERCE_DAMAGE_FACTOR ** index
}
