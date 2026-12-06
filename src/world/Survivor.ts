import {
  Assets,
  Container,
  Graphics,
  type PointData,
  Sprite,
  type Texture,
  type Ticker,
} from "pixi.js"
import { OutlineFilter } from "pixi-filters"
import { input } from "../core/input.ts"
import { type ActionName, actions } from "../data/actions.ts"
import { backgrounds } from "../data/backgrounds.ts"
import {
  type CharacterName,
  type CharacterPreset,
  characters,
} from "../data/characters.ts"
import { type ItemName, items } from "../data/items.ts"
import type { KnowledgeName } from "../data/knowledges.ts"
import { type WeaponName, weapons } from "../data/weapons.ts"
import type Survival from "../scenes/Survival.ts"
import { pixelText } from "../ui/pixelFont.ts"
import {
  AMPUTATION_WINDOW_MS,
  DEATH_RISE_DELAY_MS,
  HEMORRHAGE_MS,
  INTERACT_RANGE,
  LESSON_FOLLOW_DISTANCE,
  LOST_LEG_SPEED_FACTOR,
  SEARCH_DURATION_MS,
  SLOW_HEMORRHAGE_MS,
  STARVATION_DAMAGE_PER_MINUTE,
  SURVIVOR_MAX_HEALTH,
  SURVIVOR_SPEED,
  ZOMBIE_BITE_DAMAGE,
} from "../utils/constants.ts"
import { GameAction } from "../utils/enums.ts"
import { dist } from "../utils/math.ts"
import { randomEntry } from "../utils/random.ts"
import Character from "./Character.ts"
import Inventory from "./Inventory.ts"
import {
  biteChance,
  createInfection,
  type Infection,
  rollBiteZone,
} from "./infection.ts"
import Knowledges, { type LessonRefusal } from "./Knowledges.ts"
import {
  amputationChance,
  amputationOutcome,
  healingAmount,
  hungerRate,
  type MedicalTraining,
  medicalTraining,
  stabilizeChance,
} from "./medical.ts"
import type { ContainerSpot } from "./Terrain.ts"

const selectionFilter = new OutlineFilter({ thickness: 2, color: 0xff0000 })

const INFECTED_TINT = 0xc8ffc8
const FAINTED_TINT = 0xa0a0c0
const DEAD_TINT = 0x707070

export type SurvivorCondition = "alive" | "fainted" | "dead"

export type DeathCause =
  | "head"
  | "wounds"
  | "infection"
  | "bleeding"
  | "starvation"

export type Limb = "arm" | "leg"

export type Hemorrhage = {
  /**
   * Scene time at which the survivor bleeds out.
   */
  deadline: number
  slow: boolean
  /**
   * A first aider only gets one attempt per wound.
   */
  firstAidTried: boolean
}

type Search = { spot: ContainerSpot; remainingMs: number }

export default class Survivor extends Character {
  public override speed = SURVIVOR_SPEED
  public override maxHealth = SURVIVOR_MAX_HEALTH
  public override health = SURVIVOR_MAX_HEALTH

  public readonly preset: CharacterPreset
  public readonly knowledges: Knowledges
  public readonly inventory: Inventory
  public readonly lostLimbs: Limb[] = []

  /**
   * 100 when full, 0 when starving.
   */
  public satiety = 100
  public hemorrhage: Hemorrhage | null = null

  public condition: SurvivorCondition = "alive"
  public infection: Infection | null = null
  public deathCause: DeathCause | null = null

  /**
   * Scene time at which the body rises as a zombie, if it ever does.
   */
  public riseAt: number | null = null

  private _selected = false
  private _weaponIndex = 0
  private _attackCooldownMs = 0
  private _teacher: Survivor | null = null
  private _search: Search | null = null
  private readonly _soundVisualizer = new Graphics({ cullable: true })
  private readonly _actionBubble = new Container({
    position: { x: 11, y: -44 },
    visible: false,
  })
  private readonly _actionBubbleText = pixelText({
    position: { x: 7, y: 9 },
    tint: 0xc0182a,
  })

  public constructor(
    world: Survival,
    presetName: CharacterName,
    initialPosition: PointData,
  ) {
    super(world, characters[presetName].sprite, initialPosition)
    this.preset = characters[presetName]
    this.knowledges = new Knowledges(
      backgrounds[this.preset.background].knowledges,
    )
    this.inventory = new Inventory(this.preset.items)
  }

  public get selected(): boolean {
    return this._selected
  }

  public set selected(value: boolean) {
    this._selected = value
    if (this._sprite) this._sprite.filters = value ? [selectionFilter] : []
  }

  /**
   * Usable weapons: fists plus carried weapons (two-handed ones need both
   * arms).
   */
  public get weapons(): WeaponName[] {
    const usable: WeaponName[] = []
    for (const [name] of this.inventory.entries()) {
      const weapon: WeaponName | undefined = items[name].weapon
      if (!weapon) continue
      if (weapons[weapon].twoHanded && this.lostLimbs.includes("arm")) continue
      usable.push(weapon)
    }
    usable.push("fists")
    return usable
  }

  public get weapon(): WeaponName {
    const usable = this.weapons
    return usable[this._weaponIndex % usable.length] ?? "fists"
  }

  public get ammo(): number | null {
    const ammo = weapons[this.weapon].ammo
    return ammo ? this.inventory.count(ammo) : null
  }

  public get medicalTraining(): MedicalTraining {
    return medicalTraining((knowledge) => this.knowledges.has(knowledge))
  }

  public get searchProgress(): number | null {
    return this._search
      ? 1 - this._search.remainingMs / SEARCH_DURATION_MS
      : null
  }

  /**
   * Remaining time to amputate a bitten limb, if it can still be done.
   */
  public get amputationTimeLeft(): number | null {
    const infection = this.infection
    if (infection?.zone !== "extremity" || !this.canAct) {
      return null
    }
    const left = infection.infectedAt + AMPUTATION_WINDOW_MS - this._world.time
    return left > 0 ? left : null
  }

  /**
   * Alive or fainted: still counts as a living survivor.
   */
  public get isAlive(): boolean {
    return this.condition !== "dead"
  }

  public get canAct(): boolean {
    return this.condition === "alive"
  }

  /**
   * A downed body that will rise as a zombie unless its brain is destroyed.
   */
  public get willRise(): boolean {
    return this.condition === "fainted" || this.riseAt !== null
  }

  protected override get _baseTint(): number {
    if (this.condition === "dead") return DEAD_TINT
    if (this.condition === "fainted") return FAINTED_TINT
    return this.infection ? INFECTED_TINT : 0xffffff
  }

  public startLesson(
    knowledge: KnowledgeName,
    teacher: Survivor,
  ): LessonRefusal | null {
    const refusal = this.knowledges.startLesson(knowledge, teacher.knowledges)
    if (refusal === null) this._teacher = teacher
    return refusal
  }

  public cancelLesson(): void {
    this.knowledges.cancelLesson()
    this._teacher = null
  }

  public switchWeapon(): void {
    this._weaponIndex = (this._weaponIndex + 1) % this.weapons.length
  }

  public attack(): void {
    if (!this.canAct || this._attackCooldownMs > 0) return

    const weapon = weapons[this.weapon]

    if (weapon.ammo) {
      if (this.inventory.remove(weapon.ammo) === 0) return
    }

    this._cancelSearch()

    this._attackCooldownMs = weapon.cooldownMs
    this.perform(weapon.action)

    if (weapon.type === "firearm") {
      const hit = this._world.shoot(this, weapon.range)
      hit?.receiveHit(weapon.damage, this.position)
    } else {
      const skill = this.preset.characteristics.closeCombatSkill
      const damage = weapon.damage * (0.5 + skill / 100)
      this._world
        .findMeleeTarget(this, weapon.range)
        ?.receiveHit(damage, this.position)
    }
  }

  /**
   * A zombie in reach tries to bite this survivor.
   */
  public receiveZombieAttack(): void {
    if (!this.isAlive) return

    const chance =
      this.condition === "fainted"
        ? 1
        : biteChance(this.preset.characteristics.closeCombatSkill)

    if (Math.random() >= chance) return

    this.flash()
    this._cancelSearch()

    const zone = rollBiteZone(Math.random())

    if (zone === "head") {
      this.health = 0
      this._die("head")
      return
    }

    this.health = Math.max(0, this.health - ZOMBIE_BITE_DAMAGE)

    if (!this.infection) {
      this.infection = createInfection(
        this._world.time,
        zone,
        this.preset.characteristics.metabolism,
      )
      this.refreshTint()
    }

    if (this.health <= 0) this._die("wounds")
    else if (this.canAct) this.perform("scream")
  }

  /**
   * Hit by another survivor: only downed bodies are targeted, to destroy the
   * brain before they rise.
   */
  public receiveHit(_damage: number, _from: PointData): void {
    if (!this.willRise) return
    this.flash()
    this.health = 0
    this._die("head")
  }

  /**
   * Starts searching the closest container in reach.
   */
  public interact(): void {
    if (!this.canAct || this._search) return

    const spot = this._world.terrain.findContainer(
      this.position,
      INTERACT_RANGE,
    )
    if (!spot) return

    this.lookAt({
      x: (spot.tx + 0.5) * this._world.terrain.tileSize,
      y: (spot.ty + 0.5) * this._world.terrain.tileSize,
    })
    this._search = { spot, remainingMs: SEARCH_DURATION_MS }
    this.perform("search", SEARCH_DURATION_MS)
  }

  /**
   * Eats the food that best fills the stomach without waste.
   */
  public eat(): void {
    if (!this.canAct) return

    const missing = 100 - this.satiety
    const foods = this.inventory
      .entries()
      .map(([name]) => name)
      .filter((name) => (items[name].nutrition ?? 0) > 0)
      .sort((a, b) => (items[a].nutrition ?? 0) - (items[b].nutrition ?? 0))

    if (foods.length === 0) {
      this._notify("No food")
      return
    }
    if (missing < 5) {
      this._notify("Not hungry")
      return
    }

    const food =
      foods.find((name) => (items[name].nutrition ?? 0) >= missing) ??
      foods[foods.length - 1]
    if (!food) return

    this.inventory.remove(food)
    this.satiety = Math.min(100, this.satiety + (items[food].nutrition ?? 0))
    this.perform("eat")
    this._notify(`Ate ${items[food].displayName}`)
  }

  /**
   * Treats the most urgent problem: amputate a bitten limb, stop a
   * hemorrhage, or heal wounds with medical items. For now survivors treat
   * themselves; teammates will be able to operate once orders exist.
   */
  public care(): void {
    if (!this.canAct) return

    if (this.amputationTimeLeft !== null) this._amputate()
    else if (this.hemorrhage) this._stabilize()
    else this._heal()
  }

  public override async onSetup(): Promise<void> {
    await super.onSetup()

    this.container.label = this.preset.displayName

    this._sprite.eventMode = "static"
    this._sprite.cursor = "pointer"
    this._sprite.on("pointertap", () => this._world.select(this))
    this.selected = this._selected

    this._actionBubble.addChild(
      new Sprite(await Assets.load<Texture>("/assets/action-bubble.png")),
      this._actionBubbleText,
    )
    this.container.addChild(this._actionBubble)

    this._soundVisualizer.position.copyFrom(this.position)
    this._world.debugStage.addChild(this._soundVisualizer)

    this.on("actionChange", this._onActionChange, this)
  }

  public override onUpdate(ticker: Ticker): void {
    super.onUpdate(ticker)

    if (this._attackCooldownMs > 0) this._attackCooldownMs -= ticker.deltaMS

    this._updateNeeds(ticker)
    this._updateCondition()

    if (!this.canAct) return

    if (this._selected) {
      this.velocity.copyFrom(input.movement)
      if (this._search && (this.velocity.x !== 0 || this.velocity.y !== 0)) {
        this._cancelSearch()
      }
      if (this._search) this.velocity.set(0, 0)
      if (input.isActionJustPressed(GameAction.SwitchWeapon))
        this.switchWeapon()
      if (input.isActionJustPressed(GameAction.Interact)) this.interact()
      if (input.isActionJustPressed(GameAction.Eat)) this.eat()
      if (input.isActionJustPressed(GameAction.Care)) this.care()
      const firearm = weapons[this.weapon].type === "firearm"
      if (
        firearm
          ? input.isActionJustPressed(GameAction.Action)
          : input.isActionPressed(GameAction.Action)
      )
        this.attack()
    } else {
      this.velocity.set(0, 0)
    }

    this.move(ticker)
    this._followLesson(ticker)
    this._updateSearch(ticker)

    this._soundVisualizer.position.copyFrom(this.position)
  }

  public override onDestroy(): void {
    super.onDestroy()
    this._soundVisualizer.destroy()
  }

  private _updateNeeds(ticker: Ticker): void {
    if (!this.isAlive || this._world.isGameOver) return

    this.satiety = Math.max(
      0,
      this.satiety -
        hungerRate(this.preset.characteristics.metabolism) * ticker.deltaMS,
    )

    if (this.satiety === 0) {
      this.health -= (STARVATION_DAMAGE_PER_MINUTE / 60_000) * ticker.deltaMS
      if (this.health <= 0) {
        this.health = 0
        this._die("starvation")
      }
    }

    if (this.hemorrhage && this._world.time >= this.hemorrhage.deadline) {
      this.health = 0
      this._die("bleeding")
    }
  }

  private _updateSearch(ticker: Ticker): void {
    const search = this._search
    if (!search) return

    search.remainingMs -= ticker.deltaMS
    if (search.remainingMs > 0) return

    this._search = null
    const contents = this._world.terrain.openContainer(search.spot)
    const taken: string[] = []
    let leftBehind = false

    for (const [name, count] of Object.entries(contents)) {
      const item = name as ItemName
      const added = this.inventory.add(item, count)
      if (added > 0) taken.push(`${added} ${items[item].displayName}`)
      if (added < count) {
        contents[item] = count - added
        leftBehind = true
      } else {
        delete contents[item]
      }
    }

    if (taken.length === 0 && !leftBehind) this._notify("Nothing left here")
    for (const line of taken) this._notify(`+${line}`)
    if (leftBehind) this._notify("Too heavy: some items left behind")
  }

  private _cancelSearch(): void {
    if (!this._search) return
    this._search = null
    this.perform("idle", 0)
  }

  private _amputate(): void {
    if (!this.inventory.entries().some(([name]) => isSharp(name))) {
      this._notify("A blade is needed to amputate")
      return
    }

    const training = this.medicalTraining
    const outcome = amputationOutcome(training, Math.random())
    const limb: Limb = randomEntry(["arm", "leg"] as const)
    const now = this._world.time

    this.infection = null
    this.lostLimbs.push(limb)
    if (limb === "leg") this.speed = SURVIVOR_SPEED * LOST_LEG_SPEED_FACTOR
    this.health = Math.max(1, this.health - 20)
    this.flash()
    this.refreshTint()
    this.perform("scream")

    this._notify(
      `Amputated ${limb} (${Math.round(amputationChance(training) * 100)}% skill)`,
    )

    if (outcome === "clean") {
      this._notify("Clean cut: infection stopped")
      return
    }

    this.hemorrhage = {
      deadline:
        now +
        (outcome === "slowHemorrhage" ? SLOW_HEMORRHAGE_MS : HEMORRHAGE_MS),
      slow: outcome === "slowHemorrhage",
      firstAidTried: false,
    }
    this._notify(
      outcome === "slowHemorrhage"
        ? "Infection stopped, but slowly bleeding"
        : "Hemorrhage! Needs first aid or medicine",
    )
    if (training === "none") this.knowledges.needs.add("firstAid")
  }

  private _stabilize(): void {
    const hemorrhage = this.hemorrhage
    if (!hemorrhage) return

    const training = this.medicalTraining
    if (training === "none") {
      this._notify("Only first aid or medicine can stop the bleeding")
      return
    }
    if (training === "firstAid" && hemorrhage.firstAidTried) {
      this._notify("First aid failed: a doctor is needed")
      return
    }

    hemorrhage.firstAidTried = true
    this.perform("heal")

    if (Math.random() < stabilizeChance(training)) {
      this.hemorrhage = null
      this._notify("Bleeding stopped")
    } else {
      this._notify("Could not stop the bleeding")
    }
  }

  private _heal(): void {
    const missing = this.maxHealth - this.health
    if (missing < 1) {
      this._notify("Not wounded")
      return
    }

    const training = this.medicalTraining
    const medicine = this.inventory
      .entries()
      .map(([name]) => name)
      .filter((name) => (items[name].healing ?? 0) > 0)
      .sort((a, b) => (items[a].healing ?? 0) - (items[b].healing ?? 0))

    if (medicine.length === 0) {
      this._notify("No medical supplies")
      return
    }

    const amount = (name: ItemName) =>
      healingAmount(
        items[name].healing ?? 0,
        items[name].needsTraining ?? false,
        training,
      )
    const item =
      medicine.find((name) => amount(name) >= missing) ??
      medicine[medicine.length - 1]
    if (!item) return

    this.inventory.remove(item)
    this.health = Math.min(this.maxHealth, this.health + amount(item))
    this.perform("heal")
    this._notify(`Used ${items[item].displayName}`)
  }

  private _notify(message: string): void {
    if (this._selected) this._world.notify(message)
  }

  private _updateCondition(): void {
    const now = this._world.time
    const infection = this.infection

    if (this.condition === "alive" && infection && now >= infection.faintAt) {
      this._faint()
    }

    if (this.condition === "fainted" && infection && now >= infection.riseAt) {
      this._die("infection")
    }

    if (
      this.condition === "dead" &&
      this.riseAt !== null &&
      now >= this.riseAt
    ) {
      this._world.reanimate(this)
    }
  }

  private _faint(): void {
    this.condition = "fainted"
    this._search = null
    this.cancelLesson()
    this.lieDown()
    this.refreshTint()
    this.emit("faint")
  }

  private _die(cause: DeathCause): void {
    if (this.condition === "dead") return

    const now = this._world.time

    this.condition = "dead"
    this.deathCause = cause
    this.riseAt =
      cause === "head"
        ? null
        : Math.min(
            this.infection?.riseAt ?? Number.POSITIVE_INFINITY,
            now + DEATH_RISE_DELAY_MS,
          )

    this.hemorrhage = null
    this._search = null
    this.cancelLesson()
    this.lieDown()
    this.refreshTint()
    this._soundVisualizer.clear()
    this.emit("death", cause)
  }

  private _followLesson(ticker: Ticker): void {
    const teacher = this._teacher
    if (!teacher) return

    if (teacher.isDestroyed || !teacher.canAct) {
      this.cancelLesson()
      return
    }

    if (dist(this.position, teacher.position) > LESSON_FOLLOW_DISTANCE) return

    const learned = this.knowledges.followLesson(ticker.deltaMS)

    if (learned) {
      this._teacher = null
      this.emit("knowledgeLearned", learned)
    }
  }

  private _onActionChange(action: ActionName): void {
    this._soundVisualizer
      .clear()
      .circle(0, 0, this.soundRadius)
      .fill({ color: 0xff0000, alpha: 0.1 })

    const significant = action !== "idle" && action !== "walk"

    this._actionBubbleText.text = actions[action].displayName
    this._actionBubble.visible = significant
  }
}

function isSharp(name: ItemName): boolean {
  const weapon: WeaponName | undefined = items[name].weapon
  return weapon !== undefined && (weapons[weapon].sharp ?? false)
}
