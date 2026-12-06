import { type Container, Point, type PointData, Rectangle } from "pixi.js"
import { pixi } from "../core/pixi.ts"
import { CAMERA_SMOOTHING } from "../utils/constants.ts"

/**
 * Beyond this jump (taking the stairs), the camera cuts instead of sliding.
 */
const CAMERA_SNAP_DISTANCE = 4000

export default class Camera {
  /**
   * World position displayed at the center of the screen.
   */
  public readonly position = new Point()

  /**
   * World area currently visible on screen.
   */
  public readonly view = new Rectangle()

  public constructor(private readonly _layers: Container[]) {}

  /**
   * Moves smoothly toward `target`; the gap shrinks exponentially over time.
   */
  public follow(target: PointData, deltaMs: number): void {
    if (Math.abs(target.x - this.position.x) > CAMERA_SNAP_DISTANCE) {
      this.snap(target)
      return
    }
    const t = 1 - Math.exp((-CAMERA_SMOOTHING * deltaMs) / 1000)

    this.position.x += (target.x - this.position.x) * t
    this.position.y += (target.y - this.position.y) * t
  }

  public snap(target: PointData): void {
    this.position.copyFrom(target)
  }

  public update(): void {
    const { width, height } = pixi.screen

    this.view.x = this.position.x - width / 2
    this.view.y = this.position.y - height / 2
    this.view.width = width
    this.view.height = height

    for (const layer of this._layers) {
      layer.position.set(-this.view.x, -this.view.y)
    }
  }
}
