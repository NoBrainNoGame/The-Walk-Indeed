export type KnowledgeName = keyof typeof knowledges

export type Knowledge = {
  displayName: string
  description: string
}

/**
 * Knowledges have no level: a character knows it or not. They come from the
 * character's background and can be taught (see `world/Knowledges.ts`).
 */
export const knowledges = {
  firstAid: {
    displayName: "First aid",
    description: "Can stabilize the wounded and perform emergency care.",
  },
  medicine: {
    displayName: "Medicine",
    description: "Full medical training: surgery, treatments, diagnosis.",
  },
  mechanics: {
    displayName: "Mechanics",
    description: "Can repair engines, vehicles and machines.",
  },
  engineering: {
    displayName: "Engineering",
    description: "Can design and build solid structures.",
  },
} satisfies Record<string, Knowledge>
