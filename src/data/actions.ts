export type ActionName = keyof typeof actions

export type Action = {
  displayName: string
  description?: string
  soundVolume: number
}

export const actions = {
  idle: {
    displayName: "Idle",
    soundVolume: 0,
  },
  walk: {
    displayName: "Walk",
    soundVolume: 0.5,
  },
  run: {
    displayName: "Run",
    soundVolume: 1,
  },
  fight: {
    displayName: "Fight",
    description: "Melee attack",
    soundVolume: 1,
  },
  shot: {
    displayName: "Shot",
    description: "Shot with a gun",
    soundVolume: 10,
  },
  blast: {
    displayName: "Blast",
    description: "Shotgun or rifle shot",
    soundVolume: 13,
  },
  bowShot: {
    displayName: "Bow shot",
    description: "Silent crossbow shot",
    soundVolume: 1.2,
  },
  search: {
    displayName: "Search",
    description: "Search a container",
    soundVolume: 1.5,
  },
  eat: {
    displayName: "Eat",
    soundVolume: 0.5,
  },
  heal: {
    displayName: "Heal",
    description: "Medical care",
    soundVolume: 0.5,
  },
  build: {
    displayName: "Build",
    description: "Build something",
    soundVolume: 2,
  },
  speak: {
    displayName: "Speak",
    soundVolume: 1,
  },
  whisper: {
    displayName: "Whisper",
    soundVolume: 0.5,
  },
  scream: {
    displayName: "Scream",
    soundVolume: 3,
  },
  explosion: {
    displayName: "Explosion",
    soundVolume: 20,
  },
} satisfies Record<string, Action>
