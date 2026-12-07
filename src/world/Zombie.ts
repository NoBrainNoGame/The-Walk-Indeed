import {
  Graphics,
  GraphicsContext,
  Point,
  type PointData,
  type Ticker,
} from "pixi.js"
import { sfx } from "../audio/sfx.ts"
import { civilianZombieSprites, type ZombieSprite } from "../data/sprites.ts"
import type Survival from "../scenes/Survival.ts"
import {
  CHARACTER_COLLISION_OFFSET_Y,
  CRAWL_SPEED_FACTOR,
  HORDE_RADIUS,
  TILE_SIZE,
  ZOMBIE_ATTACK_COOLDOWN_MS,
  ZOMBIE_ATTACK_RANGE,
  ZOMBIE_DECISION_INTERVAL_MS,
  ZOMBIE_DETECTION_RADIUS,
  ZOMBIE_MAX_HEALTH,
  ZOMBIE_NO_LEG_SPEED_FACTOR,
  ZOMBIE_PATH_MAX_NODES,
  ZOMBIE_REPATH_MS,
  ZOMBIE_SPEED_RANGE,
  ZOMBIE_STRUCTURE_DAMAGE,
  ZOMBIE_TARGET_REACHED_DISTANCE,
} from "../utils/constants.ts"
import { angleBetween, angleToVector, dist } from "../utils/math.ts"
import { randomEntry, randomInRange } from "../utils/random.ts"
import Character, { type Gait } from "./Character.ts"
import { type Hit, rollZombieGait } from "./combat.ts"
import { Ground } from "./generation.ts"
import PathFollower from "./PathFollower.ts"
import type Survivor from "./Survivor.ts"

const detectionShape = new GraphicsContext()
  .circle(0, 0, ZOMBIE_DETECTION_RADIUS)
  .fill({ color: 0x00ff00, alpha: 0.1 })

const neighbours: Zombie[] = []

export default class Zombie extends Character {
  public override speed = randomInRange(...ZOMBIE_SPEED_RANGE)
  public override maxHealth = ZOMBIE_MAX_HEALTH
  public override health = ZOMBIE_MAX_HEALTH

  /**
   * Last noise position this zombie is walking to.
   */
  public readonly target = new Point()
  public hasTarget = false

  /**
   * Wandering angle in degrees, shared with the horde.
   */
  public heading = randomInRange(0, 360)

  private _decisionCooldown = randomInRange(0, ZOMBIE_DECISION_INTERVAL_MS)
  private _attackCooldown = 0
  private readonly _detectionVisualizer = new Graphics({
    context: detectionShape,
    cullable: true,
  })

  private readonly _path: PathFollower

  public constructor(
    world: Survival,
    initialPosition: PointData,
    sprite: ZombieSprite = randomEntry(civilianZombieSprites),
    private readonly _bodyGait: Gait = rollZombieGait(),
  ) {
    super(world, sprite, initialPosition)
    if (_bodyGait === "crawl") this.speed *= CRAWL_SPEED_FACTOR
    if (_bodyGait === "walk-noleg") this.speed *= ZOMBIE_NO_LEG_SPEED_FACTOR
    this._path = new PathFollower(
      world.terrain,
      ZOMBIE_PATH_MAX_NODES,
      ZOMBIE_REPATH_MS,
      false,
    )
  }

  /**
   * Destroying the brain is the only way to put a zombie down for good.
   */
  public receiveHit(hit: Hit): void {
    const effects = this._world.effects
    this.flash()
    this.health -= hit.damage
    effects.blood(this.position.x, this.position.y, hit.from.x, hit.from.y)
    if (this.health > 0 || !hit.gore) sfx.hit(this.position, this.health <= 0)

    if (this.health <= 0) {
      if (hit.gore) {
        sfx.headBurst(this.position)
        effects.headExplosion(this.position.x, this.position.y)
        this.setPose("dead-headless")
      } else {
        effects.splat(this.position.x, this.position.y)
        this.setPose("dead")
      }
      if (this.seen) effects.addCorpse(this)
      this._world.killZombie(this)
      return
    }

    this._setTarget(hit.from)
  }

  /**
   * Heard a loud noise: walks to its source.
   */
  public hear(position: PointData): void {
    this._setTarget(position)
  }

  public override async onSetup(): Promise<void> {
    await super.onSetup()

    this.container.label = "zombie"
    this.setGait(this._bodyGait)

    this._detectionVisualizer.position.copyFrom(this.position)
    this._world.debugStage.addChild(this._detectionVisualizer)
  }

  public override onUpdate(ticker: Ticker): void {
    super.onUpdate(ticker)

    this._decisionCooldown -= ticker.deltaMS

    if (this._decisionCooldown <= 0) {
      this._decisionCooldown += ZOMBIE_DECISION_INTERVAL_MS
      this._listen()
      if (this.seen && this.isStanding && Math.random() < 0.04) {
        sfx.groan(this.position)
      }
    }

    if (this._attackCooldown > 0) this._attackCooldown -= ticker.deltaMS
    this._path.climb = this.canClimb
    this._path.smash = this.hasTarget && this.canClimb

    const prey = this._survivorInReach()

    if (prey) {
      this.velocity.set(0, 0)
      this.lookAt(prey.position)

      if (this._attackCooldown <= 0) {
        this._attackCooldown = ZOMBIE_ATTACK_COOLDOWN_MS
        if (this.seen) sfx.groan(this.position, true)
        prey.receiveZombieAttack()
      }
    } else if (this.hasTarget) {
      const walking = this._path.steer(
        this.position,
        this.target,
        ZOMBIE_TARGET_REACHED_DISTANCE,
        ticker.deltaMS,
        this.velocity,
      )
      if (!walking) this.hasTarget = false
    } else {
      angleToVector(this.heading, this.velocity)
      this.heading += randomInRange(-1, 1) * ticker.deltaTime
    }

    if (this.move(ticker)) {
      if (this.hasTarget) this._hitStructure()
      else this.heading += randomInRange(90, 270)
    }

    this._detectionVisualizer.position.copyFrom(this.position)
  }

  public override onDestroy(): void {
    super.onDestroy()
    this._detectionVisualizer.destroy()
  }

  private _listen(): void {
    const survivor = this._closestHeardSurvivor()

    if (survivor) {
      this._setTarget(survivor.position)
      return
    }

    this._listenToHorde()
  }

  private _survivorInReach(): Survivor | null {
    for (const survivor of this._world.humans) {
      if (
        survivor.isAlive &&
        !survivor.vehicle &&
        dist(this.position, survivor.position) < ZOMBIE_ATTACK_RANGE
      )
        return survivor
    }

    return null
  }

  private _closestHeardSurvivor(): Survivor | null {
    let closest: Survivor | null = null
    let closestDistance = Number.POSITIVE_INFINITY

    for (const survivor of this._world.humans) {
      if (!survivor.isAlive) continue

      const distance = dist(this.position, survivor.position)

      if (
        distance < survivor.soundRadius + ZOMBIE_DETECTION_RADIUS &&
        distance < closestDistance
      ) {
        closest = survivor
        closestDistance = distance
      }
    }

    return closest
  }

  /**
   * Hordes form on their own: a zombie that sees (within `HORDE_RADIUS`) or
   * hears another zombie walking somewhere with purpose (it has a target)
   * follows it to the same place. Zombies wandering aimlessly ignore each
   * other, so a single zombie hearing a human can gather a horde.
   */
  private _listenToHorde(): void {
    this._world.zombieGrid.query(
      this.position,
      Math.max(HORDE_RADIUS, this._world.maxZombieSoundRadius),
      neighbours,
    )

    let leader: Zombie | null = null
    let leaderDistance = Number.POSITIVE_INFINITY

    for (const zombie of neighbours) {
      if (zombie === this || zombie.isDestroyed || !zombie.hasTarget) continue
      if (!zombie.isStanding) continue
      const distance = dist(this.position, zombie.position)
      const noticed = distance <= HORDE_RADIUS || distance < zombie.soundRadius
      if (noticed && distance < leaderDistance) {
        leader = zombie
        leaderDistance = distance
      }
    }

    if (leader) this._setTarget(leader.target)
  }

  /**
   * Blocked on its way: breaks the camp structure in front of it.
   */
  private _hitStructure(): void {
    if (this._attackCooldown > 0) return
    const site = this._world.camp.blockingAhead(this.position, this.velocity)
    if (!site) {
      this._hitWindow()
      return
    }
    this._attackCooldown = ZOMBIE_ATTACK_COOLDOWN_MS
    this.lookAt(site.position)
    this.perform("fight")
    sfx.thud(this.position)
    this._world.camp.damage(site, ZOMBIE_STRUCTURE_DAMAGE)
  }

  /**
   * Blocked by a window on its way: pounds on it until the glass gives.
   */
  private _hitWindow(): void {
    const tx = Math.floor(
      (this.position.x + this.velocity.x * TILE_SIZE * 0.6) / TILE_SIZE,
    )
    const ty = Math.floor(
      (this.position.y +
        CHARACTER_COLLISION_OFFSET_Y +
        this.velocity.y * TILE_SIZE * 0.6) /
        TILE_SIZE,
    )
    const terrain = this._world.terrain
    if (terrain.groundTile(tx, ty) !== Ground.Window) return
    this._attackCooldown = ZOMBIE_ATTACK_COOLDOWN_MS
    this.perform("fight")
    const place = { x: (tx + 0.5) * TILE_SIZE, y: (ty + 0.5) * TILE_SIZE }
    if (terrain.hitWindow(tx, ty)) {
      sfx.glass(place)
      this._world.effects.splinters(place.x, place.y)
      this._world.makeNoise(place, 3)
      this._path.clear()
    } else sfx.thud(place)
  }

  private _setTarget(position: PointData): void {
    if (
      !this.hasTarget &&
      this.seen &&
      this._world.fog.isVisible(this.position)
    ) {
      this._world.effects.alert(this.position.x, this.position.y)
      if (Math.random() < 0.5) sfx.groan(this.position, true)
    }
    this.target.copyFrom(position)
    this.hasTarget = true
    this.heading = angleBetween(this.position, this.target)
  }
}
