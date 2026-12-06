import type { ActionName } from "./actions.ts"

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
    type: "melee",
    damage: 10,
    range: 40,
    cooldownMs: 500,
    action: "fight",
  },
  knife: {
    displayName: "Knife",
    type: "melee",
    damage: 35,
    range: 48,
    cooldownMs: 450,
    action: "fight",
    sharp: true,
  },
  bat: {
    displayName: "Baseball bat",
    type: "melee",
    damage: 55,
    range: 64,
    cooldownMs: 800,
    action: "fight",
    twoHanded: true,
  },
  machete: {
    displayName: "Machete",
    type: "melee",
    damage: 50,
    range: 56,
    cooldownMs: 600,
    action: "fight",
    sharp: true,
  },
  axe: {
    displayName: "Axe",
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
    type: "firearm",
    damage: 100,
    range: 480,
    cooldownMs: 400,
    action: "shot",
    ammo: "pistolAmmo",
  },
} satisfies Record<string, Weapon>

export const weapons: Record<WeaponName, Weapon> = weaponDefinitions
