import { type Container, Point, type PointData, Rectangle } from "pixi.js"
import { pixi } from "../core/pixi.ts"

export default class Camera {
  /**
   * World position displayed at the center of the screen.
   */
  public readonly position = new Point()

  /**
   * World area currently visible on screen.
   */
  public readonly view = new Rectangle()

  public constructor(private readonly _world: Container) {}

  public follow(targets: readonly { position: PointData }[]): void {
    if (targets.length === 0) return

    let x = 0
    let y = 0

    for (const target of targets) {
      x += target.position.x
      y += target.position.y
    }

    this.position.set(x / targets.length, y / targets.length)
  }

  public update(): void {
    const { width, height } = pixi.screen

    this.view.x = this.position.x - width / 2
    this.view.y = this.position.y - height / 2
    this.view.width = width
    this.view.height = height

    this._world.position.set(-this.view.x, -this.view.y)
  }
}
