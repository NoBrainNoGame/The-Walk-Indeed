import type { ChatPrompt } from "./lines.ts"

export type TranscriptLine = {
  by: "troop" | "stranger"
  text: string
  /**
   * What the game knows about it (a lie, a lie that was caught...).
   */
  note?: string
}

/**
 * Everything a judge needs to say how likely a stranger is to join: who
 * they are, who asks, how the troop is doing, and what was said.
 */
export type RecruitContext = {
  stranger: {
    name: string
    job: string
    temperament: string
    description: string
    trust: number
  }
  speaker: {
    name: string
    job: string
    diplomacy: number
    leadership: number
    charisma: number
  }
  troop: {
    size: number
    max: number
    wounded: number
    hungry: number
    food: number
    ammo: number
    medical: number
    camp: boolean
    walkersKilled: number
    peopleKilled: number
    minutesSurvived: number
  }
  transcript: TranscriptLine[]
  /**
   * The chance from the game's own rules (trust, speaker, troop size).
   */
  rulesChance: number
}

export type RecruitJudge = "jev" | "rules"

export type RecruitJudgement = {
  chance: number
  reason: string
  by: RecruitJudge
}

export function rulesJudgement(context: RecruitContext): RecruitJudgement {
  return {
    chance: context.rulesChance,
    reason: "trust, speaker and troop size",
    by: "rules",
  }
}

/**
 * A plain-text summary of the situation, shared by every judge.
 */
export function describeSituation(context: RecruitContext): string {
  const { stranger, speaker, troop } = context
  const lines = context.transcript
    .slice(-12)
    .map(
      (line) =>
        `${line.by === "troop" ? speaker.name : stranger.name}: ${line.text}${
          line.note ? ` (${line.note})` : ""
        }`,
    )
  return [
    `Stranger: ${stranger.name}, former ${stranger.job}, ${stranger.temperament}. ${stranger.description}. Trust in the troop: ${stranger.trust} (-50 hostile to 100 devoted).`,
    `Asking: ${speaker.name}, former ${speaker.job} (diplomacy ${speaker.diplomacy}, leadership ${speaker.leadership}, charisma ${speaker.charisma} out of 100).`,
    `Troop: ${troop.size}/${troop.max} members, ${troop.wounded} wounded, ${troop.hungry} hungry; carries ${troop.food} food, ${troop.ammo} bullets, ${troop.medical} medical items; ${troop.camp ? "has a camp" : "has no camp"}; killed ${troop.walkersKilled} walkers and ${troop.peopleKilled} people; survived ${troop.minutesSurvived} minutes.`,
    "Conversation:",
    ...lines,
  ].join("\n")
}

/**
 * The request for Jev (a language model): the situation, and the answer
 * format the game reads back with `parseJudgement`.
 */
export function recruitPrompt(context: RecruitContext): ChatPrompt {
  return {
    system:
      "You judge a zombie survival game. Given a stranger, the group asking " +
      "them to join and their conversation, estimate the percent chance the " +
      "stranger accepts. Reply with a number from 0 to 100, a | and a " +
      "short reason. Example: 35 | he lied about killing people",
    user: describeSituation(context),
  }
}

/**
 * Reads "42 | they seem honest" (or any answer with a first number).
 */
export function parseJudgement(
  text: string,
): { chance: number; reason: string } | null {
  const match = /(\d{1,3}(?:\.\d+)?)\s*%?/.exec(text)
  if (!match?.[1]) return null
  const value = Number(match[1])
  if (!Number.isFinite(value) || value < 0 || value > 100) return null
  const reason = text
    .slice((match.index ?? 0) + match[0].length)
    .replace(/^[\s|:\-–—]+/, "")
    .trim()
  return { chance: value / 100, reason }
}
