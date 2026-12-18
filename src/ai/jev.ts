import { JEV_ENDPOINT, JEV_TIMEOUT_MS } from "../utils/constants.ts"
import {
  describeSituation,
  parseJudgement,
  type RecruitContext,
  recruitPrompt,
} from "./recruit.ts"

/**
 * Jev, the player's decision AI (a paid service), asked through the
 * game's own server route so its key never reaches the browser. When the
 * route is not configured (no key on the server) or fails, the game falls
 * back to the local model, then to its rules.
 */
class Jev {
  private _unavailable = false

  public get available(): boolean {
    return !this._unavailable
  }

  public async recruitChance(
    context: RecruitContext,
  ): Promise<{ chance: number; reason: string } | null> {
    if (this._unavailable || typeof fetch === "undefined") return null
    const prompt = recruitPrompt(context)
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), JEV_TIMEOUT_MS)
    try {
      const response = await fetch(JEV_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          task: "recruit_acceptance_probability",
          messages: [
            { role: "system", content: prompt.system },
            { role: "user", content: prompt.user },
          ],
          situation: describeSituation(context),
          context,
        }),
        signal: controller.signal,
      })
      if (response.status === 404 || response.status === 503) {
        this._unavailable = true
        return null
      }
      if (!response.ok) return null
      const data = (await response.json()) as {
        probability?: unknown
        reason?: unknown
        text?: unknown
      }
      const probability = Number(data.probability)
      if (Number.isFinite(probability)) {
        return {
          chance: Math.min(0.95, Math.max(0, probability)),
          reason: typeof data.reason === "string" ? data.reason : "",
        }
      }
      const parsed =
        typeof data.text === "string" ? parseJudgement(data.text) : null
      return parsed
        ? { chance: Math.min(0.95, parsed.chance), reason: parsed.reason }
        : null
    } catch {
      return null
    } finally {
      clearTimeout(timeout)
    }
  }
}

export const jev = new Jev()
