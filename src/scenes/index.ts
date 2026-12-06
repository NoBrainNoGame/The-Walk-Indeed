import type Scene from "../core/Scene.ts"
import Survival from "./Survival.ts"
import TitleScreen from "./TitleScreen.ts"

export const scenes = {
  title: TitleScreen,
  survival: Survival,
} satisfies Record<string, new () => Scene>

export type SceneName = keyof typeof scenes
