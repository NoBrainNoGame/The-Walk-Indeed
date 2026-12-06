import { EventEmitter } from "pixi.js"
import { DEBUG_KEY } from "../utils/constants.ts"

class Debug extends EventEmitter<{ change: [enabled: boolean] }> {
  private _enabled = false

  public constructor() {
    super()

    window.addEventListener("keydown", (event) => {
      if (event.key !== DEBUG_KEY) return
      event.preventDefault()
      this.enabled = !this._enabled
    })
  }

  public get enabled(): boolean {
    return this._enabled
  }

  public set enabled(value: boolean) {
    this._enabled = value
    this.emit("change", value)
  }
}

export const debug = new Debug()
