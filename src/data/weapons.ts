import type { ActionName } from "./actions.ts"

export type WeaponName = keyof typeof weapons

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
}

export const weapons = {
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
  },
  bat: {
    displayName: "Baseball bat",
    type: "melee",
    damage: 55,
    range: 64,
    cooldownMs: 800,
    action: "fight",
  },
  pistol: {
    displayName: "Pistol",
    type: "firearm",
    damage: 100,
    range: 480,
    cooldownMs: 400,
    action: "shot",
  },
} satisfies Record<string, Weapon>
