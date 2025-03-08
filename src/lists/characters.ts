import type { CharacterOptions } from "../entities/Character.ts"
import type { Characteristics } from "./characteristics.ts"

export type CharacterName = keyof typeof characters

export interface Character extends CharacterOptions {
  displayName: string
  description: string
  characteristics: Characteristics
}

export const characters = {
  rick: {
    displayName: "Nick Grimes",
    description: "A survivor",
    characteristics: {
      mechanics: 10,
      mentalHealth: 10,
      charisma: 60,
      leadership: 70,
      metabolism: 80,
      closeCombatSkill: 70,
      medicine: 0,
      engineering: 10,
      socialEngineering: 30,
      diplomacy: 30,
    },
  },
  carl: {
    displayName: "Charles Grimes",
    description: "A survivor",
    characteristics: {
      mechanics: 10,
      mentalHealth: 10,
      charisma: 70,
      leadership: 70,
      metabolism: 50,
      closeCombatSkill: 20,
      medicine: 0,
      engineering: 0,
      socialEngineering: 40,
      diplomacy: 80,
    },
  },
  daryl: {
    displayName: "Larry Dixon",
    description: "A survivor",
    characteristics: {
      mechanics: 90,
      mentalHealth: 60,
      leadership: 60,
      metabolism: 90,
      closeCombatSkill: 50,
      socialEngineering: 0,
      diplomacy: 0,
      engineering: 20,
      medicine: 0,
      charisma: 60,
    },
  },
} satisfies Record<string, Character>
