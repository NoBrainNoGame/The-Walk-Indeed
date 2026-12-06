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
  policeOfficer: { displayName: "Police officer", knowledges: ["firstAid"] },
  soldier: { displayName: "Soldier", knowledges: ["firstAid"] },
  firefighter: { displayName: "Firefighter", knowledges: ["firstAid"] },
  nurse: { displayName: "Nurse", knowledges: ["medicine"] },
  doctor: { displayName: "Doctor", knowledges: ["medicine"] },
  mechanic: { displayName: "Mechanic", knowledges: ["mechanics"] },
  engineer: { displayName: "Engineer", knowledges: ["engineering"] },
} satisfies Record<string, Background>
