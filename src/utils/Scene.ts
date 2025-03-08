import { Application, Container } from "pixi.js"
import Entity from "../entities/Entity.ts"
import type { SceneName, scenes } from "../lists/scenes.ts"

export default abstract class Scene extends Entity {
  public static scenes: Record<SceneName, Scene>
  public static currentScene: Scene | null = null

  public static getScene<Name extends SceneName>(
    name: Name,
  ): (typeof scenes)[Name] {
    return this.scenes[name] as (typeof scenes)[Name]
  }

  protected _container!: Container

  public constructor(protected _app: Application) {
    super()
  }

  public async onSetup() {
    this._container = new Container()

    this._app.stage.addChild(this._container)
  }

  public onDestroy() {
    this._container.destroy(true)
  }
}
