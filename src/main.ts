import "./style.css"

import { appEntity } from "./core/app.ts"
import { scenes } from "./lists/scenes.ts"
import Scene from "./utils/Scene.ts"

Scene.scenes = scenes

await appEntity.setup()

appEntity.switchScene("title")
