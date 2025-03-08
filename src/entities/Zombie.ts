import { Graphics, Point, PointData, type Ticker } from "pixi.js"
import Character, { CharacterOptions } from "./Character"
import { angleBetween, angleToPoint, dist } from "../utils/math.ts"
import Scene from "../utils/Scene.ts"
import { randomInRange } from "../utils/random.ts"

export type ZombieOptions = CharacterOptions & {
  initialPosition: PointData
}

export default class Zombie extends Character {
  public override speed = randomInRange(0.2, 0.8)

  private _lastDetectedNoisePosition?: Point
  private _angle = randomInRange(0, 180)
  private _detectionVisualizer!: Graphics

  public constructor(spritePath: `/${string}.json`, options: ZombieOptions) {
    super(spritePath, {
      ...options,
      onSpriteInit: (sprite) => {
        options.onSpriteInit?.call(this, sprite)
      },
    })
  }

  public get detectionRadius(): number {
    return 48 * 3
  }

  public override get options(): ZombieOptions {
    return this._options as ZombieOptions
  }

  public override async onSetup(): Promise<void> {
    await super.onSetup()

    this._container.label = "zombie"

    this._detectionVisualizer = new Graphics()
      .circle(24, 24, this.detectionRadius)
      .fill({ color: 0x00ff00, alpha: 0.1 })

    Scene.getScene("survival").floorEffectsStage.addChild(
      this._detectionVisualizer,
    )

    this.position.copyFrom(this.options.initialPosition)
  }

  public override onUpdate(ticker: Ticker): void {
    super.onUpdate(ticker)

    // todo: optimize by delaying this check every second
    const survival = Scene.getScene("survival")

    const detectedPlayer = survival.players
      .filter(
        (player) =>
          dist(this.position, player.position) <
          player.soundRadius + this.detectionRadius,
      )
      .toSorted(
        (a, b) =>
          dist(this.position, a.position) - dist(this.position, b.position),
      )[0]

    if (detectedPlayer) {
      this._lastDetectedNoisePosition = detectedPlayer.position.clone()
      this._angle = angleBetween(this.position, this._lastDetectedNoisePosition)
    }

    // If not player is detected, detect zombies
    const detectedZombies = detectedPlayer
      ? undefined
      : survival.zombies
          .filter(
            (zombie) =>
              this !== zombie &&
              dist(this.position, zombie.position) < zombie.soundRadius,
          )
          .toSorted(
            (a, b) =>
              dist(this.position, a.position) - dist(this.position, b.position),
          )

    // If zombies are detected, follow the closest one
    if (detectedZombies && detectedZombies.length > 0) {
      if (detectedZombies.length > 1 && detectedZombies.length < 4) {
        this._lastDetectedNoisePosition = detectedZombies[0].position.clone()
        this._angle = angleBetween(
          this.position,
          this._lastDetectedNoisePosition,
        )
      } else
        // Follow the horde
        // todo: the followed angle should be the average of the detected zombies
        //  OR the closest angle from the current angle
        this._angle =
          detectedZombies.toSorted((a, b) => {
            // Sort by zombie that have ._lastDetectedNoisePosition set
            if (a._lastDetectedNoisePosition && !b._lastDetectedNoisePosition)
              return -1
            if (b._lastDetectedNoisePosition && !a._lastDetectedNoisePosition)
              return 1
            return 0
          })[0]?._angle ?? this._angle
    }

    // If a noise was detected, follow it
    if (this._lastDetectedNoisePosition) {
      if (dist(this.position, this._lastDetectedNoisePosition) < 24) {
        // Reached the noise, stop following
        this.velocity.set(0, 0)
        this._lastDetectedNoisePosition = undefined
      } else {
        this.velocity.copyFrom(
          angleToPoint(
            angleBetween(this.position, this._lastDetectedNoisePosition),
          ),
        )
      }
    } else if (!detectedPlayer) {
      // Random movement
      this.velocity.copyFrom(angleToPoint(this._angle))
      this._angle += randomInRange(-1, 1)
    } else {
      this.velocity.set(0, 0)
    }

    this.updateMovement()
  }

  public override updateMovement() {
    super.updateMovement()

    this._detectionVisualizer.position.copyFrom(this.position)
  }
}
