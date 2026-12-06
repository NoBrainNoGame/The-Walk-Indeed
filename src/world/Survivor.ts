import {
  Assets,
  Container,
  Graphics,
  type PointData,
  Sprite,
  Text,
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
import type { KnowledgeName } from "../data/knowledges.ts"
import { type WeaponName, weapons } from "../data/weapons.ts"
import type Survival from "../scenes/Survival.ts"
import {
  DEATH_RISE_DELAY_MS,
  LESSON_FOLLOW_DISTANCE,
  SURVIVOR_MAX_HEALTH,
  SURVIVOR_SPEED,
  ZOMBIE_BITE_DAMAGE,
} from "../utils/constants.ts"
import { GameAction } from "../utils/enums.ts"
import { dist } from "../utils/math.ts"
import Character from "./Character.ts"
import {
  biteChance,
  createInfection,
  type Infection,
  rollBiteZone,
} from "./infection.ts"
import Knowledges, { type LessonRefusal } from "./Knowledges.ts"

const selectionFilter = new OutlineFilter({ thickness: 2, color: 0xff0000 })

const INFECTED_TINT = 0xc8ffc8
const FAINTED_TINT = 0xa0a0c0
const DEAD_TINT = 0x707070

export type SurvivorCondition = "alive" | "fainted" | "dead"

export type DeathCause = "head" | "wounds" | "infection"

export default class Survivor extends Character {
  public override speed = SURVIVOR_SPEED
  public override maxHealth = SURVIVOR_MAX_HEALTH
  public override health = SURVIVOR_MAX_HEALTH

  public readonly preset: CharacterPreset
  public readonly knowledges: Knowledges
  public readonly weapons: readonly WeaponName[]
  public readonly ammo = new Map<WeaponName, number>()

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
  private readonly _soundVisualizer = new Graphics({ cullable: true })
  private readonly _actionBubble = new Container({
    position: { x: 11, y: -44 },
    visible: false,
  })
  private readonly _actionBubbleText = new Text({
    position: { x: 8, y: 9 },
    style: { fill: 0x000000, fontSize: 12 },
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
    this.weapons = this.preset.weapons.length ? this.preset.weapons : ["fists"]

    for (const [weapon, amount] of Object.entries(this.preset.ammo ?? {})) {
      this.ammo.set(weapon as WeaponName, amount)
    }
  }

  public get selected(): boolean {
    return this._selected
  }

  public set selected(value: boolean) {
    this._selected = value
    if (this._sprite) this._sprite.filters = value ? [selectionFilter] : []
  }

  public get weapon(): WeaponName {
    return this.weapons[this._weaponIndex] ?? "fists"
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

    if (weapon.type === "firearm") {
      const ammo = this.ammo.get(this.weapon) ?? 0
      if (ammo <= 0) return
      this.ammo.set(this.weapon, ammo - 1)
    }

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

    this._updateCondition()

    if (!this.canAct) return

    if (this._selected) {
      this.velocity.copyFrom(input.movement)
      if (input.isActionJustPressed(GameAction.SwitchWeapon))
        this.switchWeapon()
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

    this._soundVisualizer.position.copyFrom(this.position)
  }

  public override onDestroy(): void {
    super.onDestroy()
    this._soundVisualizer.destroy()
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
