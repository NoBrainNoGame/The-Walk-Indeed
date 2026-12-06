import type { KnowledgeName } from "./knowledges.ts"

export type BackgroundName = keyof typeof backgrounds

export type Background = {
  displayName: string
  knowledges: readonly KnowledgeName[]
}

/**
 * What a character did before the outbreak, and what it taught them.
 */
export const backgrounds = {
  civilian: { displayName: "Civilian", knowledges: [] },
  student: { displayName: "Student", knowledges: [] },
  policeOfficer: {
    displayName: "Police officer",
    knowledges: ["firstAid", "driving"],
  },
  soldier: { displayName: "Soldier", knowledges: ["firstAid", "gunsmithing"] },
  firefighter: {
    displayName: "Firefighter",
    knowledges: ["firstAid", "driving"],
  },
  nurse: { displayName: "Nurse", knowledges: ["medicine"] },
  doctor: { displayName: "Doctor", knowledges: ["medicine"] },
  mechanic: { displayName: "Mechanic", knowledges: ["mechanics"] },
  engineer: { displayName: "Engineer", knowledges: ["engineering"] },
  hunter: { displayName: "Hunter", knowledges: ["hunting"] },
  cook: { displayName: "Cook", knowledges: ["cooking"] },
  farmer: { displayName: "Farmer", knowledges: ["farming", "driving"] },
  electrician: { displayName: "Electrician", knowledges: ["electricity"] },
  gunsmith: { displayName: "Gunsmith", knowledges: ["gunsmithing"] },
  truckDriver: {
    displayName: "Truck driver",
    knowledges: ["driving", "mechanics"],
  },
  burglar: { displayName: "Burglar", knowledges: ["lockpicking"] },
} satisfies Record<string, Background>
