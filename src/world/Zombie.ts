import {
  Graphics,
  GraphicsContext,
  Point,
  type PointData,
  type Ticker,
} from "pixi.js"
import { civilianZombieSprites, type ZombieSprite } from "../data/sprites.ts"
import type Survival from "../scenes/Survival.ts"
import {
  CRAWL_SPEED_FACTOR,
  HORDE_RADIUS,
  ZOMBIE_ATTACK_COOLDOWN_MS,
  ZOMBIE_ATTACK_RANGE,
  ZOMBIE_DECISION_INTERVAL_MS,
  ZOMBIE_DETECTION_RADIUS,
  ZOMBIE_MAX_HEALTH,
  ZOMBIE_NO_LEG_SPEED_FACTOR,
  ZOMBIE_PATH_MAX_NODES,
  ZOMBIE_REPATH_MS,
  ZOMBIE_SPEED_RANGE,
  ZOMBIE_TARGET_REACHED_DISTANCE,
} from "../utils/constants.ts"
import { angleBetween, angleToVector, dist } from "../utils/math.ts"
import { randomEntry, randomInRange } from "../utils/random.ts"
import Character, { type Gait } from "./Character.ts"
import { type Hit, rollZombieGait } from "./combat.ts"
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

    if (this.health <= 0) {
      if (hit.gore) {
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
    }

    if (this._attackCooldown > 0) this._attackCooldown -= ticker.deltaMS

    const prey = this._survivorInReach()

    if (prey) {
      this.velocity.set(0, 0)
      this.lookAt(prey.position)

      if (this._attackCooldown <= 0) {
        this._attackCooldown = ZOMBIE_ATTACK_COOLDOWN_MS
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

    if (this.move(ticker) && !this.hasTarget) {
      this.heading += randomInRange(90, 270)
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
    for (const survivor of this._world.survivors) {
      if (
        survivor.isAlive &&
        dist(this.position, survivor.position) < ZOMBIE_ATTACK_RANGE
      )
        return survivor
    }

    return null
  }

  private _closestHeardSurvivor(): Survivor | null {
    let closest: Survivor | null = null
    let closestDistance = Number.POSITIVE_INFINITY

    for (const survivor of this._world.survivors) {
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
   * A zombie that meets a horde (zombies within `HORDE_RADIUS`) follows it:
   * it heads where the closest chasing member goes, otherwise it walks with
   * the horde (average heading, drawn to its center). Alone, it goes to the
   * closest zombie it hears.
   */
  private _listenToHorde(): void {
    this._world.zombieGrid.query(
      this.position,
      Math.max(HORDE_RADIUS, this._world.maxZombieSoundRadius),
      neighbours,
    )

    let hordeSize = 0
    let headingX = 0
    let headingY = 0
    let centerX = 0
    let centerY = 0
    let leader: Zombie | null = null
    let leaderDistance = Number.POSITIVE_INFINITY
    let heard: Zombie | null = null
    let heardDistance = Number.POSITIVE_INFINITY

    for (const zombie of neighbours) {
      if (zombie === this || zombie.isDestroyed || !zombie.isStanding) continue
      const distance = dist(this.position, zombie.position)

      if (distance <= HORDE_RADIUS) {
        hordeSize++
        const radians = (zombie.heading * Math.PI) / 180
        headingX += Math.cos(radians)
        headingY += Math.sin(radians)
        centerX += zombie.position.x
        centerY += zombie.position.y
        if (zombie.hasTarget && distance < leaderDistance) {
          leader = zombie
          leaderDistance = distance
        }
      } else if (distance < zombie.soundRadius && distance < heardDistance) {
        heard = zombie
        heardDistance = distance
      }
    }

    if (leader) {
      this._setTarget(leader.target)
      return
    }

    if (hordeSize > 0) {
      const toCenterX = centerX / hordeSize - this.position.x
      const toCenterY = centerY / hordeSize - this.position.y
      const length = Math.hypot(toCenterX, toCenterY) || 1
      const pull = Math.min(1, length / HORDE_RADIUS)
      this.heading =
        (Math.atan2(
          headingY / hordeSize + (toCenterY / length) * pull * 0.5,
          headingX / hordeSize + (toCenterX / length) * pull * 0.5,
        ) *
          180) /
        Math.PI
      return
    }

    if (heard) this._setTarget(heard.position)
  }

  private _setTarget(position: PointData): void {
    this.target.copyFrom(position)
    this.hasTarget = true
    this.heading = angleBetween(this.position, this.target)
  }
}
