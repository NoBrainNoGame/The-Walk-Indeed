import type { BackgroundName } from "./backgrounds.ts"
import type { Characteristics } from "./characteristics.ts"
import type { ItemStacks } from "./items.ts"
import type { SurvivorSprite } from "./sprites.ts"

export type CharacterName = keyof typeof characters

export type CharacterPreset = {
  displayName: string
  description: string
  sprite: SurvivorSprite
  background: BackgroundName
  characteristics: Characteristics
  /**
   * Starting inventory.
   */
  items: ItemStacks
}

export const characters = {
  rick: {
    displayName: "Nick Grimes",
    description: "A former police officer leading the group",
    sprite: "nick",
    background: "policeOfficer",
    items: { knife: 1, pistol: 1, pistolAmmo: 15, bandage: 2, cannedFood: 1 },
    characteristics: {
      mentalHealth: 10,
      charisma: 60,
      leadership: 70,
      metabolism: 80,
      closeCombatSkill: 70,
      strength: 60,
      dexterity: 60,
      firearmHandling: 80,
      socialEngineering: 30,
      diplomacy: 30,
    },
  },
  carl: {
    displayName: "Charles Grimes",
    description: "Nick's son, a teenager who grew up too fast",
    sprite: "charles",
    background: "student",
    items: { knife: 1, chips: 2 },
    characteristics: {
      mentalHealth: 10,
      charisma: 70,
      leadership: 70,
      metabolism: 50,
      closeCombatSkill: 20,
      strength: 30,
      dexterity: 75,
      firearmHandling: 35,
      socialEngineering: 40,
      diplomacy: 80,
    },
  },
  daryl: {
    displayName: "Larry Dixon",
    description: "A lone hunter who can fix any engine",
    sprite: "larry",
    background: "mechanic",
    items: { bat: 1, cannedFood: 1, nails: 20, planks: 4 },
    characteristics: {
      mentalHealth: 60,
      leadership: 60,
      metabolism: 90,
      closeCombatSkill: 50,
      strength: 80,
      dexterity: 65,
      firearmHandling: 55,
      socialEngineering: 0,
      diplomacy: 0,
      charisma: 60,
    },
  },
} satisfies Record<string, CharacterPreset>
