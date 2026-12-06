import { Application, CullerPlugin, extensions } from "pixi.js"

extensions.add(CullerPlugin)

export const pixi = new Application()

Object.assign(globalThis, { __PIXI_APP__: pixi })
