import type { BackgroundName } from "./backgrounds.ts"
import type { Characteristics } from "./characteristics.ts"

export type CharacterName = keyof typeof characters

export type CharacterPreset = {
  displayName: string
  description: string
  background: BackgroundName
  characteristics: Characteristics
}

export const characters = {
  rick: {
    displayName: "Nick Grimes",
    description: "A former police officer leading the group",
    background: "policeOfficer",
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
    background: "student",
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
    background: "mechanic",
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
