import {
  Graphics,
  GraphicsContext,
  Point,
  type PointData,
  type Ticker,
} from "pixi.js"
import type Survival from "../scenes/Survival.ts"
import {
  ZOMBIE_DECISION_INTERVAL_MS,
  ZOMBIE_DETECTION_RADIUS,
  ZOMBIE_SPEED_RANGE,
  ZOMBIE_TARGET_REACHED_DISTANCE,
} from "../utils/constants.ts"
import { angleBetween, angleToVector, dist } from "../utils/math.ts"
import { randomInRange } from "../utils/random.ts"
import Character from "./Character.ts"
import type Survivor from "./Survivor.ts"

const detectionShape = new GraphicsContext()
  .circle(0, 0, ZOMBIE_DETECTION_RADIUS)
  .fill({ color: 0x00ff00, alpha: 0.1 })

const neighbours: Zombie[] = []

export default class Zombie extends Character {
  public override speed = randomInRange(...ZOMBIE_SPEED_RANGE)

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
  private readonly _detectionVisualizer = new Graphics({
    context: detectionShape,
    cullable: true,
  })

  public constructor(world: Survival, initialPosition: PointData) {
    super(world, "zombie", initialPosition)
  }

  public override async onSetup(): Promise<void> {
    await super.onSetup()

    this.container.label = "zombie"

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

    if (this.hasTarget) {
      if (dist(this.position, this.target) < ZOMBIE_TARGET_REACHED_DISTANCE) {
        this.hasTarget = false
        this.velocity.set(0, 0)
      } else {
        angleToVector(angleBetween(this.position, this.target), this.velocity)
      }
    } else {
      angleToVector(this.heading, this.velocity)
      this.heading += randomInRange(-1, 1) * ticker.deltaTime
    }

    this.move(ticker)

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

  private _closestHeardSurvivor(): Survivor | null {
    let closest: Survivor | null = null
    let closestDistance = Number.POSITIVE_INFINITY

    for (const survivor of this._world.survivors) {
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
   * A small group (2-3 zombies heard) draws the zombie to the closest one,
   * otherwise it follows the heading of the horde, preferably from a zombie
   * already chasing a noise.
   */
  private _listenToHorde(): void {
    this._world.zombieGrid.query(
      this.position,
      this._world.maxZombieSoundRadius,
      neighbours,
    )

    let heardCount = 0
    let closest: Zombie | null = null
    let closestDistance = Number.POSITIVE_INFINITY
    let closestChasing: Zombie | null = null
    let closestChasingDistance = Number.POSITIVE_INFINITY

    for (const zombie of neighbours) {
      if (zombie === this) continue

      const distance = dist(this.position, zombie.position)

      if (distance >= zombie.soundRadius) continue

      heardCount++

      if (distance < closestDistance) {
        closest = zombie
        closestDistance = distance
      }

      if (zombie.hasTarget && distance < closestChasingDistance) {
        closestChasing = zombie
        closestChasingDistance = distance
      }
    }

    if (!closest) return

    if (heardCount >= 2 && heardCount <= 3) {
      this._setTarget(closest.position)
    } else {
      this.heading = (closestChasing ?? closest).heading
    }
  }

  private _setTarget(position: Point): void {
    this.target.copyFrom(position)
    this.hasTarget = true
    this.heading = angleBetween(this.position, this.target)
  }
}
