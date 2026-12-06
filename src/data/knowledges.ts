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
  hunting: {
    displayName: "Hunting",
    description: "Can track, hunt and butcher game.",
  },
  cooking: {
    displayName: "Cooking",
    description:
      "Can cook and preserve food so it feeds more and lasts longer.",
  },
  farming: {
    displayName: "Farming",
    description: "Can grow crops and raise livestock.",
  },
  electricity: {
    displayName: "Electricity",
    description: "Can wire, repair and run generators and electrical networks.",
  },
  gunsmithing: {
    displayName: "Gunsmithing",
    description:
      "Can maintain, repair and modify firearms and craft ammunition.",
  },
  driving: {
    displayName: "Driving",
    description: "Can drive cars, trucks and heavy vehicles.",
  },
  lockpicking: {
    displayName: "Lockpicking",
    description: "Can open locks quietly, without breaking anything.",
  },
} satisfies Record<string, Knowledge>
