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
import { sfx } from "../audio/sfx.ts"
import { input } from "../core/input.ts"
import { type ActionName, actions } from "../data/actions.ts"
import { backgrounds } from "../data/backgrounds.ts"
import {
  type CharacterName,
  type CharacterPreset,
  characters,
} from "../data/characters.ts"
import { type ItemName, itemNames, items } from "../data/items.ts"
import { type KnowledgeName, knowledges } from "../data/knowledges.ts"
import {
  type AutoPreferences,
  defaultPreferences,
  type Order,
  type OrderKind,
} from "../data/orders.ts"
import { type RecipeName, recipeCatalog } from "../data/recipes.ts"
import type { Temperament } from "../data/strangers.ts"
import { type WeaponName, weapons } from "../data/weapons.ts"
import type Survival from "../scenes/Survival.ts"
import type { AttackTarget, HelpRequest } from "../scenes/Survival.ts"
import { pixelText } from "../ui/pixelFont.ts"
import {
  AGONY_BEFORE_RISE_MS,
  AMPUTATION_WINDOW_MS,
  BUILD_KNOWLEDGE_SPEED,
  CRAWL_HEALTH_RATIO,
  CRAWL_SPEED_FACTOR,
  DEATH_RISE_DELAY_MS,
  HEMORRHAGE_MS,
  HUMAN_HIT_DAMAGE_FACTOR,
  INTERACT_RANGE,
  LESSON_FOLLOW_DISTANCE,
  LOST_LEG_SPEED_FACTOR,
  NOISE_REPEAT_MS,
  PATH_REPATH_MS,
  REPAIR_COST,
  SEARCH_DURATION_MS,
  SHAKEN_MENTAL_HEALTH,
  SLOW_HEMORRHAGE_MS,
  STARVATION_DAMAGE_PER_MINUTE,
  SURVIVOR_MAX_HEALTH,
  SURVIVOR_PATH_MAX_NODES,
  SURVIVOR_SPEED,
  TILE_SIZE,
  WINDOW_CLIMB_MIN_HEALTH,
  ZOMBIE_BITE_DAMAGE,
} from "../utils/constants.ts"
import { GameAction } from "../utils/enums.ts"
import { dist } from "../utils/math.ts"
import { randomEntry } from "../utils/random.ts"
import type { Site } from "./Camp.ts"
import Character from "./Character.ts"
import {
  deviatedAngle,
  goreKill,
  type Hit,
  headshotChance,
  meleeDamage,
  meleeHitChance,
  pierceDamage,
  shotSpread,
  weaponSkill,
} from "./combat.ts"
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
import PathFollower from "./PathFollower.ts"
import {
  advancePlan,
  type PlannedAction,
  prunePlan,
  togglePlannedAction,
} from "./plan.ts"
import type { Requirement } from "./quests.ts"
import StrangerBrain from "./StrangerBrain.ts"
import SurvivorBrain from "./SurvivorBrain.ts"
import type { SurvivorSave } from "./save.ts"
import type { SharedBag } from "./sharedBag.ts"
import type { ContainerSpot } from "./Terrain.ts"
import type Vehicle from "./Vehicle.ts"

const selectionFilter = new OutlineFilter({ thickness: 2, color: 0xff0000 })

const INFECTED_TINT = 0xc8ffc8
const FAINTED_TINT = 0xa0a0c0
const DEAD_TINT = 0x707070

export type Faction = "troop" | "stranger"

export type SurvivorCondition = "alive" | "fainted" | "dead"

export type DeathCause =
  | "head"
  | "wounds"
  | "infection"
  | "bleeding"
  | "starvation"

export type Limb = "arm" | "leg"

export type SurvivorTask = PlannedAction<AttackTarget, Survivor>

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
  /**
   * Catalog name for the starting troop, stranger id for everyone else.
   */
  public readonly presetName: string

  /**
   * Troop members obey the player; strangers live their own life until
   * recruited (or killed).
   */
  public faction: Faction = "troop"
  public hostile = false
  public temperament: Temperament = "friendly"
  public trust = 0
  public talked = false
  public recruitRefused = false
  /**
   * Struck by the troop before it ever attacked: killing it weighs on the
   * killer's mind.
   */
  public innocent = true
  public groupId = 0
  public shakenUntil = 0
  public lastMoveBlocked = false
  /**
   * Where a raider is heading (the camp).
   */
  public raidGoal: PointData | null = null
  /**
   * The vehicle (or mount) this survivor sits in.
   */
  public vehicle: Vehicle | null = null
  public readonly knowledges: Knowledges
  public readonly inventory: Inventory
  public readonly lostLimbs: Limb[] = []

  /**
   * The brain was destroyed with the head (no rising).
   */
  public headless = false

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

  /**
   * Auto mode, used when the survivor is not the incarnated one.
   */
  public preferences: AutoPreferences = { ...defaultPreferences }
  public readonly order: Order = {
    kind: "none",
    anchor: { x: 0, y: 0 },
    direction: 0,
  }
  public panicUntil = 0

  /**
   * Next actions set in the planner, carried out in order before the order.
   */
  public readonly plan: SurvivorTask[] = []

  /**
   * The player took control: the task list waits until the survivor is back
   * in auto mode (or the planner is closed).
   */
  public tasksPaused = false
  public readonly path: PathFollower

  private _selected = false
  private _weaponIndex = 0
  private _attackCooldownMs = 0
  private _teacher: Survivor | null = null
  private _search: Search | null = null
  private _work: Site | null = null
  private _salvage: {
    tx: number
    ty: number
    remainingMs: number
    totalMs: number
  } | null = null
  private _craftMs: number | null = null
  private _recipe: RecipeName = "nails"
  private _noiseCooldownMs = 0
  private readonly _brain: SurvivorBrain
  private _strangerBrain: StrangerBrain | null = null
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
    preset: CharacterName | CharacterPreset,
    initialPosition: PointData,
  ) {
    const resolved = typeof preset === "string" ? characters[preset] : preset
    super(world, resolved.sprite, initialPosition)
    this.preset = resolved
    this.presetName =
      typeof preset === "string"
        ? preset
        : "id" in preset && typeof preset.id === "string"
          ? preset.id
          : preset.displayName
    this.knowledges = new Knowledges(
      backgrounds[this.preset.background].knowledges,
    )
    this.inventory = new Inventory(this.preset.items)
    this.path = new PathFollower(
      world.terrain,
      SURVIVOR_PATH_MAX_NODES,
      PATH_REPATH_MS,
    )
    this.order.anchor = { x: initialPosition.x, y: initialPosition.y }
    this._brain = new SurvivorBrain(this, world)
  }

  public toSave(): SurvivorSave {
    return {
      preset: this.presetName,
      custom: this.presetName in characters ? null : this.preset,
      x: this.position.x,
      y: this.position.y,
      health: this.health,
      satiety: this.satiety,
      items: this.inventory.entries(),
      weaponIndex: this._weaponIndex,
      lostLimbs: [...this.lostLimbs],
      headless: this.headless,
      condition: this.condition,
      deathCause: this.deathCause,
      riseAt: this.riseAt,
      infection: this.infection && { ...this.infection },
      hemorrhage: this.hemorrhage && { ...this.hemorrhage },
      known: [...this.knowledges.known],
      taught: [...this.knowledges.taught],
      preferences: { ...this.preferences },
      order: {
        kind: this.order.kind,
        anchor: { x: this.order.anchor.x, y: this.order.anchor.y },
        direction: this.order.direction,
      },
      selected: this.selected,
    }
  }

  /**
   * Puts back a saved state (before setup: looks follow at first update).
   */
  public restore(save: SurvivorSave): void {
    this.health = save.health
    this.satiety = save.satiety
    this.inventory.restore(save.items)
    this._weaponIndex = save.weaponIndex
    this.lostLimbs.splice(0, this.lostLimbs.length, ...save.lostLimbs)
    this.headless = save.headless
    this.condition = save.condition
    this.deathCause = save.deathCause
    this.riseAt = save.riseAt
    this.infection = save.infection
    this.hemorrhage = save.hemorrhage
    this.knowledges.restore(save.known, save.taught)
    this.preferences = { ...defaultPreferences, ...save.preferences }
    this.order.kind = save.order.kind
    this.order.anchor = { ...save.order.anchor }
    this.order.direction = save.order.direction
  }

  public get selected(): boolean {
    return this._selected
  }

  public set selected(value: boolean) {
    if (this._selected && !value) {
      this.tasksPaused = false
      this.setOrder(this.order.kind)
    }
    this._selected = value
    if (value) this.velocity.set(0, 0)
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

  /**
   * A carried firearm with ammo left, if any.
   */
  public get loadedFirearm(): WeaponName | null {
    return (
      this.weapons.find((name) => {
        const weapon = weapons[name]
        return (
          weapon.type === "firearm" &&
          (!weapon.ammo || this.bag.has(weapon.ammo))
        )
      }) ?? null
    )
  }

  /**
   * A carried silent ranged weapon (crossbow) with ammo, if any.
   */
  public get loadedSilentWeapon(): WeaponName | null {
    return (
      this.weapons.find((name) => {
        const weapon = weapons[name]
        return (
          weapon.sound === "bow" && (!weapon.ammo || this.bag.has(weapon.ammo))
        )
      }) ?? null
    )
  }

  /**
   * The item of the weapon in hand (never stored away).
   */
  public get weaponItem(): ItemName | null {
    const weapon = this.weapon
    return itemNames.find((name) => items[name].weapon === weapon) ?? null
  }

  public get ammo(): number | null {
    const ammo = weapons[this.weapon].ammo
    return ammo ? this.bag.count(ammo) : null
  }

  public get teacher(): Survivor | null {
    return this._teacher
  }

  /**
   * Zombie the survivor is currently fighting in auto mode.
   */
  public get autoTarget(): AttackTarget | null {
    return this._selected && (this.plan.length === 0 || this.tasksPaused)
      ? null
      : this._brain.threat
  }

  public get isPanicking(): boolean {
    return this._world.time < this.panicUntil
  }

  /**
   * Its bag pooled with those of the troop members around.
   */
  public get bag(): SharedBag {
    return this._world.bagOf(this)
  }

  public get hasBlade(): boolean {
    return this.bag.entries().some(([name]) => isSharp(name))
  }

  public get hasFood(): boolean {
    return this.bag.entries().some(([name]) => (items[name].nutrition ?? 0) > 0)
  }

  public get hasMedicalSupplies(): boolean {
    return this.bag.entries().some(([name]) => (items[name].healing ?? 0) > 0)
  }

  public get medicalTraining(): MedicalTraining {
    return medicalTraining((knowledge) => this.knowledges.has(knowledge))
  }

  /**
   * Share of the current salvage work done, or null.
   */
  public get salvageProgress(): number | null {
    return this._salvage
      ? 1 - this._salvage.remainingMs / this._salvage.totalMs
      : null
  }

  /**
   * Starts taking apart what stands on tile (tx, ty), in reach.
   */
  public startSalvage(tx: number, ty: number): boolean {
    if (!this.canAct) return false
    if (this._salvage?.tx === tx && this._salvage.ty === ty) return true
    const target = this._world.salvageAt(tx, ty)
    if (!target) return false
    if (target.refusal) {
      this.notify(target.refusal)
      return false
    }
    const center = {
      x: (tx + 0.5) * TILE_SIZE,
      y: (ty + 0.5) * TILE_SIZE,
    }
    if (dist(this.position, center) > INTERACT_RANGE * 1.1) {
      this.notify("Too far")
      return false
    }
    this.stopWork()
    this._cancelSearch()
    this._salvage = { tx, ty, remainingMs: target.ms, totalMs: target.ms }
    this.velocity.set(0, 0)
    this.lookAt(center)
    this.perform("build", Number.POSITIVE_INFINITY)
    return true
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

  /**
   * Gives an order; the anchor is the current position.
   */
  public setOrder(kind: OrderKind, direction = this.order.direction): void {
    if (this.order.kind === "learn" && kind !== "learn") this.cancelLesson()
    this.order.kind = kind
    this.order.direction = direction
    this.order.anchor = { x: this.position.x, y: this.position.y }
    if (kind === "medic" && this.medicalTraining === "none") {
      this.knowledges.needs.add("firstAid")
    }
    this._brain.reset()
  }

  /**
   * Adds a step to the plan, or removes it if already planned. Returns false
   * when the plan is full.
   */
  public togglePlan(action: SurvivorTask): boolean {
    return togglePlannedAction(this.plan, action)
  }

  /**
   * Current task done: it goes back to the end of the list when tasks
   * repeat (attacks never do). Once the list is empty, the order is anchored
   * where the survivor stands.
   */
  public completePlanStep(): void {
    advancePlan(this.plan, this.preferences.repeatTasks)
    if (this.plan.length === 0) {
      this.setOrder(this.order.kind)
    }
  }

  public switchWeapon(): void {
    this._weaponIndex = (this._weaponIndex + 1) % this.weapons.length
  }

  public equip(weapon: WeaponName): void {
    const index = this.weapons.indexOf(weapon)
    if (index !== -1) this._weaponIndex = index
  }

  /**
   * Attacks with the current weapon. A firearm only fires at a target (the
   * given one, or the best one in sight), never into the void, and the shot
   * is deviated by the shooter's skill. A melee weapon strikes `target` when
   * in reach (or the best target around), and may miss.
   */
  public attack(target?: AttackTarget | null): void {
    if (!this.canAct || this._attackCooldownMs > 0) return
    if (this._work || this._salvage || this._craftMs !== null) this.stopWork()

    const weapon = weapons[this.weapon]
    const skill = weaponSkill(weapon, this.preset.characteristics)

    if (weapon.type === "firearm") {
      const aimed = target ?? this._world.findShotTarget(this, weapon.range)
      if (!aimed) {
        this.notify("No target in sight")
        return
      }
      const refusal = this._world.shotRefusal(this, aimed, weapon.range)
      if (refusal) {
        this.notify(refusal)
        return
      }
      if (weapon.ammo && this.bag.remove(weapon.ammo) === 0) {
        this.notify("Out of ammo")
        this._world.requestHelp(this, {
          key: `ammo:${weapon.ammo}`,
          title: `Ammo for the ${weapon.displayName.toLowerCase()}`,
          reason: "Out of ammo",
          needs: [{ kind: "items", items: [weapon.ammo], count: 6 }],
          personal: true,
        })
        sfx.dryFire(this.position)
        this._attackCooldownMs = weapon.cooldownMs
        return
      }
      this._cancelSearch()
      this._attackCooldownMs = weapon.cooldownMs
      this.lookAt(aimed.position)
      this.perform(weapon.action)
      const first = deviatedAngle(
        this.facingAngle,
        shotSpread(weapon, skill),
        Math.random(),
      )
      if (weapon.sound === "bow") sfx.bow(this.position)
      else {
        this._world.effects.muzzleFlash(this.position.x, this.position.y, first)
        sfx.shot(this.position, weapon.sound === "heavy")
      }
      let touched = false
      for (let pellet = 0; pellet < (weapon.pellets ?? 1); pellet++) {
        const angle =
          pellet === 0
            ? first
            : deviatedAngle(
                this.facingAngle,
                shotSpread(weapon, skill),
                Math.random(),
              )
        const hits = this._world.shoot(this, weapon.range, angle)
        if (hits.length > 0) touched = true
        const radians = (angle * Math.PI) / 180
        const dx = Math.cos(radians)
        const dy = Math.sin(radians)
        hits.forEach((hit, index) => {
          const head =
            (weapon.pellets ?? 1) === 1 && Math.random() < headshotChance(skill)
          if (!head) {
            this._world.effects.exitWound(
              hit.position.x,
              hit.position.y,
              dx,
              dy,
            )
          }
          hit.receiveHit({
            damage: head
              ? Number.POSITIVE_INFINITY
              : pierceDamage(weapon.damage, index),
            from: this.position,
            gore: head,
            by: this,
          })
        })
      }
      if (!touched) {
        this._world.effects.floatingText(
          "MISS",
          aimed.position.x,
          aimed.position.y,
        )
      }
      return
    }

    let victim: AttackTarget | null = null
    if (target) {
      if (dist(this.position, target.position) > weapon.range) {
        this.notify("Too far")
        return
      }
      victim = target
      this.lookAt(target.position)
    } else {
      victim = this._world.findMeleeTarget(this, weapon.range)
    }

    this._cancelSearch()
    this._attackCooldownMs = weapon.cooldownMs
    this.perform(weapon.action)
    sfx.swing(this.position, weapon.twoHanded === true)

    if (!victim) return
    if (Math.random() >= meleeHitChance(skill)) {
      this._world.effects.floatingText(
        "MISS",
        victim.position.x,
        victim.position.y,
      )
      return
    }
    victim.receiveHit({
      damage: meleeDamage(weapon, skill),
      from: this.position,
      gore: goreKill(false, weapon.twoHanded === true),
      by: this,
    })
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

    sfx.bite(this.position)
    this.flash()
    this._cancelSearch()
    this._world.effects.blood(
      this.position.x,
      this.position.y,
      this.position.x,
      this.position.y + 8,
    )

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
   * Hit by another human: a downed body loses its brain (no rising), a
   * living one takes the damage.
   */
  public receiveHit(hit: Hit): void {
    if (this.willRise) {
      this.flash()
      this.health = 0
      this.headless = true
      sfx.headBurst(this.position)
      this._world.effects.headExplosion(this.position.x, this.position.y)
      this._world.effects.blood(
        this.position.x,
        this.position.y,
        hit.from.x,
        hit.from.y,
      )
      this.riseAt = null
      this._die("head")
      return
    }
    if (!this.isAlive) return

    this.flash()
    sfx.hit(this.position)
    this._cancelSearch()
    this.stopWork()
    this._world.effects.blood(
      this.position.x,
      this.position.y,
      hit.from.x,
      hit.from.y,
    )
    this.health = Math.max(
      0,
      this.health - hit.damage * HUMAN_HIT_DAMAGE_FACTOR,
    )
    if (hit.by) this._world.onHumanHit(this, hit.by)

    if (this.health > 0) {
      if (this.canAct) this.perform("scream")
      return
    }
    if (hit.gore) {
      this.headless = true
      sfx.headBurst(this.position)
      this._world.effects.headExplosion(this.position.x, this.position.y)
      this._die("head")
    } else this._die("wounds")
    if (hit.by) this._world.onHumanKilled(this, hit.by)
  }

  /**
   * Below its usual self for a while after killing someone who meant no
   * harm.
   */
  public get mentalHealth(): number {
    const base = this.preset.characteristics.mentalHealth
    return this._world.time < this.shakenUntil
      ? Math.max(0, base - SHAKEN_MENTAL_HEALTH)
      : base
  }

  /**
   * Starts searching the closest container in reach.
   */
  public interact(target?: ContainerSpot): void {
    if (!this.canAct || this._search) return

    const spot =
      target ?? this._world.terrain.findContainer(this.position, INTERACT_RANGE)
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
    const bag = this.bag
    const foods = bag
      .entries()
      .map(([name]) => name)
      .filter((name) => (items[name].nutrition ?? 0) > 0)
      .sort((a, b) => (items[a].nutrition ?? 0) - (items[b].nutrition ?? 0))

    if (foods.length === 0) {
      this.notify("No food")
      this._world.requestHelp(this, {
        key: "food",
        title: "Find food",
        reason: "No food",
        needs: [{ kind: "items", items: itemsWith("nutrition"), count: 2 }],
        personal: true,
      })
      return
    }
    if (missing < 5) {
      this.notify("Not hungry")
      return
    }

    const food =
      foods.find((name) => (items[name].nutrition ?? 0) >= missing) ??
      foods[foods.length - 1]
    if (!food) return

    bag.remove(food)
    this.satiety = Math.min(100, this.satiety + (items[food].nutrition ?? 0))
    this.perform("eat")
    this.notify(`Ate ${items[food].displayName}`)
  }

  /**
   * Treats the most urgent problem of `patient` (itself by default) with the
   * medic's own training and supplies: amputate a bitten limb, stop a
   * hemorrhage, or heal wounds with medical items.
   */
  public care(patient: Survivor = this): void {
    if (!this.canAct || !patient.isAlive) return

    if (
      patient !== this &&
      dist(this.position, patient.position) > INTERACT_RANGE
    ) {
      this.notify("Too far")
      return
    }
    if (patient !== this) this.lookAt(patient.position)

    if (patient.amputationTimeLeft !== null) this._amputate(patient)
    else if (patient.hemorrhage) this._stabilize(patient)
    else this._heal(patient)
  }

  /**
   * How much `medic` can do for this survivor right now (0: nothing).
   */
  public careUrgency(medic: Survivor): number {
    if (!this.canAct) return 0
    if (this.amputationTimeLeft !== null && medic.hasBlade) return 3
    const training = medic.medicalTraining
    if (
      this.hemorrhage &&
      training !== "none" &&
      !(training === "firstAid" && this.hemorrhage.firstAidTried)
    ) {
      return 2
    }
    if (this.health < this.maxHealth * 0.6 && medic.hasMedicalSupplies) return 1
    return 0
  }

  /**
   * Shows a message about this survivor: always when incarnated, otherwise
   * only when `important`, prefixed with the survivor's name.
   */
  public notify(message: string, important = false): void {
    if (this.faction !== "troop") return
    if (this._selected) this._world.notify(message)
    else if (important) {
      this._world.notify(`${this.preset.displayName}: ${message}`)
    }
  }

  /**
   * Loud actions also make a noise in the world (a visible wave that draws
   * the zombies around).
   */
  public override perform(action: ActionName, durationMs?: number): void {
    super.perform(action, durationMs)
    this._actionSound(action)
    this._noiseCooldownMs = NOISE_REPEAT_MS
    this._world.makeNoise(this.position, actions[action].soundVolume)
  }

  public override async onSetup(): Promise<void> {
    await super.onSetup()

    this.container.label = this.preset.displayName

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

  /**
   * Too hurt (or fainted, or without a leg) to climb through a window.
   */
  public override get canClimb(): boolean {
    return (
      super.canClimb &&
      this.condition === "alive" &&
      this.health >= this.maxHealth * WINDOW_CLIMB_MIN_HEALTH
    )
  }

  public override onUpdate(ticker: Ticker): void {
    this._world.terrain.troopPass = this.faction === "troop"
    this._updateTroop(ticker)
    this._world.terrain.troopPass = false
  }

  private _updateTroop(ticker: Ticker): void {
    super.onUpdate(ticker)
    this.path.climb = this.canClimb

    if (this._attackCooldownMs > 0) this._attackCooldownMs -= ticker.deltaMS

    this._updateNeeds(ticker)
    this._updateCondition()
    this._updateLook()

    if (this.vehicle) {
      if (this.canAct) {
        this._ride()
        return
      }
      this._world.leaveVehicle(this)
    }

    if (!this.canAct) return

    prunePlan(
      this.plan,
      (target) => this._world.isValidTarget(target),
      (patient) => patient.isAlive,
      (stranger) =>
        stranger.canAct && stranger.faction === "stranger" && !stranger.hostile,
      (tx, ty) => this._world.salvageAt(tx, ty) !== null,
    )

    const steering = input.movement.x !== 0 || input.movement.y !== 0
    const tasksRunning = this.plan.length > 0 && !this.tasksPaused
    if (this._selected && tasksRunning && steering) {
      if (this.preferences.onControl === "cancel") {
        this.plan.length = 0
        this.notify("Tasks cancelled")
      } else {
        this.tasksPaused = true
        this.notify("Tasks paused")
      }
      this._brain.reset()
    }

    if (this._selected && this.plan.length > 0 && !this.tasksPaused) {
      this._brain.update(ticker)
    } else if (this._selected) {
      this.velocity.copyFrom(input.movement)
      if (this.velocity.x !== 0 || this.velocity.y !== 0) {
        this._cancelSearch()
        this.stopWork()
      }
      if (this._search) this.velocity.set(0, 0)
      if (
        !this._world.buildMode &&
        input.isActionJustPressed(GameAction.SwitchWeapon)
      )
        this.switchWeapon()
      if (
        input.isActionJustPressed(GameAction.Interact) &&
        !this._world.useVehicle(this)
      ) {
        this.interact()
      }
      if (input.isActionJustPressed(GameAction.Eat)) this.eat()
      if (input.isActionJustPressed(GameAction.Care)) {
        this.care(this._nearbyPatient() ?? this)
      }
      const firearm = weapons[this.weapon].type === "firearm"
      if (
        firearm
          ? input.isActionJustPressed(GameAction.Action)
          : input.isActionPressed(GameAction.Action)
      )
        this.attack()
    } else if (this.faction === "stranger") {
      this._strangerBrain ??= new StrangerBrain(this, this._world)
      this._strangerBrain.update(ticker)
    } else {
      this._brain.update(ticker)
    }

    this.lastMoveBlocked = this.move(ticker)
    this._followLesson(ticker)
    this._updateSearch(ticker)
    this._updateWork(ticker)
    this._updateSalvage(ticker)
    this._repeatNoise(ticker)

    this._soundVisualizer.position.copyFrom(this.position)
  }

  public override onDestroy(): void {
    super.onDestroy()
    this._soundVisualizer.destroy()
  }

  /**
   * Inside a vehicle: off the ground, out of reach, carried along.
   */
  public override get isStanding(): boolean {
    return super.isStanding && !this.vehicle
  }

  private _ride(): void {
    const vehicle = this.vehicle
    if (!vehicle) return
    this.velocity.set(0, 0)
    this.position.copyFrom(vehicle.position)
    this.container.visible = false
    this._syncContainer()
    if (this.selected && input.isActionJustPressed(GameAction.Interact)) {
      this._world.leaveVehicle(this)
    }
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

  /**
   * The construction or repair this survivor is working on.
   */
  public get workSite(): Site | null {
    return this._work
  }

  public get craftProgress(): number | null {
    return this._craftMs === null
      ? null
      : 1 - this._craftMs / recipeCatalog[this._recipe].ms
  }

  /**
   * Engineers, and those who know what the structure requires, build faster.
   */
  public buildSpeed(site: Site): number {
    const requires: readonly KnowledgeName[] = site.definition.requires
    const skilled =
      this.knowledges.has("engineering") ||
      requires.some((knowledge) => this.knowledges.has(knowledge))
    return skilled ? BUILD_KNOWLEDGE_SPEED : 1
  }

  /**
   * Why this survivor cannot work on `site` (build or repair), if so.
   */
  public workRefusal(site: Site): string | null {
    if (!this.canAct) return "CANNOT ACT"
    if (!site.needsWork) return "NOTHING TO DO"
    if (!site.built) {
      const requires: readonly KnowledgeName[] = site.definition.requires
      if (
        requires.length > 0 &&
        !requires.some((knowledge) => this.knowledges.has(knowledge))
      ) {
        const first = requires[0]
        return `NEEDS ${first ? knowledges[first].displayName.toUpperCase() : "SKILL"}`
      }
      if (!site.paid) {
        for (const [name, count] of Object.entries(site.definition.cost)) {
          const item = name as ItemName
          if (this.bag.count(item) < (count ?? 0)) {
            return `NEEDS ${count} ${items[item].displayName.toUpperCase()}`
          }
        }
      }
      return null
    }
    if (!site.paid && this.bag.count("planks") < REPAIR_COST) {
      return `NEEDS ${REPAIR_COST} PLANKS`
    }
    return null
  }

  /**
   * Starts building (or repairing) `site`, paying its materials the first
   * time. Noisy: the work sends waves that draw zombies.
   */
  public startWork(site: Site): boolean {
    if (this._work === site) return true
    const refusal = this.workRefusal(site)
    if (refusal) {
      this.notify(capitalize(refusal))
      if (refusal !== "CANNOT ACT" && refusal !== "NOTHING TO DO") {
        this._world.requestHelp(this, this.workHelp(site, refusal))
      }
      return false
    }
    if (dist(this.position, site.position) > INTERACT_RANGE * 1.1) {
      this.notify("Too far")
      return false
    }
    if (!site.paid) {
      if (site.built) {
        this.bag.remove("planks", REPAIR_COST)
        site.repairing = true
      } else {
        for (const [name, count] of Object.entries(site.definition.cost)) {
          this.bag.remove(name as ItemName, count ?? 0)
        }
      }
      site.paid = true
    }
    this._cancelSearch()
    this._work = site
    this.velocity.set(0, 0)
    this.lookAt(site.position)
    this.perform("build", Number.POSITIVE_INFINITY)
    return true
  }

  /**
   * Tracks as a quest what this survivor lacks to treat `patient`.
   */
  public trackCareQuest(patient: Survivor): void {
    if (patient.amputationTimeLeft !== null) {
      this._world.trackQuest(bladeHelp(patient))
    } else if (patient.hemorrhage) {
      this._world.trackQuest(stabilizeHelp(patient))
    }
  }

  public workHelp(site: Site, refusal: string): HelpRequest {
    const verb = site.built ? "Repair" : "Build"
    const needs: Requirement[] = []
    if (!site.built) {
      const requires: readonly KnowledgeName[] = site.definition.requires
      if (requires.length > 0) needs.push({ kind: "knowledge", any: requires })
      if (!site.paid) {
        for (const [name, count] of Object.entries(site.definition.cost)) {
          needs.push({
            kind: "items",
            items: [name as ItemName],
            count: count ?? 0,
          })
        }
      }
    } else if (!site.paid) {
      needs.push({ kind: "items", items: ["planks"], count: REPAIR_COST })
    }
    return {
      key: `${verb}:${site.kind}`,
      title: `${verb} the ${site.definition.displayName.toLowerCase()}`,
      reason: capitalize(refusal),
      needs,
      task: { kind: "build", site },
    }
  }

  public stopWork(): void {
    if (this._salvage) {
      this._salvage = null
      this.perform("idle", 0)
    }
    if (this._work) {
      this._work = null
      this.perform("idle", 0)
    }
    if (this._craftMs !== null) {
      this._craftMs = null
      for (const [name, count] of Object.entries(
        recipeCatalog[this._recipe].cost,
      )) {
        this.inventory.add(name as ItemName, count ?? 0)
      }
    }
  }

  /**
   * Turns scrap metal into nails at a built workbench in reach.
   */
  /**
   * What is missing in the bag to craft `recipe`, if anything.
   */
  public craftMissing(recipe: RecipeName): Requirement[] {
    const missing: Requirement[] = []
    for (const [name, count] of Object.entries(recipeCatalog[recipe].cost)) {
      if (this.bag.count(name as ItemName) < (count ?? 0)) {
        missing.push({
          kind: "items",
          items: [name as ItemName],
          count: count ?? 0,
        })
      }
    }
    return missing
  }

  /**
   * Makes `recipe` at a built workbench in reach.
   */
  public craft(workbench: Site, recipe: RecipeName = "nails"): boolean {
    if (!this.canAct || this._craftMs !== null) return false
    if (workbench.kind !== "workbench" || !workbench.built) return false
    if (dist(this.position, workbench.position) > INTERACT_RANGE * 1.1) {
      this.notify("Too far")
      return false
    }
    const definition = recipeCatalog[recipe]
    if (this.craftMissing(recipe).length > 0) {
      this.notify(`Not enough materials for ${definition.displayName}`)
      this._world.trackCraftQuest(recipe)
      return false
    }
    for (const [name, count] of Object.entries(definition.cost)) {
      this.bag.remove(name as ItemName, count ?? 0)
    }
    this._recipe = recipe
    this._craftMs = definition.ms
    this.lookAt(workbench.position)
    this.perform("build", definition.ms)
    return true
  }

  private _updateWork(ticker: Ticker): void {
    if (this._craftMs !== null) {
      this._craftMs -= ticker.deltaMS
      if (this._craftMs <= 0) {
        this._craftMs = null
        const definition = recipeCatalog[this._recipe]
        const added = this.inventory.add(definition.output, definition.count)
        this.notify(`+${added} ${items[definition.output].displayName}`)
      }
    }

    const site = this._work
    if (!site) return
    if (site.isDestroyed || !site.needsWork || !this.canAct) {
      this.stopWork()
      return
    }
    const speed = this.buildSpeed(site)
    const wasBuilt = site.built
    if (!this._world.camp.work(site, ticker.deltaMS * speed)) return

    this.notify(
      `${site.definition.displayName} ${wasBuilt ? "repaired" : "built"}`,
      true,
    )
    this.stopWork()
    const step = this.plan[0]
    if (step?.kind === "build" && step.site === site) this.completePlanStep()
  }

  /**
   * Long noisy work (searching, building) keeps sending waves.
   */
  private _repeatNoise(ticker: Ticker): void {
    if (!this._search && !this._work && !this._salvage) return
    this._noiseCooldownMs -= ticker.deltaMS
    if (this._noiseCooldownMs > 0) return
    this._noiseCooldownMs = NOISE_REPEAT_MS
    this._world.makeNoise(
      this.position,
      actions[this.currentAction].soundVolume,
    )
    this._actionSound(this.currentAction)
  }

  private _actionSound(action: ActionName): void {
    const place = this.position
    if (action === "search") sfx.search(place)
    else if (action === "eat") sfx.eat(place)
    else if (action === "heal") sfx.bandage(place)
    else if (action === "build") {
      if (this._salvage) sfx.crack(place)
      else sfx.hammer(place)
    } else if (action === "scream")
      sfx.scream(place, this.preset.characteristics.strength < 50)
  }

  private _updateSalvage(ticker: Ticker): void {
    const salvage = this._salvage
    if (!salvage) return
    if (!this.canAct) {
      this.stopWork()
      return
    }
    salvage.remainingMs -= ticker.deltaMS
    if (salvage.remainingMs > 0) return
    this._salvage = null
    this.perform("idle", 0)
    this._world.salvage(this, salvage.tx, salvage.ty)
    const step = this.plan[0]
    if (
      step?.kind === "salvage" &&
      step.tx === salvage.tx &&
      step.ty === salvage.ty
    ) {
      this.completePlanStep()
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
      if (item === "mapPiece" && added > 0) {
        this._world.revealMapPieces(search.spot.tx, search.spot.ty, added)
      }
      if (added < count) {
        contents[item] = count - added
        leftBehind = true
      } else {
        delete contents[item]
      }
    }

    if (taken.length === 0 && !leftBehind) this.notify("Nothing left here")
    if (taken.length > 0 && this._selected) sfx.pickup()
    for (const line of taken) this.notify(`+${line}`)
    if (leftBehind) this.notify("Too heavy: some items left behind")
  }

  private _nearbyPatient(): Survivor | null {
    let best: Survivor | null = null
    let bestUrgency = 0
    for (const other of this._world.survivors) {
      if (other === this) continue
      if (dist(other.position, this.position) > INTERACT_RANGE) continue
      const urgency = other.careUrgency(this)
      if (urgency > bestUrgency) {
        best = other
        bestUrgency = urgency
      }
    }
    return best
  }

  private _cancelSearch(): void {
    if (!this._search) return
    this._search = null
    this.perform("idle", 0)
  }

  private _amputate(patient: Survivor): void {
    if (!this.hasBlade) {
      this.notify("A blade is needed to amputate")
      this._world.requestHelp(this, bladeHelp(patient))
      return
    }

    const training = this.medicalTraining
    const outcome = amputationOutcome(training, Math.random())
    const limb: Limb = randomEntry(["arm", "leg"] as const)
    const now = this._world.time
    const tell = (message: string) => this._tellCare(patient, message)

    patient.infection = null
    patient.lostLimbs.push(limb)
    patient.health = Math.max(1, patient.health - 20)
    patient.flash()
    patient.refreshTint()
    patient.perform("scream")
    if (patient !== this) this.perform("heal")

    tell(
      `Amputated ${limb} (${Math.round(amputationChance(training) * 100)}% skill)`,
    )

    if (outcome === "clean") {
      tell("Clean cut: infection stopped")
      return
    }

    patient.hemorrhage = {
      deadline:
        now +
        (outcome === "slowHemorrhage" ? SLOW_HEMORRHAGE_MS : HEMORRHAGE_MS),
      slow: outcome === "slowHemorrhage",
      firstAidTried: false,
    }
    tell(
      outcome === "slowHemorrhage"
        ? "Infection stopped, but slowly bleeding"
        : "Hemorrhage! Needs first aid or medicine",
    )
    if (training === "none") this.knowledges.needs.add("firstAid")
  }

  private _stabilize(patient: Survivor): void {
    const hemorrhage = patient.hemorrhage
    if (!hemorrhage) return

    const training = this.medicalTraining
    if (training === "none") {
      this.notify("Only first aid or medicine can stop the bleeding")
      this._world.requestHelp(this, stabilizeHelp(patient))
      return
    }
    if (training === "firstAid" && hemorrhage.firstAidTried) {
      this.notify("First aid failed: a doctor is needed")
      this._world.requestHelp(this, {
        key: "doctor",
        title: "Stop the bleeding",
        reason: "First aid failed: a doctor is needed",
        needs: [{ kind: "knowledge", any: ["medicine"] }],
        task: { kind: "care", patient },
      })
      return
    }

    hemorrhage.firstAidTried = true
    this.perform("heal")

    if (Math.random() < stabilizeChance(training)) {
      patient.hemorrhage = null
      this._tellCare(patient, "Bleeding stopped")
    } else {
      this._tellCare(patient, "Could not stop the bleeding")
    }
  }

  private _heal(patient: Survivor): void {
    const missing = patient.maxHealth - patient.health
    if (missing < 1) {
      this.notify("Not wounded")
      return
    }

    const training = this.medicalTraining
    const bag = this.bag
    const medicine = bag
      .entries()
      .map(([name]) => name)
      .filter((name) => (items[name].healing ?? 0) > 0)
      .sort((a, b) => (items[a].healing ?? 0) - (items[b].healing ?? 0))

    if (medicine.length === 0) {
      this.notify("No medical supplies")
      this._world.requestHelp(this, {
        key: "heal",
        title: "Treat wounds",
        reason: "No medical supplies",
        needs: [{ kind: "items", items: itemsWith("healing"), count: 1 }],
        task: { kind: "care", patient },
      })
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

    bag.remove(item)
    patient.health = Math.min(patient.maxHealth, patient.health + amount(item))
    this.perform("heal")
    this._tellCare(patient, `Used ${items[item].displayName}`)
  }

  private _tellCare(patient: Survivor, message: string): void {
    if (patient === this) {
      this.notify(message)
      return
    }
    this._world.notify(
      `${this.preset.displayName} on ${patient.preset.displayName}: ${message}`,
    )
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

  /**
   * Gait from lost limbs and health, pose on the ground when down.
   */
  private _updateLook(): void {
    const now = this._world.time
    const rising = (riseAt: number | null | undefined) =>
      riseAt != null && riseAt - now < AGONY_BEFORE_RISE_MS

    if (this.condition === "dead") {
      if (this.headless) this.setPose("dead-headless")
      else this.setPose(rising(this.riseAt) ? "agony" : "dead")
      return
    }
    if (this.condition === "fainted") {
      this.setPose(rising(this.infection?.riseAt) ? "agony" : "lying")
      return
    }

    this.setPose(null)
    const crawling = this.health <= this.maxHealth * CRAWL_HEALTH_RATIO
    const noLeg = this.lostLimbs.includes("leg")
    this.setGait(
      crawling
        ? "crawl"
        : noLeg
          ? "walk-noleg"
          : this.lostLimbs.includes("arm")
            ? "walk-noarm"
            : "walk",
    )
    this.speed =
      SURVIVOR_SPEED *
      (noLeg ? LOST_LEG_SPEED_FACTOR : 1) *
      (crawling ? CRAWL_SPEED_FACTOR : 1)
  }

  private _faint(): void {
    this.condition = "fainted"
    this._search = null
    this.cancelLesson()
    this.setPose("lying")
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
    this.setPose(this.headless ? "dead-headless" : "dead")
    this.refreshTint()
    this._soundVisualizer.clear()
    sfx.death(this.position)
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

function bladeHelp(patient: Survivor): HelpRequest {
  return {
    key: "blade",
    title: "Amputate",
    reason: "A blade is needed",
    needs: [{ kind: "items", items: itemNames.filter(isSharp), count: 1 }],
    task: { kind: "care", patient },
  }
}

function stabilizeHelp(patient: Survivor): HelpRequest {
  return {
    key: "stabilize",
    title: "Stop the bleeding",
    reason: "Needs first aid or medicine",
    needs: [{ kind: "knowledge", any: ["firstAid", "medicine"] }],
    task: { kind: "care", patient },
  }
}

function itemsWith(property: "nutrition" | "healing"): ItemName[] {
  return itemNames.filter((name) => (items[name][property] ?? 0) > 0)
}

function isSharp(name: ItemName): boolean {
  const weapon: WeaponName | undefined = items[name].weapon
  return weapon !== undefined && (weapons[weapon].sharp ?? false)
}

function capitalize(text: string): string {
  return text.charAt(0) + text.slice(1).toLowerCase()
}
