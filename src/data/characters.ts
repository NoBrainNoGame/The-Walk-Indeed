import type { BackgroundName } from "./backgrounds.ts"
import type { Characteristics } from "./characteristics.ts"
import type { SurvivorSprite } from "./sprites.ts"
import type { WeaponName } from "./weapons.ts"

export type CharacterName = keyof typeof characters

export type CharacterPreset = {
  displayName: string
  description: string
  sprite: SurvivorSprite
  background: BackgroundName
  characteristics: Characteristics
  weapons: readonly WeaponName[]
  ammo?: Partial<Record<WeaponName, number>>
}

export const characters = {
  rick: {
    displayName: "Nick Grimes",
    description: "A former police officer leading the group",
    sprite: "nick",
    background: "policeOfficer",
    weapons: ["knife", "pistol"],
    ammo: { pistol: 15 },
    characteristics: {
      mentalHealth: 10,
      charisma: 60,
      leadership: 70,
      metabolism: 80,
      closeCombatSkill: 70,
      socialEngineering: 30,
      diplomacy: 30,
    },
  },
  carl: {
    displayName: "Charles Grimes",
    description: "Nick's son, a teenager who grew up too fast",
    sprite: "charles",
    background: "student",
    weapons: ["knife"],
    characteristics: {
      mentalHealth: 10,
      charisma: 70,
      leadership: 70,
      metabolism: 50,
      closeCombatSkill: 20,
      socialEngineering: 40,
      diplomacy: 80,
    },
  },
  daryl: {
    displayName: "Larry Dixon",
    description: "A lone hunter who can fix any engine",
    sprite: "larry",
    background: "mechanic",
    weapons: ["bat"],
    characteristics: {
      mentalHealth: 60,
      leadership: 60,
      metabolism: 90,
      closeCombatSkill: 50,
      socialEngineering: 0,
      diplomacy: 0,
      charisma: 60,
    },
  },
} satisfies Record<string, CharacterPreset>
