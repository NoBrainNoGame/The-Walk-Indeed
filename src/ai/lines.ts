/**
 * A request for the local model: who speaks (system) and what about.
 */
export type ChatPrompt = { system: string; user: string }

export type BarkMood =
  | "calm"
  | "hungry"
  | "hurt"
  | "place"
  | "night"
  | "afterFight"

export type BarkContext = {
  name: string
  job: string
  mood: BarkMood
  place: string | null
  companions: string[]
}

const RULES =
  "The world ended: the dead walk. You are a survivor in a top-down zombie " +
  "game. Answer with one short spoken line, under 15 words, plain English, " +
  "no quotes, no emojis, no narration, no names before the line."

const MOODS: Record<BarkMood, string> = {
  calm: "Whisper something to your group while walking, to stay quiet.",
  hungry: "Say quietly that you are hungry.",
  hurt: "Say quietly that you are hurt and need care.",
  place: "React in a low voice to the place you just walked into.",
  night: "Whisper a worry about the dark and the walkers.",
  afterFight: "Whisper a reaction after putting down a walker.",
}

/**
 * A short line one troop member says to the others.
 */
export function barkPrompt(context: BarkContext): ChatPrompt {
  const place = context.place ? ` You are in ${context.place}.` : ""
  const others =
    context.companions.length > 0
      ? ` You walk with ${context.companions.join(" and ")}.`
      : ""
  return {
    system: `${RULES} You are ${context.name}, a former ${context.job}.${others}`,
    user: `${MOODS[context.mood]}${place}`,
  }
}

export type StrangerContext = {
  name: string
  job: string
  temperament: string
  description: string
  trust: number
}

/**
 * What a stranger says when the player only chats (small talk) or asks
 * for advice once the written tips are used.
 */
export function strangerPrompt(
  stranger: StrangerContext,
  topic: "chat" | "advice",
): ChatPrompt {
  const mood =
    stranger.trust < 0
      ? "You distrust the people in front of you."
      : stranger.trust > 30
        ? "You are starting to like the people in front of you."
        : "You are wary of the people in front of you."
  return {
    system:
      `${RULES} You are ${stranger.name}, a ${stranger.temperament} ` +
      `former ${stranger.job}: ${stranger.description}. ${mood}`,
    user:
      topic === "advice"
        ? "Give one practical survival tip about walkers, food or shelter."
        : "Make small talk about how you have been surviving lately.",
  }
}

/**
 * Turns a model answer into one clean line the pixel font can show, or
 * null when nothing usable is left.
 */
export function cleanLine(raw: string, max = 96): string | null {
  let line = raw
    .replace(/<[^>]*>/g, " ")
    .split(/\n+/)
    .map((part) => part.trim())
    .find((part) => part.length > 0)
  if (!line) return null
  line = line
    .replace(/^[A-Z][a-zA-Z ]{0,20}:\s*/, "")
    .replace(/[*_#`"“”«»]/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/\s+/g, " ")
    .trim()
  if (line.length > max) {
    const cut = line.slice(0, max)
    const sentence = Math.max(
      cut.lastIndexOf(". "),
      cut.lastIndexOf("! "),
      cut.lastIndexOf("? "),
    )
    line =
      sentence > max / 3
        ? cut.slice(0, sentence + 1)
        : `${cut.slice(0, cut.lastIndexOf(" ")).trim()}...`
  }
  return line.length >= 3 ? line : null
}

/**
 * Written lines used while the model is off, loading or failed.
 */
export const fallbackBarks: Record<BarkMood, readonly string[]> = {
  calm: [
    "Keep it quiet. Walk, don't run.",
    "Stay close. Eyes open.",
    "No shooting unless we have to.",
    "If they come, we move. We don't fight.",
    "Easy steps. They hear everything.",
  ],
  hungry: ["I could eat a whole can right now.", "We need food soon."],
  hurt: ["I'm bleeding... I need a hand.", "I can't keep this up hurt."],
  place: [
    "Used to be people here.",
    "Check the houses. Quietly.",
    "This place gives me the creeps.",
  ],
  night: ["Can't see a thing out there.", "Stay together in the dark."],
  afterFight: ["One less.", "Keep moving before more come."],
}
