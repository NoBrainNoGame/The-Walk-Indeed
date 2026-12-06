import { Application, CullerPlugin, extensions, TextureSource } from "pixi.js"

extensions.add(CullerPlugin)

TextureSource.defaultOptions.scaleMode = "nearest"

export const pixi = new Application()

Object.assign(globalThis, { __PIXI_APP__: pixi })
