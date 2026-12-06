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
