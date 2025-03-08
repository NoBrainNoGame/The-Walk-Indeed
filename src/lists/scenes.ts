import Scene from "../utils/Scene.ts"
import TitleScreen from "../scenes/TitleScreen.ts"
import Survival from "../scenes/Survival.ts"
import { app } from "../core/app.ts"

export type SceneName = keyof typeof scenes

export const scenes = {
  title: new TitleScreen(app),
  survival: new Survival(app),
} satisfies Record<string, Scene>
