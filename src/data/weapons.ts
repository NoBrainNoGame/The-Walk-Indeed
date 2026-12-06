import type { ActionName } from "./actions.ts"
import type { CharacteristicName } from "./characteristics.ts"

export type WeaponName = keyof typeof weaponDefinitions

export type WeaponType = "melee" | "firearm" | "throwable"

export type Weapon = {
  displayName: string
  type: WeaponType
  damage: number
  /**
   * Reach in pixels, measured between character centers.
   */
  range: number
  cooldownMs: number
  action: ActionName
  /**
   * Characteristics that make this weapon effective, with their weights
   * (summing to 1): each kind of weapon asks for its own abilities.
   */
  skills: Partial<Record<CharacteristicName, number>>
  /**
   * Firearms: maximum deviation of a shot, in degrees, for an unskilled
   * shooter; skill narrows it.
   */
  spreadDegrees?: number
  /**
   * Needs both hands: unusable after losing an arm.
   */
  twoHanded?: boolean
  /**
   * Has a blade: can be used to amputate.
   */
  sharp?: boolean
  /**
   * Item consumed by each shot.
   */
  ammo?: "pistolAmmo"
}

const weaponDefinitions = {
  fists: {
    displayName: "Fists",
    skills: { closeCombatSkill: 0.6, strength: 0.4 },
    type: "melee",
    damage: 10,
    range: 40,
    cooldownMs: 500,
    action: "fight",
  },
  knife: {
    displayName: "Knife",
    skills: { dexterity: 0.6, closeCombatSkill: 0.4 },
    type: "melee",
    damage: 35,
    range: 48,
    cooldownMs: 450,
    action: "fight",
    sharp: true,
  },
  bat: {
    displayName: "Baseball bat",
    skills: { strength: 0.5, closeCombatSkill: 0.5 },
    type: "melee",
    damage: 55,
    range: 64,
    cooldownMs: 800,
    action: "fight",
    twoHanded: true,
  },
  machete: {
    displayName: "Machete",
    skills: { dexterity: 0.4, closeCombatSkill: 0.4, strength: 0.2 },
    type: "melee",
    damage: 50,
    range: 56,
    cooldownMs: 600,
    action: "fight",
    sharp: true,
  },
  axe: {
    displayName: "Axe",
    skills: { strength: 0.7, closeCombatSkill: 0.3 },
    type: "melee",
    damage: 80,
    range: 64,
    cooldownMs: 1000,
    action: "fight",
    twoHanded: true,
    sharp: true,
  },
  pistol: {
    displayName: "Pistol",
    skills: { firearmHandling: 0.6, dexterity: 0.4 },
    type: "firearm",
    damage: 100,
    range: 480,
    cooldownMs: 400,
    action: "shot",
    ammo: "pistolAmmo",
    spreadDegrees: 14,
  },
} satisfies Record<string, Weapon>

export const weapons: Record<WeaponName, Weapon> = weaponDefinitions
