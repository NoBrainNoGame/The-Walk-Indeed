import { Assets, Sprite, Ticker, Text, TextStyle } from "pixi.js"
import { sound } from "@pixi/sound"
import Button from "../components/Button"
import Scene from "../utils/Scene"
import { App } from "../core/app.ts"
import { getSetting, setSetting, settingEmitter } from "../lists/settings.ts"
import Toggle from "../components/Toggle.ts"

export default class TitleScreen extends Scene {
  private _background!: Sprite

  public override async onSetup() {
    await super.onSetup()

    this._container.label = "title-screen"

    sound.add("main", "/assets/main.mp3")

    if (getSetting("music")) {
      sound.play("main", { loop: true })
    }

    settingEmitter.on("music", this._onMusicChange)

    const texture = await Assets.load("/assets/titlescreen-background.png")
    this._background = new Sprite(texture)

    this._background.anchor.set(0.5)
    this._background.width = this._app.screen.width
    this._background.height = this._app.screen.height
    this._background.position.set(
      this._app.screen.width / 2,
      this._app.screen.height / 2,
    )

    const title = new Text({
      text: "The Walk, Indeed",
      x: this._app.screen.width / 2,
      y: this._app.screen.height / 4,
      anchor: 0.5,
      style: new TextStyle({
        fontFamily: "Impact",
        fontSize: 64,
      }),
    })

    this._container.addChild(this._background, title)

    this.addChild(
      new Button(
        this._container,
        {
          text: "Start new game",
          x: this._app.screen.width / 2,
          y: this._app.screen.height * 0.75,
          anchor: { x: 0.5, y: 0.5 },
          style: new TextStyle({
            fill: 0xffffff,
            fontSize: 32,
            stroke: 0x330000,
            // @ts-expect-error pixi.js issue
            strokeThickness: 5,
          }),
        },
        () => {
          this.getFirstParent(App)?.switchScene("survival")
        },
      ),
      new Toggle(
        this._container,
        getSetting("music"),
        "/music-on.png",
        "/music-off.png",
        (value) => {
          setSetting("music", value)
        },
        {
          position: {
            x: this._app.screen.width / 2,
            y: this._app.screen.height / 2,
          },
          onSpriteInit: (sprite) => {
            sprite.scale.set(0.1)
          },
          offSpriteInit: (sprite) => {
            sprite.scale.set(0.1)
          },
        },
      ),
    )
  }

  public onUpdate(ticker: Ticker) {
    // Variation de scale via sin/cos avec le deltaTime
    this._background.scale.set(2 + Math.sin(ticker.lastTime / 10000))
  }

  public override onDestroy() {
    super.onDestroy()

    if (getSetting("music")) sound.stop("main")

    settingEmitter.off("music", this._onMusicChange)
  }

  private _onMusicChange = (value: boolean) => {
    if (value) {
      sound.play("main", { loop: true })
    } else {
      sound.stop("main")
    }
  }
}
