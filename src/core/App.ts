import { type SceneName, scenes } from "../scenes/index.ts"
import { loadPixelFont } from "../ui/pixelFont.ts"
import Entity from "./Entity.ts"
import { input } from "./input.ts"
import { pixi } from "./pixi.ts"
import type Scene from "./Scene.ts"

export default class App extends Entity {
  private _scene: Scene | null = null

  public override async onSetup(): Promise<void> {
    await pixi.init({
      resizeTo: window,
      background: "#000000",
      antialias: false,
      roundPixels: true,
    })

    await loadPixelFont()

    document.getElementById("app")?.appendChild(pixi.canvas)

    pixi.ticker.add((ticker) => this.update(ticker))
  }

  public override onUpdate(): void {
    input.update()
  }

  public override onDestroy(): void {
    pixi.destroy()
  }

  public switchScene(name: SceneName): void {
    if (this._scene) this.removeChild(this._scene)

    const scene = new scenes[name]()

    scene.on("switchScene", (next: SceneName) => this.switchScene(next))

    this._scene = scene
    this.addChild(scene)
  }
}
