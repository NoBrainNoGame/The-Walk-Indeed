import type { Ticker } from "pixi.js"
import { type BarkMood, barkPrompt, fallbackBarks } from "../ai/lines.ts"
import { llm } from "../ai/llm.ts"
import { voices } from "../audio/voice.ts"
import Entity from "../core/Entity.ts"
import { backgrounds } from "../data/backgrounds.ts"
import { voiceOf } from "../data/voices.ts"
import type Survival from "../scenes/Survival.ts"
import {
  CHATTER_MAX_MS,
  CHATTER_MIN_MS,
  CHATTER_QUIET_RADIUS,
  HUNGRY_THRESHOLD,
  TILE_SIZE,
} from "../utils/constants.ts"
import { dist } from "../utils/math.ts"
import { randomEntry, randomInRange } from "../utils/random.ts"
import type Survivor from "./Survivor.ts"
import type Zombie from "./Zombie.ts"

const nearby: Zombie[] = []

/**
 * Now and then, while no walker hunts around, a troop member whispers
 * something to the others: written by the local model when it is ready,
 * picked from written lines otherwise. Nothing here changes the game.
 */
export default class Chatter extends Entity {
  private _waitMs = randomInRange(CHATTER_MIN_MS / 2, CHATTER_MAX_MS / 2)
  private _pending: { mood: BarkMood; place: string | null } | null = null

  public constructor(private readonly _world: Survival) {
    super()
  }

  /**
   * Something worth a word soon (a place entered, a fight won).
   */
  public react(mood: BarkMood, place: string | null = null): void {
    this._pending = { mood, place }
    this._waitMs = Math.min(this._waitMs, randomInRange(1500, 4000))
  }

  public override onUpdate(ticker: Ticker): void {
    this._waitMs -= ticker.deltaMS
    if (this._waitMs > 0) return
    this._waitMs = randomInRange(CHATTER_MIN_MS, CHATTER_MAX_MS)
    const speaker = this._speaker()
    if (!speaker) {
      this._pending = null
      return
    }
    const pending = this._pending
    this._pending = null
    const mood = pending?.mood ?? this._mood(speaker)
    void this._say(speaker, mood, pending?.place ?? null)
  }

  private async _say(
    speaker: Survivor,
    mood: BarkMood,
    place: string | null,
  ): Promise<void> {
    const world = this._world
    const companions = world.survivors
      .filter((member) => member !== speaker && member.canAct)
      .map((member) => member.preset.displayName.split(" ")[0] ?? "")
    const line =
      (await llm.say(
        barkPrompt({
          name: speaker.preset.displayName,
          job: backgrounds[speaker.preset.background].displayName.toLowerCase(),
          mood,
          place,
          companions,
        }),
      )) ?? randomEntry(fallbackBarks[mood])
    if (!line || !speaker.canAct || world.isGameOver) return
    const name = speaker.preset.displayName.split(" ")[0] ?? ""
    world.notify(`${name}: "${line}"`)
    void voices.murmur(voiceOf(speaker.preset.sprite, false), line, 0.5)
  }

  private _mood(speaker: Survivor): BarkMood {
    if (speaker.health < speaker.maxHealth * 0.4) return "hurt"
    if (speaker.satiety < HUNGRY_THRESHOLD) return "hungry"
    return "calm"
  }

  /**
   * A member close to the leader, not driven by the player, when nothing
   * hunts the troop around (the protocol says: stay silent near walkers).
   */
  private _speaker(): Survivor | null {
    const world = this._world
    const leader = world.leader
    if (!leader || leader.vehicle) return null
    for (const zombie of world.zombieGrid.query(
      leader.position,
      CHATTER_QUIET_RADIUS,
      nearby,
    )) {
      if (zombie.hasTarget && !zombie.isDestroyed) return null
    }
    const candidates = world.survivors.filter(
      (member) =>
        !member.selected &&
        member.canAct &&
        !member.vehicle &&
        dist(member.position, leader.position) < TILE_SIZE * 10,
    )
    return candidates.length > 0 ? randomEntry(candidates) : null
  }
}
