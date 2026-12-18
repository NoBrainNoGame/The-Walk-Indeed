import { describe, expect, test } from "bun:test"
import { barkPrompt, cleanLine, strangerPrompt } from "./lines.ts"

describe("local model lines", () => {
  test("clean answers down to one plain line", () => {
    expect(cleanLine('Charles: "Stay low, they’re close…"\nMore text')).toBe(
      "Stay low, they're close...",
    )
    expect(cleanLine("  \n\n**Quiet now.** 🧟")).toBe("Quiet now.")
    expect(cleanLine("")).toBeNull()
    expect(cleanLine("ok")).toBeNull()
    const long = "We should go. ".repeat(20)
    const line = cleanLine(long, 40)
    expect(line?.length).toBeLessThanOrEqual(40)
    expect(line?.endsWith(".")).toBe(true)
  })

  test("prompts carry who speaks and what about", () => {
    const bark = barkPrompt({
      name: "Larry",
      job: "mechanic",
      mood: "place",
      place: "the ghost town of Lakefield",
      companions: ["Nick"],
    })
    expect(bark.system).toContain("Larry")
    expect(bark.system).toContain("Nick")
    expect(bark.user).toContain("Lakefield")
    const advice = strangerPrompt(
      {
        name: "Bo",
        job: "cook",
        temperament: "friendly",
        description: "keeps a knife in each boot",
        trust: 40,
      },
      "advice",
    )
    expect(advice.user).toContain("tip")
    expect(advice.system).toContain("like")
  })
})
