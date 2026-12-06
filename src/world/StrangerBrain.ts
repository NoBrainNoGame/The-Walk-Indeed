import type { PointData, Ticker } from "pixi.js"
import { type WeaponName, weapons } from "../data/weapons.ts"
import type Survival from "../scenes/Survival.ts"
import type { AttackTarget } from "../scenes/Survival.ts"
import {
  BRAIN_DECISION_MS,
  PATH_REPATH_MS,
  RAIDER_STRUCTURE_DAMAGE,
  STRANGER_DEFEND_RADIUS,
  STRANGER_HUNT_RADIUS,
  STRANGER_WANDER_TILES,
  SURVIVOR_PATH_MAX_NODES,
  TILE_SIZE,
  ZOMBIE_ATTACK_COOLDOWN_MS,
} from "../utils/constants.ts"
import { dist } from "../utils/math.ts"
import { randomInRange } from "../utils/random.ts"
import PathFollower from "./PathFollower.ts"
import type Survivor from "./Survivor.ts"

const nearby: import("./Zombie.ts").default[] = []

/**
 * A stranger's own life: it stays around its spot and fights off the
 * zombies that come close. Hostile ones (raiders) hunt the troop, march on
 * the camp and break the structures in their way.
 */
export default class StrangerBrain {
  private _decisionMs = 0
  private _target: AttackTarget | null = null
  private _goal: { point: PointData; arrive: number } | null = null
  private _wanderPoint: PointData | null = null
  private _wanderMs = 0
  private _structureCooldownMs = 0
  private readonly _raidPath: PathFollower

  public constructor(
    private readonly _survivor: Survivor,
    private readonly _world: Survival,
  ) {
    this._raidPath = new PathFollower(
      _world.terrain,
      SURVIVOR_PATH_MAX_NODES,
      PATH_REPATH_MS,
      false,
    )
  }

  public update(ticker: Ticker): void {
    const survivor = this._survivor
    survivor.satiety = Math.max(survivor.satiety, 60)
    if (this._structureCooldownMs > 0) {
      this._structureCooldownMs -= ticker.deltaMS
    }

    this._decisionMs -= ticker.deltaMS
    if (this._decisionMs <= 0) {
      this._decisionMs = BRAIN_DECISION_MS
      this._decide()
    }

    const target = this._target
    if (target && this._world.isValidTargetFor(survivor, target)) {
      this._fight(target, ticker)
      return
    }
    this._target = null

    const goal = this._goal
    const path = survivor.hostile ? this._raidPath : survivor.path
    if (
      !goal ||
      !path.steer(
        survivor.position,
        goal.point,
        goal.arrive,
        ticker.deltaMS,
        survivor.velocity,
      )
    ) {
      survivor.velocity.set(0, 0)
    }
    if (survivor.hostile && survivor.lastMoveBlocked) this._breakStructure()
  }

  private _decide(): void {
    const survivor = this._survivor
    this._target = survivor.hostile ? this._closestEnemy() : null
    this._target ??= this._closestZombie()
    if (this._target) return

    const goal = survivor.hostile ? survivor.raidGoal : null
    if (goal && dist(survivor.position, goal) > TILE_SIZE * 3) {
      this._goal = { point: goal, arrive: TILE_SIZE * 2 }
      return
    }
    this._wander(goal ?? survivor.order.anchor)
  }

  private _closestEnemy(): Survivor | null {
    const survivor = this._survivor
    let best: Survivor | null = null
    let bestDistance = STRANGER_HUNT_RADIUS
    for (const other of this._world.survivors) {
      if (!other.canAct) continue
      const distance = dist(survivor.position, other.position)
      if (distance < bestDistance) {
        best = other
        bestDistance = distance
      }
    }
    return best
  }

  private _closestZombie(): AttackTarget | null {
    const survivor = this._survivor
    let best: AttackTarget | null = null
    let bestDistance = STRANGER_DEFEND_RADIUS
    for (const zombie of this._world.zombieGrid.query(
      survivor.position,
      STRANGER_DEFEND_RADIUS,
      nearby,
    )) {
      if (zombie.isDestroyed) continue
      const distance = dist(survivor.position, zombie.position)
      if (distance < bestDistance) {
        best = zombie
        bestDistance = distance
      }
    }
    return best
  }

  private _wander(anchor: PointData): void {
    this._wanderMs -= BRAIN_DECISION_MS
    if (!this._wanderPoint || this._wanderMs <= 0) {
      this._wanderMs = randomInRange(3000, 8000)
      const radius = STRANGER_WANDER_TILES * TILE_SIZE
      this._wanderPoint = this._world.terrain.findWalkable(
        {
          x: anchor.x + randomInRange(-1, 1) * radius,
          y: anchor.y + randomInRange(-1, 1) * radius,
        },
        3,
      )
    }
    this._goal = { point: this._wanderPoint, arrive: TILE_SIZE / 2 }
  }

  private _fight(target: AttackTarget, ticker: Ticker): void {
    const survivor = this._survivor
    const distance = dist(survivor.position, target.position)
    const firearm = survivor.loadedFirearm
    const weapon: WeaponName =
      firearm && distance > TILE_SIZE * 3 ? firearm : this._bestMelee()
    survivor.equip(weapon)
    const range = weapons[weapon].range
    const canFire =
      weapons[weapon].type !== "firearm" ||
      !this._world.shotRefusal(survivor, target, range)

    if (distance <= range * 0.9 && canFire) {
      survivor.velocity.set(0, 0)
      survivor.lookAt(target.position)
      survivor.attack(target)
      return
    }
    const path = survivor.hostile ? this._raidPath : survivor.path
    path.steer(
      survivor.position,
      target.position,
      range * 0.6,
      ticker.deltaMS,
      survivor.velocity,
    )
    if (survivor.hostile && survivor.lastMoveBlocked) this._breakStructure()
  }

  private _bestMelee(): WeaponName {
    let best: WeaponName = "fists"
    for (const name of this._survivor.weapons) {
      const weapon = weapons[name]
      if (weapon.type === "firearm") continue
      if (weapon.damage > weapons[best].damage) best = name
    }
    return best
  }

  private _breakStructure(): void {
    if (this._structureCooldownMs > 0) return
    const survivor = this._survivor
    const site = this._world.camp.blockingAhead(
      survivor.position,
      survivor.velocity,
    )
    if (!site) return
    this._structureCooldownMs = ZOMBIE_ATTACK_COOLDOWN_MS
    survivor.lookAt(site.position)
    survivor.perform("fight")
    this._world.camp.damage(site, RAIDER_STRUCTURE_DAMAGE)
  }
}
