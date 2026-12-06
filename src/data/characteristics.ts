export type CharacteristicName = keyof typeof characteristics

export type Characteristics = Record<CharacteristicName, number>

export type Characteristic = {
  displayName: string
  description: string
  initialValue: number
  minValue: number
  maxValue: number
}

export const characteristics = {
  diplomacy: {
    displayName: "Diplomacy",
    description: "Ability to negotiate with other people.",
    initialValue: 0,
    minValue: 0,
    maxValue: 100,
  },
  leadership: {
    displayName: "Leadership",
    description: "Ability to lead a group of people.",
    initialValue: 0,
    minValue: 0,
    maxValue: 100,
  },
  closeCombatSkill: {
    displayName: "Close combat skill",
    description: "Ability to fight in close combat.",
    initialValue: 0,
    minValue: 0,
    maxValue: 100,
  },
  charisma: {
    displayName: "Charisma",
    description: "Ability to convince people.",
    initialValue: 0,
    minValue: 0,
    maxValue: 100,
  },
  metabolism: {
    displayName: "Metabolism",
    description: "Ability to digest food.",
    initialValue: 0,
    minValue: 0,
    maxValue: 100,
  },
  socialEngineering: {
    displayName: "Social engineering",
    description: "Ability to manipulate people.",
    initialValue: 0,
    minValue: 0,
    maxValue: 100,
  },
  strength: {
    displayName: "Strength",
    description: "Raw physical power: heavy and blunt weapons, carrying.",
    initialValue: 0,
    minValue: 0,
    maxValue: 100,
  },
  dexterity: {
    displayName: "Dexterity",
    description: "Precision and quickness of the hands: blades and aiming.",
    initialValue: 0,
    minValue: 0,
    maxValue: 100,
  },
  firearmHandling: {
    displayName: "Firearm handling",
    description: "Training with guns: recoil, aiming and reloading.",
    initialValue: 0,
    minValue: 0,
    maxValue: 100,
  },
  mentalHealth: {
    displayName: "Mental health",
    description: "Ability to stay sane.",
    initialValue: 0,
    minValue: 0,
    maxValue: 100,
  },
} satisfies Record<string, Characteristic>
