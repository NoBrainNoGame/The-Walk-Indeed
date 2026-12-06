import { Container } from "pixi.js"
import type { SceneName } from "../scenes/index.ts"
import Entity from "./Entity.ts"
import { pixi } from "./pixi.ts"

export default abstract class Scene extends Entity {
  public readonly container = new Container()

  public override async onSetup(): Promise<void> {
    pixi.stage.addChild(this.container)
  }

  public override onDestroy(): void {
    this.container.destroy({ children: true })
  }

  protected switchScene(name: SceneName): void {
    this.emit("switchScene", name)
  }
}
