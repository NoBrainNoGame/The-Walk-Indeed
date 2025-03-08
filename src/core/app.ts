import { Application, Point, WebGLRenderer } from "pixi.js"
import Entity from "../entities/Entity.ts"
import { GameAction } from "../utils/enums"
import { InputManager } from "./input"
import type { SceneName } from "../lists/scenes.ts"
import Scene from "../utils/Scene.ts"

// Création de l'application Pixi.js
export const app = new Application<WebGLRenderer>()

// @ts-expect-error Comportement voulu pour le debugger
globalThis.__PIXI_APP__ = app

export class App extends Entity {
  public moveInput = new Point()

  public constructor() {
    super()
  }

  public async onSetup(): Promise<void> {
    // Configuration de l'application
    await app.init({
      resizeTo: window,
      backgroundColor: "#000000",
      antialias: true,
    })

    // Ajout du canvas à la div#app
    document.getElementById("app")?.appendChild(app.canvas)

    app.ticker.add((ticker) => this.update(ticker))

    app.start()
  }

  public onUpdate(): void {
    const input = InputManager.getInstance()

    // Dans votre boucle de jeu
    input.update()

    // Vérifier une action
    if (input.isActionPressed(GameAction.Action)) {
      // Faire quelque chose
    } else if (input.isActionPressed(GameAction.Cancel)) {
      // Faire quelque chose
    } else if (input.isActionPressed(GameAction.Select)) {
      // Faire quelque chose
    }

    // Obtenir le vecteur de mouvement
    this.moveInput = input.getMovementVector()
  }

  public onDestroy(): void {
    app.destroy()
  }

  public switchScene(sceneName: SceneName) {
    Scene.currentScene?.destroy()

    const scene = Scene.scenes[sceneName]

    this.addChild(scene)

    Scene.currentScene = scene
  }
}

export const appEntity = new App()
