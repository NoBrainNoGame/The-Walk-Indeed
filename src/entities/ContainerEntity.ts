import { Container, Point, Rectangle } from "pixi.js"
import Entity from "./Entity.ts"
import { app } from "../core/app.ts"

export default abstract class ContainerEntity extends Entity {
  public globalPosition = new Point()
  public isOnViewport = false

  protected _container!: Container

  protected constructor() {
    super()
  }

  public async onSetup(): Promise<void> {
    this._container = new Container()

    this._calculateIsOnTheViewport()
  }

  public abstract onEnterViewport(): Promise<void>

  public abstract onExitViewport(): void

  /**
   * Calculate if the entity is on the viewport using the camera rectangle.
   */
  private _calculateIsOnTheViewport() {
    if (this.isDestroyed) return

    const position = this._container.parent
      ? this._container.getGlobalPosition()
      : this.globalPosition

    const bounds = this._container.getBounds()

    const rectangle = new Rectangle(
      position.x,
      position.y,
      bounds.width,
      bounds.height,
    )

    const isOnViewport = app.screen.intersects(rectangle)

    if (this.isOnViewport && !isOnViewport) {
      this.onExitViewport()
    } else if (!this.isOnViewport && isOnViewport) {
      this.onEnterViewport().catch((error) => {
        error.message = `Error entering viewport: ${error.message}`
        throw error
      })
    }

    this.isOnViewport = isOnViewport

    requestAnimationFrame(this._calculateIsOnTheViewport.bind(this))
  }
}
